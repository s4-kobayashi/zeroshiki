"""Derive game-ready assets from the 10 source illustrations in image/.

Outputs (assets/):
  sprite_<key>.png    background-removed full body, height SPRITE_H
  portrait_<key>.png  background-removed head+shoulders, height PORTRAIT_H
  cutin_<key>.jpg     full special-attack art, long side CUTIN_LONG
  manifest.json       per-character metadata incl. cut-in focal points
  _contactsheet.png   QA sheet: sprites + portraits over a checkerboard

Background removal strategy, in order of preference:
  1. rembg with the `isnet-anime` model (best for this art style)
  2. rembg with `u2net`
  3. border flood-fill keying (works only on flat backgrounds)
  4. soft elliptical mask (never fails, lowest quality)

Run:  uv run --with "rembg[cpu]" --with pillow --with numpy python tools/prep_assets.py
"""
from __future__ import annotations

import io
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "image"
OUT = ROOT / "assets"

SPRITE_H = 260        # generated at ~2x the in-game draw height
PORTRAIT_H = 420
CUTIN_LONG = 1400
WORK_H = 900          # matting resolution

# key -> source files, crop boxes (fractional x0,y0,x1,y1 of the source image),
# and the focal point of the special-attack art (fraction of w,h).
CHARACTERS = {
    "pino": {
        "label": "\u30d4\u30ce",
        "base": "\u30d4\u30ce.png",
        "special": "\u30d4\u30ce\uff08\u5fc5\u6bba\u6280\uff09.png",
        "sprite_crop": (0.20, 0.08, 0.82, 0.72),
        "portrait_crop": (0.35, 0.10, 0.63, 0.33),
        "cutin_focus": (0.485, 0.30),
    },
    "kagura": {
        "label": "\u795e\u697d",
        "base": "\u795e\u697d.png",
        "special": "\u795e\u697d\uff08\u5fc5\u6bba\u6280\uff09.png",
        "sprite_crop": (0.17, 0.11, 0.99, 0.94),
        "portrait_crop": (0.44, 0.15, 0.72, 0.35),
        "cutin_focus": (0.50, 0.17),
    },
    "yamato": {
        "label": "\u5927\u548c",
        "base": "\u5927\u548c.png",
        "special": "\u5927\u548c\uff08\u5fc5\u6bba\u6280\uff09.png",
        "sprite_crop": (0.09, 0.06, 0.94, 0.96),
        "portrait_crop": (0.37, 0.09, 0.61, 0.29),
        "cutin_focus": (0.35, 0.25),
        # floating kanji sigils that read as UI, not as the mech
        "erase": [
            (0.17, 0.05, 0.35, 0.21),
            (0.09, 0.24, 0.27, 0.39),
            (0.57, 0.03, 0.76, 0.19),
            (0.59, 0.21, 0.78, 0.36),
        ],
    },
    "kakyoin": {
        "label": "\u82b1\u4eac\u9662",
        "base": "\u82b1\u4eac\u9662.png",
        "special": "\u82b1\u4eac\u9662\uff08\u5fc5\u6bba\u6280\uff09.png",
        "sprite_crop": (0.12, 0.01, 0.91, 0.99),
        "portrait_crop": (0.39, 0.06, 0.63, 0.26),
        "cutin_focus": (0.30, 0.18),
        # bottom-right SAKURAMIKO crest
        "erase": [(0.76, 0.83, 0.95, 0.99)],
    },
    "kongou": {
        "label": "\u91d1\u525b",
        "base": "\u91d1\u525b.png",
        "special": "\u91d1\u525b\uff08\u5fc5\u6bba\u6280\uff09.png",
        "sprite_crop": (0.05, 0.05, 0.90, 0.97),
        "portrait_crop": (0.37, 0.11, 0.61, 0.31),
        "cutin_focus": (0.53, 0.22),
        # vertical title lockup down the right edge + the quote block at lower left
        "erase": [(0.83, 0.00, 1.00, 0.72), (0.04, 0.58, 0.20, 0.82)],
    },
}


# --------------------------------------------------------------------------- matting
_session = None
_backend = None


def get_session():
    """Return (session, backend_name). Falls back through the strategy list."""
    global _session, _backend
    if _backend is not None:
        return _session, _backend
    try:
        from rembg import new_session
    except Exception as exc:  # noqa: BLE001
        print("  ! rembg unavailable (%s); using flood-fill" % exc.__class__.__name__, file=sys.stderr)
        _session, _backend = None, "floodfill"
        return _session, _backend
    for model in ("isnet-anime", "u2net"):
        try:
            _session = new_session(model)
            _backend = "rembg:" + model
            print("  matting backend = " + _backend)
            return _session, _backend
        except Exception as exc:  # noqa: BLE001
            print("  ! model %s failed (%s); trying next" % (model, exc), file=sys.stderr)
    _session, _backend = None, "floodfill"
    return _session, _backend


def matte_rembg(img):
    session, backend = get_session()
    if not backend.startswith("rembg"):
        return None
    from rembg import remove

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG")
    out = remove(buf.getvalue(), session=session)
    return Image.open(io.BytesIO(out)).convert("RGBA")


def matte_floodfill(img, tol=34):
    """Key out background regions that are connected to the image border."""
    rgb = img.convert("RGB")
    arr = np.asarray(rgb).astype(np.int16)
    h, w = arr.shape[:2]
    visited = np.zeros((h, w), dtype=bool)
    bg = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        q.append((0, x))
        q.append((h - 1, x))
    for y in range(h):
        q.append((y, 0))
        q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        if visited[y, x]:
            continue
        visited[y, x] = True
        bg[y, x] = True
        c = arr[y, x]
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if int(np.abs(arr[ny, nx] - c).max()) <= tol:
                    q.append((ny, nx))

    alpha = np.where(bg, 0, 255).astype(np.uint8)
    out = img.convert("RGBA")
    out.putalpha(Image.fromarray(alpha))
    return out


def matte_ellipse(img):
    """Last-resort soft vignette so the sprite never shows a hard rectangle."""
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse(
        (int(w * 0.02), int(h * 0.01), int(w * 0.98), int(h * 0.99)), fill=255
    )
    mask = mask.filter(ImageFilter.GaussianBlur(max(6, w // 26)))
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def cut_out(img):
    rgba = matte_rembg(img)
    if rgba is not None and np.asarray(rgba)[..., 3].max() > 8:
        return rgba, get_session()[1]
    try:
        rgba = matte_floodfill(img)
        a = np.asarray(rgba)[..., 3]
        covered = float((a > 8).mean())
        # A healthy key leaves 15-85% of the crop opaque. Outside that it failed.
        if 0.15 <= covered <= 0.85:
            return rgba, "floodfill"
    except Exception as exc:  # noqa: BLE001
        print("  ! floodfill failed: %s" % exc, file=sys.stderr)
    return matte_ellipse(img), "ellipse"


# --------------------------------------------------------------------------- helpers
def frac_crop(img, box):
    w, h = img.size
    x0, y0, x1, y1 = box
    return img.crop((int(w * x0), int(h * y0), int(w * x1), int(h * y1)))


def fit_height(img, height):
    w, h = img.size
    if h == height:
        return img
    return img.resize((max(1, round(w * height / h)), height), Image.LANCZOS)


def trim_alpha(img, thresh=10):
    a = np.asarray(img)[..., 3]
    ys, xs = np.where(a > thresh)
    if len(xs) == 0:
        return img
    return img.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def apply_erase(img, crop_box, erase_boxes):
    """Zero the alpha inside `erase_boxes` (fractions of the ORIGINAL image).

    The poster art embeds typography and crest logos that the matting model
    happily keeps, because they are foreground. Only a human knows they are UI.
    """
    if not erase_boxes:
        return img
    cx0, cy0, cx1, cy1 = crop_box
    cw, ch = cx1 - cx0, cy1 - cy0
    w, h = img.size
    a = np.asarray(img)[..., 3].copy()
    for ex0, ey0, ex1, ey1 in erase_boxes:
        rx0 = (ex0 - cx0) / cw
        rx1 = (ex1 - cx0) / cw
        ry0 = (ey0 - cy0) / ch
        ry1 = (ey1 - cy0) / ch
        px0, px1 = int(np.clip(rx0, 0, 1) * w), int(np.clip(rx1, 0, 1) * w)
        py0, py1 = int(np.clip(ry0, 0, 1) * h), int(np.clip(ry1, 0, 1) * h)
        if px1 > px0 and py1 > py0:
            a[py0:py1, px0:px1] = 0
    out = img.copy()
    out.putalpha(Image.fromarray(a))
    return out


def clean_alpha(img):
    """Soften the 1px matting edge and drop nearly-transparent fringe."""
    a = np.asarray(img)[..., 3].astype(np.float32)
    a[a < 24] = 0
    alpha = Image.fromarray(a.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
    out = img.copy()
    out.putalpha(alpha)
    return out


def checkerboard(size, cell=16):
    w, h = size
    img = Image.new("RGB", (w, h), (58, 58, 66))
    d = ImageDraw.Draw(img)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if (x // cell + y // cell) % 2 == 0:
                d.rectangle((x, y, x + cell - 1, y + cell - 1), fill=(86, 86, 96))
    return img


# --------------------------------------------------------------------------- main
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {}
    report = []

    for key, cfg in CHARACTERS.items():
        print("[%s] %s" % (key, cfg["label"]))
        base = Image.open(SRC / cfg["base"]).convert("RGB")

        sprite_src = fit_height(frac_crop(base, cfg["sprite_crop"]), WORK_H)
        sprite_rgba, how_s = cut_out(sprite_src)
        sprite_rgba = apply_erase(sprite_rgba, cfg["sprite_crop"], cfg.get("erase"))
        sprite = fit_height(trim_alpha(clean_alpha(sprite_rgba)), SPRITE_H)
        sprite.save(OUT / ("sprite_%s.png" % key))

        portrait_src = fit_height(frac_crop(base, cfg["portrait_crop"]), WORK_H)
        portrait_rgba, how_p = cut_out(portrait_src)
        portrait = fit_height(trim_alpha(clean_alpha(portrait_rgba)), PORTRAIT_H)
        portrait.save(OUT / ("portrait_%s.png" % key))

        special = Image.open(SRC / cfg["special"]).convert("RGB")
        sw, sh = special.size
        scale = CUTIN_LONG / max(sw, sh)
        cutin = special.resize((round(sw * scale), round(sh * scale)), Image.LANCZOS)
        cutin.save(OUT / ("cutin_%s.jpg" % key), quality=88, optimize=True, progressive=True)

        manifest[key] = {
            "label": cfg["label"],
            "sprite": "assets/sprite_%s.png" % key,
            "spriteSize": list(sprite.size),
            "portrait": "assets/portrait_%s.png" % key,
            "portraitSize": list(portrait.size),
            "cutin": "assets/cutin_%s.jpg" % key,
            "cutinSize": list(cutin.size),
            "cutinFocus": list(cfg["cutin_focus"]),
            "matting": {"sprite": how_s, "portrait": how_p},
        }
        report.append((key, how_s, how_p))
        print("  sprite=%s (%s)  portrait=%s (%s)  cutin=%s"
              % (sprite.size, how_s, portrait.size, how_p, cutin.size))

    (OUT / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # ---- QA contact sheet ----------------------------------------------------
    pad, col_w = 24, 470
    sheet_w = pad + len(CHARACTERS) * (col_w + pad)
    sheet_h = pad * 3 + SPRITE_H + PORTRAIT_H + 40
    sheet = checkerboard((sheet_w, sheet_h))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 20)
    except Exception:  # noqa: BLE001
        font = ImageFont.load_default()
    for i, (key, cfg) in enumerate(CHARACTERS.items()):
        cx = pad + i * (col_w + pad)
        sp = Image.open(OUT / ("sprite_%s.png" % key))
        po = Image.open(OUT / ("portrait_%s.png" % key))
        sheet.paste(sp, (cx + (col_w - sp.width) // 2, pad), sp)
        sheet.paste(po, (cx + (col_w - po.width) // 2, pad * 2 + SPRITE_H), po)
        draw.text((cx, sheet_h - 30), "%s / %s" % (cfg["label"], key), fill=(255, 255, 255), font=font)
    sheet.save(OUT / "_contactsheet.png")

    print("\nbackend report (key, sprite, portrait):")
    for row in report:
        print("  ", row)
    print("wrote %d files to %s" % (len(list(OUT.glob("*"))), OUT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
