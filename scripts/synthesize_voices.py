"""
Pre-synthesizes all German voice clips for Münster Kinderhaus Busspiel Deluxe
using one consistent, warm, child-friendly German neural voice (de-DE-TanjaNeural).
Outputs MP3 files + manifest.json to public/audio/voice/ so ZERO runtime device
speech engine is ever needed.

    python scripts/synthesize_voices.py --only-missing   # record new and changed clips, keep the rest
    python scripts/synthesize_voices.py                  # record everything again

Only the German phrase itself is sent to the edge_tts service.
"""
import asyncio
import json
import os
import re
import sys
import unicodedata


VOICE = "de-DE-TanjaNeural"
RATE = "-4%"
PITCH = "+2Hz"

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "audio", "voice")

ROUTE_DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "routeData.js")

# id, spoken number, places the line connects (said when it is chosen)
LINES = [
    ("16", "16", "Kinderhaus und Mecklenbeck"),
    ("9", "9", "Sprakel und Hiltrup"),
    ("15", "15", "Kinderhaus und Albachten"),
    ("17", "17", "Kinderhaus und Krögerweg"),
    ("8", "8", "Coerde und Wolbeck"),
    ("6", "6", "Coerde und Hiltrup"),
    ("N81", "N 81", None),
    ("33", "33", "Die Ringlinie"),
    ("34", "34", "Die Ringlinie"),
]


def read_routes() -> tuple[list[str], set[str], list[str]]:
    """All stops, the stops where a line ends, and the destinations on the displays (same data as the game)."""
    with open(ROUTE_DATA, encoding="utf-8") as f:
        text = f.read()
    data = json.loads(text[text.index("{", text.index("export const")):text.rindex("}") + 1])
    stops, termini, dests = set(), set(), set()
    for rid, _, _ in LINES:
        places = [p if isinstance(p, list) else [p, p] for p in data[rid]["stops"]]
        for way in (0, 1):
            names = [p[way] for p in places if p[way]]
            stops.update(names)
            termini.update((names[0], names[-1]))
        dests.update(data[rid]["dest"])
    return sorted(stops), termini, sorted(dests)


def slugify(text: str) -> str:
    s = text.lower()
    for k, v in [("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")]:
        s = s.replace(k, v)
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s[:48]


def spoken_stop_name(name: str) -> str:
    s = name.replace("Str.", "Straße").replace("str.", "straße").replace("St.-", "Sankt ").replace(" II", " zwei")
    for short, spoken in (("LVM", "L V M"), ("LWL", "L W L"), ("IHK", "I H K"), ("DZ HYP", "D Z Hüp"), (" AG", " A G"), ("AGRAVIS", "Agravis")):
        s = re.sub(rf"{short}\b", spoken, s)
    s = s.replace("P+R", "Park und Ride")
    s = s.replace("MCC", "M C C")
    s = s.replace("THEATER", "Theater")
    s = s.replace("/", ", ")
    return re.sub(r"\s+", " ", s).strip()


def build_clip_catalog() -> dict[str, str]:
    clips: dict[str, str] = {}

    # 1. Unique stops: standalone, next-stop, next-stop-terminus, and arrival-terminus
    stops, termini, dests = read_routes()
    for stop in stops:
        sl = slugify(stop)
        sp = spoken_stop_name(stop)
        clips[f"stop_{sl}"] = f"{sp}."
        clips[f"next_{sl}"] = f"Nächster Halt: {sp}."
        if stop in termini:
            clips[f"next_term_{sl}"] = f"Nächster Halt: {sp}. Endhaltestelle."
            clips[f"arr_term_{sl}"] = f"Endhaltestelle {sp}. Alle bitte aussteigen!"

    for dest in dests:
        clips[f"to_{slugify(dest)}"] = "auf der Ringlinie." if dest == "Ringlinie" else f"nach {spoken_stop_name(dest)}."

    # 2. Routes: depot pick, line prefix
    for rid, spoken_num, places in LINES:
        rsl = slugify(rid)
        clips[f"line_{rsl}"] = f"Linie {spoken_num}." if places else f"Nachtbus {spoken_num}."
        clips[f"pick_route_{rsl}"] = f"Linie {spoken_num}. {places}." if places else "Der Nachtbus!"

    # Sounds are never spoken (no "Tatütata", no "Blubb"): there are real recordings for them, see process_sounds.py.
    # 3. Fixed game phrases, praise, numbers, hints, events, traffic, workshop, style modes
    fixed = {
        # Praise
        "praise_super": "Super gemacht!",
        "praise_toll": "Toll gefahren!",
        "praise_klasse": "Klasse!",
        "praise_prima": "Prima!",
        "praise_spitze": "Das war spitze!",
        "praise_fahrer": "Du bist ein toller Busfahrer!",
        "praise_wunderbar": "Wunderbar!",
        "geschafft": "Geschafft!",
        # Passenger counts
        "pax_1": "Ein Fahrgast.",
        "pax_2": "Zwei Fahrgäste.",
        "pax_3": "Drei Fahrgäste.",
        "pax_4": "Vier Fahrgäste.",
        "pax_5": "Fünf Fahrgäste.",
        # Doors & stopping
        "open_doors_prompt": "Mach die Türen auf!",
        "stop_first": "Erst anhalten, dann Türen auf!",
        "people_waiting": "Die Leute warten! Mach die Türen auf.",
        "wait_boarding": "Moment, es steigen noch Leute ein!",
        "missed_stop": "Vorbei! Da war eine Haltestelle. Macht nichts, wir fahren weiter.",
        "haltestelle_word": "Haltestelle",
        "endhaltestelle_word": "Endhaltestelle.",
        "alle_aussteigen": "Alle bitte aussteigen!",
        # Crosswalk & traffic lights
        "red_ducks": "Rot! Die Entenfamilie watschelt über die Straße.",
        "red_oma": "Rot! Die Oma geht mit ihrem Enkel rüber.",
        "red_kids": "Rot! Die Kinder gehen über die Straße.",
        "green_go": "Grün! Du darfst fahren.",
        "green_drive": "Grün! Weiterfahren!",
        # Break & turnaround
        "break_pee": "Der Busfahrer muss mal Pipi!",
        "break_cocoa": "Der Busfahrer macht eine Kakaopause!",
        "break_yummy": "Der Kakao ist lecker!",
        "break_return": "Der Busfahrer kommt zurück.",
        "break_turn": "Jetzt wenden wir!",
        "break_round": "Jetzt fahren wir noch eine Runde!",
        "break_back": "Und jetzt fahren wir wieder zurück!",
        # Stars & gifts
        "five_stars": "Fünf Sterne! Super!",
        "gift_for_you": "Ein Geschenk für dich!",
        "lock_5": "Noch ein Geschenk! Dafür brauchst du fünf Sterne.",
        "lock_10": "Noch ein Geschenk! Dafür brauchst du zehn Sterne.",
        "lock_15": "Noch ein Geschenk! Dafür brauchst du fünfzehn Sterne.",
        "lock_20": "Noch ein Geschenk! Dafür brauchst du zwanzig Sterne.",
        "lock_25": "Noch ein Geschenk! Dafür brauchst du fünfundzwanzig Sterne.",
        # Buses
        "bus_ebus": "Der leise Elektrobus!",
        "bus_gelenk": "Der lange Gelenkbus!",
        "bus_solo": "Der Solobus!",
        # Liveries & unlocks
        "livery_ms": "Stadtwerke-Bus!",
        "livery_rainbow": "Regenbogen-Bus!",
        "livery_ladybug": "Marienkäfer-Bus!",
        "livery_dino": "Dino-Bus!",
        "livery_bee": "Bienen-Bus!",
        "livery_space": "Weltraum-Bus!",
        "unlock_rainbow": "Hurra! Der Regenbogen-Bus!",
        "unlock_ladybug": "Hurra! Der Marienkäfer-Bus!",
        "unlock_dino": "Hurra! Der Dino-Bus!",
        "unlock_bee": "Hurra! Der Bienen-Bus!",
        "unlock_space": "Hurra! Der Weltraum-Bus!",
        # Depot & workshop
        "wash_start": "Jetzt wird der Bus sauber!",
        "charge_start": "Der Bus tankt Strom!",
        "workshop_open": "Die Räder-Werkstatt! Such dir Reifen und Felgen aus.",
        "workshop_done": "Toll! Die neuen Räder sind dran.",
        "track_straight": "Immer geradeaus!",
        "track_real": "Mit Kurven durch Münster!",
        # Tyres
        "tyre_road": "Straßenreifen!",
        "tyre_white": "Weißwandreifen!",
        "tyre_winter": "Winterreifen!",
        "tyre_monster": "Monsterreifen!",
        "tyre_race": "Rennreifen!",
        "tyre_rainbow": "Regenbogenreifen!",
        # Rims
        "rim_steel": "Stahlfelge!",
        "rim_star": "Sternfelge!",
        "rim_gold": "Goldfelge!",
        "rim_turbine": "Turbinenfelge!",
        "rim_flower": "Blumenfelge!",
        "rim_smile": "Lachfelge!",
        "rim_football": "Fußballfelge!",
        "rim_donut": "Donutfelge!",
        # Weather, time, camera, emergency, hints
        "night_on": "Gute Nacht, Münster!",
        "night_off": "Guten Morgen!",
        "rain_on": "Es regnet! Scheibenwischer an.",
        "rain_off": "Der Regen ist vorbei.",
        "snowfall_on": "Es schneit! Scheibenwischer an.",
        "snowfall_off": "Jetzt fallen nur noch ein paar Flocken.",
        "cam_chase": "Von hinten.",
        "cam_side": "Von der Seite.",
        "cam_cockpit": "Du bist der Busfahrer!",
        "cam_look_right": "Blick zur Haltestelle.",
        "only_2d": "Auf diesem Gerät gibt es nur die 2D-Fahrt.",
        "siren_fire": "Schau mal, die Feuerwehr kommt!",
        "siren_ambulance": "Schau mal, ein Rettungswagen kommt!",
        "siren_police": "Schau mal, die Polizei kommt!",
        "garbage_truck": "Schau mal, das Müllauto!",
        "snow_plough": "Schau mal, der Schneepflug macht die Straße frei!",
        "hint_gas": "Drück auf das grüne Gaspedal!",
        "hint_doors": "Drück auf den gelben Knopf, dann gehen die Türen auf!",
        "hint_brake": "Jetzt bremsen!",
        # Visual Style Switcher (Option 1: Deluxe/3D-Realistic <-> Option 3: Wimmelbuch/Storybook)
        "style_storybook": "Bilderbuch-Welt!",
        "style_realistic": "Realistische Bus-Welt!",
        "style_snow": "Schneewelt! Alles ist weiß.",
        "mode_2d": "Zwei-D-Fahrt!",
        "mode_3d": "Drei-D-Fahrt!",
        "mode_depot": "Zurück ins Bus-Depot!",
        # Overhaul: composed departures, clearer hints, more feedback
        "good_ride": "Gute Fahrt!",
        "continue_ride": "Weiter geht's!",
        "hint_gas_hold": "Halt das grüne Gaspedal gedrückt!",
        "missed_short": "Vorbei! Macht nichts.",
        "depot_hello": "Such dir einen Bus aus!",
        "hint_go": "Drück auf den grünen Pfeil!",
        "someone_wants_off": "Da möchte jemand aussteigen!",
        "wash_done": "Blitzeblank!",
        "charge_full": "Der Bus ist voll geladen!",
        "loading_3d": "Einen Moment, die Stadt wird aufgebaut.",
        "home_confirm": "Ins Depot? Dann drück noch einmal!",
        "turn_confirm": "Wenden? Dann drück noch einmal!",
    }
    clips.update(fixed)
    return clips


async def synth_one(sem: asyncio.Semaphore, clip_id: str, text: str, keep: bool) -> tuple[str, str]:
    out_path = os.path.join(OUT_DIR, f"{clip_id}.mp3")
    if keep and os.path.exists(out_path) and os.path.getsize(out_path) > 400:
        return clip_id, text
    import edge_tts  # only needed when something is really recorded

    async with sem:
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH)
                await comm.save(out_path)
                if os.path.exists(out_path) and os.path.getsize(out_path) > 200:
                    return clip_id, text
            except Exception as exc:
                if attempt == 2:
                    raise RuntimeError(f"Failed clip {clip_id} ({text}): {exc}") from exc
                await asyncio.sleep(0.8 * (attempt + 1))
    return clip_id, text


async def main(only_missing: bool):
    os.makedirs(OUT_DIR, exist_ok=True)
    catalog = build_clip_catalog()
    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    old = {}
    if only_missing and os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as f:
            old = json.load(f)["clips"]
    sem = asyncio.Semaphore(8)
    # A clip whose text has changed is recorded again
    tasks = [synth_one(sem, cid, txt, old.get(cid, {}).get("text") == txt) for cid, txt in catalog.items()]
    done = await asyncio.gather(*tasks)

    # Build exact text -> clip_id lookup + stop lookup for effortless runtime playback
    stop_map = {}
    stops, termini, _ = read_routes()
    for stop in stops:
        sl = slugify(stop)
        stop_map[stop] = {
            "stop": f"stop_{sl}",
            "next": f"next_{sl}",
            "nextTerm": f"next_term_{sl}" if stop in termini else None,
            "arrTerm": f"arr_term_{sl}" if stop in termini else None,
        }

    manifest = {
        "voice": VOICE,
        "rate": RATE,
        "pitch": PITCH,
        "count": len(done),
        "clips": {cid: {"file": f"{cid}.mp3", "text": txt} for cid, txt in catalog.items()},
        "byText": {txt: cid for cid, txt in catalog.items()},
        "stops": stop_map,
    }
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    for name in os.listdir(OUT_DIR):  # recordings that nobody needs any more
        if name.endswith(".mp3") and name[:-4] not in catalog:
            os.remove(os.path.join(OUT_DIR, name))

    total_bytes = sum(
        os.path.getsize(os.path.join(OUT_DIR, f"{cid}.mp3")) for cid in catalog
    )
    print(f"SYNTH_DONE count={len(done)} total_kb={total_bytes // 1024}")


if __name__ == "__main__":
    asyncio.run(main("--only-missing" in sys.argv[1:]))
