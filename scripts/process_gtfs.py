"""
Turns the official timetable of the Stadtwerke Münster into src/routeData.js: which stops every line serves in which
order (both directions), and a drivable little map with the true directions from stop to stop.

    python -X utf8 -I scripts/process_gtfs.py feed.zip [picture.png]

feed.zip = "GTFS Open Data" from https://www.stadtwerke-muenster.de (Unterwegs > Fahrplan > zum Herunterladen).
Names and order of the stops are taken over unchanged. Only the map is simplified: distances are shortened, because
nobody wants to drive 600 m in a straight line, and roads that touch are moved apart. Needs numpy (Pillow for the picture).
"""
import collections
import csv
import io
import json
import math
import os
import re
import sys
import zipfile

import numpy as np

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "routeData.js")

# id in the game: route_id in the feed, first and last stop of the variant that the game drives
LINES = {
    "16": ("16", "Kinderhaus Brüningheide", "Meckmannweg"),
    "9": ("9", "Sprakel Bahnhof", "Franz-Marc-Weg"),
    "15": ("15", "Kinderhaus Brüningheide", "Albachten Bahnhof"),
    "17": ("17", "Kinderhaus Schulzentrum", "Krögerweg"),
    "8": ("8", "Coerde", "Wolbeck Nogatstr."),
    "6": ("6", "Coerde", "Hiltrup Bahnhof"),
    "N81": ("81", "Kinderhaus Brüningheide", "Franz-Marc-Weg"),
    "33": ("33", "Hafenstraße", "Hafenstraße"),
    "34": ("34", "Hafenstraße", "Hafenstraße"),
}
# Sprakel is a loop: coming back, the last stop is the one after the station
BACK_ENDS = {"9": ("Franz-Marc-Weg", "Nienberger Straße")}
OPPOSITE = {"33": "34", "34": "33"}  # the way back on a ring is the other ring line

NODE_M = 10  # distance of the points of the map
RADIUS_M = 36  # no bend is tighter
APART_M = 58  # two parts of the road are never closer
TAIL_M = 260  # the road goes on behind the last stop, as far as one can see


def plain(name):
    """Stop without the letter of its platform."""
    return re.sub(r" [A-Z]\d?$", "", name)


def read_feed(path):
    z = zipfile.ZipFile(path)
    table = lambda name: csv.DictReader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig"))
    wanted = {v[0] for v in LINES.values()}
    routes = {r["route_id"] for r in table("routes.txt") if r["route_id"] in wanted}
    trips = {t["trip_id"]: t for t in table("trips.txt") if t["route_id"] in routes}
    stops = {s["stop_id"]: (s["stop_name"], float(s["stop_lat"]), float(s["stop_lon"])) for s in table("stops.txt")}
    calls = collections.defaultdict(list)
    for c in table("stop_times.txt"):
        if c["trip_id"] in trips:
            calls[c["trip_id"]].append((int(c["stop_sequence"]), c["stop_id"]))
    patterns = collections.Counter()
    for tid, seq in calls.items():
        t = trips[tid]
        patterns[t["route_id"], t["trip_headsign"], tuple(s for _, s in sorted(seq))] += 1
    info = next(table("feed_info.txt"))
    return patterns, stops, info


def variant(patterns, stops, route, first, last):
    """The most frequent trip between two stops: [(name, x, z)], destination on the display."""
    found = [(n, head, ids) for (r, head, ids), n in patterns.items()
             if r == route and plain(stops[ids[0]][0]) == first and plain(stops[ids[-1]][0]) == last]
    _, head, ids = max(found)
    out = []
    for sid in ids:
        name, lat, lon = stops[sid]
        x, z = (lon - 7.62) * 111320 * math.cos(math.radians(51.95)), -(lat - 51.95) * 111320
        if out and out[-1][0] == plain(name):
            continue  # the same stop with two platforms
        out.append((plain(name), x, z))
    return out, head


def pair(there, back):
    """Puts both directions side by side: [(stop there | None, stop back | None)]. The ends always belong together."""
    a, b = there[1:-1], back[1:-1]
    n, m = len(a), len(b)
    cost = np.zeros((n + 1, m + 1))
    cost[:, 0], cost[0, :] = np.arange(n + 1), np.arange(m + 1)
    near = lambda p, q: math.hypot(p[1] - q[1], p[2] - q[2])
    swap = lambda p, q: 0 if p[0] == q[0] else 1 + min(near(p, q), 2000) / 2500
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost[i, j] = min(cost[i - 1, j] + 1, cost[i, j - 1] + 1, cost[i - 1, j - 1] + swap(a[i - 1], b[j - 1]))
    rows = []
    i, j = n, m
    while i or j:
        if i and j and abs(cost[i, j] - cost[i - 1, j - 1] - swap(a[i - 1], b[j - 1])) < 1e-9:
            i, j = i - 1, j - 1
            rows.append((a[i], b[j]))
        elif i and abs(cost[i, j] - cost[i - 1, j] - 1) < 1e-9:
            i -= 1
            rows.append((a[i], None))
        else:
            j -= 1
            rows.append((None, b[j]))
    return [(there[0], back[0]), *reversed(rows), (there[-1], back[-1])]


# ---------------------------------------------------------------- the map

def cross_pairs(p, closed):
    """Pairs of pieces of the road that cross each other."""
    a = p if closed else p[:-1]
    b = np.roll(p, -1, 0) if closed else p[1:]
    d = b - a
    ij = []
    n = len(a)
    side = lambda o, v, q: v[0] * (q[:, 1] - o[1]) - v[1] * (q[:, 0] - o[0])
    for i in range(n):
        js = np.arange(i + 2, n - (1 if closed and i == 0 else 0))
        if not len(js):
            continue
        s1, s2 = side(a[i], d[i], a[js]), side(a[i], d[i], b[js])
        t1 = d[js, 0] * (a[i, 1] - a[js, 1]) - d[js, 1] * (a[i, 0] - a[js, 0])
        t2 = d[js, 0] * (b[i, 1] - a[js, 1]) - d[js, 1] * (b[i, 0] - a[js, 0])
        ij += [(i, int(j)) for j in js[(s1 * s2 < 0) & (t1 * t2 < 0)]]
    return ij


def separation(p, closed):
    """Distance of every two points, and which of them belong to different parts of the road."""
    n = len(p)
    d = np.hypot(p[:, None, 0] - p[None, :, 0], p[:, None, 1] - p[None, :, 1])
    k = np.abs(np.arange(n)[:, None] - np.arange(n)[None, :])
    if closed:
        k = np.minimum(k, n - k)
    return d, k * NODE_M > math.pi * RADIUS_M + 25


def layout(places, closed):
    """Relaxes a chain of points until it is a road: right lengths, wide bends, nothing touches. Returns points and index of every stop."""
    xy = np.array(places)
    if closed:
        xy = np.vstack([xy, xy[:1]])
    steps = np.diff(xy, axis=0)
    real = np.maximum(np.hypot(*steps.T), 1)
    length = np.clip(75 + 0.13 * real, 100, 190)
    if closed:
        length = length * 1.0
    count = np.round(length / NODE_M).astype(int)
    index = np.concatenate([[0], np.cumsum(count)])
    way = steps / real[:, None]
    # The bus stops where the road is straight: it bends in the middle between two stops
    turn = np.angle(np.exp(1j * np.diff(np.arctan2(way[:, 1], way[:, 0]), append=np.arctan2(way[0, 1], way[0, 0]))))
    heading = np.cumsum(np.concatenate([[math.atan2(way[0, 1], way[0, 0])], turn]))  # of every piece; the last one closes the ring
    before = np.concatenate([[turn[-1] if closed else 0], turn[:-1]])
    after = turn if closed else np.concatenate([turn[:-1], [0]])
    nodes = []
    for h, a, b, l, c in zip(heading, before, after, length, count):
        f = np.clip(((np.arange(c) + 0.5) / c - 0.3) / 0.4, 0, 1)
        angle = h - a / 2 + (a + b) / 2 * f
        nodes.append(np.stack([np.cos(angle), np.sin(angle)], 1) * l / c)
    nodes = np.concatenate(nodes)
    if closed:
        nodes -= nodes.mean(0)  # the ends must meet
        p = np.vstack([[0, 0], np.cumsum(nodes, 0)])[:-1]
    else:
        # A little to the right, so that there and back on the same street do not lie on each other
        tail = TAIL_M // NODE_M
        nodes = np.vstack([np.tile(way[0] * NODE_M, (tail, 1)), nodes, np.tile(way[-1] * NODE_M, (tail, 1))])
        p = np.vstack([[0, 0], np.cumsum(nodes, 0)])
        index = index + tail
        g = np.gradient(p, axis=0)
        p = p + np.stack([-g[:, 1], g[:, 0]], 1) / np.maximum(np.hypot(*g.T), 0.1)[:, None] * 4
    n = len(p)
    for _ in range(60):  # drive a crossing loop the other way round, then its ends only touch
        crossings = cross_pairs(p, closed)
        if not crossings:
            break
        i, j = min(crossings, key=lambda c: c[1] - c[0])
        p[i + 1:j + 1] = p[i + 1:j + 1][::-1].copy()

    def spread(i, j, want, only_closer, stiff):
        v = p[j] - p[i]
        d = np.maximum(np.hypot(*v.T), 1e-6)
        err = d - want
        if only_closer:
            err = np.minimum(err, 0)
        move = v / d[:, None] * (err * 0.5 * stiff)[:, None]
        np.add.at(p, i, move)
        np.add.at(p, j, -move)

    ids = np.arange(n)
    link = lambda k: (ids, (ids + k) % n) if closed else (ids[:-k], ids[k:])
    pairs = None
    for it in range(9000):
        if it % 10 == 0:
            d, other = separation(p, closed)
            a, b = np.nonzero(np.triu((d < APART_M + 14) & other))
            pairs = (a, b)
        if len(pairs[0]):
            spread(*pairs, APART_M + 1, True, 0.25)
        for k in (2, 4, 6, 8):
            spread(*link(k), 2 * RADIUS_M * 1.04 * math.sin(k * NODE_M / 2 / (RADIUS_M * 1.04)), True, 0.3)
        # neighbours: alternately, otherwise they only pass the error on
        i, j = link(1)
        for part in (0, 1):
            spread(i[part::2], j[part::2], NODE_M, False, 0.9)
        if it % 50 == 49 and it > 300:
            soft = p.copy()
            soft[1:-1] = p[:-2] / 4 + p[1:-1] / 2 + p[2:] / 4
            if closed:
                soft[0], soft[-1] = p[-1] / 4 + p[0] / 2 + p[1] / 4, p[-2] / 4 + p[-1] / 2 + p[0] / 4
            p[:] = soft
            if it > 1500 and fine(p, closed):
                break
    for _ in range(3):
        q = p.copy()
        q[1:-1] = p[:-2] / 4 + p[1:-1] / 2 + p[2:] / 4
        if closed:
            q[0], q[-1] = p[-1] / 4 + p[0] / 2 + p[1] / 4, p[-2] / 4 + p[-1] / 2 + p[0] / 4
        p[:] = q
    return p - p[index[0]], index[:-1] if closed else index


def tightest(p, closed):
    q = np.vstack([p[-2:], p, p[:2]]) if closed else p
    a, b, c = q[:-4], q[2:-2], q[4:]
    area = np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) * 2
    return float((np.hypot(*(b - a).T) * np.hypot(*(c - b).T) * np.hypot(*(c - a).T) / np.maximum(area, 1e-6)).min())


def nearest(p, closed):
    d, other = separation(p, closed)
    return float(d[other].min())


def fine(p, closed):
    return nearest(p, closed) > APART_M - 6 and tightest(p, closed) > RADIUS_M - 5 and not cross_pairs(p, closed)


def main(feed, picture=None):
    patterns, stops, info = read_feed(feed)
    lines = {}
    for gid, (route, first, last) in LINES.items():
        there, head = variant(patterns, stops, route, first, last)
        ring = gid in OPPOSITE
        if ring:
            back, back_head = variant(patterns, stops, LINES[OPPOSITE[gid]][0], first, last)
        else:
            back, back_head = variant(patterns, stops, route, *BACK_ENDS.get(gid, (last, first)))
        rows = pair(there, back[::-1])
        if ring:
            rows.pop()
        places = [np.mean([s[1:] for s in row if s], axis=0) for row in rows]
        p, index = layout(places, ring)
        lines[gid] = {
            "dest": [head, back_head],
            "stops": [[s and s[0] for s in row] if not (row[0] and row[1] and row[0][0] == row[1][0]) else row[0][0] for row in rows],
            "node": [int(i) for i in index],
            "map": [int(round(v * 10)) for v in p.flatten()],
        }
        served = [sum(1 for r in rows if r[k]) for k in (0, 1)]
        print(f"{gid:>4} {len(rows)} places, there {served[0]}, back {served[1]}, {len(p) * NODE_M} m, "
              f"tightest bend {tightest(p, ring):.0f} m, nearest parts {nearest(p, ring):.0f} m, crossings {len(cross_pairs(p, ring))}, {head} | {back_head}")
    day = lambda s: f"{s[6:]}.{s[4:6]}.{s[:4]}"
    source = {"name": "Stadtwerke Münster GmbH, GTFS Open Data", "version": info.get("feed_version", ""),
              "from": day(info["feed_start_date"]), "to": day(info["feed_end_date"])}
    body = ",\n".join(f"  {json.dumps(k)}: {{\n" + ",\n".join(f"    {json.dumps(a)}: {json.dumps(b, ensure_ascii=False, separators=(',', ':') if a != 'stops' else (', ', ': '))}"
                      for a, b in v.items()) + "\n  }" for k, v in {"source": source, **lines}.items())
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Made by scripts/process_gtfs.py from the timetable of the Stadtwerke Münster GmbH. Do not edit by hand.\n"
                "// stops: name, or [name there, name back] where both directions differ (null = no stop in this direction).\n"
                "// map: x, z, x, z ... in decimetres, one point every 10 m; node: which point belongs to which stop.\n"
                f"export const ROUTE_DATA = {{\n{body}\n}};\n")
    if picture:
        draw(lines, picture)


def draw(lines, path):
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (1800, 1800), "white")
    g = ImageDraw.Draw(img)
    for i, (gid, l) in enumerate(lines.items()):
        p = np.array(l["map"]).reshape(-1, 2) / 10
        lo, hi = p.min(0), p.max(0)
        k = 560 / max(hi - lo)
        q = (p - lo) * k + [i % 3 * 600 + 20, i // 3 * 600 + 20]
        g.line([tuple(v) for v in q], fill="#0a66b7", width=max(2, int(20 * k)))
        for n in l["node"]:
            x, y = q[n]
            g.ellipse([x - 3, y - 3, x + 3, y + 3], fill="red")
        x, y = q[l["node"][0]]
        g.text((x + 5, y), f"{gid} START", fill="black")
    img.save(path)


if __name__ == "__main__":
    main(*sys.argv[1:])
