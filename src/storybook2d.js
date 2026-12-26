/** The painted backdrop of the picture book: Kinderhaus by day and in the evening, one endless picture. */
import { image } from './assets.js';
import { makeCanvas, vGrad } from './draw2d.js';
import { isWinter } from './visualStyle.js';

const DEPTH = 0.22; // far away: moves slowly
let tile = null;

/** Brings the picture to the size of the screen once: soft upper edge, some haze, grey in the rain. */
function backdrop(name, h, rain) {
  const pic = image(name);
  if (!pic) return null;
  const key = `${name}_${h}_${rain}`;
  if (tile?.key === key) return tile;
  const c = makeCanvas((h * pic.naturalWidth) / pic.naturalHeight, h);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(pic, 0, 0, c.width, h);
  const night = name.endsWith('night');
  g.globalCompositeOperation = 'source-atop';
  if (rain) {
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = 'rgba(128,128,128,.55)';
    g.fillRect(0, 0, c.width, h);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = night ? '#7d88a4' : '#b4c0c9';
    g.fillRect(0, 0, c.width, h);
    g.globalCompositeOperation = 'source-over';
  }
  // Air between here and there: keeps the front row of houses apart from the picture
  g.fillStyle = night ? vGrad(g, h * 0.3, h, 'rgba(40,52,100,.1)', 'rgba(40,52,100,.42)') : vGrad(g, h * 0.3, h, 'rgba(255,248,230,.08)', 'rgba(255,248,230,.44)');
  g.fillRect(0, 0, c.width, h);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = vGrad(g, 0, h * 0.24, '#000', 'rgba(0,0,0,0)');
  g.fillRect(0, 0, c.width, h * 0.24);
  tile = { key, canvas: c };
  return tile;
}

/** The picture for this world and time of day. */
export const skylineName = (style, night) => `${isWinter(style) ? 'snow' : 'storybook'}-skyline-${night ? 'night' : 'day'}`;

/** Returns false as long as the picture is not there: then the drawn towers appear instead. */
export function paintedSkyline(ctx, W, horizon, pxm, travelled, { night, rain, visualStyle }) {
  const h = Math.round(Math.min(horizon * 0.94, 13 * pxm));
  const back = backdrop(skylineName(visualStyle, night), h, rain);
  if (!back) return false;
  const w = back.canvas.width;
  const off = (((travelled * DEPTH * pxm) % w) + w) % w;
  for (let x = -Math.round(off); x < W; x += w) ctx.drawImage(back.canvas, x, Math.round(horizon - h + pxm * 0.25));
  return true;
}
