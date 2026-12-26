"""
Turns the painted originals in art/source/ into the pictures the game loads from public/assets/.

    python scripts/process_assets.py

* skylines:  crop above the pavement, an invisible cut instead of a cross-fade where the picture repeats
* wimmel-*:  clean transparent edges, twice the size, painted signs, a second picture with lit windows for the night
* tex-*:     tiles that really repeat, plus a neutral version that takes on the colour of the wall it is used on
* src/wimmelData.js: size and ground line of every sprite (generated, do not edit)
"""
import json
import os
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "art", "source")
ASSETS = os.path.join(ROOT, "public", "assets")
LANCZOS = Image.Resampling.LANCZOS


def source(prefix):
    name = next(f for f in sorted(os.listdir(SOURCE)) if f.startswith(prefix))
    return Image.open(os.path.join(SOURCE, name)).convert("RGB")


def save(img, name, quality=84):
    path = os.path.join(ASSETS, name)
    img.save(path, "WEBP", quality=quality, method=6, alpha_quality=90)
    print(f"{name:32} {img.width}x{img.height} {os.path.getsize(path) // 1024} KB")


# ------------------------------------------------------------------ repeating pictures

def cheapest_cut(cost):
    """Column of the least visible cut from top to bottom, for every row (dynamic programming)."""
    h, w = cost.shape
    total = cost.copy()
    for y in range(1, h):
        up = np.pad(total[y - 1], 1, constant_values=1e18)
        total[y] += np.minimum(np.minimum(up[:-2], up[1:-1]), up[2:])
    cut = np.zeros(h, int)
    cut[-1] = int(total[-1].argmin())
    for y in range(h - 2, -1, -1):
        lo = max(0, cut[y + 1] - 1)
        cut[y] = lo + int(total[y, lo:cut[y + 1] + 2].argmin())
    return cut


def repeat_x(img, overlap, sky=0):
    """Lets both ends overlap and joins them along the line where they differ least; softly above row `sky`."""
    a = np.asarray(img, dtype=np.float32)
    w = a.shape[1] - overlap
    tail, head = a[:, w:], a[:, :overlap]
    cut = cheapest_cut(((tail - head) ** 2).sum(axis=2) + 1)
    x = np.arange(overlap)[None, :]
    down = np.clip((np.arange(a.shape[0]) - sky) / 30, 0, 1)
    middle = overlap / 2 + (cut - overlap / 2) * down
    feather = overlap * 0.95 * (1 - down) + 5 * down
    k = np.clip((x - middle[:, None]) / feather[:, None] + 0.5, 0, 1)[..., None]  # 0 = end of the picture, 1 = its beginning
    out = a[:, :w].copy()
    out[:, :overlap] = tail * (1 - k) + head * k
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


SEAM_LIMIT = 2.5


def seam_error(img, axis):
    """Step across the edge compared with the usual step between neighbours; about 1 = invisible."""
    a = np.asarray(img, dtype=np.float32)
    inner = np.abs(np.diff(a, axis=axis)).mean()
    edge = np.abs(a.take(0, axis=axis) - a.take(-1, axis=axis)).mean()
    return edge / inner


def skylines():
    day = source("muenster_kinderhaus_bg")
    save(repeat_x(day.crop((0, 0, 1344, 604)), 90, 255), "storybook-skyline-day.webp", 86)

    night = np.asarray(source("muenster_kinderhaus_twilight_bg_1"), dtype=np.float32).copy()
    # The moon must not travel past every few houses, the game draws its own: cover it with the sky next to it.
    y0, y1, x0, x1, shift = 20, 230, 385, 625, 235
    yy, xx = np.mgrid[y0:y1, x0:x1]
    r = np.hypot((yy - 122) / 98, (xx - 500) / 112)
    k = np.clip((1.0 - r) / 0.3, 0, 1)[..., None]
    night[y0:y1, x0:x1] = night[y0:y1, x0:x1] * (1 - k) + night[y0:y1, x0 + shift:x1 + shift] * k
    save(repeat_x(Image.fromarray(night.astype(np.uint8)).crop((0, 0, 1344, 640)), 120, 130), "storybook-skyline-night.webp", 86)

    save(repeat_x(source("wimmelbuch_sky_backdrop"), 130, 640), "storybook-sky3d.webp", 84)
    save(source("bus_depot_hall"), "storybook-depot.webp", 86)


# ------------------------------------------------------------------ tiles

def tile(prefix, name, period=None, size=512):
    """`period`: size of the pattern in the original, so that whole bricks meet at the edges."""
    img = source(prefix)
    w, h = period or img.size
    a = np.asarray(img, dtype=np.float32)
    # Move the tile to the place where its edges fit together best.
    best = None
    for y in range(0, img.height - h + 1, 2):
        for x in range(0, img.width - w + 1, 2):
            t = a[y:y + h, x:x + w]
            nx, ny = a[y:y + h, (x + w) % img.width], a[(y + h) % img.height, x:x + w]
            e = np.abs(nx - t[:, 0]).mean() + np.abs(ny - t[0]).mean()
            if best is None or e < best[0]:
                best = (e, x, y)
    _, x, y = best
    t = Image.fromarray(a[y:y + h, x:x + w].astype(np.uint8)).resize((size, size), LANCZOS)
    # Even out large bright and dark areas: they are what gives a repeating tile away.
    b = np.asarray(t, dtype=np.float32)
    pad = np.tile(b, (3, 3, 1)).astype(np.uint8)
    low = np.asarray(Image.fromarray(pad).filter(ImageFilter.GaussianBlur(size / 7)), dtype=np.float32)[size:2 * size, size:2 * size]
    b = np.clip(b * (0.35 + 0.65 * b.mean(axis=(0, 1)) / low), 0, 255)
    colour = Image.fromarray(b.astype(np.uint8))
    save(colour, f"tex-{name}.webp", 82)
    # Neutral: brightness and a hint of the colour differences, so the wall's own colour decides.
    mean = b.mean(axis=(0, 1))
    n = b / mean
    grey = n.mean(axis=2, keepdims=True)
    n = np.clip((grey * 0.65 + n * 0.35) ** 0.8 * 0.82, 0, 1) * 255
    save(Image.fromarray(n.astype(np.uint8)), f"tex-{name}-n.webp", 82)
    edges = [seam_error(colour, axis) for axis in (1, 0)]
    print(f"    edges x {edges[0]:.2f}  y {edges[1]:.2f}")
    if max(edges) > SEAM_LIMIT:
        raise SystemExit(f"tex-{name}: the tile would show its edges ({max(edges):.2f} > {SEAM_LIMIT})")


# ------------------------------------------------------------------ sprites

def flood(candidate):
    """Everything white that is connected with the border of the picture."""
    h, w = candidate.shape
    seen = np.zeros_like(candidate)
    q = deque()
    for y, x in [(y, x) for x in range(w) for y in (0, h - 1)] + [(y, x) for y in range(h) for x in (0, w - 1)]:
        if candidate[y, x] and not seen[y, x]:
            seen[y, x] = True
            q.append((y, x))
    while q:
        y, x = q.popleft()
        for b, a in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= b < h and 0 <= a < w and candidate[b, a] and not seen[b, a]:
                seen[b, a] = True
                q.append((b, a))
    return seen


def holes(candidate, outside, min_area):
    """White areas inside, e.g. the sky seen through the swing."""
    out = np.zeros_like(candidate)
    left = candidate & ~outside
    h, w = left.shape
    for y, x in zip(*np.nonzero(left)):
        if not left[y, x]:
            continue
        part, q = [], deque([(y, x)])
        left[y, x] = False
        while q:
            p = q.popleft()
            part.append(p)
            for b, a in ((p[0] - 1, p[1]), (p[0] + 1, p[1]), (p[0], p[1] - 1), (p[0], p[1] + 1)):
                if 0 <= b < h and 0 <= a < w and left[b, a]:
                    left[b, a] = False
                    q.append((b, a))
        if len(part) >= min_area:
            out[tuple(np.array(part).T)] = True
    return out


def blur(a, r):
    return np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), dtype=np.float32)


def lit_windows(rgb, alpha, boxes):
    """Warm light behind the panes inside `boxes`: everything that is neither frame nor brick."""
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    pane = ((r - b < 38) & (rgb.mean(axis=2) > 62) & (rgb.min(axis=2) < 214)) | ((r > 205) & (g > 150) & (r - b > 50))
    inside = np.zeros(alpha.shape, bool)
    yy, xx = np.mgrid[0:alpha.shape[0], 0:alpha.shape[1]]
    for x0, y0, x1, y1, *arch in boxes:
        ok = (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
        if arch:  # round top of this height
            ok &= (yy >= y0 + arch[0]) | (((xx - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2 + ((yy - y0 - arch[0]) / arch[0]) ** 2 <= 1)
        inside |= ok
    m = Image.fromarray((pane & inside & (alpha > 200)).astype(np.uint8) * 255).filter(ImageFilter.MedianFilter(3))
    soft = np.asarray(m.filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255
    light = np.clip(rgb.astype(np.float32).mean(axis=2) / 195, 0.62, 1.08)[..., None]
    colour = np.clip(np.array([255, 212, 122]) * light, 0, 255)
    return Image.fromarray(np.dstack([colour, soft * 240]).astype(np.uint8), "RGBA")


def sign(img, box, text, colour="#4a3524", back=None):
    """Writes on one of the empty boards."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    if back:
        d.rounded_rectangle(box, 5, fill=back, outline="#33475c", width=2)
    for size in range(60, 8, -1):
        try:
            font = ImageFont.truetype("georgiab.ttf", size)
        except OSError:
            return
        l, t, r, b = d.textbbox((0, 0), text, font=font)
        if r - l <= (x1 - x0) * 0.9 and b - t <= (y1 - y0) * 0.72:
            d.text(((x0 + x1 - r - l) / 2, (y0 + y1 - b - t) / 2), text, font=font, fill=colour)
            return


# Positions in the 1024 px sheets: ground = where the walls meet the ground, signs = empty boards, panes = windows
SHEETS = {
    "munster_buildings_spritesheet_1": {
        "church": dict(at=(0, 0), ground=457, panes=[(126, 362, 142, 418), (292, 358, 312, 420), (331, 358, 350, 420), (364, 358, 380, 416), (156, 196, 212, 252)]),
        "bakery": dict(at=(1, 0), ground=441, signs=[((714, 279, 794, 303), "Bäckerei", {})],
                       panes=[(711, 150, 731, 186), (670, 216, 703, 262), (742, 213, 775, 264), (644, 344, 747, 413), (761, 349, 798, 406), (850, 328, 878, 397), (888, 324, 912, 389)]),
        "school": dict(at=(0, 1), ground=897, panes=[(x0, y0, x1, y1) for x0, x1 in [(86, 104), (111, 130), (162, 191), (205, 233), (275, 300), (304, 330), (352, 379), (385, 407)] for y0, y1 in [(736, 792), (810, 864)]]
                       + [(182, 678, 210, 704), (367, 694, 391, 714), (279, 813, 327, 884)]),
        "hbf": dict(at=(1, 1), ground=886, panes=[(722, 684, 896, 776, 74), (722, 776, 778, 884), (778, 806, 896, 884), (578, 816, 608, 872), (633, 816, 667, 872), (919, 818, 934, 854), (946, 818, 963, 854)], signs=[((780, 779, 886, 803), "Hauptbahnhof", dict(colour="#ffffff", back="#1b5fa8"))]),
    },
    "munster_buildings_spritesheet_2x2": {
        "idenbrock": dict(at=(0, 0), ground=384, panes=[(95, 208, 126, 250), (150, 208, 182, 250), (348, 208, 379, 250), (402, 208, 436, 250), (126, 157, 150, 186), (379, 157, 403, 186), (92, 300, 152, 345), (162, 300, 188, 355),
                                                             (205, 292, 326, 324), (338, 292, 374, 368), (374, 290, 407, 360), (412, 292, 449, 368)], signs=[((212, 245, 312, 262), "Idenbrockplatz", {}), ((332, 268, 454, 285), "Bücher", {})]),
        "park": dict(at=(1, 0), ground=392, holes=60),
        "house-brick": dict(at=(0, 1), ground=934, panes=[(243, 646, 269, 689), (191, 718, 230, 768), (281, 718, 324, 768), (139, 813, 206, 872), (311, 813, 375, 872), (236, 812, 276, 836)]),
        "house-plaster": dict(at=(1, 1), ground=916, panes=[(662, 654, 686, 690), (656, 724, 694, 780), (775, 730, 808, 780), (852, 728, 888, 780), (652, 823, 692, 866), (852, 823, 888, 868), (776, 819, 805, 832)]),
    },
}


def sprites():
    data = {}
    for prefix, parts in SHEETS.items():
        sheet = source(prefix)
        half = sheet.width // 2
        for name, o in parts.items():
            ox, oy = o["at"][0] * half, o["at"][1] * half
            part = sheet.crop((ox, oy, ox + half, oy + half)).resize((half * 2, half * 2), LANCZOS)
            part = part.filter(ImageFilter.UnsharpMask(1.6, 70, 2))
            for box, text, opts in o.get("signs", []):
                sign(part, [(v - (ox if i % 2 == 0 else oy)) * 2 for i, v in enumerate(box)], text, **opts)
            rgb = np.asarray(part).copy()
            white = (rgb.min(axis=2) >= 236) & (rgb.max(axis=2).astype(int) - rgb.min(axis=2) <= 16)
            outside = flood(white)
            if o.get("holes"):
                outside |= holes(white, outside, o["holes"])
            solid = Image.fromarray((~outside * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))
            inner = np.asarray(solid, dtype=np.float32)[..., None] / 255
            alpha = np.asarray(solid.filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32)
            # The rim takes its colour from inside the drawing, otherwise a white line would surround everything.
            near = blur(rgb * inner, 3) / np.maximum(blur(np.repeat(inner, 3, 2) * 255, 3) / 255, 0.02)
            rgb = np.clip(rgb * inner + near * (1 - inner), 0, 255).astype(np.uint8)
            img = Image.fromarray(np.dstack([rgb, alpha.astype(np.uint8)]), "RGBA")
            box = Image.fromarray(((alpha > 24) * 255).astype(np.uint8)).getbbox()
            panes = [[(v - (ox if i % 2 == 0 else oy)) * 2 if i < 4 else v * 2 for i, v in enumerate(b)] for b in o.get("panes", [])]
            lit = lit_windows(rgb, alpha, panes) if panes else None
            img = img.crop(box)
            save(img, f"wimmel-{name}.webp", 84)
            if lit:
                save(lit.crop(box), f"wimmel-{name}-lit.webp", 70)
            data[name] = {"w": img.width, "h": img.height, "ground": round(((o["ground"] - oy) * 2 - box[1]) / img.height, 4), "lit": lit is not None}
    with open(os.path.join(ROOT, "src", "wimmelData.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("/** Generated by scripts/process_assets.py. `ground` = where the walls meet the ground, as a part of the height. */\n")
        f.write("export const WIMMEL = " + json.dumps(data, indent=2) + ";\n")


if __name__ == "__main__":
    os.makedirs(ASSETS, exist_ok=True)
    skylines()
    tile("muensterlander_brick", "brick")
    tile("german_terracotta", "roof")
    tile("grass_meadow", "grass", (512, 512))
    sprites()
