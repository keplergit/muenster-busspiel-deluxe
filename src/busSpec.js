/**
 * Dimensions of the buses in metres, measured from the front bumper backwards.
 * Used by the 2D drawing, the 3D model and the boarding animation, so doors are always where people walk.
 */
const DOOR_W = 1.25;

const SPECS = {
  solo: { len: 12, doors: [1.12, 6.55], axles: [2.75, 8.6], joint: null, seatRows: [3.1, 4.0, 4.9, 7.9, 8.8, 9.7, 10.6] },
  gelenk: { len: 18, doors: [1.12, 6.2, 13.2], axles: [2.75, 8.6, 15.4], joint: [10.3, 11.5], seatRows: [3.1, 4.0, 4.8, 7.6, 8.5, 9.4, 12.0, 14.6, 15.5, 16.4] }
};

/** The bus origin (= position on the track) lies 6 m behind the front bumper. */
export const FRONT_M = 6;
/** The destination display shows district and stop below each other: "Mecklenbeck / Meckmannweg". */
export const signRows = (dest) => dest.split(/ (.+)/).filter(Boolean);
export const BODY = { half: 1.275, skirt: 0.3, roof: 3.02, winBottom: 1.36, winTop: 2.56, wheelR: 0.48 };

function splitPanes([from, to]) {
  const n = Math.max(1, Math.round((to - from) / 1.5));
  const w = (to - from) / n;
  return Array.from({ length: n }, (_, i) => [from + i * w + 0.035, from + (i + 1) * w - 0.035]);
}

for (const spec of Object.values(SPECS)) {
  spec.doorW = DOOR_W;
  const rear = spec.len - 0.45;
  // Door side: panes between the doors. Driver's side: one continuous band.
  const cuts = [...spec.doors.map((d) => [d - DOOR_W / 2 - 0.1, d + DOOR_W / 2 + 0.1])];
  if (spec.joint) cuts.push(spec.joint);
  cuts.sort((a, b) => a[0] - b[0]);
  const regions = [];
  let at = 0.4;
  for (const [a, b] of cuts) {
    if (a - at > 0.5) regions.push([at, a]);
    at = b;
  }
  regions.push([at, rear]);
  spec.panesRight = regions.flatMap(splitPanes);
  const left = spec.joint ? [[0.5, 1.8], [1.86, spec.joint[0]], [spec.joint[1], rear]] : [[0.5, 1.8], [1.86, rear]];
  spec.panesLeft = left.flatMap(splitPanes);
  // Window seats on the door side fill up first, so passengers are easy to spot.
  spec.seats = [
    ...spec.seatRows.map((d) => ({ d, x: 0.82 })),
    ...spec.seatRows.map((d) => ({ d, x: -0.82 }))
  ];
}

export const busSpec = (type) => (type === 'gelenk' ? SPECS.gelenk : SPECS.solo);
