# BusspielDeluxe: Critical Review and Overhaul Architecture

Stage 1 result. No file in `src/` was changed. Stage 2 implements section 3 in the order given there.

**How this was checked.** All modules in `src/` were read (`wheels.js` and `traffic3d.js` only in part). `npm test` passes 18/18 and `npm run build` works. The real game was run in headless Chrome at 1180×820, 390×844 and 844×390. All 277 voice clips, the three `.glb` files and all images were measured. Statements marked *(not run)* come from reading the code only. Nothing was tested on a real phone or tablet, with real touch, or by listening.

---

## 1. Executive critical findings

### 1.1 What is good and must survive

- `sim.js`, `state.js`, `track.js`, `traffic.js` are DOM-free, report through `emit()`, and are well tested. Keep this boundary.
- The **procedural 3D bus** is the best visual asset in the project: see-through windows, driver, passengers, working doors, LED signs, liveries, kneeling.
- `framing.js` keeps the bus visible on every screen shape. Portrait and landscape phones are both usable today.
- 3D pieces are streamed with a time budget; quality adapts to the frame rate.
- `onTap`/`bindHold` handle multi-touch and sliding fingers. The hint hand works without reading.

### 1.2 Broken or harmful today

| # | Sev. | Finding | Evidence |
|---|---|---|---|
| F1 | **Critical** | **The `.glb` trap is active.** `server.mjs` and `build.mjs` list every `*.glb` in `index.json`; `bus3d.js:_loadCustom` then replaces the bus, and `update()` (689–695) hides `tilt`, `rear` and all wheels. | Screenshots: blank destination sign, opaque windows, no doors, no driver. With the dino livery and donut rims chosen the bus stays light blue. Passengers walk into a closed wall. The claim in `generate_deluxe_models.py` that `index.json` stays clean is false. |
| F2 | **Critical** | **None of the new assets are used.** No reference to `public/assets` or `public/audio/voice` exists in `src/`; the game still speaks through `speechSynthesis`. | grep |
| F3 | High | **Speech is cut mid-word.** `say()` calls `cancel()` for anything of equal or higher priority. There is no queue. | `audio.js:311–333` |
| F4 | High | **Wrong destinations are announced.** See 1.3. | clips vs `routes.js` |
| F5 | High | **3D rims are hidden on the door side**, so the workshop reward is invisible. The arch box (`bus3d.js:340`, x = 0.98 ± 0.21) ends at 1.19 m; the rim surface lies at 1.155–1.18 m. When the bus kneels the box tilts out to about 1.215 m and also covers the hub. | zoomed screenshots + measured geometry |
| F6 | High | **Early taps are lost.** The start button is visible long before the module has run. With 6× CPU throttling and a slow connection: visible at 0.4 s, responsive at 1.6 s; a tap in between did nothing. | throttled run |
| F7 | High | **`setMode` can lock for good.** `switching` is only reset on the success path; an exception in between disables Start, Home and view switching. A slow 3D load shows a closed iris without any feedback. | `main.js:102–146` *(not run)* |
| F8 | Medium | **Announcement collides with the red light.** The stop is announced at 42 % (58.8 m of 140 m); the crossing's halt point is 59.5 m. "Nächster Halt", "Rot!", the quack and "Grün!" fight each other. | `sim.js` announce rule, `track.js:CROSSING_GAP_M` |
| F9 | Medium | **2D cyclists appear to ride on the bus roof**: the far cycle path lies exactly at roof height behind the bus. | 2D night screenshot |
| F10 | Medium | "Wenden" is one accidental tap and starts a sequence of about 11 s that cannot be skipped. Home also ends the ride with one tap. | `PHASE_SECONDS` |
| F11 | Medium | The gas hint says "Drück", but the pedal must be **held**. | `HINTS.gas`, `setGas` |
| F12 | Medium | In portrait the hint hand covers the rain button. | 390×844 screenshot |
| F13 | Medium | The depot LED says "Mecklenbeck", the same bus on the road says "Feldstiegenkamp". | screenshots |
| F14 | Medium | The 450 ms `setTimeout` after the gong is never cancelled, so an announcement can arrive in the depot. | `main.js:199` *(not run)* |
| F15 | Low | `server.mjs` has no MIME type for `.jpg` and `.mp3`, and `no-cache` without a validator downloads all assets again on every visit. | `server.mjs` |
| F16 | Low | `public/manifest.json` forces landscape although portrait works well. | file |
| F17 | Low | `cutAway()` removes a whole side of the street in one frame. | `world3d.js:431` |
| F18 | Low | First use of a track is O(items × samples) in `world3d._plan` and `topdown2d.decorate`; worst on line 8 with 42 stops. | *(not profiled)* |

### 1.3 Voice audit

**Inventory.** 277 clips, no missing files, no orphans, no slug collisions. There are **67** unique stops, not 58; every stop has `stop_`/`next_`, and all 11 termini have `next_term_`/`arr_term_`.

**Clips cannot be looked up by exact text.** Runtime strings are composed ("Zwei Fahrgäste. Super gemacht!"), and names differ from the spoken text ("Str.", "/", "5" vs "fünf"). Use clip ids.

**Every clip carries silence:** median 0.22 s at the start and 0.88 s at the end (902 s gross, 596 s net). Chaining files as they are gives gaps of about 1.1 s instead of 120 ms, so silence must be trimmed at runtime. Loudness varies by about 6 dB.

**Every spoken event and its clips:**

| Source | Event | Clips | Class |
|---|---|---|---|
| main 109 | no 3D | `only_2d` | announce |
| main 144 | departure | **needs new clips**: `line_X, to_T, good_ride` | announce |
| main 191 | terminus | `arr_term_S` | announce |
| main 194 | arrival | `stop_S` + `open_doors_prompt` (first two times) | announce |
| main 200 | next stop | `next_S` or `next_term_S` | announce |
| main 221 | doors while moving | `stop_first` | hint |
| main 230 | gas at unserved stop | `people_waiting` | hint |
| main 240/241 | served | `geschafft, praise_*` or `pax_n, praise_*` | announce |
| main 254 | missed | `missed_stop` (6.1 s, **re-record shorter**) | hint |
| people 21–23 | red light | `red_ducks`, `red_oma`, `red_kids` | **urgent** |
| main 263 | green | `green_go`, silent if gas is held | **urgent** |
| main 267–275 | break | `break_pee`/`break_cocoa`, `break_yummy`, `break_return`, `break_turn`, `break_back` | announce |
| main 289 | still boarding | `wait_boarding` | hint |
| main 316/329/337 | stars, gift, unlock | `five_stars`, `gift_for_you`, `unlock_*` | announce |
| main 359/371 | line, bus | `pick_route_X`, `bus_*` | ambient |
| main 390/395/437 | locked, livery, wheels | `lock_N`, `livery_*`, `tyre_*`, `rim_*` | ambient |
| main 479/485 | workshop | `workshop_open`, `workshop_done` | ambient |
| main 514 | track | `track_straight`, `track_real` | ambient |
| main 532/542 | wash, charge | `wash_start`, `charge_start` | ambient |
| main 618/619 | night, rain | `night_on/off`, `rain_on/off` | ambient |
| main 630 | announce button | `line_X, next_S`, or halted `line_X, haltestelle_word, stop_S` | announce |
| main 646 | camera | `cam_*` | ambient |
| main 824–826 | hints | `hint_gas`, `hint_doors`, `hint_brake` | hint |
| main 880 | emergency vehicles | `siren_*` | announce |

Clips that exist but are never triggered: `style_*`, `mode_*`, `cam_look_right`, `garbage_truck`, `green_drive`, `alle_aussteigen`, `endhaltestelle_word`.

**Wrong content.**
- `depart_17` says "nach Kinderhaus Schulzentrum", which is the **first** stop; the trip ends at Hauptbahnhof.
- `depart_16` says Mecklenbeck; the trip and the bus sign end at Feldstiegenkamp.
- Every return trip and every closed "Kurven" loop announces the outbound destination.
- Returning from the depot mid-trip says "fährt los" again.

**Missing clips (record in Stage 2):**
- `to_<terminus>` × 11 ("nach Hauptbahnhof."): the only gap that blocks correct speech
- `good_ride` "Gute Fahrt!", `continue_ride` "Weiter geht's!"
- `hint_gas_hold` "Halt das grüne Gaspedal gedrückt!"
- `missed_short` "Ups, vorbei! Macht nichts."
- `depot_hello` "Such dir einen Bus aus!", `hint_go` "Drück auf den grünen Pfeil!"
- `someone_wants_off` "Da möchte jemand aussteigen!"
- `wash_done` "Blitzeblank!", `charge_full` "Der Bus ist voll geladen!"
- `loading_3d` "Einen Moment, die Stadt wird aufgebaut."

### 1.4 Asset audit

| Asset | Verdict |
|---|---|
| `bus-*.glb` | Solid boxes: opaque window band, no doors, wheels poke through the body, wrong axle positions (2.55/9.35 m vs 2.75/8.6 m), no livery UVs; the Gelenkbus is one rigid piece. **Not usable as the bus.** |
| `storybook-day/night.jpg` | Charming, but houses, pavement and road are **baked in**. Not a drop-in parallax layer. The seam shows a ghost house (day) and a doubled lantern (night). Day and night differ in composition. |
| `storybook-depot.jpg` | Good hall. Floor line at 0.617 of the height while the game's floor is at 0.80–0.84. Wash brushes and charger are painted in **and** drawn by the game. Portrait cropping loses both. |
| `storybook-sky3d.jpg` | Good for 3D. Landscape only in the bottom 8 %. Day only. |
| `wimmel-*.png` | Attractive, but only 410–458 px wide (soft at DPR 2), white halo, blank signs on hbf/bakery/idenbrock, opaque white hole in the park swing, ground islands at the base. No lit windows for night. None for flats, market, eaves, station, charger. |
| `tex-brick/roof.jpg` | **Not seamless**: visible grid of ghosted lines. Already coloured, so multiplying by vertex colours darkens and tints twice. |
| `tex-grass.jpg` | Usable, repetitive. |

### 1.5 Honest visual verdict

- **2D side view:** clean and readable, but reads as clip art. The same two house shapes return constantly, there is a wide empty lawn band, and nothing but the bus has depth.
- **2D top view:** clear road and minimap, but every roof looks alike and landmarks depend on text labels.
- **3D:** strong. The weak points are F1, F5, the white-out of the far street, and the wide empty foreground in the side camera.
- **Depot:** functional and tappable, but sterile. This is where storybook gains the most.

---

## 2. Architecture

### 2.0 Module map

New: `voiceLines.js` (pure), `voiceQueue.js` (pure), `assets.js`, `visualStyle.js` (pure), `storybook2d.js`.
The rule stays: logic modules contain no DOM; renderers only read `state`.

### 2(a) Voice engine

**`src/voiceLines.js`, pure.** Maps game facts to clip ids. Same `slugify` as `synthesize_voices.py`. No manifest is loaded at runtime; a test guarantees that every id exists.

```js
export const slugify = (text) => …            // ä→ae ö→oe ü→ue ß→ss, NFKD, [^a-z0-9]+→_, max 48
export const LINES = {
  depart: (route, terminus, first) => first
    ? [`line_${slugify(route.id)}`, `to_${slugify(terminus)}`, 'good_ride'] : ['continue_ride'],
  arrived: (stop, lesson) => stop.isTerminus
    ? [`arr_term_${slugify(stop.name)}`]
    : [`stop_${slugify(stop.name)}`, ...(lesson ? ['open_doors_prompt'] : [])],
  next: (stop) => [`${stop.isTerminus ? 'next_term' : 'next'}_${slugify(stop.name)}`],
  served: (n, praise) => [...(n ? [`pax_${Math.min(n, 5)}`] : []), praise], …
};
export const routeAheadIds = (trip, idx, count = 3) => …
export const CORE = [ /* red_*, green_go, hint_*, praise_*, pax_*, open_doors_prompt */ ];
```

`toast(text)` must no longer speak its own text. New signature: `toast(text, { say: ids, cls, key, seconds })`. Praise becomes `{ id, text }` so that picture and voice always match.

**`src/voiceQueue.js`, pure scheduler with an injected clock.**

```js
createVoiceQueue({ now, start, fadeOut })  // → { push(u), tick(), clear(), speaking }
// u = { ids, cls: 'urgent'|'announce'|'hint'|'ambient', key, delayMs = 0, ttlMs }
```

| New ↓ | Something is playing | Queue |
|---|---|---|
| `urgent` | let the current clip end if ≤ 350 ms remain, otherwise fade 80 ms | cleared |
| `announce` | over `ambient`/`hint`: fade. Over `announce`/`urgent`: wait | waits, `ttl` 4 s |
| `hint` | dropped | never waits |
| `ambient` | replaces `ambient` (fade 60 ms, latest wins); otherwise dropped | never waits |

- At most **two** waiting utterances; an equal `key` replaces the older one. Expired entries are dropped silently.
- 120 ms between the clips of one utterance. Interruption inside an utterance prefers the clip boundary.
- `delayMs` replaces the `setTimeout` after the gong (F14). `clear()` runs on mode change and on `pause()`.
- Same `ambient` id within 400 ms is ignored, so mashing one button does not stutter.

**Playback in `audio.js`.**

- `voiceBus → limiter`, parallel to `master`. "Geräusche aus" must not mute the voice, and vice versa.
- Load: `fetch('./public/audio/voice/<id>.mp3')` → keep the bytes → `decodeAudioData` on demand. Decoded buffers in an LRU of 40 (all 277 would need about 173 MB). At most 3 parallel downloads.
- Trim after decoding: first/last sample above 0.01, plus 15 ms/40 ms margin; play with `start(when, offset, duration)`. Per-clip gain to a common RMS of 0.11, limited to 0.7–1.5.
- 8 ms fade-in; `fadeOut(ms)` as a gain ramp, then `stop()`.
- A clip that is not ready within 600 ms is skipped. Late speech is worse than none. Failures are silent and retried after 30 s.
- Ducking while speaking: `bed` to 0.35 and `fx` to 0.7, 80 ms attack, 350 ms release.
- Preload: `CORE` in idle time after the first frame; `routeAheadIds` on departure, arrival, turnaround and line choice; the current livery/wheel row when it opens. Never everything.
- Unlock: `ensure()` resumes for **any** state other than `running` (iOS also reports `interrupted`). Set `navigator.audioSession.type = 'playback'` where available, so the iPhone mute switch does not silence the game.
- Remove every trace of `speechSynthesis`, `SpeechSynthesisUtterance` and `germanVoice`.

**Announcement timing (F8), in `sim.js`:** if a crossing lies between the bus and the stop and has not been passed, announce when it clears (`lightGreen`) or at 42 %, whichever is later, and always by 80 %. The stop-request bell waits until 1.5 s after the announcement.

**Recording new clips.** Extend `synthesize_voices.py` with an `--only-missing` mode. It contacts Microsoft's `edge_tts` service with the phrase text only. If it is unreachable: use `depart_X` where the destination is right, otherwise `[line_X, good_ride]`, or `[line_X]` alone; never a wrong destination.

### 2(b) Assets and the dual visual style

**State.** `progress.visualStyle`, default `'storybook'`; `state.visualStyle` mirrors it. Unknown values fall back to the default. `setVisualStyle(style)` in `main.js` saves, updates both toggles, prefetches, plays `style_storybook`/`style_realistic`. Renderers compare the value per frame and cross-fade 300 ms; no reload, no interruption of the ride.

**Toggle for a child who cannot read.** Two picture tiles (a painted house, a photo-like bus), the active one with the yellow ring used elsewhere.
- Depot: under the round toy buttons, top left, two 52 px tiles. This area is free in all three tested layouts.
- Drive HUD: one 52 px button in the left column below the passenger/battery chips. The top row is full in portrait, and the right side belongs to the minimap and the look button.
- Also in the parents' corner.

**`src/assets.js`.**

```js
image(name)          // → HTMLImageElement when decoded, else null; starts loading on the first call
prefetch(names)      // idle, max 3 parallel
onReady(name, fn)    // for three.js textures
pattern(ctx, name, metres, pxPerMetre)   // cached CanvasPattern with setTransform
```
Contract: **every caller has a procedural fallback and draws it until the image is there.** A missing file changes the look, never the game.

**`src/visualStyle.js`**: one table per style with sky colours, haze, outline colour and width, grass/road/pavement colours, saturation, night veil, 3D light values. All renderers read from here, so palettes match across views.

**Asset pipeline** (`scripts/process_assets.py`). First copy the source images from the session folder into `art/source/` inside the repo; the script currently depends on a folder outside the project.
1. `storybook-*`: crop to the part above the pavement (day y < 715, night y < 760 of 900), feather the bottom 40 px, output as `*-skyline.webp` with alpha; replace the cross-fade by a minimum-cost vertical seam cut.
2. `wimmel-*`: un-premultiply edge pixels against white, erode alpha by 1 px, punch the swing hole, upscale 2× with Lanczos and light sharpening. Write `wimmel.json` with size, baseline and sign rectangles.
3. Night: derive `wimmel-*-lit.png` (glass pixels only, warm yellow), drawn additively.
4. `tex-brick/roof`: cut to a whole number of courses/tiles, then wrap. Additionally write a neutral version (`pixel / mean × 0.85`), so vertex colours still decide the hue.

#### Depot and wheel workshop (`depotView.js`)

- *Storybook:* anchor `storybook-depot.jpg` **by its floor line** (0.617) to the game's floor, not by cover-crop. Extend the floor colour downwards and the ceiling upwards. In portrait crop around the painted charger.
- The painted brushes and charger are the visible stations. In storybook do not draw the game's portal and charger body a second time; draw only what moves: foam, turning brush, cable, plug, battery. Where a station is cropped away, use the drawn one.
- 12 % light veil behind the bus, warm contact shadow, bus unchanged and sharp.
- *Realistic:* existing hall plus concrete floor with soft reflection of the bus, lamp light cones, wall pattern, tool board.
- Workshop: in both styles darken the hall by 35 %, keep swatches in DOM. Hit areas (`wheelAt`) do not change.
- Depot LED uses the real terminus (F13).

#### 2D side view (`renderer2d.js`, `scenery2d.js`, `storybook2d.js`)

Layers, back to front:

| Layer | Depth | Storybook | Realistic |
|---|---|---|---|
| Sky, sun, clouds | 0–0.05 | painted gradient; the moon is fixed to the **sky** | gradient, haze, stars |
| Skyline | 0.25 | `*-skyline.webp`, 25 % haze, base hidden by the meadow | existing hills and towers with aerial haze |
| Houses | 0.86 | `wimmel-*` | drawn houses with brick/roof patterns, plaster grain, window reflections |
| Trees, hedges, fences | 0.92–1 | painted outline | shaded crowns, soft shadow |
| Road, cycle path, pavement | 1 | warm flat colours with ink edge | asphalt grain, patches, wet reflections |
| Bus, people, traffic | 1 | bus with 2 px ink outline | glass gradient, LED glow, roof detail |
| Foreground grass/leaves | 1.15 | sparse, never over the bus or people | same |

Sprite anchoring: scale each sprite to the existing `spriteWidth(kind)` in metres, so spacing in `_row` stays valid. Place its **measured ground line** on `YY(Y.house)`; the island below it sinks behind the hedge strip.

| Sprite | Baseline / height | | Sprite | Baseline / height |
|---|---|---|---|---|
| bakery | 0.975 | | house-plaster | 0.978 |
| church | 0.976 | | idenbrock | 0.977 |
| hbf | 0.938 | | park | 0.956 |
| house-brick | 0.985 | | school | 0.931 |

- In storybook map `gable`→house-brick and `plaster`/`eaves`→house-plaster, varied by mirroring (never mirror signs) and ±6 % size. `flats`, `market`, `station`, `charger` stay drawn, with the storybook palette and ink outline.
- Blank signs get their text from the game ("Hauptbahnhof", "Bäckerei", "Idenbrockplatz").
- Start drawing one sprite width beyond the screen edge, so nothing pops in.
- F9: the far cycle path moves up so that riders are visible above the roof line with ground under them; if the layout has no room, riders behind the bus are faded to 0 while they overlap it.
- Sprite cache: LRU by bytes instead of clearing everything above 110 entries; build `lights` only at night.

#### 2D top view (`topdown2d.js`)

- *Storybook:* children's town map: cream paper, ink outlines, thick road edges, landmarks as `wimmel-*` "pop-up" pictures standing upright, big line-coloured H signs, little drawings (ducks, bikes, trees).
- *Realistic:* brick/roof/grass patterns in world coordinates, tree shadows, parked cars, solar panels, bus roof details.
- Run `decorate()` in slices of 4 ms per frame; draw the road first.

#### 3D (`textures3d.js`, `world3d.js`, `sky3d.js`, `renderer3d.js`)

Same geometry in both styles. Only textures, material values, light and sky change, so the live switch needs no rebuild.

| | Storybook | Realistic |
|---|---|---|
| Brick, roof, grass | existing painted canvases, lighter and more saturated | neutral `tex-*` maps + bump |
| Sky | panorama from `storybook-sky3d.jpg` | existing shader sky |
| Light | hemi × 1.15, sun × 0.85, warm shadows | hemi × 0.8, sun × 1.2, stronger reflections |
| Fog | cream-blue, starts later | current colour, starts at 110 m to reduce the white-out |
| Bus | matte paint, ink-like dark trim | clear paint, reflections on glass |

- Textures: `SRGBColorSpace`, `RepeatWrapping`, mipmaps, anisotropy 8. `repeat` follows from **real sizes** (count the courses in the finished tile; a brick course is 0.075 m) and must match the canvas it replaces.
- **No black flashes:** materials always start with the canvas map. When the image is decoded: create the texture, call `renderer.initTexture()`, then swap `material.map`. Both states have a map, so no shader is recompiled.
- Panorama: extra uniforms `pano`, `panoMix` in the dome shader; `u = atan(n.x, n.z) / 2π × 3`, `v` from `n.y`; linear filter without mipmaps, otherwise a line appears where `atan` wraps. Tint for rain, fade to the shader sky at night.
- `Sky3D.setMood` returns early and `_environment` caches by mood name; both keys must include the style.
- F17: fade the cut-away side over 250 ms with one shader uniform per side (ordered-dither discard). No transparency sorting, no recompile.

### 2(c) 3D buses: decision

**The procedural bus stays the bus. A Blender model may only ever be its outer skin.** Everything the child interacts with (doors, wheels, driver, passengers, signs, wipers, lights, kneeling, bellows, liveries) depends on parts and coordinates from `busSpec.js`. Replacing the whole bus loses the game; re-rigging all of it in Blender duplicates it.

**Step 1, required.**
1. Delete `_loadCustom`, the hide block and `customModel` from `bus3d.js`, and the `index.json` generation from `server.mjs` and `build.mjs`.
2. Move `bus-*.glb` and both generator scripts out of the shipped path (`blender/`), so that they are neither served nor built.
3. Fix F5: replace the arch box by an inner wall (x ≤ 0.88), a top and two end faces, **without an outer face**. Cut the floor slab (x up to 1.215) at the axles.
4. Improve the procedural body for the realistic style: rounded front and rear corners, door rubber, lamp housings, roof units, clear-coat paint.

**Step 2, optional, only after everything else is green.** Outer shell from Blender:
- `scripts/export-bus-spec.mjs` writes `blender/bus-spec.json` from `busSpec.js`. Blender reads its dimensions only from there.
- Output `public/models/shell-solo.glb` and `shell-gelenk.glb`; nodes `Shell_Front`, `Shell_Rear` (origin at the joint pivot). Real openings for windows, doors, wheel arches.
- Material slots `Paint_R`, `Paint_L`, `Paint_Front`, `Paint_Rear`, `Roof`, `Trim`, replaced by the game's materials. UVs identical to `sideWall`: right `1 − d/len`, left `d/len`, vertical `(y − 0.3) / (roof − 0.3)`.
- Loaded by explicit name, checked against `busSpec`; any deviation above 2 cm or a missing node keeps the procedural shell.
- Accept only if it looks clearly better in a side-by-side screenshot. Otherwise drop it; nothing else depends on it.

### 2(d) UX, gameplay, performance

**Starting and switching**
- F6: a tiny inline script in `index.html` remembers a tap on Start before the module is ready; `main.js` replays it. Buttons show their icons without JavaScript or stay hidden until ready.
- F7: `try/finally` around `setMode`. If 3D needs longer than 700 ms: open the iris on a friendly waiting picture and play `loading_3d`. After 12 s fall back to 2D.
- Home while driving: first tap wiggles the button and stops the bus gently; a second tap within 3 s goes to the depot. Same for Wenden (F10).
- During the break a tap anywhere advances to the next phase.

**Driving**
- Door button: ignore presses while the doors are moving (`doorAnim` between 0.05 and 0.95), so sounds cannot overlap.
- F11: use `hint_gas_hold`; the hand presses and **stays** down.
- F12: place the hand beside the button when another control lies above it.
- Gas released between stops: after 4 s standing, the pedal pulses again.
- Missed stop without assist: friendly short line, no penalty; waiting people wave.
- Return trips and closed loops use `currentTrip().stops.at(-1)` everywhere: voice, LED, toast.

**Performance budget:** 60 fps on a mid-range tablet, 30 fps minimum. 2D `maxDpr` 2 only if the frame time allows it, otherwise 1.5. No allocation of patterns, gradients or sprites inside a steady frame. `_plan` uses a grid lookup instead of scanning all samples, built in slices. Everything the game needs to start stays below 1.5 MB.

**Hosting:** MIME types for `.jpg`, `.webp`, `.mp3`; `ETag` with 304; long cache only for `/vendor`. `orientation: any` in the web manifest.

---

## 3. Stage 2 checklist

Run `npm test` after every block and look at screenshots after blocks B, D, E, F. Keep to `node --test` with `*.test.mjs` (existing convention). No native packages.

### Block A: stop the damage
- [ ] `src/bus3d.js`: remove custom model code; fix wheel arches and floor (F1, F5)
- [ ] `server.mjs`, `build.mjs`: remove `index.json`; exclude old `.glb`; MIME, `ETag` (F15)
- [ ] move `public/models/bus-*.glb`, `blender-manifest.json` to `blender/legacy/`
- [ ] `src/main.js`, `index.html`: `try/finally`, early tap, 3D waiting state (F6, F7)
- [ ] `public/manifest.json`: orientation (F16)

### Block B: voice
- [ ] `scripts/synthesize_voices.py`: `--only-missing`, clips from 1.3; run; check that old clips are unchanged
- [ ] `src/voiceLines.js`, `src/voiceQueue.js` with tests **first**
- [ ] `src/audio.js`: loader, trimming, gain, LRU, voice bus, ducking, unlock; delete `speechSynthesis`
- [ ] `src/people.js`: `say` text → `clip` id
- [ ] `src/main.js`: all 40-odd calls to `LINES`; `toast` never speaks by itself; gong via `delayMs` (F3, F4, F11, F13, F14)
- [ ] `src/sim.js`: announcement after the crossing, door debounce (F8)

### Block C: style foundation
- [ ] `scripts/process_assets.py`, `art/source/`: new outputs from 2(b)
- [ ] `src/assets.js`, `src/visualStyle.js`, `src/progress.js`, `src/state.js`
- [ ] `index.html`, `src/icons.js`, `src/styles.css`, `src/main.js`: both toggles and parents' setting

### Block D: 2D
- [ ] `src/depotView.js`: both halls, workshop, real terminus
- [ ] `src/storybook2d.js`, `src/scenery2d.js`, `src/renderer2d.js`: layers, anchoring, night, F9, cache
- [ ] `src/bus2d.js`: outline / glass and LED per style
- [ ] `src/topdown2d.js`: both maps, sliced `decorate`

### Block E: 3D
- [ ] `src/textures3d.js`, `src/world3d.js`, `src/buildings3d.js`: style textures, swap without flash, fade-out, faster `_plan`
- [ ] `src/sky3d.js`, `src/renderer3d.js`: panorama, light values, style in the cache keys
- [ ] `src/bus3d.js`: realistic body details, paint per style

### Block F: child-proofing and finish
- [ ] `src/main.js`, `src/sim.js`, `src/styles.css`: two-tap Home/Wenden, skippable break, hint hand, layouts
- [ ] `README.md`: voice, styles, asset pipeline, sources
- [ ] Optional: Blender shell (2c, step 2)

If something has to be cut, cut in this order: Blender shell, foreground layer, lit night windows, top-view pop-ups.

### Tests to add

| File | Checks |
|---|---|
| `test/voice-lines.test.mjs` | Every id from `LINES` for **all routes × both tracks × both directions × all stops**, all liveries, tyres, rims, walker groups exists in the manifest and as a file. `slugify` equals the Python result for all 67 stops. The announced destination equals the last stop of the trip. No slug collides with fixed ids such as `stop_first`. |
| `test/voice-queue.test.mjs` | Fake clock: never two clips at once; 120 ms gap; urgent interrupts and clears; hints are dropped; 50 pushes in 2 s leave ≤ 2 waiting; expired entries never play; `clear()` stops delayed entries. |
| `test/no-speech-synthesis.test.mjs` | No `speechSynthesis`/`SpeechSynthesisUtterance` in `src/` or `index.html`. |
| `test/assets.test.mjs` | Every referenced file exists; baseline table complete; a missing image returns `null` and does not throw; seam error of `tex-*` below a limit. |
| `test/style.test.mjs` | Unknown style → default; old save without the field works; both style tables have identical keys. |
| `test/bus3d.test.mjs` | Wheel arch: nothing of the body lies outside the rim plane within the rim radius, also when kneeling. No custom model path remains. Shell check, if built. |
| `test/sim.test.mjs` (extend) | Announcement never between "red" and "green"; door mashing causes one open/close per movement; skipping the break ends in a valid state; Wenden at any position keeps the stop order. |
| `test/build.test.mjs` | `node build.mjs` into a temporary folder: every path used by `index.html` and `assets.js` exists; no `bus-*.glb`. |

### Final verification
1. `npm test` and `npm run build`; start the build output with a static server.
2. Headless Chrome, zero console errors: {depot, workshop, 2D straight, 2D curves, 3D straight, 3D curves} × {storybook, realistic} × {day, night, rain} at 1180×820; key screens also at 390×844 and 844×390.
3. Switch style ten times during a ride: no black frame, bus position unchanged.
4. Block `/public/assets/*` and `/public/audio/*`: the game must remain fully playable.
5. Full trip there and back on lines 16, 17 and 8, comparing the log of clip ids with the stops shown.
6. **For a person:** listen to the voice, and try it on a real iPhone/iPad and Android tablet with the mute switch on. This cannot be verified automatically.
