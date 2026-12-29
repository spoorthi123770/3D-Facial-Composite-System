"""Rule-based local NLP extractor ported from FaceCompositePrototype/attribute_extractor.py.

Safeguards:
- Never invents unmentioned facial attributes (unmentioned -> 'unspecified').
- Never assigns confirmed certainty automatically: uncertainty cues appear only
  as review hints ('suggested_uncertainty_cue').
- Explicitly flags which attributes are supported by the extractor and by the
  current Blender 4.2 render script so the UI never fakes results.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

ATTRIBUTE_SCHEMA: List[Dict[str, Any]] = [
    # Face Shape, Presentation, Length & Jaw
    {
        "key": "perceived_gender",
        "label": "Presentation (Gender)",
        "group": "face_shape",
        "group_label": "Face Shape & Jaw",
        "options": ["unspecified", "feminine", "androgynous", "masculine"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "face_shape",
        "label": "Face Shape",
        "group": "face_shape",
        "group_label": "Face Shape & Jaw",
        "options": ["unspecified", "oval", "round", "square", "rectangular", "triangular", "heart_inverted", "diamond"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "face_length",
        "label": "Face Length",
        "group": "face_shape",
        "group_label": "Face Shape & Jaw",
        "options": ["unspecified", "short", "average", "long"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "jaw_width",
        "label": "Jaw Width",
        "group": "face_shape",
        "group_label": "Face Shape & Jaw",
        "options": ["unspecified", "narrow", "average", "wide"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    # Eyes
    {
        "key": "eye_size",
        "label": "Eye Size",
        "group": "eyes",
        "group_label": "Eyes",
        "options": ["unspecified", "small", "average", "large"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "eye_spacing",
        "label": "Eye Spacing",
        "group": "eyes",
        "group_label": "Eyes",
        "options": ["unspecified", "close_set", "average", "wide_set"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "eye_tilt",
        "label": "Outer Eye Tilt",
        "group": "eyes",
        "group_label": "Eyes",
        "options": ["unspecified", "downturned", "neutral", "upturned"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    # Eyebrows
    {
        "key": "eyebrow_thickness",
        "label": "Eyebrow Thickness",
        "group": "eyebrows",
        "group_label": "Eyebrows",
        "options": ["unspecified", "thin", "average", "thick"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "eyebrow_height",
        "label": "Eyebrow Height",
        "group": "eyebrows",
        "group_label": "Eyebrows",
        "options": ["unspecified", "low_set", "average", "high_arched"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "eyebrow_angle",
        "label": "Eyebrow Angle",
        "group": "eyebrows",
        "group_label": "Eyebrows",
        "options": ["unspecified", "angled_down", "straight", "angled_up"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    # Nose
    {
        "key": "nose_width",
        "label": "Nose Width",
        "group": "nose",
        "group_label": "Nose",
        "options": ["unspecified", "narrow", "average", "wide"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "nose_length",
        "label": "Nose Length",
        "group": "nose",
        "group_label": "Nose",
        "options": ["unspecified", "short", "average", "long"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "nose_projection",
        "label": "Nose Projection",
        "group": "nose",
        "group_label": "Nose",
        "options": ["unspecified", "flat", "average", "prominent"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "nose_bridge",
        "label": "Nose Bridge",
        "group": "nose",
        "group_label": "Nose",
        "options": ["unspecified", "concave_scooped", "straight", "convex_hooked"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "nose_tip",
        "label": "Nose Tip Angle",
        "group": "nose",
        "group_label": "Nose",
        "options": ["unspecified", "drooping", "neutral", "upturned"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    # Lips
    {
        "key": "lip_thickness",
        "label": "Lip Fullness",
        "group": "lips",
        "group_label": "Lips",
        "options": ["unspecified", "thin", "average", "full"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "mouth_width",
        "label": "Mouth Width",
        "group": "lips",
        "group_label": "Lips",
        "options": ["unspecified", "narrow", "average", "wide"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    {
        "key": "mouth_corners",
        "label": "Mouth Corners",
        "group": "lips",
        "group_label": "Lips",
        "options": ["unspecified", "downturned", "neutral", "upturned"],
        "supported_in_extractor": True,
        "supported_in_render": False,
    },
    # Skin Tone
    {
        "key": "skin_tone",
        "label": "Skin Tone",
        "group": "skin",
        "group_label": "Skin Tone",
        "options": ["light", "medium", "tan", "deep"],
        "default": "medium",
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    # Hair
    {
        "key": "hair_style",
        "label": "Hair Style",
        "group": "hair",
        "group_label": "Hair",
        "options": [
            "unspecified",
            "short",
            "medium",
            "long",
            "curly",
            "wavy",
            "straight",
            "braided",
            "ponytail",
            "bun",
            "bald",
        ],
        "unsupported_render_options": ["wavy", "bun"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "hair_length",
        "label": "Hair Length",
        "group": "hair",
        "group_label": "Hair",
        "options": ["unspecified", "short", "medium", "long", "bald"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
    {
        "key": "hair_color",
        "label": "Hair Color",
        "group": "hair",
        "group_label": "Hair",
        "options": ["unspecified", "black", "dark_brown", "brown", "blonde", "red", "grey"],
        "supported_in_extractor": True,
        "supported_in_render": True,
    },
]

SCHEMA_BY_KEY: Dict[str, Dict[str, Any]] = {item["key"]: item for item in ATTRIBUTE_SCHEMA}

_NON_HAIR_NOUN = r"(?!eyes\b|eyebrows?\b|brows?\b|skin\b|face\b|nose\b|lips\b|mouth\b|ears?\b)"
_HAIR_PRE = rf"(?:\s*[,/]?\s*{_NON_HAIR_NOUN}\w+){{0,4}}\s+(?<!facial\s)hair\b"
_HAIR_POST = rf"\b(?<!facial\s)hair\b(?:\s+(?:is|was|are|looks|appears|tied|styled|worn))?(?:\s*[,/]?\s*{_NON_HAIR_NOUN}\w+){{0,4}}\s+"

EXTRACTION_RULES: List[Tuple[str, str, re.Pattern[str]]] = [
    # Presentation / gender
    ("perceived_gender", "feminine", re.compile(r"\b(woman|female|lady|girl|feminine|she|her|hers)\b", re.I)),
    ("perceived_gender", "masculine", re.compile(r"\b(man|male|guy|gentleman|masculine|boyish|beard|stubble|he|his|him)\b", re.I)),
    ("perceived_gender", "androgynous", re.compile(r"\b(androgynous|gender[-\s]?neutral)\b", re.I)),
    # Face shape
    ("face_shape", "oval", re.compile(r"\b(oval face|oval[-\s]?shaped)\b", re.I)),
    ("face_shape", "round", re.compile(r"\b(round face|round[-\s]?shaped|circular face)\b", re.I)),
    ("face_shape", "square", re.compile(r"\b(square face|square[-\s]?shaped|boxy face)\b", re.I)),
    ("face_shape", "rectangular", re.compile(r"\b(rectangular face|oblong face)\b", re.I)),
    ("face_shape", "triangular", re.compile(r"\b(triangular face|pear[-\s]?shaped face)\b", re.I)),
    ("face_shape", "heart_inverted", re.compile(r"\b(heart[-\s]?shaped face|inverted triangle)\b", re.I)),
    ("face_shape", "diamond", re.compile(r"\b(diamond[-\s]?shaped face|diamond face)\b", re.I)),
    # Face length (ported from original attribute_extractor.py)
    ("face_length", "long", re.compile(r"\b(long face|elongated face|long[-\s]?shaped face)\b", re.I)),
    ("face_length", "short", re.compile(r"\b(short face|compact face)\b", re.I)),
    # Jaw
    ("jaw_width", "wide", re.compile(r"\b(wide jaw|broad jaw|strong jaw|square jaw|heavy jaw|defined jawline|sharp jaw)\b", re.I)),
    ("jaw_width", "narrow", re.compile(r"\b(narrow jaw|weak jaw|small jaw|tapered jaw|pointed jaw)\b", re.I)),
    # Eyes
    ("eye_size", "large", re.compile(r"\b(large eyes|big eyes|wide eyes)\b", re.I)),
    ("eye_size", "small", re.compile(r"\b(small eyes|narrow eyes|squinty eyes|beady eyes)\b", re.I)),
    ("eye_spacing", "wide_set", re.compile(r"\b(wide[-\s]?set eyes|far apart eyes|eyes far apart)\b", re.I)),
    ("eye_spacing", "close_set", re.compile(r"\b(close[-\s]?set eyes|eyes close together)\b", re.I)),
    ("eye_tilt", "upturned", re.compile(r"\b(upturned eyes|almond eyes|slanted up eyes)\b", re.I)),
    ("eye_tilt", "downturned", re.compile(r"\b(downturned eyes|droopy eyes)\b", re.I)),
    # Eyebrows
    ("eyebrow_thickness", "thick", re.compile(r"\b(thick eyebrows|thick brows|bushy eyebrows|bushy brows|heavy eyebrows|full eyebrows|full brows)\b", re.I)),
    ("eyebrow_thickness", "thin", re.compile(r"\b(thin eyebrows|thin brows|sparse eyebrows|sparse brows|fine eyebrows|narrow eyebrows)\b", re.I)),
    ("eyebrow_height", "high_arched", re.compile(r"\b(high eyebrows|arched eyebrows|raised brows|high brows)\b", re.I)),
    ("eyebrow_height", "low_set", re.compile(r"\b(low eyebrows|low[-\s]?set brows|heavy brow|deep[-\s]?set brows)\b", re.I)),
    ("eyebrow_angle", "angled_up", re.compile(r"\b(angled eyebrows|peaked eyebrows|slanted brows)\b", re.I)),
    ("eyebrow_angle", "angled_down", re.compile(r"\b(furrowed brows|downward eyebrows|angry brows)\b", re.I)),
    ("eyebrow_angle", "straight", re.compile(r"\b(straight eyebrows|flat eyebrows|flat brows)\b", re.I)),
    # Nose
    ("nose_width", "wide", re.compile(r"\b(wide nose|broad nose|flared nostrils|bulbous nose)\b", re.I)),
    ("nose_width", "narrow", re.compile(r"\b(narrow nose|thin nose|slender nose|pinched nose)\b", re.I)),
    ("nose_length", "long", re.compile(r"\b(long nose)\b", re.I)),
    ("nose_length", "short", re.compile(r"\b(short nose|button nose)\b", re.I)),
    ("nose_projection", "prominent", re.compile(r"\b(prominent nose|big nose|large nose|protruding nose)\b", re.I)),
    ("nose_projection", "flat", re.compile(r"\b(flat nose|small nose)\b", re.I)),
    ("nose_bridge", "convex_hooked", re.compile(r"\b(hooked nose|aquiline nose|roman nose|bump on (?:the )?nose|crooked bridge|humped nose)\b", re.I)),
    ("nose_bridge", "concave_scooped", re.compile(r"\b(scooped nose|ski[-\s]?slope nose|concave nose)\b", re.I)),
    ("nose_bridge", "straight", re.compile(r"\b(straight nose)\b", re.I)),
    ("nose_tip", "upturned", re.compile(r"\b(upturned nose|pug nose|turned[-\s]?up nose)\b", re.I)),
    ("nose_tip", "drooping", re.compile(r"\b(drooping nose|downward nose tip)\b", re.I)),
    # Lips & mouth
    ("mouth_width", "wide", re.compile(r"\b(wide mouth|broad mouth|wide smile)\b", re.I)),
    ("mouth_width", "narrow", re.compile(r"\b(narrow mouth|small mouth)\b", re.I)),
    ("lip_thickness", "full", re.compile(r"\b(full lips|thick lips|plump lips)\b", re.I)),
    ("lip_thickness", "thin", re.compile(r"\b(thin lips|narrow lips)\b", re.I)),
    ("mouth_corners", "upturned", re.compile(r"\b(upturned mouth|slight smile|upturned corners)\b", re.I)),
    ("mouth_corners", "downturned", re.compile(r"\b(downturned mouth|frown|sad mouth|drooping mouth)\b", re.I)),
    # Skin tone
    ("skin_tone", "light", re.compile(r"\b(light skin|fair skin|pale skin|light complexion|fair complexion|pale complexion|fair-skinned|light-skinned)\b", re.I)),
    ("skin_tone", "tan", re.compile(r"\b(tan skin|tanned skin|olive skin|tan complexion|olive complexion|medium[-\s]?brown skin|warm brown skin|golden brown skin)\b", re.I)),
    ("skin_tone", "deep", re.compile(r"\b(deep skin|dark skin|deep brown skin|dark brown skin|dark complexion|deep complexion|dark-skinned)\b", re.I)),
    ("skin_tone", "medium", re.compile(r"\b(medium skin|medium complexion|medium-toned skin)\b", re.I)),
    # Hair style (specific styles first)
    ("hair_style", "bald", re.compile(r"\b(bald|shaved head|no hair|hairless)\b", re.I)),
    ("hair_style", "ponytail", re.compile(r"\b(ponytail|pony tail)\b", re.I)),
    ("hair_style", "braided", re.compile(rf"\b(braided|braids|braid)\b{_HAIR_PRE}|{_HAIR_POST}\b(braided|braids)\b|\b(braided|braids)\b", re.I)),
    ("hair_style", "bun", re.compile(r"\b(hair bun|top knot|topknot|messy bun|in a bun|bun)\b", re.I)),
    ("hair_style", "curly", re.compile(rf"\b(curly|afro|coily)\b{_HAIR_PRE}|{_HAIR_POST}\b(curly|afro|coily)\b|\b(curly|afro)\b", re.I)),
    ("hair_style", "wavy", re.compile(rf"\b(wavy)\b{_HAIR_PRE}|{_HAIR_POST}\b(wavy)\b|\b(wavy)\b", re.I)),
    ("hair_style", "straight", re.compile(rf"\b(straight|sleek)\b{_HAIR_PRE}|{_HAIR_POST}\b(straight|sleek)\b", re.I)),
    ("hair_style", "short", re.compile(rf"\b(short|cropped)\b{_HAIR_PRE}|{_HAIR_POST}\b(short|cropped)\b|\b(buzz\s?cut|crew\s?cut)\b", re.I)),
    ("hair_style", "medium", re.compile(rf"\b(medium|medium-length|shoulder-length|shoulder length)\b{_HAIR_PRE}|{_HAIR_POST}\b(medium|medium-length|shoulder-length|shoulder length)\b|\b(bob cut|bob)\b", re.I)),
    ("hair_style", "long", re.compile(rf"\b(long|flowing|waist-length)\b{_HAIR_PRE}|{_HAIR_POST}\b(long|flowing|waist-length)\b", re.I)),
    # Hair length
    ("hair_length", "bald", re.compile(r"\b(bald|shaved head|no hair|hairless)\b", re.I)),
    ("hair_length", "short", re.compile(rf"\b(short|cropped)\b{_HAIR_PRE}|{_HAIR_POST}\b(short|cropped)\b|\b(buzz\s?cut|crew\s?cut)\b", re.I)),
    ("hair_length", "medium", re.compile(rf"\b(medium|medium-length|shoulder-length|shoulder length)\b{_HAIR_PRE}|{_HAIR_POST}\b(medium|medium-length|shoulder-length|shoulder length)\b|\b(bob cut)\b", re.I)),
    ("hair_length", "long", re.compile(rf"\b(long|waist-length|flowing)\b{_HAIR_PRE}|{_HAIR_POST}\b(long|waist-length|flowing)\b", re.I)),
    # Hair color
    ("hair_color", "dark_brown", re.compile(rf"\b(dark brown|dark|espresso|chestnut)\b{_HAIR_PRE}|{_HAIR_POST}\b(dark brown|espresso|chestnut)\b|\bbrunette\b", re.I)),
    ("hair_color", "black", re.compile(rf"\b(black|jet black|ebony|raven)\b{_HAIR_PRE}|{_HAIR_POST}\b(black|jet black|ebony|raven)\b", re.I)),
    ("hair_color", "brown", re.compile(rf"\b(brown|light brown|auburn brown)\b{_HAIR_PRE}|{_HAIR_POST}\b(brown|light brown|auburn brown)\b", re.I)),
    ("hair_color", "blonde", re.compile(rf"\b(blonde|blond|golden|platinum)\b{_HAIR_PRE}|{_HAIR_POST}\b(blonde|blond|golden|platinum)\b|\b(blonde|blond)\b", re.I)),
    ("hair_color", "red", re.compile(rf"\b(red|ginger|auburn|copper)\b{_HAIR_PRE}|{_HAIR_POST}\b(red|ginger|auburn|copper)\b|\bredhead\b", re.I)),
    ("hair_color", "grey", re.compile(rf"\b(grey|gray|silver|white|salt and pepper)\b{_HAIR_PRE}|{_HAIR_POST}\b(grey|gray|silver|white|salt and pepper)\b", re.I)),
]

NEGATION_RE = re.compile(r"\b(no|not|never|didn'?t|did not|wasn'?t|was not|hardly|without)\b", re.I)

UNCERTAINTY_CUE_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("explicitly_unsure", re.compile(r"\b(not sure|unsure|no idea|can'?t remember|cannot remember|couldn'?t see|couldn'?t tell|don'?t recall|do not recall|unclear|blurry|hard to tell|doubtful)\b", re.I)),
    ("somewhat_uncertain", re.compile(r"\b(maybe|perhaps|possibly|probably|might have|looked like|kind of|sort of|somewhat|slightly|around|roughly|i think|seemed)\b", re.I)),
    ("fairly_certain", re.compile(r"\b(definitely|certainly|clearly|distinctly|unmistakably|for sure|remember clearly|very sure)\b", re.I)),
]

REGION_MENTION_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("lip_thickness", re.compile(r"\blips?\b", re.I)),
    ("mouth_width", re.compile(r"\bmouth\b", re.I)),
    ("nose_width", re.compile(r"\bnose\b", re.I)),
    ("eye_size", re.compile(r"\beyes?\b", re.I)),
    ("eyebrow_height", re.compile(r"\b(?:eye)?brows?\b", re.I)),
    ("jaw_width", re.compile(r"\bjaw(?:line)?\b", re.I)),
    ("face_shape", re.compile(r"\bface shape\b", re.I)),
    ("skin_tone", re.compile(r"\bskin(?:\s+tone|\s+color)?\b", re.I)),
    ("hair_style", re.compile(r"\bhair(?:style)?\b", re.I)),
]


def default_attributes() -> Dict[str, Dict[str, Any]]:
    result = {
        item["key"]: {
            "key": item["key"],
            "value": item.get("default", "unspecified"),
            "source": "default" if "default" in item else "unspecified",
            "matched_phrase": "",
            "suggested_uncertainty_cue": None,
        }
        for item in ATTRIBUTE_SCHEMA
    }
    return result


def _detect_cue(clause: str) -> Optional[str]:
    for level, pattern in UNCERTAINTY_CUE_PATTERNS:
        if pattern.search(clause):
            return level
    return None


def _is_negated(clause: str, match_start: int) -> bool:
    prefix = clause[max(0, match_start - 28) : match_start]
    return bool(NEGATION_RE.search(prefix))


def extract_features_from_text(text: str) -> Dict[str, Any]:
    attributes = default_attributes()
    cleaned = (text or "").strip()
    if not cleaned:
        return {
            "attributes": attributes,
            "extracted_keys": [],
            "uncertainty_cues_detected": {},
            "clauses_analyzed": 0,
            "schema": ATTRIBUTE_SCHEMA,
            "render_supported_keys": [i["key"] for i in ATTRIBUTE_SCHEMA if i["supported_in_render"]],
        }

    clauses = [
        c.strip()
        for c in re.split(
            r"[.!?\n;]+|,\s+(?=(?:but|though|although|and|maybe|not sure)\b)",
            cleaned,
        )
        if c.strip()
    ]
    extracted_keys: List[str] = []
    cues_detected: Dict[str, str] = {}

    for clause in clauses:
        cue = _detect_cue(clause)

        for attr_key, mapped_val, pattern in EXTRACTION_RULES:
            match = pattern.search(clause)
            if not match:
                continue
            if _is_negated(clause, match.start()):
                continue

            default_val = SCHEMA_BY_KEY[attr_key].get("default", "unspecified")
            if (
                attributes[attr_key]["value"] == default_val
                and mapped_val in SCHEMA_BY_KEY[attr_key]["options"]
            ):
                attributes[attr_key]["value"] = mapped_val
                attributes[attr_key]["source"] = "nlp_extracted"
                attributes[attr_key]["matched_phrase"] = match.group(0)
                if cue:
                    attributes[attr_key]["suggested_uncertainty_cue"] = cue
                    cues_detected[attr_key] = cue
                if attr_key not in extracted_keys:
                    extracted_keys.append(attr_key)

        if cue in ("explicitly_unsure", "somewhat_uncertain"):
            for region_attr, r_pattern in REGION_MENTION_PATTERNS:
                if r_pattern.search(clause) and region_attr not in cues_detected:
                    attributes[region_attr]["suggested_uncertainty_cue"] = cue
                    cues_detected[region_attr] = cue

    return {
        "attributes": attributes,
        "extracted_keys": extracted_keys,
        "uncertainty_cues_detected": cues_detected,
        "clauses_analyzed": len(clauses),
        "schema": ATTRIBUTE_SCHEMA,
        "render_supported_keys": [i["key"] for i in ATTRIBUTE_SCHEMA if i["supported_in_render"]],
    }
