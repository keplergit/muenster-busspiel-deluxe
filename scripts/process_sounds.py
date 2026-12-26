"""Real sound recordings for the game: art/sounds/*.mp3 -> public/audio/sfx/*.mp3

All recordings come from BigSoundBank.com by Joseph SARDIN (CC0, https://bigsoundbank.com/licenses.html);
the file name is the number of the sound there. Only the duck is from somebody else: "Mallard XC62258" by Jonathon Jongsma
(xeno-canto / Wikimedia Commons, CC BY-SA 3.0).

    pip install numpy soundfile av
    python scripts/process_sounds.py

Loops carry a piece of their own end before the start and a piece of their start after the end, so the game can loop
between LEAD and LEAD + length although MP3 adds a few milliseconds of silence. The lengths are printed and have to
match LOOPS in src/sounds.js.
"""
from pathlib import Path

import av
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "art/sounds", ROOT / "public/audio/sfx"
SR = 44100
LEAD = 0.15


def load(name, start=0.0, end=None):
    x, sr = sf.read(SRC / f"{name}.mp3")
    x = x.mean(axis=1) if x.ndim > 1 else x
    if sr != SR:
        x = np.interp(np.arange(0, len(x), sr / SR), np.arange(len(x)), x)
    return x[int(start * SR): None if end is None else int(end * SR)].copy()


def speed(x, factor):
    """Plays faster and higher (factor > 1) or slower and lower; the factor may change along the way."""
    if np.isscalar(factor):
        pos = np.arange(0, len(x) - 1, factor)
    else:
        pos = np.cumsum(np.interp(np.linspace(0, 1, len(x) * 3), np.linspace(0, 1, len(factor)), factor))
        pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x)


def band(x, low=0, high=SR / 2, soft=0.25):
    """Filter with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if low:
        g *= 1 / (1 + np.exp(-(np.log2(np.maximum(f, 1) / low)) / soft * 4))
    if high < SR / 2:
        g *= 1 / (1 + np.exp((np.log2(np.maximum(f, 1) / high)) / soft * 4))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def fade(x, a=0.004, b=0.05):
    x = x.copy()
    n, m = min(len(x), int(a * SR)), min(len(x), int(b * SR))
    if n:
        x[:n] *= np.linspace(0, 1, n)
    if m:
        x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def level(x, rms=0.12, peak=0.9):
    """Same loudness for all: measured where something can be heard."""
    e = np.abs(x)
    loud = x[e > e.max() * 0.08]
    x = x * rms / max(1e-6, np.sqrt((loud ** 2).mean()))
    top = np.abs(x).max()
    return x * peak / top if top > peak else x


def mix(length, *parts):
    out = np.zeros(int(length * SR))
    for at, x, volume in parts:
        i = int(at * SR)
        n = min(len(x), len(out) - i)
        if n > 0:
            out[i:i + n] += x[:n] * volume
    return out


def periodic(x, seconds, overlap):
    """Cuts a piece that continues with its own beginning."""
    n, m = int(seconds * SR), int(overlap * SR)
    k = np.sqrt(np.linspace(0, 1, m))
    out = x[:n].copy()
    out[:m] = x[:m] * k + x[n:n + m] * np.sqrt(1 - k ** 2)
    return out


def hold(x, seconds, f0):
    """Makes a steady tone as long as needed: repeats it in whole vibrations."""
    period = SR / f0
    m = int(round(period * 12))
    body = len(x) - m
    # Best fitting number of vibrations to jump back
    jump = max((int(round(period * k)) for k in range(int(body * 0.6 / period), int(body / period))),
               key=lambda j: float(np.dot(x[-m:], x[len(x) - m - j:len(x) - j])))
    k = np.linspace(0, 1, m)
    out = x
    while len(out) < seconds * SR + m:
        out = np.concatenate([out[:-m], out[-m:] * (1 - k) + x[len(x) - m - jump:len(x) - jump] * k, x[len(x) - jump:]])
    return out[:int(seconds * SR)]


def street(x, wet=0.35, loop=False):
    """The same sound between houses: a few echoes from the walls and a soft tail."""
    rnd = np.random.default_rng(4)
    n = int(0.7 * SR)
    room = band(rnd.normal(size=n), 200, 2500) * np.exp(-np.arange(n) / SR * 9)
    room *= wet / np.sqrt((room ** 2).sum())
    for at, v in ((0.021, 0.3), (0.047, 0.22), (0.083, 0.15)):
        room[int(at * SR)] += v * wet * 2
    room[0] += 1
    size = len(x) if loop else len(x) + n
    if loop:  # the tail of the end is heard at the beginning
        ring = np.zeros(size)
        np.add.at(ring, np.arange(n) % size, room)
        room = ring
    return np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(room, size), size)


def even(x, seconds=0.5):
    """Takes out slow changes of loudness, so a loop does not swell again and again."""
    n = int(seconds * SR)
    e = np.sqrt(np.convolve(np.pad(x ** 2, n // 2, mode="reflect"), np.ones(n) / n, "same")[n // 2:n // 2 + len(x)])
    return x / np.maximum(e, e.max() * 0.1)


def breath(seconds, low, high):
    """Soft air or water: noise without any sharpness that swells and fades."""
    n = int(seconds * SR)
    x = band(np.random.default_rng(9).normal(size=n), low, high, 0.6)
    return level(x * np.sin(np.linspace(0, np.pi, n)) ** 1.5)


def save(name, x, kbps=80):
    OUT.mkdir(parents=True, exist_ok=True)
    with av.open(str(OUT / f"{name}.mp3"), "w") as c:
        s = c.add_stream("libmp3lame", rate=SR)
        s.codec_context.bit_rate = kbps * 1000
        s.codec_context.layout = "mono"
        pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)[None, :]
        frame = av.AudioFrame.from_ndarray(pcm, format="s16", layout="mono")
        frame.sample_rate = SR
        for f in (frame, None):
            for packet in s.encode(f):
                c.mux(packet)
    print(f"{name:12s} {len(x) / SR:5.2f} s  {(OUT / f'{name}.mp3').stat().st_size // 1024:4d} KB")


def save_loop(name, x, kbps=80):
    n = int(LEAD * SR)
    print(f"  loop length {len(x) / SR:.3f}")
    save(name, np.concatenate([x[-n:], x, x[:n]]), kbps)


# ------------------------------------------------------------------ vehicles

def siren():
    """Two real tones of an emergency horn, the upper one tuned to the German interval (a fourth, DIN 14610)."""
    low = hold(load("0886", 0.36, 0.80), 0.74, 437.5)
    high = hold(speed(load("0886", 0.92, 1.30), 437.5 * 4 / 3 / 733.5), 0.74, 437.5 * 4 / 3)
    low, high = (x * 0.2 / np.sqrt((x ** 2).mean()) for x in (low, high))
    m = int(0.03 * SR)
    k = np.linspace(0, 1, m)
    a, b = low.copy(), high.copy()
    a[:m], b[:m] = low[:m] * k + high[-m:] * (1 - k), high[:m] * k + low[-m:] * (1 - k)
    x = street(band(np.concatenate([a, b]), 250, 4000), loop=True)
    save_loop("siren", x * 0.2 / np.sqrt((x ** 2).mean()), 96)


def engine():
    save_loop("diesel", level(periodic(load("1145", 6, 12), 4, 0.5), 0.14), 96)
    save_loop("garbage", level(periodic(even(band(load("3577", 10.8, 16.4), 0, 2200)), 4, 1.4), 0.15), 80)
    save("horn", level(fade(load("3594", 0.02, 0.85), 0.01, 0.35), 0.2), 96)
    brake = load("1490", 0.03)
    save("brake", level(fade(band(brake, 500), 0.01, 0.25), 0.12))
    click = load("3110", 0, 1.2)
    save("tick_on", level(fade(click[int(0.05 * SR):int(0.16 * SR)], 0.001, 0.04), 0.12))
    save("tick_off", level(fade(click[int(0.42 * SR):int(0.53 * SR)], 0.001, 0.04), 0.14))


def doors():
    air = band(load("0138", 0.13, 0.85), 150, 4500)
    slide = band(load("1493", 0.05), 150, 4500)
    thud = band(load("1512", 6.55, 7.0), 40, 900)
    air, slide, thud = (level(x) for x in (air, slide, thud))
    save("doors_open", level(mix(1.5, (0, fade(air, 0.03, 0.4), 0.8), (0.1, fade(slide, 0.1, 0.5), 0.6), (0.98, fade(thud, 0.01, 0.2), 0.8)), 0.11))
    # Two soft warning notes, a gentle sigh of air (made here, the recorded ones are too sharp) and the rubber lips meeting
    t = np.arange(int(0.26 * SR)) / SR
    note = np.sin(2 * np.pi * 880 * t) * np.exp(-t * 11) * 0.2
    save("doors_close", level(mix(1.9, (0, fade(note, 0.01, 0.08), 0.9), (0.28, fade(note, 0.01, 0.08), 0.9),
                                  (0.5, breath(0.95, 300, 1500), 0.55), (1.32, fade(thud, 0.01, 0.25), 1.1)), 0.11))


# ------------------------------------------------------------------ signals, weather, animals, workshop

def rest():
    save("bell", level(fade(load("1631", 0, 1.6), 0.001, 0.6), 0.13), 96)
    chime = load("2880")
    save("gong", level(mix(1.7, (0, fade(chime[int(0.14 * SR):int(0.56 * SR)], 0.002, 0.12), 0.9), (0.4, fade(chime[int(0.56 * SR):int(1.9 * SR)], 0.004, 0.8), 1)), 0.12), 96)
    save("quack", level(fade(band(load("XC62258", 1.05, 2.85), 200), 0.02, 0.1), 0.15), 96)
    save_loop("rain", level(periodic(load("2679", 5, 17), 9, 1.5), 0.12), 96)

    # Car wash: a tub full of bubbles, and big soft brushes swishing past
    bubbles = level(np.concatenate([load("0183", 5.4, 10.8), load("0183", 1.9, 3.6)]))
    swish = [(i * 0.85, breath(1.3, 300, 2200), 0.35) for i in range(7)]
    save("wash", level(fade(mix(6.8, (0, bubbles, 1), *swish), 0.15, 1.2), 0.13), 96)

    # Ratchet: two strokes for the old wheel, two for the new one
    ratchet = load("0794")
    strokes = [fade(band(ratchet[int(a * SR):int((a + 0.36) * SR)], 150, 6000), 0.004, 0.06) for a in (1.46, 2.23, 3.13, 4.03)]
    save("wrench", level(mix(2.2, (0, strokes[0], 1), (0.36, strokes[1], 1), (0.95, strokes[2], 1), (1.31, strokes[3], 1)), 0.11), 96)
    save("spin", level(fade(band(speed(load("0140", 20, 22.6), [1.3, 1.1, 0.8, 0.5]), 200, 3000), 0.05, 1.0), 0.09))
    save("flush", level(fade(load("0838", 0, 5), 0.06, 1), 0.11))
    save("cocoa", level(fade(load("3312", 2.3, 4.6), 0.15, 0.2), 0.11))
    save("applause", level(fade(load("2363", 0.3, 5.2), 0.5, 2.2), 0.11), 96)
    save("sparkle", level(fade(load("2084", 0.05), 0.004, 0.4), 0.08))


siren()
engine()
doors()
rest()
