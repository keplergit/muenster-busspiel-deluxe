"""
Lets it snow on the paintings of the picture book: public/assets/storybook-* and wimmel-* become snow-*.

    python scripts/winter_assets.py        (after process_assets.py)

* BLANKETS lie on roofs: a wobbly shape with blue shadows, a thicker lower edge and a pen line like the rest of the painting
* CAPS lie on ridges, walls, chimneys, sills and hedges: (points, thickness)
* everything that is green turns into frosted leaves and snowy lawn
The outlines stay where they were, so the pictures with the lit windows (wimmel-*-lit) fit as they are.
"""
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "public", "assets")
DAY = dict(light=(251, 253, 255), shade=(186, 206, 232), ink=(86, 78, 92), leaf=(104, 128, 146), lum=(0.28, 0.70), lamplit=False)
NIGHT = dict(light=(196, 208, 236), shade=(108, 126, 172), ink=(38, 38, 62), leaf=(48, 64, 98), lum=(0.12, 0.50), lamplit=True)


MARGIN = 16


def soft(a, r):
    """Gaussian blur that runs on across the edges, so that endless pictures stay endless."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * r) ** 2 * (fx * fx + fy * fy))).real


def noise(shape, r, seed):
    n = soft(np.random.default_rng(seed).standard_normal(shape), r)
    return n / n.std()


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def drawn(size, polygons, value=255, base=None):
    k = 3
    m = Image.new("L", (size[0] * k, size[1] * k), 0) if base is None else base
    d = ImageDraw.Draw(m)
    for p in polygons:
        d.polygon([(x * k, y * k) for x, y in p], fill=value)
    return m


def area(size, polygons, holes=()):
    m = drawn(size, holes, 0, drawn(size, polygons))
    return np.asarray(m.resize(size, Image.Resampling.BOX), dtype=np.float32) / 255


def cap(points, thick, seed):
    """Fluffy strip along a line: thin at the ends, bumpy on top, hanging over a little below."""
    rnd = np.random.default_rng(seed)
    p = np.array(points, float)
    seg = np.hypot(*np.diff(p, axis=0).T)
    at = np.concatenate([[0], np.cumsum(seg)])
    n = max(6, int(at[-1] / max(2.5, thick * 0.35)))
    s = np.linspace(0, at[-1], n)
    x, y = np.interp(s, at, p[:, 0]), np.interp(s, at, p[:, 1])
    ends = np.clip(np.minimum(s, at[-1] - s) / (thick * 0.55) + 0.12, 0, 1) ** 0.5
    wave = lambda size: np.interp(np.arange(n), np.arange(0, n + 4, 4), rnd.random(len(np.arange(0, n + 4, 4)))) * size
    top = y - thick * ends * (0.62 + wave(0.3))
    low = y + thick * ends * (0.12 + wave(0.42))
    return [*zip(x, top), *zip(x[::-1], low[::-1])]


class Winter:
    def __init__(self, name, mood):
        self.img = Image.open(os.path.join(ASSETS, name + ".webp"))
        self.size = self.img.size
        a = np.asarray(self.img.convert("RGBA"), dtype=np.float32)
        self.rgb, self.alpha = a[..., :3].copy(), a[..., 3].copy()
        self.was = self.rgb.copy()
        self.mood = {k: np.array(v, np.float32) if isinstance(v, tuple) and len(v) == 3 else v for k, v in mood.items()}
        self.big, self.fine = noise(self.alpha.shape, 16, 3), noise(self.alpha.shape, 2.2, 5)
        self.wob = [noise(self.alpha.shape, 7, i) * 1.5 for i in (11, 12)]

    def green(self, keep=(), only=None):
        """Leaves and lawn: bright ones carry snow, dark ones turn into the cold shadow behind it."""
        r, g, b = (self.was[..., i] for i in range(3))
        m = (g > b * 1.13) & (g >= r * 0.965) & (self.was.max(2) - self.was.min(2) > 14)
        if self.mood["lamplit"]:  # leaves in the evening light are more yellow than green
            m |= (g > b * 1.25) & (g >= r * 0.88) & (self.was.mean(2) < 140)
        m = m.astype(np.float32)
        for x0, y0, x1, y1 in keep:
            m[y0:y1, x0:x1] = 0
        if only:
            allowed = np.zeros_like(m)
            for x0, y0, x1, y1 in only:
                allowed[y0:y1, x0:x1] = 1
            m *= allowed
        m = np.clip(soft(m, 0.8) * 1.5, 0, 1)[..., None]
        lum = self.was.mean(2) / 255
        t = step(lum + 0.05 * self.big + 0.02 * self.fine, *self.mood["lum"])[..., None]
        colour = self.mood["leaf"] * (1 - t) + self.mood["light"] * t
        self.rgb = self.rgb * (1 - m) + (colour * 0.93 + self.was * 0.07) * m

    def blanket(self, polygon, holes=(), cover=1.0, ink=0.8, grow=True):
        """`cover` < 1: steep or trodden places, the painting shows through in spots."""
        w, h = self.size
        xs, ys = zip(*polygon)
        x0, y0 = max(0, int(min(xs)) - MARGIN), max(0, int(min(ys)) - MARGIN)
        x1, y1 = min(w, int(max(xs)) + MARGIN), min(h, int(max(ys)) + MARGIN)
        cut = (slice(y0, y1), slice(x0, x1))
        moved = lambda points: [(x - x0, y - y0) for x, y in points]
        m = area((x1 - x0, y1 - y0), [moved(polygon)], [moved(q) for q in holes])
        yy, xx = np.mgrid[0:y1 - y0, 0:x1 - x0]
        m = m[np.clip(np.rint(yy + self.wob[0][cut]).astype(int), 0, y1 - y0 - 1), np.clip(np.rint(xx + self.wob[1][cut]).astype(int), 0, x1 - x0 - 1)]
        if cover < 1:
            m = np.clip(soft(m, 0.8), 0, 1) * step(self.big[cut] * 0.6 + self.fine[cut] * 0.5 + (cover - 0.5) * 3.2, -0.35, 0.35)
        self._lay(m, ink, 0.17, grow and cover == 1, cut)

    def caps(self, *lines):
        self._lay(area(self.size, [cap(points, thick, i + 7) for i, (points, thick) in enumerate(lines)]), 0.85, 0.0, True)

    def _lay(self, m, ink, detail, grow, cut=(slice(None), slice(None))):
        light, shade = self.mood["light"], self.mood["shade"]
        inner = (slice(MARGIN, -MARGIN), slice(MARGIN, -MARGIN))
        near = lambda a: np.pad(a, MARGIN, mode="edge")
        wide = near(m)
        m = np.clip(soft(wide, 0.8), 0, 1)[inner]
        # Blue shadow along the lower and right rim, some of the old brush strokes, large soft clouds
        rim = np.clip(m - np.roll(np.clip(soft(wide, 2.2), 0, 1), (-5, -3), (0, 1))[inner], 0, 1)
        lum = self.was[cut].mean(2)
        strokes = np.clip((soft(near(lum), 5)[inner] - lum) / 60, -0.6, 1) * detail * 2 if detail else 0
        t = np.clip(rim * 0.95 + strokes + 0.10 + 0.085 * self.big[cut], 0, 1)[..., None]
        k = m[..., None]
        self.rgb[cut] = self.rgb[cut] * (1 - k) + (light * (1 - t) + shade * t) * k
        line = np.zeros_like(m)
        if ink:
            e = np.clip(soft(wide, 1.3), 0, 1)[inner]
            line = np.clip(e * (1 - e) * 4 - 0.35, 0, 1) * ink * np.clip(0.8 + 0.25 * self.fine[cut], 0.3, 1)
            self.rgb[cut] = self.rgb[cut] * (1 - line[..., None]) + self.mood["ink"] * line[..., None]
        if grow:
            self.alpha[cut] = np.maximum(self.alpha[cut], np.maximum(m, line) * 255)

    def ground(self, line, cover=1.0):
        """Everything below the line that is not a green or saturated thing gets trodden snow."""
        w, h = self.size
        m = area(self.size, [[*line, (w, h + 2), (0, h + 2)]])
        grey = 1 - step(self.was.max(2) - self.was.min(2), 46, 90)
        self._lay(np.clip(soft(m * grey, 1.2), 0, 1) * step(self.big * 0.5 + self.fine * 0.35 + (cover - 0.5) * 3, -0.4, 0.4) * 0.92, 0, 0.42, False)

    def save(self, name, quality):
        a = np.clip(self.rgb, 0, 255).astype(np.uint8)
        img = Image.fromarray(a) if self.img.mode == "RGB" else Image.fromarray(np.dstack([a, np.clip(self.alpha, 0, 255).astype(np.uint8)]), "RGBA")
        path = os.path.join(ASSETS, name + ".webp")
        img.save(path, "WEBP", quality=quality, method=6, alpha_quality=90)
        print(f"{name:24} {img.width}x{img.height} {os.path.getsize(path) // 1024} KB")


def flat(x0, x1, y, thick):
    return ([(x0, y), (x1, y)], thick)


# blankets: (polygon, holes); caps: (points, thickness); ground: line above which the walls stand; keep: green things that are no plants
SPRITES = {
    "church": dict(
        blankets=[([(357, 455), (535, 494), (645, 622), (462, 606), (448, 578), (357, 487)],), ([(595, 538), (637, 544), (714, 638), (668, 624)],),
                  ([(675, 676), (748, 725), (680, 728)],), ([(355, 556), (404, 634), (313, 634)],)],
        thin=[[(262, 60), (219, 212), (250, 262), (272, 296), (312, 214)]],
        caps=[([(163, 316), (268, 302), (363, 324)], 10), ([(168, 726), (214, 657), (268, 726)], 11), flat(530, 555, 471, 11), flat(163, 252, 838, 10), flat(410, 444, 655, 10),
              flat(496, 524, 655, 10), flat(558, 584, 655, 9), flat(616, 640, 660, 9), flat(98, 122, 655, 9), flat(163, 360, 436, 7), flat(313, 404, 698, 7), ([(110, 612), (163, 548)], 9)],
        keep=[(160, 40, 365, 330), (305, 550, 410, 640), (190, 700, 240, 760)], ground=None),
    "bakery": dict(
        blankets=[([(312, 6), (520, 92), (570, 122), (762, 354), (537, 320), (318, 28)], [[(512, 70), (568, 78), (568, 158), (512, 108)]])],
        caps=[([(306, 8), (88, 336)], 15), flat(512, 568, 78, 14), flat(152, 484, 440, 20), flat(168, 472, 378, 11), flat(290, 340, 184, 9), flat(348, 428, 346, 9), flat(577, 630, 607, 9),
              flat(656, 700, 588, 9), flat(368, 470, 694, 8), flat(568, 640, 404, 8)],
        ground=[(0, 690), (110, 688), (270, 706), (420, 716), (530, 718), (700, 665), (808, 628)]),
    "school": dict(
        blankets=[([(137, 19), (222, 28), (415, 50), (420, 198), (214, 189)], [[(223, 0), (264, 0), (264, 48), (223, 42)], [(250, 84), (310, 90), (347, 124), (345, 172), (296, 174)]]),
                  ([(250, 82), (312, 88), (349, 126), (297, 132)],), ([(417, 50), (528, 10), (447, 158), (405, 162)],),
                  ([(556, 66), (668, 80), (786, 222), (622, 214), (630, 166)], [[(577, 40), (614, 40), (614, 92), (577, 92)], [(616, 122), (674, 128), (704, 162), (704, 198), (664, 198)]]),
                  ([(616, 122), (676, 128), (706, 166), (663, 166)],)],
        caps=[([(131, 21), (65, 222)], 12), ([(531, 10), (628, 170)], 13), flat(222, 264, 8, 12), flat(576, 615, 50, 12), *[flat(a, b, 344, 9) for a, b in [(96, 126), (147, 184), (252, 311), (334, 395), (471, 521), (534, 584), (631, 679), (697, 737)]],
              *[flat(a, b, 490, 9) for a, b in [(96, 126), (150, 184), (250, 312), (336, 395), (633, 679), (697, 737)]], flat(466, 576, 540, 9), flat(676, 776, 516, 7)],
        ground=[(0, 540), (75, 546), (215, 588), (470, 572), (616, 566), (640, 548), (780, 530), (882, 530)]),
    "hbf": dict(
        blankets=[([(14, 142), (50, 100), (100, 78), (200, 55), (330, 28), (480, 3), (440, 22), (395, 58), (352, 106), (18, 160)],), ([(12, 191), (150, 197), (215, 222), (264, 277), (12, 270)],),
                  ([(735, 235), (792, 243), (846, 291), (735, 286)],)],
        caps=[([(352, 100), (400, 52), (455, 22), (520, 8), (590, 12), (660, 34), (720, 72), (770, 116), (806, 157)], 18), flat(190, 352, 200, 12), flat(684, 738, 225, 11), ([(444, 323), (515, 301), (680, 305)], 14),
              flat(456, 670, 245, 11), flat(384, 418, 392, 9), flat(66, 178, 456, 9)],
        ground=[(0, 480), (80, 497), (330, 470), (620, 456), (886, 442)]),
    "idenbrock": dict(
        blankets=[([(135, 57), (352, 53), (336, 151), (80, 151)], [[(178, 98), (212, 58), (262, 98), (246, 139), (186, 139)]]), ([(370, 113), (560, 113), (593, 242), (331, 242)],),
                  ([(570, 47), (815, 53), (864, 149), (605, 151), (566, 70)], [[(764, 10), (803, 10), (803, 66), (764, 66)], [(676, 97), (718, 58), (750, 97), (740, 134), (694, 134)]])],
        caps=[([(176, 102), (212, 60), (264, 102)], 12), ([(673, 101), (718, 60), (753, 101)], 12), flat(762, 805, 20, 12), flat(94, 330, 316, 17), flat(348, 588, 305, 17), flat(590, 857, 302, 11), flat(14, 78, 243, 9), flat(62, 112, 454, 9),
              flat(128, 246, 420, 8), flat(330, 440, 490, 6)],
        keep=[(330, 240, 595, 545), (595, 300, 860, 455), (240, 360, 330, 520)], ground=[(0, 522), (905, 522)]),
    "park": dict(
        blankets=[([(546, 498), (686, 458), (808, 489), (690, 533)],)],
        caps=[flat(136, 184, 259, 11), flat(204, 254, 257, 11), flat(394, 619, 259, 13), flat(427, 487, 410, 9), flat(518, 580, 418, 9), ([(534, 500), (686, 454)], 9), ([(686, 454), (818, 491)], 9)], ground=[(0, 470), (855, 470)]),
    "house-brick": dict(
        blankets=[],
        caps=[*[flat(a, b, y, 16) for a, b, y in [(379, 457, 13), (329, 385, 66), (452, 508, 66), (277, 336, 131), (500, 558, 131), (222, 285, 196), (549, 615, 196), (170, 233, 262), (604, 666, 262), (119, 180, 328), (657, 719, 328), (582, 633, 147)]],
              flat(126, 714, 408, 8), ([(98, 424), (124, 392)], 9), ([(714, 392), (742, 424)], 9), flat(380, 457, 238, 10), flat(359, 483, 690, 10), flat(38, 357, 654, 30), flat(484, 802, 654, 30)],
        ground=[(0, 738), (839, 738)]),
    "house-plaster": dict(
        blankets=[([(228, 6), (295, 50), (677, 52), (752, 227), (398, 229)], [[(550, 5), (611, 5), (611, 92), (552, 92)]])],
        caps=[([(223, 8), (66, 224)], 15), flat(549, 613, 13, 14), *[flat(a, b, y, 10) for a, b, y in [(196, 254, 188), (182, 270, 371), (422, 501, 371), (577, 658, 371), (169, 279, 570), (579, 659, 559), (403, 526, 632)]]],
        keep=[(145, 256, 301, 372), (545, 266, 690, 372), (129, 450, 317, 570), (545, 450, 690, 556)], ground=[(0, 656), (836, 656)]),
}

SKYLINE_DAY = dict(
    blankets=[
        ([(167, 267), (286, 267), (331, 323), (297, 309), (270, 374), (74, 374), (115, 307)], [[(183, 250), (207, 250), (207, 281), (183, 281)], [(145, 325), (175, 297), (243, 296), (213, 354), (149, 355)]]),
        ([(144, 326), (174, 296), (243, 296), (214, 325)],), ([(-4, 332), (33, 383), (-4, 383)],), ([(38, 318), (100, 306), (108, 320), (85, 350), (68, 352)],), ([(22, 457), (50, 457), (67, 493), (22, 493)],),
        ([(406, 309), (552, 309), (552, 330), (534, 332), (534, 352), (515, 354), (514, 378), (497, 380), (497, 402), (375, 402)], [[(486, 296), (507, 296), (507, 322), (486, 322)], [(420, 358), (440, 333), (465, 358), (455, 388), (428, 388)]]),
        ([(608, 316), (738, 316), (777, 402), (664, 404), (663, 380), (645, 378), (645, 356), (625, 354), (625, 332), (608, 330)], [[(639, 304), (658, 304), (658, 329), (639, 329)], [(683, 361), (711, 337), (730, 362), (725, 388), (699, 388)]]),
        ([(907, 274), (1004, 276), (1010, 300), (960, 320), (918, 322), (907, 296)],),
        ([(795, 351), (974, 351), (1036, 462), (836, 462)], [[(827, 339), (851, 339), (851, 366), (830, 360)], [(858, 376), (942, 377), (977, 408), (972, 443), (886, 443)]]), ([(858, 375), (942, 377), (978, 410), (886, 410)],),
        ([(1052, 285), (1224, 285), (1258, 336), (1258, 382), (1097, 383)], [[(1158, 268), (1185, 268), (1185, 299), (1163, 297)], [(1119, 332), (1142, 326), (1230, 327), (1227, 366), (1143, 366)]]),
    ],
    thin=[[(872, 66), (845, 178), (858, 212), (872, 188), (896, 212), (909, 214)]],
    caps=[flat(182, 208, 258, 9), flat(485, 508, 299, 9), flat(638, 659, 308, 8), flat(827, 852, 342, 9), flat(1157, 1186, 273, 9), ([(419, 360), (440, 334), (466, 360)], 7), ([(682, 362), (711, 338), (731, 363)], 7), flat(1140, 1231, 329, 10),
          *[flat(a, b, y, 9) for a, b, y in [(566, 592, 285), (550, 570, 307), (588, 608, 307), (532, 551, 331), (606, 626, 331), (513, 535, 354), (623, 646, 354), (495, 516, 379), (643, 665, 379)]],
          ([(794, 352), (755, 460)], 7), flat(846, 1013, 476, 11), ([(1051, 288), (1015, 396)], 7), flat(52, 90, 543, 11), flat(170, 296, 543, 13), flat(320, 493, 556, 12), flat(581, 713, 556, 12), ([(1022, 528), (1095, 545), (1162, 560)], 13),
          ([(303, 527), (372, 503)], 10), ([(653, 508), (680, 512), (728, 540)], 10), *[flat(a, b, 558, 10) for a, b in [(84, 110), (149, 172), (300, 325), (490, 515), (561, 584), (710, 735), (1157, 1182), (1218, 1241)]]],
)
SKYLINE_NIGHT = dict(
    blankets=[
        ([(-3, 302), (22, 302), (22, 285), (84, 286), (94, 304), (72, 350), (68, 390), (14, 390), (-3, 362)], [[(20, 336), (58, 307), (80, 331), (74, 371), (46, 371)]]),
        ([(218, 227), (330, 267), (290, 269), (299, 345), (285, 345)], [[(271, 226), (304, 226), (304, 266), (275, 250)]]),
        ([(289, 267), (480, 265), (537, 380), (458, 364), (303, 364)], [[(429, 244), (458, 244), (458, 283), (429, 285)], [(355, 313), (376, 289), (408, 314), (393, 346), (360, 346)], [(479, 317), (490, 317), (495, 348), (483, 345)]]),
        ([(537, 327), (660, 325), (612, 396), (526, 396)], [[(548, 314), (565, 314), (565, 340), (548, 340)], [(567, 356), (582, 344), (601, 359), (597, 384), (571, 384)]]), ([(863, 360), (826, 400), (838, 402)],),
        ([(912, 305), (978, 303), (985, 318), (960, 330), (905, 342)],),
        ([(1002, 291), (1118, 249), (1120, 262), (1052, 352), (1034, 387), (935, 395)], [[(1032, 252), (1067, 252), (1067, 285), (1036, 301)], [(982, 337), (1005, 312), (1046, 304), (1012, 361), (984, 369)]]),
        ([(982, 337), (1005, 311), (1047, 304), (1013, 334)],), ([(1177, 284), (1228, 284), (1228, 350)],), ([(937, 455), (937, 480), (911, 480)],),
    ],
    thin=[[(881, 188), (853, 276), (871, 244), (890, 274), (898, 241), (912, 276)]],
    caps=[flat(-3, 23, 265, 9), ([(20, 337), (58, 308), (79, 332)], 8), flat(184, 219, 211, 9), ([(188, 242), (160, 288), (132, 324)], 8), ([(217, 244), (250, 300), (286, 346)], 8), flat(270, 304, 229, 9), flat(428, 459, 248, 9),
          ([(354, 315), (376, 290), (409, 316)], 8), ([(566, 358), (582, 345), (602, 360)], 6), ([(602, 393), (688, 297), (772, 390)], 9), flat(547, 566, 317, 7), flat(714, 734, 305, 8), ([(822, 400), (863, 361), (897, 400)], 7), flat(833, 846, 361, 6),
          flat(1031, 1068, 256, 9), flat(1001, 1030, 283, 8), flat(1116, 1157, 234, 10), ([(1156, 262), (1190, 312), (1224, 361)], 8), ([(1118, 262), (1070, 330), (1034, 360)], 7), ([(1003, 298), (965, 350), (931, 386)], 7),
          flat(458, 536, 604, 10), flat(531, 561, 593, 10), flat(616, 645, 592, 10), flat(637, 905, 604, 10), flat(900, 929, 592, 10), flat(-2, 24, 590, 10), flat(1134, 1164, 590, 10),
          flat(20, 152, 584, 13), flat(220, 462, 584, 14), ([(460, 582), (515, 556), (563, 532)], 12), flat(1012, 1142, 596, 13), flat(31, 60, 460, 7), flat(68, 97, 460, 7), flat(866, 895, 462, 7),
          *[flat(a, b, 270 + 82, 6) for a, b in [(168, 195), (208, 235)]], *[flat(a, b, 438, 7) for a, b in [(132, 168), (183, 220), (234, 271), (325, 365), (388, 430)]], *[flat(a, b, 542, 7) for a, b in [(324, 367), (388, 431)]]],
)


def paint(source, name, mood, parts, quality):
    w = Winter(source, mood)
    w.green(keep=parts.get("keep", ()))
    if parts.get("ground"):
        w.ground(parts["ground"])
    for polygon, *holes in parts["blankets"]:
        w.blanket(polygon, holes[0] if holes else ())
    for polygon in parts.get("thin", ()):
        w.blanket(polygon, cover=0.5, ink=0)
    w.caps(*parts["caps"])
    w.save(name, quality)


def sky():
    """The land under the wide sky of the 3D ride."""
    w = Winter("storybook-sky3d", DAY)
    h = w.alpha.shape[0]
    land = step(np.arange(h) / h, 0.895, 0.91)[:, None] * np.ones_like(w.alpha)
    r, g, b = (w.was[..., i] for i in range(3))
    land *= step(np.maximum(r, g) - b, 2, 16)
    lum = w.was.mean(2) / 255
    t = step(lum, 0.32, 0.66)[..., None]
    k = np.clip(soft(land, 1), 0, 1)[..., None]
    w.rgb = w.rgb * (1 - k) + (np.array((126, 150, 172)) * (1 - t) + np.array((246, 250, 254)) * t) * k
    # A pale winter sky
    pale = 0.24 * (1 - k)
    w.rgb = w.rgb * (1 - pale) + np.array((214, 230, 244)) * pale
    w.save("snow-sky3d", 82)


def depot():
    """Behind the windows of the hall the trees are white, and snow lies on the glass of the roof."""
    w = Winter("storybook-depot", {**DAY, "lum": (0.52, 0.86)})
    w.green(only=[(0, 230, 52, 418), (106, 272, 205, 418), (300, 292, 410, 418), (522, 292, 632, 414), (716, 292, 826, 414), (942, 292, 1024, 414)])
    r, _, b = (w.was[..., i] for i in range(3))
    pane = ((b > r * 1.0) & (w.was.mean(2) > 196)).astype(np.float32)
    pane[215:] = 0
    m = np.clip(soft(pane, 1), 0, 1) * step(w.big * 0.7 + w.fine * 0.2 + 0.5, -0.2, 0.25)
    w._lay(m, 0, 0.1, False)
    w.save("snow-depot", 84)


if __name__ == "__main__":
    with ProcessPoolExecutor(4) as pool:
        jobs = [pool.submit(paint, "storybook-skyline-day", "snow-skyline-day", DAY, SKYLINE_DAY, 82),
                pool.submit(paint, "storybook-skyline-night", "snow-skyline-night", NIGHT, SKYLINE_NIGHT, 82), pool.submit(sky), pool.submit(depot),
                *[pool.submit(paint, f"wimmel-{key}", f"snow-{key}", DAY, parts, 80) for key, parts in SPRITES.items()]]
        for job in jobs:
            job.result()
