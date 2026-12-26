/** The two looks of the whole game. Everything that differs by colour or mood is listed here once. */
export const STYLES = ['storybook', 'realistic'];

/** Damaged or unknown entries become the picture book. */
export const styleOf = (value) => (STYLES.includes(value) ? value : STYLES[0]);
export const otherStyle = (style) => (styleOf(style) === 'storybook' ? 'realistic' : 'storybook');

/** Both styles have exactly the same keys (checked by a test). [top, bottom] = gradient. */
export const LOOK_2D = {
  storybook: {
    ink: 'rgba(58,44,38,.82)',
    inkWidth: 3.4, // cm
    sky: { day: ['#79bfe2', '#c9e4ea', '#f4f1e4'], rain: ['#8fa3b0', '#b4c0c8', '#d9dcd6'], night: ['#22365c', '#435a7c', '#b3988a'], nightRain: ['#1b2740', '#33435e', '#5d6675'] },
    sun: ['#fff3b0', '#ffd34d'],
    haze: 0.3,
    lawn: ['#a9cf7a', '#7fb556'],
    lawnRain: ['#93b478', '#6f9a55'],
    verge: ['#93c262', '#6fa648'],
    walk: '#e9d9bc',
    walkJoint: 'rgba(122,92,62,.34)',
    curb: ['#f6ecd8', '#bfae92'],
    bike: ['#d9795f', '#c25f48'],
    road: ['#8d8b8c', '#7b797c'],
    roadRain: ['#74757c', '#606269'],
    line: '#fffaf0',
    far: '#e2d3b8',
    night: 'rgba(16,24,68,.58)',
    lamp: '255,214,130'
  },
  realistic: {
    ink: 'rgba(0,0,0,0)',
    inkWidth: 0,
    sky: { day: ['#2f7fcb', '#7fb9e4', '#dcebf2'], rain: ['#66747f', '#94a1aa', '#c2cacf'], night: ['#040916', '#101d3a', '#33466b'], nightRain: ['#060a13', '#141c2a', '#2b3442'] },
    sun: ['#ffffff', '#fff1b8'],
    haze: 0.42,
    lawn: ['#83ab58', '#5c8a3c'],
    lawnRain: ['#6a8f4f', '#4b7238'],
    verge: ['#6f9a48', '#527d35'],
    walk: '#bab7b0',
    walkJoint: 'rgba(40,40,45,.26)',
    curb: ['#d5d3cd', '#8d8b86'],
    bike: ['#a84b3d', '#93402f'],
    road: ['#54585d', '#43474c'],
    roadRain: ['#3f454c', '#2f343a'],
    line: '#eceae2',
    far: '#a9a69f',
    night: 'rgba(5,11,34,.64)',
    lamp: '255,206,128'
  }
};

/** `moods` changes single values of the times of day in sky3d.js; bus = surface of paint. */
export const LOOK_3D = {
  storybook: {
    panorama: true,
    moods: {
      day: { top: '#5aa6d8', mid: '#a5d3e6', low: '#eef0dc', fog: '#dfe9dc', hemi: 2.3, hemiSky: '#fff6e4', hemiGround: '#c6bd92', sun: 2.15, sunColor: '#ffe9bd', horizon: '#f6f3dc', cloudA: 0 },
      rain: { top: '#8797a3', mid: '#b3bfc4', low: '#dcded2', fog: '#cdd3ce', hemiSky: '#eeeadd', horizon: '#c6c9bd' },
      night: { top: '#1b2c56', mid: '#39497a', low: '#8a6f7c', fog: '#3b4168', hemi: 1.35, hemiSky: '#b9b4e0', horizon: '#4a4d74', cloud: '#6a6794' },
      nightRain: { top: '#1c2744', mid: '#2f3b5c', low: '#4c5068', fog: '#30374f' }
    },
    bus: { roughness: 0.82, metalness: 0, clearcoat: 0, env: 0.35 },
    roadRough: 0.98,
    macro: 0.16,
    leaves: [0.16, 2.2]
  },
  realistic: {
    panorama: false,
    moods: {
      day: { top: '#2873c4', mid: '#86bde6', low: '#dbe8ee', fog: '#c9dae3', hemi: 1.7, hemiSky: '#dcebfb', hemiGround: '#8f9478', sun: 3.1, sunColor: '#fff1da', horizon: '#dfe8ea', env: 1 },
      rain: { hemi: 2.0, hemiSky: '#d3dde4', hemiGround: '#7f8878', env: 0.85 },
      night: { top: '#050b1e', mid: '#121f42', low: '#2b3860', fog: '#1a2542', hemi: 0.85, sun: 0.6, env: 0.35, horizon: '#273352' },
      nightRain: { top: '#080d1a', mid: '#121a2e', low: '#1e283e', fog: '#161e33', hemi: 0.8, env: 0.4 }
    },
    bus: { roughness: 0.34, metalness: 0.05, clearcoat: 1, env: 1 },
    roadRough: 0.94,
    macro: 0.34,
    leaves: [0.5, 6]
  }
};
