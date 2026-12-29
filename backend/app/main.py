import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from app.db import (
    delete_composite,
    get_composite_image,
    init_db,
    list_composites,
    save_composite,
)
from app.extractor import ATTRIBUTE_SCHEMA, extract_features_from_text

DEFAULT_WINDOWS_BLENDER_PATH = r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe"
DEFAULT_BLENDER_PATH = (
    DEFAULT_WINDOWS_BLENDER_PATH
    if os.name == "nt"
    else (shutil.which("blender") or "/opt/blender/blender")
)
BLENDER_PATH = os.getenv("BLENDER_PATH", DEFAULT_BLENDER_PATH)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
RENDER_SCRIPT_PATH = PROJECT_ROOT / "blender_poc" / "render_poc.py"
GENERATED_RENDERS_DIR = PROJECT_ROOT / "blender_poc" / "renders" / "generated"

def _parse_int_env(name: str, default: int, min_val: int, max_val: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        parsed = int(raw.strip())
    except ValueError:
        return default
    return max(min_val, min(max_val, parsed))


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    val = raw.strip().lower()
    if val in {"1", "true", "yes", "on"}:
        return True
    if val in {"0", "false", "no", "off"}:
        return False
    return default


VALID_TEXTURE_LIMITS = {"OFF", "128", "256", "512", "1024", "2048", "4096", "8192"}


def _parse_texture_limit_env(name: str, default: str) -> str:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    candidate = raw.strip().upper()
    return candidate if candidate in VALID_TEXTURE_LIMITS else default


RENDER_TIMEOUT_SECONDS = _parse_int_env("BLENDER_RENDER_TIMEOUT", 180, 30, 600)
BLENDER_RESOLUTION = _parse_int_env("BLENDER_RESOLUTION", 768, 256, 1024)
BLENDER_SAMPLES = _parse_int_env("BLENDER_SAMPLES", 24, 8, 128)
BLENDER_SUBSURF = _parse_int_env("BLENDER_SUBSURF", 2, 0, 3)
BLENDER_ASSET_SUBDIV = _parse_int_env("BLENDER_ASSET_SUBDIV", 1, 0, 2)
BLENDER_DENOISE = _parse_bool_env("BLENDER_DENOISE", True)
BLENDER_THREADS = _parse_int_env("BLENDER_THREADS", 0, 0, 16)
BLENDER_TEXTURE_LIMIT = _parse_texture_limit_env("BLENDER_TEXTURE_LIMIT", "OFF")
PREVIEW_FILENAME_RE = re.compile(r"^preview_[0-9a-f]{12}\.png$")

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
]

cors_origins_env = os.getenv("FRONTEND_ORIGINS", "")
ALLOWED_ORIGINS = (
    [origin.strip() for origin in cors_origins_env.split(",") if origin.strip()]
    if cors_origins_env
    else DEFAULT_CORS_ORIGINS
)

_render_lock = threading.Lock()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Facial Composite API",
    version="0.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"^https://[a-zA-Z0-9-]+\.onrender\.com$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


VALID_GENDERS = {"unspecified", "feminine", "androgynous", "masculine"}
VALID_FACE_SHAPES = {
    "unspecified", "oval", "round", "square", "rectangular", "triangular", "heart_inverted", "diamond"
}
VALID_FACE_LENGTHS = {"unspecified", "short", "average", "long"}
VALID_EYEBROW_THICKNESS = {"unspecified", "thin", "average", "thick"}
VALID_SKIN_TONES = {"light", "medium", "tan", "deep"}
VALID_HAIR_STYLES = {
    "unspecified", "short", "medium", "long", "curly", "wavy", "straight", "braided", "ponytail", "bun", "bald"
}
VALID_HAIR_LENGTHS = {"unspecified", "short", "medium", "long", "bald"}
VALID_HAIR_COLORS = {"unspecified", "black", "dark_brown", "brown", "blonde", "red", "grey"}


class PreviewRequest(BaseModel):
    nose_width: float = Field(default=0.0, ge=-1.0, le=1.0)
    jaw_width: float = Field(default=0.0, ge=-1.0, le=1.0)
    perceived_gender: str = Field(default="unspecified")
    face_shape: str = Field(default="unspecified")
    face_length: str = Field(default="unspecified")
    eyebrow_thickness: str = Field(default="unspecified")
    skin_tone: str = Field(default="medium")
    hair_style: str = Field(default="unspecified")
    hair_length: str = Field(default="unspecified")
    hair_color: str = Field(default="unspecified")


class ExtractRequest(BaseModel):
    description: str = Field(default="", max_length=5000)


class SaveCompositeRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=128)
    recall_text: str = Field(default="", max_length=5000)
    attributes: dict[str, Any] = Field(default_factory=dict)
    certainty: dict[str, Any] = Field(default_factory=dict)
    render_params: dict[str, Any] = Field(default_factory=dict)


@app.get("/health")
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "facial-composite-api",
        "blender_available": Path(BLENDER_PATH).is_file(),
        "blender_resolution": BLENDER_RESOLUTION,
        "blender_samples": BLENDER_SAMPLES,
        "blender_subsurf": BLENDER_SUBSURF,
        "blender_asset_subdiv": BLENDER_ASSET_SUBDIV,
        "blender_denoise": BLENDER_DENOISE,
        "blender_threads": BLENDER_THREADS,
        "blender_texture_limit": BLENDER_TEXTURE_LIMIT,
    }


@app.get("/api/schema")
def get_attribute_schema() -> dict[str, object]:
    return {
        "schema": ATTRIBUTE_SCHEMA,
        "render_supported_keys": [
            item["key"] for item in ATTRIBUTE_SCHEMA if item["supported_in_render"]
        ],
    }


@app.post("/api/extract")
def extract_features(payload: ExtractRequest) -> dict[str, object]:
    return extract_features_from_text(payload.description)


def _summarize_blender_error(stderr: str, stdout: str) -> str:
    combined = (stderr or "").strip() or (stdout or "").strip()
    if not combined:
        return "Blender exited without an error message."
    lines = [line.strip() for line in combined.splitlines() if line.strip()]
    tail = "\n".join(lines[-8:])
    return tail[:600]


@app.post("/api/preview")
def generate_preview(payload: PreviewRequest) -> dict[str, object]:
    if payload.perceived_gender not in VALID_GENDERS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported perceived_gender '{payload.perceived_gender}'.",
        )
    if payload.face_shape not in VALID_FACE_SHAPES:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported face_shape '{payload.face_shape}'.",
        )
    if payload.face_length not in VALID_FACE_LENGTHS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported face_length '{payload.face_length}'.",
        )
    if payload.eyebrow_thickness not in VALID_EYEBROW_THICKNESS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported eyebrow_thickness '{payload.eyebrow_thickness}'.",
        )
    if payload.skin_tone not in VALID_SKIN_TONES:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported skin_tone '{payload.skin_tone}'.",
        )
    if payload.hair_style not in VALID_HAIR_STYLES:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported hair_style '{payload.hair_style}'.",
        )
    if payload.hair_length not in VALID_HAIR_LENGTHS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported hair_length '{payload.hair_length}'.",
        )
    if payload.hair_color not in VALID_HAIR_COLORS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported hair_color '{payload.hair_color}'.",
        )

    if not Path(BLENDER_PATH).is_file():
        raise HTTPException(
            status_code=503,
            detail=f"Blender 4.2 executable was not found at {BLENDER_PATH}.",
        )

    if not RENDER_SCRIPT_PATH.is_file():
        raise HTTPException(
            status_code=500,
            detail=f"Render script was not found at {RENDER_SCRIPT_PATH}.",
        )

    acquired = _render_lock.acquire(blocking=False)
    if not acquired:
        raise HTTPException(
            status_code=409,
            detail="A preview render is already in progress. Please wait for it to finish.",
        )

    try:
        GENERATED_RENDERS_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"preview_{uuid.uuid4().hex[:12]}.png"
        output_path = GENERATED_RENDERS_DIR / filename

        cmd = [BLENDER_PATH, "--background"]
        if BLENDER_THREADS > 0:
            cmd.extend(["-t", str(BLENDER_THREADS)])
        cmd.extend([
            "--python",
            str(RENDER_SCRIPT_PATH),
            "--",
            "--nose-width",
            f"{payload.nose_width:.3f}",
            "--jaw-width",
            f"{payload.jaw_width:.3f}",
            "--gender",
            payload.perceived_gender,
            "--face-shape",
            payload.face_shape,
            "--face-length",
            payload.face_length,
            "--eyebrow-thickness",
            payload.eyebrow_thickness,
            "--skin-tone",
            payload.skin_tone,
            "--hair-style",
            payload.hair_style,
            "--hair-length",
            payload.hair_length,
            "--hair-color",
            payload.hair_color,
            "--resolution",
            str(BLENDER_RESOLUTION),
            "--samples",
            str(BLENDER_SAMPLES),
            "--subsurf",
            str(BLENDER_SUBSURF),
            "--asset-subdiv",
            str(BLENDER_ASSET_SUBDIV),
            "--texture-limit",
            BLENDER_TEXTURE_LIMIT,
            "--with-eyes",
            "--output",
            str(output_path),
        ])
        if not BLENDER_DENOISE:
            cmd.append("--no-denoise")

        print(f"[INFO] Running Blender preview: {' '.join(cmd)}")

        start = time.monotonic()
        try:
            result = subprocess.run(
                cmd,
                cwd=str(RENDER_SCRIPT_PATH.parent),
                capture_output=True,
                text=True,
                timeout=RENDER_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(
                status_code=504,
                detail=f"Blender render timed out after {RENDER_TIMEOUT_SECONDS} seconds.",
            ) from exc
        except OSError as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to launch Blender: {exc}",
            ) from exc

        elapsed = round(time.monotonic() - start, 1)

        if result.returncode != 0:
            error_detail = _summarize_blender_error(result.stderr, result.stdout)
            raise HTTPException(
                status_code=500,
                detail=f"Blender render failed (exit code {result.returncode}): {error_detail}",
            )

        if not output_path.is_file() or output_path.stat().st_size == 0:
            raise HTTPException(
                status_code=500,
                detail="Blender finished but did not produce a valid PNG file.",
            )

        return {
            "filename": filename,
            "image_url": f"/api/previews/{filename}",
            "nose_width": round(payload.nose_width, 3),
            "jaw_width": round(payload.jaw_width, 3),
            "perceived_gender": payload.perceived_gender,
            "face_shape": payload.face_shape,
            "face_length": payload.face_length,
            "eyebrow_thickness": payload.eyebrow_thickness,
            "skin_tone": payload.skin_tone,
            "hair_style": payload.hair_style,
            "hair_length": payload.hair_length,
            "hair_color": payload.hair_color,
            "render_seconds": elapsed,
        }
    finally:
        _render_lock.release()


@app.get("/api/previews/{filename}")
def get_preview_image(filename: str) -> FileResponse:
    if not PREVIEW_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid preview filename.")

    file_path = (GENERATED_RENDERS_DIR / filename).resolve()
    if file_path.parent != GENERATED_RENDERS_DIR.resolve() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Preview image not found.")

    return FileResponse(
        path=str(file_path),
        media_type="image/png",
        filename=filename,
        headers={"Cache-Control": "no-store"},
    )


COMPOSITE_ID_RE = re.compile(r"^[0-9a-f]{12}$")


@app.post("/api/composites")
def create_saved_composite(payload: SaveCompositeRequest) -> dict[str, Any]:
    if not PREVIEW_FILENAME_RE.match(payload.filename):
        raise HTTPException(status_code=400, detail="Invalid preview filename.")

    file_path = (GENERATED_RENDERS_DIR / payload.filename).resolve()
    if file_path.parent != GENERATED_RENDERS_DIR.resolve() or not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Preview image was not found on the server. Please regenerate the preview before saving.",
        )

    image_bytes = file_path.read_bytes()
    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="Preview image file is empty and cannot be saved.",
        )

    try:
        init_db()
        record = save_composite(
            recall_text=payload.recall_text,
            attributes=payload.attributes,
            certainty=payload.certainty,
            render_params=payload.render_params,
            filename=payload.filename,
            image_bytes=image_bytes,
        )
    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to save composite to database: {exc}",
        ) from exc

    return record


@app.get("/api/composites")
def get_saved_composites(response: Response) -> dict[str, Any]:
    try:
        init_db()
        items = list_composites()
    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to load saved composites from database: {exc}",
        ) from exc
    response.headers["Cache-Control"] = "no-store"
    return {"composites": items}


@app.get("/api/composites/{composite_id}/image")
def get_saved_composite_image(composite_id: str) -> Response:
    if not COMPOSITE_ID_RE.match(composite_id):
        raise HTTPException(status_code=400, detail="Invalid composite ID.")

    try:
        image_bytes = get_composite_image(composite_id)
    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to read composite image from database: {exc}",
        ) from exc

    if not image_bytes:
        raise HTTPException(status_code=404, detail="Saved composite image not found.")

    return Response(
        content=image_bytes,
        media_type="image/png",
        headers={"Cache-Control": "no-store"},
    )


@app.delete("/api/composites/{composite_id}")
def remove_saved_composite(composite_id: str) -> dict[str, Any]:
    if not COMPOSITE_ID_RE.match(composite_id):
        raise HTTPException(status_code=400, detail="Invalid composite ID.")

    try:
        deleted = delete_composite(composite_id)
    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to delete composite from database: {exc}",
        ) from exc

    if not deleted:
        raise HTTPException(status_code=404, detail="Saved composite not found.")

    return {"deleted": True, "id": composite_id}
