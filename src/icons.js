/** Hand-drawn icons (48x48), so everything looks the same on every tablet and no reading is needed. */
const O = '#17324d'; // outline colour
const s = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">${body}</svg>`;
const line = `stroke="${O}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;

export const ICONS = {
  home: s(`<path d="M5 24 24 8l19 16" fill="none" stroke="#e2452f" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 23 24 11.5 38 23v17a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2z" fill="#fff4dc" ${line}/><rect x="16" y="26" width="16" height="16" rx="2" fill="#1b7fd1" ${line}/><path d="M18 32h12M18 37h12" stroke="#bfe3ff" stroke-width="2"/>`),
  camera: s(`<rect x="4" y="14" width="40" height="27" rx="6" fill="#3d5a78" ${line}/><path d="M16 14l3-6h10l3 6" fill="#3d5a78" ${line}/><circle cx="24" cy="27" r="9.5" fill="#fff" ${line}/><circle cx="24" cy="27" r="5.5" fill="#38a8f0"/><circle cx="22" cy="25" r="1.8" fill="#fff"/><circle cx="38" cy="20" r="2" fill="#ffd200"/>`),
  picture: s(`<rect x="4" y="8" width="40" height="32" rx="5" fill="#a9ddff" ${line}/><circle cx="35" cy="16" r="4" fill="#ffd200"/><path d="M6 36 17 22l8 9 6-6 11 11v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#4fae52"/><rect x="4" y="8" width="40" height="32" rx="5" fill="none" ${line}/>`),
  cube: s(`<path d="M24 4 42 14v20L24 44 6 34V14z" fill="#38a8f0" ${line}/><path d="M24 4 42 14 24 24 6 14z" fill="#a9ddff" ${line}/><path d="M24 24v20L6 34V14z" fill="#1b7fd1" ${line}/>`),
  gear: s(`<path d="M20.5 4h7l1.2 5.2 4 1.7 4.6-2.8 4.9 5-2.8 4.5 1.7 4 5.2 1.3v7l-5.2 1.2-1.7 4 2.8 4.6-5 4.9-4.5-2.8-4 1.7L27.5 48h-7l-1.2-5.5-4-1.7-4.6 2.8-4.9-5 2.8-4.5-1.7-4L2 28.9v-7l5-1.3 1.7-4L6 12.1l5-5 4.5 2.8 4-1.7z" transform="translate(1.7 1) scale(.93)" fill="#c3cfdb" ${line}/><circle cx="24" cy="25" r="7" fill="#fff" ${line}/>`),
  doors: s(`<rect x="6" y="5" width="36" height="38" rx="5" fill="#ffd200" ${line}/><rect x="11" y="10" width="11" height="28" rx="2" fill="#d8f1ff" ${line}/><rect x="26" y="10" width="11" height="28" rx="2" fill="#d8f1ff" ${line}/><path d="M17.5 20.5 14 24l3.5 3.5M30.5 20.5 34 24l-3.5 3.5" fill="none" stroke="#e2452f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
  horn: s(`<path d="M9 19h8l17-10v30L17 29H9a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z" fill="#ffb01f" ${line}/><path d="M12 29l3 11h6l-3-11" fill="#e2452f" ${line}/><path d="M39 17c3 4 3 10 0 14" fill="none" ${line}/>`),
  light: s(`<path d="M22 11c-9 0-16 6-16 13s7 13 16 13c3-4 4-8 4-13s-1-9-4-13z" fill="#fff3a6" ${line}/><path d="M31 14l12-4M32 21l12-1M32 28l12 1M31 35l12 4" stroke="#ffb01f" stroke-width="3.6" stroke-linecap="round"/>`),
  blinker: s(`<path d="M20 9v8h-2v14h2v8L4 24z" fill="#ffa31a" ${line}/><path d="M28 9v8h2v14h-2v8l16-15z" fill="#ffa31a" ${line}/>`),
  moon: s(`<path d="M30 5a19 19 0 1 0 13 26A16 16 0 0 1 30 5z" fill="#ffe27a" ${line}/><path d="M38 9l1.5 3.5L43 14l-3.5 1.5L38 19l-1.5-3.5L33 14l3.5-1.5z" fill="#fff"  stroke="${O}" stroke-width="1.5"/>`),
  rain: s(`<path d="M14 28a8 8 0 0 1 0-16 11 11 0 0 1 21-1 8.5 8.5 0 0 1 0 17z" fill="#e8f4ff" ${line}/><path d="M15 34l-3 7M25 34l-3 7M35 34l-3 7" stroke="#38a8f0" stroke-width="4" stroke-linecap="round"/>`),
  speaker: s(`<path d="M7 18h8l11-9v30l-11-9H7a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" fill="#5bc0f8" ${line}/><path d="M32 17c3 4 3 10 0 14M38 12c6 7 6 17 0 24" fill="none" stroke="#e2452f" stroke-width="3.4" stroke-linecap="round"/>`),
  turn: s(`<path d="M12 41V20a11 11 0 0 1 22 0v9" fill="none" stroke="${O}" stroke-width="10" stroke-linecap="round"/><path d="M12 41V20a11 11 0 0 1 22 0v9" fill="none" stroke="#42c06a" stroke-width="5.5" stroke-linecap="round"/><path d="M24 28h20L34 41z" fill="#42c06a" ${line}/>`),
  eye: s(`<path d="M3 24c6-10 13-14 21-14s15 4 21 14c-6 10-13 14-21 14S9 34 3 24z" fill="#fff" ${line}/><circle cx="29" cy="24" r="8" fill="#1b7fd1" ${line}/><circle cx="31" cy="22" r="2.5" fill="#fff"/>`),
  star: s(`<path d="M24 3.5l6.2 13 14.3 1.8-10.5 9.9 2.7 14.2L24 35.5l-12.7 6.9L14 28.2 3.5 18.3l14.3-1.8z" fill="#ffd200" ${line}/><path d="M17 20l3-.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
  gift: s(`<rect x="7" y="20" width="34" height="23" rx="3" fill="#e2452f" ${line}/><rect x="4" y="13" width="40" height="9" rx="3" fill="#ff6a50" ${line}/><path d="M20 13h8v30h-8z" fill="#ffd200" ${line}/><path d="M24 13C14 12 12 3 18 4c4 .5 6 9 6 9s2-8.5 6-9c6-1 4 8-6 9z" fill="#ffd200" ${line}/>`),
  play: s(`<path d="M14 8c0-2 2-3 4-2l22 15c2 1.5 2 4 0 5.5L18 42c-2 1-4 0-4-2z" fill="#fff"/>`),
  wheel: s(`<circle cx="24" cy="24" r="20" fill="#3a4450" ${line}/><circle cx="24" cy="24" r="12.5" fill="#e6ecf1" ${line}/><path d="M24 21.5v-8M26.4 23.2l7.6-2.4M25.5 26l4.7 6.5M22.5 26l-4.7 6.5M21.6 23.2 14 20.8" stroke="#7c8a97" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="24" r="4" fill="#ffd200" ${line}/>`),
  wash: s(`<path d="M24 5c7 9 12 15 12 22a12 12 0 0 1-24 0c0-7 5-13 12-22z" fill="#5bc0f8" ${line}/><circle cx="38" cy="12" r="5" fill="#fff" ${line}/><circle cx="9" cy="14" r="4" fill="#fff" ${line}/><path d="M18 28a6 6 0 0 0 5 6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
  charge: s(`<rect x="7" y="13" width="31" height="22" rx="5" fill="#fff" ${line}/><path d="M38 19h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-3z" fill="#fff" ${line}/><path d="M26 6 14 26h8l-3 16 14-21h-9z" fill="#42c06a" ${line}/>`),
  lock: s(`<path d="M15 22v-6a9 9 0 0 1 18 0v6" fill="none" stroke="${O}" stroke-width="5"/><rect x="9" y="21" width="30" height="21" rx="5" fill="#ffd200" ${line}/><circle cx="24" cy="30" r="3" fill="${O}"/><path d="M24 31v5" ${line}/>`),
  check: s(`<circle cx="24" cy="24" r="20" fill="#42c06a" ${line}/><path d="M14 25l7 7 13-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`),
  close: s(`<path d="M12 12l24 24M36 12 12 36" stroke="${O}" stroke-width="6" stroke-linecap="round"/>`),
  people: s(`<circle cx="24" cy="14" r="8" fill="#f5cda7" ${line}/><path d="M9 42c0-10 6-17 15-17s15 7 15 17z" fill="#e2452f" ${line}/>`),
  road: s(`<path d="M17 5h14l12 38H5z" fill="#5a6b7c" ${line}/><path d="M24 9v6M24 21v7M24 34v7" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>`),
  curves: s(`<path d="M12 43C12 30 36 31 36 19S20 13 20 5" fill="none" stroke="${O}" stroke-width="15"/><path d="M12 43C12 30 36 31 36 19S20 13 20 5" fill="none" stroke="#5a6b7c" stroke-width="10"/><path d="M12 43C12 30 36 31 36 19S20 13 20 5" fill="none" stroke="#fff" stroke-width="2.2" stroke-dasharray="5 4"/>`),
  magnet: s(`<path d="M8 8v17a16 16 0 0 0 32 0V8H29v17a5 5 0 0 1-10 0V8z" fill="#e2452f" ${line}/><path d="M8 8h11v8H8zM29 8h11v8H29z" fill="#fff" ${line}/>`),
  voice: s(`<path d="M6 10h36a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H22l-10 9v-9H6a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" fill="#fff" ${line}/><path d="M14 20v5M20 17v11M26 19v7M32 16v13" stroke="#1b7fd1" stroke-width="3.4" stroke-linecap="round"/>`),
  tempo: s(`<path d="M5 34a19 19 0 0 1 38 0z" fill="#fff" ${line}/><path d="M24 34 34 21" stroke="#e2452f" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="34" r="4" fill="${O}"/>`),
  screen: s(`<path d="M6 17V8a2 2 0 0 1 2-2h9M31 6h9a2 2 0 0 1 2 2v9M42 31v9a2 2 0 0 1-2 2h-9M17 42H8a2 2 0 0 1-2-2v-9" fill="none" stroke="#1b7fd1" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`),
  reset: s(`<path d="M39 24a15 15 0 1 1-5-11" fill="none" stroke="#e2452f" stroke-width="5" stroke-linecap="round"/><path d="M36 4v11H25z" fill="#e2452f"/>`),
  // An open picture book with a painted house, and a photo of a bus with a glossy highlight
  storybook: s(`<path d="M24 13C18 8 10 7 4 9v29c6-2 14-1 20 4 6-5 14-6 20-4V9c-6-2-14-1-20 4z" fill="#fff6dc" ${line}/><path d="M24 13v29" ${line}/><path d="M9 25l5.5-6 5.5 6v8H9z" fill="#e2744f" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/><path d="M13 33v-4.5h3V33" fill="#ffd200"/><circle cx="35" cy="18" r="3.6" fill="#ffc21f"/><path d="M28 33c1-7 5-7 6-3 2-4 6-3 6 3z" fill="#6fb35a" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/>`),
  realistic: s(`<rect x="3" y="7" width="42" height="34" rx="4" fill="#fff" ${line}/><path d="M7 11h34v26H7z" fill="#4d9fdc"/><path d="M7 28h34v9H7z" fill="#596068"/><path d="M11 17h23a4 4 0 0 1 4 4v10H11z" fill="#0a66b7"/><path d="M13 19.5h20a2.5 2.5 0 0 1 2.5 2.5v2.5H13z" fill="#14222f"/><path d="M15 19.5h5l-4 5h-3z" fill="#cfe9f8"/><path d="M11 28.5h27" stroke="#fff" stroke-width="1.6"/><circle cx="17" cy="32" r="3.3" fill="#14181c"/><circle cx="32" cy="32" r="3.3" fill="#14181c"/><circle cx="17" cy="32" r="1.4" fill="#dfe6eb"/><circle cx="32" cy="32" r="1.4" fill="#dfe6eb"/><path d="M30 11h7L22 28h-4z" fill="#fff" opacity=".35"/>`),
  hand: s(`<path d="M19 44c-5-4-9-10-12-15-1.5-3 2-5.5 4.5-3l4.5 4.5V9c0-4 6-4 6 0v13l1-1c1.5-2 5-1.5 5.5 1 1.5-1.5 5-1 5.5 1.5 2-1 5 0 5 3V33c0 5-2 8-4 11z" fill="#fff" ${line}/>`)
};

export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = ICONS[el.dataset.icon] || '';
  });
}
