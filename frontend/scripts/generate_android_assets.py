"""Generate VARGuard Android Adaptive Launcher Icons & Splash Screens from repo logo assets."""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FRONTEND_DIR = Path(__file__).resolve().parent.parent
ICON_SRC = FRONTEND_DIR / "public" / "icon-512.png"
LOGO_SRC = FRONTEND_DIR / "Logo.jpeg"
ANDROID_RES = FRONTEND_DIR / "android" / "app" / "src" / "main" / "res"

BG_HEX = (11, 17, 32)  # #0B1120 dark navy
BG_RGBA = (*BG_HEX, 255)


def extract_monogram_rgba(src_path: Path) -> Image.Image:
    """Extract the VARGuard VR + bolt + orbital arc monogram with smooth alpha edges."""
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    px = img.load()
    assert px is not None

    # Sample background reference from corners
    corners = [px[2, 2], px[w - 3, 2], px[2, h - 3], px[w - 3, h - 3]]
    bg_r = sum(c[0] for c in corners) / 4.0
    bg_g = sum(c[1] for c in corners) / 4.0
    bg_b = sum(c[2] for c in corners) / 4.0

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    assert opx is not None

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Euclidean distance from dark navy background in RGB space
            dr = r - bg_r
            dg = g - bg_g
            db = b - bg_b
            dist = math.sqrt(dr * dr + dg * dg + db * db)

            # Smooth alpha ramp: remove dark navy backdrop & faint radial haze cleanly
            if dist <= 62.0:
                alpha = 0
            elif dist >= 102.0:
                alpha = 255
            else:
                t = (dist - 62.0) / (102.0 - 62.0)
                alpha = int(round(255 * (t * t * (3 - 2 * t))))  # smoothstep

            if alpha > 0:
                # Un-premultiply slight dark navy tint along soft edge pixels
                opx[x, y] = (r, g, b, alpha)

    # Crop tightly around non-transparent monogram bounds with tiny safety margin
    bbox = out.getbbox()
    if bbox:
        pad = 6
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(w, bbox[2] + pad)
        y1 = min(h, bbox[3] + pad)
        out = out.crop((x0, y0, x1, y1))

    return out


def extract_dark_mode_wordmark(logo_path: Path) -> Image.Image | None:
    """Extract the official VARGuard wordmark + tagline from Logo.jpeg adapted for #0B1120 navy."""
    if not logo_path.is_file():
        return None
    img = Image.open(logo_path).convert("RGBA")
    w, h = img.size
    # In Logo.jpeg, the wordmark + tagline sit cleanly below 73% height (below lightning tip)
    crop = img.crop((0, int(h * 0.73), w, int(h * 0.96)))
    cw, ch = crop.size
    px = crop.load()
    assert px is not None

    out = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    opx = out.load()
    assert opx is not None

    # Sample off-white background from top-left of crop
    bg_r, bg_g, bg_b, _ = px[4, 4]

    for y in range(ch):
        for x in range(cw):
            r, g, b, _ = px[x, y]
            # Distance from light background (~248, 248, 248)
            dr = bg_r - r
            dg = bg_g - g
            db = bg_b - b
            dist = math.sqrt(dr * dr + dg * dg + db * db)

            if dist <= 18.0:
                alpha = 0
            elif dist >= 65.0:
                alpha = 255
            else:
                t = (dist - 18.0) / (65.0 - 18.0)
                alpha = int(round(255 * t))

            if alpha > 0:
                # Distinguish blue/cyan pixels ("Guard" & tagline) from dark navy ("VAR")
                blue_dominance = b - r
                if blue_dominance > 45:
                    # Preserve vibrant electric blue / cyan
                    opx[x, y] = (r, g, b, alpha)
                else:
                    # Convert dark navy "VAR" letters to crisp platinum white (#F1F5F9)
                    opx[x, y] = (241, 245, 249, alpha)

    bbox = out.getbbox()
    if bbox:
        pad = 4
        out = out.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(cw, bbox[2] + pad), min(ch, bbox[3] + pad)))
    return out


def make_navy_backdrop(width: int, height: int) -> Image.Image:
    """Create #0B1120 dark navy canvas with a subtle industrial electric-blue radial center glow."""
    canvas = Image.new("RGBA", (width, height), BG_RGBA)
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    min_dim = min(width, height)
    cx, cy = width // 2, height // 2
    radius = int(min_dim * 0.42)
    draw.ellipse(
        (cx - radius, cy - radius, cx + radius, cy + radius),
        fill=(0, 94, 255, 34),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(12, int(min_dim * 0.14))))
    canvas.alpha_composite(glow)
    return canvas


def place_centered(canvas: Image.Image, overlay: Image.Image, max_w: int, max_h: int, y_offset: int = 0) -> None:
    ow, oh = overlay.size
    scale = min(max_w / ow, max_h / oh)
    nw = max(1, int(round(ow * scale)))
    nh = max(1, int(round(oh * scale)))
    resized = overlay.resize((nw, nh), Image.Resampling.LANCZOS)
    x = (canvas.width - nw) // 2
    y = (canvas.height - nh) // 2 + y_offset
    canvas.alpha_composite(resized, (x, y))


def generate_icons(monogram: Image.Image) -> None:
    densities = {
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }

    for density, (legacy_size, fg_size) in densities.items():
        mipmap_dir = ANDROID_RES / f"mipmap-{density}"
        mipmap_dir.mkdir(parents=True, exist_ok=True)

        # 1. Adaptive Foreground (transparent 108dp canvas, monogram inside 62% safe zone)
        fg = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
        safe = int(round(fg_size * 0.60))
        place_centered(fg, monogram, safe, safe)
        fg.save(mipmap_dir / "ic_launcher_foreground.png", "PNG", optimize=True)

        # 2. Legacy Square/Rounded Launcher Icon on #0B1120
        sq = make_navy_backdrop(legacy_size, legacy_size)
        icon_inner = int(round(legacy_size * 0.74))
        place_centered(sq, monogram, icon_inner, icon_inner)
        # Apply clean rounded-square alpha mask (20% corner radius)
        mask = Image.new("L", (legacy_size, legacy_size), 0)
        mdraw = ImageDraw.Draw(mask)
        rad = max(6, int(round(legacy_size * 0.20)))
        mdraw.rounded_rectangle((0, 0, legacy_size - 1, legacy_size - 1), radius=rad, fill=255)
        sq.putalpha(mask)
        sq.save(mipmap_dir / "ic_launcher.png", "PNG", optimize=True)

        # 3. Legacy Round Launcher Icon on #0B1120
        rnd = make_navy_backdrop(legacy_size, legacy_size)
        place_centered(rnd, monogram, int(round(legacy_size * 0.68)), int(round(legacy_size * 0.68)))
        cmask = Image.new("L", (legacy_size, legacy_size), 0)
        cdraw = ImageDraw.Draw(cmask)
        cdraw.ellipse((0, 0, legacy_size - 1, legacy_size - 1), fill=255)
        rnd.putalpha(cmask)
        rnd.save(mipmap_dir / "ic_launcher_round.png", "PNG", optimize=True)


def make_splash(monogram: Image.Image, wordmark: Image.Image | None, width: int, height: int) -> Image.Image:
    canvas = make_navy_backdrop(width, height)
    min_dim = min(width, height)

    if wordmark is not None:
        # Place crisp VR monogram above official dark-adapted VARGuard wordmark + tagline
        mono_box = int(round(min_dim * 0.42))
        wm_w = int(round(min_dim * 0.66))
        wm_h = int(round(min_dim * 0.22))
        place_centered(canvas, monogram, mono_box, mono_box, y_offset=-int(round(min_dim * 0.10)))
        place_centered(canvas, wordmark, wm_w, wm_h, y_offset=int(round(min_dim * 0.19)))
    else:
        mono_box = int(round(min_dim * 0.46))
        place_centered(canvas, monogram, mono_box, mono_box)

    return canvas.convert("RGB")


def generate_splashes(monogram: Image.Image, wordmark: Image.Image | None) -> None:
    targets: dict[str, tuple[int, int]] = {
        "drawable/splash.png": (1080, 1920),
        "drawable-port-mdpi/splash.png": (320, 480),
        "drawable-port-hdpi/splash.png": (480, 800),
        "drawable-port-xhdpi/splash.png": (720, 1280),
        "drawable-port-xxhdpi/splash.png": (960, 1600),
        "drawable-port-xxxhdpi/splash.png": (1280, 1920),
        "drawable-land-mdpi/splash.png": (480, 320),
        "drawable-land-hdpi/splash.png": (800, 480),
        "drawable-land-xhdpi/splash.png": (1280, 720),
        "drawable-land-xxhdpi/splash.png": (1600, 960),
        "drawable-land-xxxhdpi/splash.png": (1920, 1280),
    }

    for rel_path, (w, h) in targets.items():
        out_path = ANDROID_RES / rel_path
        out_path.parent.mkdir(parents=True, exist_ok=True)
        splash = make_splash(monogram, wordmark, w, h)
        splash.save(out_path, "PNG", optimize=True)


def main() -> None:
    if not ICON_SRC.is_file():
        raise FileNotFoundError(f"Missing VARGuard icon asset: {ICON_SRC}")

    print(f"Source monogram: {ICON_SRC}")
    print(f"Source full logo: {LOGO_SRC}")
    monogram = extract_monogram_rgba(ICON_SRC)
    wordmark = extract_dark_mode_wordmark(LOGO_SRC)
    print(f"Extracted monogram: {monogram.size}, wordmark: {wordmark.size if wordmark else None}")

    generate_icons(monogram)
    generate_splashes(monogram, wordmark)
    print("Generated all Android mipmap icons and drawable splash screens successfully.")


if __name__ == "__main__":
    main()
