"""Standalone Blender 4.2 + MPFB proof-of-concept render script.

Creates the official MPFB anatomical human base mesh (no primitive shapes),
applies adjustable morph controls for nose width and jaw width, and renders
a front-facing studio portrait PNG.

Usage (Windows PowerShell):
    & "C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe" `
        --background `
        --python "c:\\Users\\spoor\\facial-composite\\blender_poc\\render_poc.py" `
        -- --nose-width 0.0 --jaw-width 0.0 `
        --output "c:\\Users\\spoor\\facial-composite\\blender_poc\\renders\\head_default.png"
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

from bl_ext.blender_org.mpfb.services.assetservice import AssetService
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.materialservice import MaterialService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService


# MPFB morph targets (relative to mpfb/data/targets/)
NOSE_WIDTH_INCR_TARGETS: list[tuple[str, float]] = [
    ("nose/nose-nostrils-width-incr.target.gz", 0.75),
    ("nose/nose-scale-horiz-incr.target.gz", 0.55),
]
NOSE_WIDTH_DECR_TARGETS: list[tuple[str, float]] = [
    ("nose/nose-nostrils-width-decr.target.gz", 1.0),
    ("nose/nose-scale-horiz-decr.target.gz", 1.0),
]

JAW_WIDTH_INCR_TARGETS: list[tuple[str, float]] = [
    ("chin/chin-width-incr.target.gz", 1.0),
]
JAW_WIDTH_DECR_TARGETS: list[tuple[str, float]] = [
    ("chin/chin-width-decr.target.gz", 1.0),
]

FACE_SHAPE_TARGETS: dict[str, list[tuple[str, float]]] = {
    "unspecified": [],
    "oval": [("head/head-oval.target.gz", 1.0)],
    "round": [
        ("head/head-round.target.gz", 1.0),
        ("head/head-scale-horiz-incr.target.gz", 0.45),
        ("head/head-fat-incr.target.gz", 0.45),
    ],
    "square": [
        ("head/head-square.target.gz", 0.70),
        ("chin/chin-width-incr.target.gz", 0.55),
    ],
    "rectangular": [("head/head-rectangular.target.gz", 0.85)],
    "triangular": [("head/head-triangular.target.gz", 0.90)],
    "heart_inverted": [("head/head-invertedtriangular.target.gz", 0.90)],
    "diamond": [("head/head-diamond.target.gz", 0.85)],
}

FACE_LENGTH_TARGETS: dict[str, list[tuple[str, float]]] = {
    "unspecified": [],
    "average": [],
    "long": [
        ("head/head-scale-vert-incr.target.gz", 0.90),
        ("head/head-scale-horiz-decr.target.gz", 0.45),
    ],
    "short": [
        ("head/head-scale-vert-decr.target.gz", 0.80),
        ("head/head-scale-horiz-incr.target.gz", 0.25),
    ],
}

# Measured opaque alpha coverage across MPFB eyebrow001..eyebrow012 textures:
# eyebrow006 = 2.83% (thin), eyebrow001 = 7.77% (average), eyebrow009 = 24.98% (thick)
EYEBROW_ASSET_MAP: dict[str, str] = {
    "thin": "Eyebrow006",
    "average": "Eyebrow001",
    "thick": "Eyebrow009",
}

# Installed MPFB hair assets (Afro01, Bob01, Bob02, Braid01, Long01, Ponytail01, Short01..04).
# 'wavy' falls back to length-matched mesh (or Bob01); 'bun' falls back to Ponytail01.
HAIR_STYLE_ASSET_MAP: dict[str, str | None] = {
    "bald": None,
    "short": "Short01",
    "medium": "Bob01",
    "long": "Long01",
    "curly": "Afro01",
    "straight": "Bob02",
    "ponytail": "Ponytail01",
    "bun": "Ponytail01",
}

HAIR_LENGTH_ASSET_MAP: dict[str, str | None] = {
    "bald": None,
    "short": "Short01",
    "medium": "Bob01",
    "long": "Long01",
}

# Linear RGB multipliers/tints for hair strands (applied over desaturated strand texture)
HAIR_COLOR_MAP: dict[str, tuple[float, float, float]] = {
    "black": (0.045, 0.042, 0.042),
    "dark_brown": (0.11, 0.068, 0.045),
    "brown": (0.26, 0.145, 0.082),
    "blonde": (0.68, 0.52, 0.24),
    "red": (0.48, 0.14, 0.055),
    "grey": (0.48, 0.48, 0.50),
}

GENDER_MACRO_MAP: dict[str, float] = {
    "feminine": 0.0,
    "androgynous": 0.5,
    "unspecified": 0.5,
    "masculine": 0.85,
}

# Linear RGB skin + natural lip tones for MPFB v2_skin_material colorgroup
SKIN_TONE_MAP: dict[str, dict[str, tuple[float, float, float, float]]] = {
    "light": {
        "skin": (0.86, 0.64, 0.52, 1.0),
        "lips": (0.80, 0.46, 0.42, 1.0),
    },
    "medium": {
        "skin": (0.68, 0.44, 0.31, 1.0),
        "lips": (0.68, 0.35, 0.29, 1.0),
    },
    "tan": {
        "skin": (0.48, 0.29, 0.19, 1.0),
        "lips": (0.50, 0.25, 0.20, 1.0),
    },
    "deep": {
        "skin": (0.21, 0.115, 0.072, 1.0),
        "lips": (0.26, 0.13, 0.11, 1.0),
    },
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    script_args = argv[argv.index("--") + 1 :] if "--" in argv else []

    parser = argparse.ArgumentParser(
        description="Render a front-facing MPFB human head with nose/jaw width morphs."
    )
    parser.add_argument(
        "--nose-width",
        type=float,
        default=0.0,
        help="Nose width morph factor (-1.0 = narrow, 0.0 = default, 1.0 = wide).",
    )
    parser.add_argument(
        "--jaw-width",
        type=float,
        default=0.0,
        help="Jaw width morph factor (-1.0 = narrow, 0.0 = default, 1.0 = wide).",
    )
    parser.add_argument(
        "--face-shape",
        type=str,
        choices=sorted(FACE_SHAPE_TARGETS.keys()),
        default="unspecified",
        help="Face shape morph preset (default: unspecified).",
    )
    parser.add_argument(
        "--face-length",
        type=str,
        choices=sorted(FACE_LENGTH_TARGETS.keys()),
        default="unspecified",
        help="Face length morph preset (default: unspecified).",
    )
    parser.add_argument(
        "--eyebrow-thickness",
        type=str,
        choices=["unspecified", "thin", "average", "thick"],
        default="unspecified",
        help="MPFB eyebrow mesh preset (default: unspecified).",
    )
    parser.add_argument(
        "--gender",
        type=str,
        choices=sorted(GENDER_MACRO_MAP.keys()),
        default="unspecified",
        help="MPFB macro gender presentation (default: unspecified = neutral 0.5).",
    )
    parser.add_argument(
        "--skin-tone",
        type=str,
        choices=sorted(SKIN_TONE_MAP.keys()),
        default="medium",
        help="Skin tone preset applied to MPFB skin shader (default: medium).",
    )
    parser.add_argument(
        "--hair-style",
        type=str,
        choices=[
            "unspecified",
            "short",
            "medium",
            "long",
            "curly",
            "wavy",
            "straight",
            "ponytail",
            "bun",
            "bald",
        ],
        default="unspecified",
        help="MPFB hair style preset (default: unspecified).",
    )
    parser.add_argument(
        "--hair-length",
        type=str,
        choices=["unspecified", "short", "medium", "long", "bald"],
        default="unspecified",
        help="MPFB hair length fallback when style is unspecified.",
    )
    parser.add_argument(
        "--hair-color",
        type=str,
        choices=["unspecified", *sorted(HAIR_COLOR_MAP.keys())],
        default="unspecified",
        help="Hair color tint applied to hair material.",
    )
    parser.add_argument(
        "--output",
        type=str,
        required=True,
        help="Absolute or relative path for the rendered PNG.",
    )
    parser.add_argument(
        "--resolution",
        type=int,
        default=768,
        help="Square image resolution in pixels (default: 768).",
    )
    parser.add_argument(
        "--samples",
        type=int,
        default=24,
        help="Cycles render samples (default: 24).",
    )
    parser.add_argument(
        "--subsurf",
        type=int,
        default=2,
        help="Head subdivision render levels (default: 2; 0 disables Subsurf for low memory).",
    )
    parser.add_argument(
        "--asset-subdiv",
        type=int,
        default=1,
        help="Fitted asset subdivision levels (default: 1; 0 for low memory).",
    )
    parser.add_argument(
        "--no-denoise",
        action="store_true",
        help="Disable Cycles OpenImageDenoise to reduce peak memory.",
    )
    parser.add_argument(
        "--texture-limit",
        type=str,
        choices=["OFF", "128", "256", "512", "1024", "2048", "4096", "8192"],
        default="OFF",
        help="Cycles texture_limit_render cap (default: OFF).",
    )
    parser.add_argument(
        "--save-blend",
        type=str,
        default="",
        help="Optional path to save the generated .blend file for inspection.",
    )
    parser.add_argument(
        "--with-eyes",
        action="store_true",
        help="Attach and fit MPFB high-poly eyeballs to the head eyelids.",
    )
    parser.add_argument(
        "--eye-material",
        type=str,
        choices=["makeskin", "procedural"],
        default="makeskin",
        help="Material model for fitted MPFB eyes (default: makeskin).",
    )
    parser.add_argument(
        "--view",
        type=str,
        choices=["front", "side"],
        default="front",
        help="Camera angle: front portrait (default) or side profile check.",
    )
    return parser.parse_args(script_args)


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block_collection in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
    ):
        for block in list(block_collection):
            if block.users == 0:
                block_collection.remove(block)


def apply_morph_group(
    human: bpy.types.Object,
    targets_root: str,
    target_specs: list[tuple[str, float]],
    factor: float,
    group_prefix: str,
) -> list[tuple[str, float]]:
    applied: list[tuple[str, float]] = []
    clamped = max(0.0, min(1.5, float(factor)))
    for rel_path, multiplier in target_specs:
        full_path = os.path.join(targets_root, rel_path)
        if not os.path.isfile(full_path):
            raise FileNotFoundError(f"MPFB morph target not found: {full_path}")
        weight = clamped * multiplier
        shape_name = f"{group_prefix}_{Path(rel_path).stem.replace('.target', '')}"
        TargetService.load_target(human, full_path, weight=weight, name=shape_name)
        applied.append((rel_path, round(weight, 3)))
    return applied


def setup_studio_skin_material(human: bpy.types.Object, skin_tone: str = "medium") -> None:
    """Assign a realistic matte-satin skin shader with subtle subsurface scattering."""
    mat = None
    try:
        mat = MaterialService.create_v2_skin_material("MPFB_POC_Skin", blender_object=human)
    except Exception as exc:
        print(f"[WARN] Could not create MPFB v2 skin material ({exc}); using Principled BSDF fallback.")

    tone_spec = SKIN_TONE_MAP.get(skin_tone, SKIN_TONE_MAP["medium"])

    if mat is None:
        mat = bpy.data.materials.new(name="MPFB_POC_Skin_Fallback")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = tone_spec["skin"]
            bsdf.inputs["Roughness"].default_value = 0.46
            if "Subsurface Weight" in bsdf.inputs:
                bsdf.inputs["Subsurface Weight"].default_value = 0.18
            if "Subsurface Radius" in bsdf.inputs:
                bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.25)
            if "Subsurface Scale" in bsdf.inputs:
                bsdf.inputs["Subsurface Scale"].default_value = 0.015
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.38
        human.data.materials.clear()
        human.data.materials.append(mat)
    else:
        if len(human.data.materials) == 0:
            human.data.materials.append(mat)
        colorgroup = mat.node_tree.nodes.get("colorgroup") if mat.node_tree else None
        if colorgroup is not None:
            if "SkinColor" in colorgroup.inputs:
                colorgroup.inputs["SkinColor"].default_value = tone_spec["skin"]
            if "SkinOverride" in colorgroup.inputs:
                colorgroup.inputs["SkinOverride"].default_value = 1.0
            if "LipsColor" in colorgroup.inputs:
                lips_rgba = tone_spec["lips"]
                if args_gender := getattr(setup_studio_skin_material, "_gender", None):
                    if args_gender == "feminine":
                        lips_rgba = (
                            min(1.0, lips_rgba[0] * 1.15),
                            lips_rgba[1] * 0.78,
                            lips_rgba[2] * 0.85,
                            1.0,
                        )
                colorgroup.inputs["LipsColor"].default_value = lips_rgba
            if "LipsOverride" in colorgroup.inputs:
                colorgroup.inputs["LipsOverride"].default_value = 1.0


def add_area_light(
    name: str,
    location: tuple[float, float, float],
    target: Vector,
    energy: float,
    size: float,
    color: tuple[float, float, float],
) -> bpy.types.Object:
    light_data = bpy.data.lights.new(name=name, type="AREA")
    light_data.energy = energy
    light_data.size = size
    light_data.color = color
    light_obj = bpy.data.objects.new(name=name, object_data=light_data)
    bpy.context.collection.objects.link(light_obj)
    light_obj.location = Vector(location)
    direction = target - light_obj.location
    light_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return light_obj


def setup_world_and_lighting(head_center: Vector) -> None:
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("StudioWorld")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.035, 0.052, 0.085, 1.0)
        bg.inputs["Strength"].default_value = 0.25

    # Sculpted three-point studio portrait lighting (front face points toward -Y)
    add_area_light(
        name="KeyLight",
        location=(head_center.x + 0.72, head_center.y - 0.68, head_center.z + 0.28),
        target=head_center,
        energy=19.0,
        size=0.55,
        color=(1.0, 0.95, 0.90),
    )
    add_area_light(
        name="FillLight",
        location=(head_center.x - 0.78, head_center.y - 0.58, head_center.z + 0.06),
        target=head_center,
        energy=5.2,
        size=0.80,
        color=(0.82, 0.90, 1.0),
    )
    add_area_light(
        name="RimLight",
        location=(head_center.x - 0.12, head_center.y + 0.78, head_center.z + 0.38),
        target=head_center,
        energy=18.0,
        size=0.50,
        color=(0.88, 0.95, 1.0),
    )


def setup_camera(head_center: Vector, view: str = "front") -> bpy.types.Object:
    cam_data = bpy.data.cameras.new(name="PortraitCamera")
    cam_data.lens = 85.0  # Flattering portrait focal length with minimal perspective distortion
    cam_data.clip_start = 0.05
    cam_data.clip_end = 10.0

    cam_obj = bpy.data.objects.new(name="PortraitCamera", object_data=cam_data)
    bpy.context.collection.objects.link(cam_obj)
    if view == "side":
        # Close right-side profile centered at eye height to verify lid clearance/protrusion
        eye_target = Vector((0.0, head_center.y - 0.035, head_center.z + 0.008))
        cam_obj.location = Vector((eye_target.x + 0.62, eye_target.y, eye_target.z))
        direction = eye_target - cam_obj.location
    else:
        cam_obj.location = Vector((head_center.x, head_center.y - 0.82, head_center.z + 0.01))
        direction = head_center - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj
    return cam_obj


def add_fitted_eyes(
    human: bpy.types.Object, eye_material: str, subdiv_levels: int = 1
) -> bpy.types.Object:
    """Attach MPFB's official High-poly eyes asset fitted to the head eyelids."""
    eyes_map = AssetService.get_asset_list("eyes")
    eye_entry = eyes_map.get("High-poly") or eyes_map.get("Low-poly")
    if not eye_entry:
        raise FileNotFoundError(
            "No MPFB eye asset found. Install the MakeHuman system assets pack first."
        )
    mhclo_path = eye_entry["full_path"]
    mat_type = "PROCEDURAL_EYES" if eye_material == "procedural" else "MAKESKIN"
    eyes_obj = HumanService.add_mhclo_asset(
        mhclo_path,
        human,
        asset_type="Eyes",
        subdiv_levels=max(0, subdiv_levels),
        material_type=mat_type,
        set_up_rigging=False,
        interpolate_weights=False,
        import_subrig=False,
        import_weights=False,
    )
    # Report exact eye bounds relative to face for fit verification
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_eyes = eyes_obj.evaluated_get(depsgraph)
    mesh = eval_eyes.to_mesh()
    try:
        ws = [eval_eyes.matrix_world @ v.co for v in mesh.vertices]
        print(f"Eyes asset: {mhclo_path} ({mat_type})")
        print(
            "Eyes bounds: "
            f"X=({min(v.x for v in ws):.4f}, {max(v.x for v in ws):.4f}), "
            f"Y=({min(v.y for v in ws):.4f}, {max(v.y for v in ws):.4f}), "
            f"Z=({min(v.z for v in ws):.4f}, {max(v.z for v in ws):.4f})"
        )
    finally:
        eval_eyes.to_mesh_clear()
    return eyes_obj


def configure_cycles(
    output_path: Path,
    resolution: int,
    samples: int,
    denoise: bool = True,
    texture_limit: str = "OFF",
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    if denoise:
        scene.cycles.use_denoising = True
        try:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            scene.cycles.use_denoising = False
    else:
        scene.cycles.use_denoising = False

    if texture_limit != "OFF":
        scene.render.use_simplify = True
        scene.cycles.texture_limit_render = texture_limit

    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = False
    scene.render.filepath = str(output_path)

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.35


def add_fitted_eyelashes(
    human: bpy.types.Object, gender: str, subdiv_levels: int = 1
) -> str | None:
    """Attach MPFB eyelashes fitted to the upper/lower eyelids."""
    brows_map = AssetService.get_asset_list("eyelashes")
    preferred = "Eyelashes02" if gender == "feminine" else "Eyelashes01"
    entry = brows_map.get(preferred) or next(iter(brows_map.values()), None)
    if not entry:
        return None
    HumanService.add_mhclo_asset(
        entry["full_path"],
        human,
        asset_type="Eyelashes",
        subdiv_levels=max(0, subdiv_levels),
        material_type="MAKESKIN",
        set_up_rigging=False,
        interpolate_weights=False,
        import_subrig=False,
        import_weights=False,
    )
    return entry["full_path"]


def add_fitted_eyebrows(
    human: bpy.types.Object, thickness: str, subdiv_levels: int = 1
) -> str | None:
    """Attach the matching MPFB eyebrow mesh asset fitted to the head."""
    label = EYEBROW_ASSET_MAP.get(thickness)
    if not label:
        return None
    brows_map = AssetService.get_asset_list("eyebrows")
    entry = brows_map.get(label)
    if not entry:
        print(f"[WARN] MPFB eyebrow asset '{label}' not found; skipping eyebrows.")
        return None
    HumanService.add_mhclo_asset(
        entry["full_path"],
        human,
        asset_type="Eyebrows",
        subdiv_levels=max(0, subdiv_levels),
        material_type="MAKESKIN",
        set_up_rigging=False,
        interpolate_weights=False,
        import_subrig=False,
        import_weights=False,
    )
    return entry["full_path"]


def apply_hair_color_tint(hair_obj: bpy.types.Object, hair_color: str) -> None:
    """Tint the hair material while preserving strand texture detail."""
    rgb = HAIR_COLOR_MAP.get(hair_color)
    if rgb is None or not hair_obj.data.materials:
        return

    mat = hair_obj.data.materials[0]
    if mat is None or not mat.use_nodes or mat.node_tree is None:
        return

    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.get("diffuseTexture")
    if bsdf is None:
        return

    if tex is not None:
        # Desaturate base strand texture first so tint produces true black/blonde/red/grey
        bw = nt.nodes.new(type="ShaderNodeRGBToBW")
        tint_mix = nt.nodes.new(type="ShaderNodeMix")
        tint_mix.data_type = "RGBA"
        tint_mix.blend_type = "MULTIPLY"
        tint_mix.inputs["Factor"].default_value = 1.0
        tint_mix.inputs["B"].default_value = (*rgb, 1.0)

        # Boost luminance slightly on lighter hair colors so dark source textures don't stay black
        bright_mult = 2.1 if hair_color in ("blonde", "red", "grey") else 1.25
        gain = nt.nodes.new(type="ShaderNodeHueSaturation")
        gain.inputs["Value"].default_value = bright_mult

        nt.links.new(tex.outputs["Color"], bw.inputs["Color"])
        nt.links.new(bw.outputs["Val"], gain.inputs["Color"])
        nt.links.new(gain.outputs["Color"], tint_mix.inputs["A"])
        nt.links.new(tint_mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)


def add_fitted_hair(
    human: bpy.types.Object,
    hair_style: str,
    hair_length: str,
    hair_color: str,
    subdiv_levels: int = 1,
) -> str | None:
    """Attach the matching MPFB hair mesh asset fitted to the head."""
    if hair_style == "bald" or (hair_style == "unspecified" and hair_length == "bald"):
        return None

    label = None
    if hair_style == "wavy":
        # No dedicated wavy MPFB mesh; use length-matched mesh so hair still renders.
        label = HAIR_LENGTH_ASSET_MAP.get(hair_length) or "Bob01"
        print(f"[INFO] Approximate hair fallback for 'wavy' (length={hair_length}): {label}")
    elif hair_style != "unspecified":
        label = HAIR_STYLE_ASSET_MAP.get(hair_style)
    elif hair_length != "unspecified":
        label = HAIR_LENGTH_ASSET_MAP.get(hair_length)
    elif hair_color != "unspecified":
        # Color-only hair description (e.g. "brown hair"): attach neutral Short01 so color is visible.
        label = "Short01"

    if not label:
        return None

    hairs_map = AssetService.get_asset_list("hair")
    entry = hairs_map.get(label)
    if not entry:
        raise FileNotFoundError(
            f"MPFB hair asset '{label}' was not found in installed hair packs."
        )

    hair_obj = HumanService.add_mhclo_asset(
        entry["full_path"],
        human,
        asset_type="Hair",
        subdiv_levels=max(0, subdiv_levels),
        material_type="MAKESKIN",
        set_up_rigging=False,
        interpolate_weights=False,
        import_subrig=False,
        import_weights=False,
    )
    if hair_color != "unspecified":
        apply_hair_color_tint(hair_obj, hair_color)
    return entry["full_path"]


def compute_head_center(human: bpy.types.Object) -> Vector:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = human.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    try:
        world_verts = [eval_obj.matrix_world @ v.co for v in mesh.vertices]
        top_z = max(v.z for v in world_verts)
        # Focus on the face/head region (top ~25cm of the standing human)
        head_verts = [v for v in world_verts if v.z > top_z - 0.25 and abs(v.x) < 0.13]
        if not head_verts:
            return Vector((0.0, -0.05, top_z - 0.12))
        avg_y = sum(v.y for v in head_verts) / len(head_verts)
        return Vector((0.0, avg_y, top_z - 0.135))
    finally:
        eval_obj.to_mesh_clear()


def main() -> None:
    args = parse_args()
    output_path = Path(args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    clear_scene()

    # Create an adult human mesh using MPFB's official anatomical base.obj
    macro = TargetService.get_default_macro_info_dict()
    macro["gender"] = GENDER_MACRO_MAP.get(args.gender, 0.5)
    macro["age"] = 0.50
    macro["muscle"] = 0.50
    macro["weight"] = 0.50
    human = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    human.name = "FacialCompositeHead"

    # Smooth shading + subtle subdivision for clean natural facial curvature
    bpy.context.view_layer.objects.active = human
    human.select_set(True)
    bpy.ops.object.shade_smooth()

    subsurf_levels = max(0, min(3, int(args.subsurf)))
    if subsurf_levels > 0:
        subsurf = human.modifiers.new(name="Subsurf", type="SUBSURF")
        subsurf.levels = min(1, subsurf_levels)
        subsurf.render_levels = subsurf_levels

    # Lock camera & lighting anchor from the unmorphed default head for exact A/B alignment
    bpy.context.view_layer.update()
    head_center = compute_head_center(human)

    targets_root = LocationService.get_mpfb_data("targets")

    nose_val = max(-1.0, min(1.0, float(args.nose_width)))
    if nose_val >= 0.0:
        nose_applied = apply_morph_group(
            human, targets_root, NOSE_WIDTH_INCR_TARGETS, nose_val, "nose_width_incr"
        )
    else:
        nose_applied = apply_morph_group(
            human, targets_root, NOSE_WIDTH_DECR_TARGETS, abs(nose_val), "nose_width_decr"
        )

    jaw_val = max(-1.0, min(1.0, float(args.jaw_width)))
    if jaw_val >= 0.0:
        jaw_applied = apply_morph_group(
            human, targets_root, JAW_WIDTH_INCR_TARGETS, jaw_val, "jaw_width_incr"
        )
    else:
        jaw_applied = apply_morph_group(
            human, targets_root, JAW_WIDTH_DECR_TARGETS, abs(jaw_val), "jaw_width_decr"
        )

    if args.gender == "feminine":
        if jaw_val == 0.0:
            apply_morph_group(
                human, targets_root, JAW_WIDTH_DECR_TARGETS, 0.35, "fem_jaw_soft"
            )
        apply_morph_group(
            human,
            targets_root,
            [("head/head-age-decr.target.gz", 0.25)],
            1.0,
            "fem_softness",
        )

    shape_applied = apply_morph_group(
        human,
        targets_root,
        FACE_SHAPE_TARGETS.get(args.face_shape, []),
        1.0,
        f"face_shape_{args.face_shape}",
    )
    length_applied = apply_morph_group(
        human,
        targets_root,
        FACE_LENGTH_TARGETS.get(args.face_length, []),
        1.0,
        f"face_length_{args.face_length}",
    )

    setup_studio_skin_material._gender = args.gender
    setup_studio_skin_material(human, skin_tone=args.skin_tone)
    bpy.context.view_layer.update()

    asset_subdiv = max(0, min(2, int(args.asset_subdiv)))

    if args.with_eyes:
        add_fitted_eyes(human, args.eye_material, subdiv_levels=asset_subdiv)
        add_fitted_eyelashes(human, args.gender, subdiv_levels=asset_subdiv)

    eyebrow_asset = None
    if args.eyebrow_thickness != "unspecified":
        eyebrow_asset = add_fitted_eyebrows(
            human, args.eyebrow_thickness, subdiv_levels=asset_subdiv
        )

    hair_asset = add_fitted_hair(
        human,
        hair_style=args.hair_style,
        hair_length=args.hair_length,
        hair_color=args.hair_color,
        subdiv_levels=asset_subdiv,
    )

    setup_world_and_lighting(head_center)
    setup_camera(head_center, view=args.view)
    configure_cycles(
        output_path,
        args.resolution,
        args.samples,
        denoise=not args.no_denoise,
        texture_limit=args.texture_limit,
    )

    print("=== MPFB POC RENDER ===")
    print(f"Base mesh: {os.path.join(LocationService.get_mpfb_data('3dobjs'), 'base.obj')}")
    print(f"Head center: {tuple(round(c, 4) for c in head_center)}")
    print(f"Gender: {args.gender} (macro={GENDER_MACRO_MAP.get(args.gender, 0.5)})")
    print(f"Skin tone: {args.skin_tone}")
    print(f"Face shape: {args.face_shape} -> {shape_applied}")
    print(f"Face length: {args.face_length} -> {length_applied}")
    print(f"Nose width factor: {nose_val} -> {nose_applied}")
    print(f"Jaw width factor: {jaw_val} -> {jaw_applied}")
    print(f"Eyebrow thickness: {args.eyebrow_thickness} -> {eyebrow_asset}")
    print(f"Hair: style={args.hair_style}, length={args.hair_length}, color={args.hair_color} -> {hair_asset}")
    print(f"Output PNG: {output_path}")

    if args.save_blend:
        blend_path = Path(args.save_blend).resolve()
        blend_path.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
        print(f"Saved blend: {blend_path}")

    bpy.ops.render.render(write_still=True)
    print(f"Render complete: {output_path}")


if __name__ == "__main__":
    main()
