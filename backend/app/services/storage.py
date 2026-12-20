"""Validated photo upload handling, safe cleanup, and crisp SVG initials avatar generator."""

from __future__ import annotations

import hashlib
import html
import logging
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config import get_settings

logger = logging.getLogger("voltguard.storage")

MAX_PHOTO_SIZE_BYTES = 2 * 1024 * 1024  # 2 MB

ALLOWED_MIME_TO_EXT: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

AVATAR_PALETTE = [
    ("#0EA5E9", "#082F49"),  # Cyan slate
    ("#10B981", "#022C22"),  # Emerald slate
    ("#F59E0B", "#451A03"),  # Amber slate
    ("#38BDF8", "#0C4A6E"),  # Sky slate
    ("#14B8A6", "#042F2E"),  # Teal slate
]


def _detect_image_type_from_magic(data: bytes) -> str | None:
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


async def save_validated_engineer_photo(upload: UploadFile, uploads_dir: Path | None = None) -> str:
    """Validate MIME, magic bytes, and size (<= 2 MB) then save with sanitized UUID filename."""
    content_type = (upload.content_type or "").lower().strip()
    if content_type not in ALLOWED_MIME_TO_EXT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image type. Allowed types: image/jpeg, image/png, image/webp.",
        )

    raw = await upload.read(MAX_PHOTO_SIZE_BYTES + 1)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(raw) > MAX_PHOTO_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image exceeds maximum allowed size of 2 MB.",
        )

    detected = _detect_image_type_from_magic(raw)
    if detected is None or detected != content_type:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match declared image format (invalid magic bytes).",
        )

    ext = ALLOWED_MIME_TO_EXT[detected]
    filename = f"eng_{uuid.uuid4().hex}{ext}"
    target_dir = uploads_dir or get_settings().uploads_path
    target_dir.mkdir(parents=True, exist_ok=True)
    target_path = target_dir / filename
    target_path.write_bytes(raw)

    return f"/uploads/{filename}"


def delete_upload_file(photo_url: str | None, uploads_dir: Path | None = None) -> bool:
    """Safely remove an orphaned file under uploads/, preventing path traversal."""
    if not photo_url or not photo_url.startswith("/uploads/"):
        return False

    rel_name = photo_url[len("/uploads/"):]
    if not rel_name or "/" in rel_name or "\\" in rel_name or ".." in rel_name:
        return False

    base_dir = (uploads_dir or get_settings().uploads_path).resolve()
    candidate = (base_dir / rel_name).resolve()
    if candidate.parent != base_dir:
        return False

    try:
        if candidate.is_file():
            candidate.unlink()
            return True
    except OSError as exc:
        logger.warning("Failed to delete orphaned upload %s: %s", candidate.name, exc)
    return False


def extract_initials(full_name: str) -> str:
    """Extract 1–2 initials safely for both English and Arabic names."""
    cleaned = [part.strip(".-_ ") for part in full_name.strip().split() if part.strip(".-_ ")]
    titles = {"eng", "dr", "mr", "ms", "mrs", "prof", "م", "د"}
    filtered = [p for p in cleaned if p.lower() not in titles]
    parts = filtered or cleaned
    if not parts:
        return "VG"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def generate_initials_avatar_svg(full_name: str) -> str:
    """Create a precision industrial SVG avatar with initials (UTF-8 safe)."""
    initials = html.escape(extract_initials(full_name))
    digest = int(hashlib.sha256(full_name.encode("utf-8")).hexdigest(), 16)
    stroke_color, bg_color = AVATAR_PALETTE[digest % len(AVATAR_PALETTE)]

    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">\n'
        f'  <rect width="160" height="160" rx="28" fill="{bg_color}"/>\n'
        f'  <rect x="6" y="6" width="148" height="148" rx="22" fill="none" stroke="{stroke_color}" stroke-width="3" stroke-opacity="0.75"/>\n'
        '  <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" '
        'font-family="Segoe UI, Inter, Arial, sans-serif" font-size="54" font-weight="700" '
        f'fill="#F8FAFC" letter-spacing="2">{initials}</text>\n'
        "</svg>\n"
    )


def save_fallback_avatar(full_name: str, slug: str | None = None, uploads_dir: Path | None = None) -> str:
    """Persist an SVG fallback avatar in uploads/ and return its URL path."""
    target_dir = uploads_dir or get_settings().uploads_path
    target_dir.mkdir(parents=True, exist_ok=True)
    safe_slug = slug or uuid.uuid4().hex[:12]
    filename = f"avatar_{safe_slug}.svg"
    (target_dir / filename).write_text(generate_initials_avatar_svg(full_name), encoding="utf-8")
    return f"/uploads/{filename}"
