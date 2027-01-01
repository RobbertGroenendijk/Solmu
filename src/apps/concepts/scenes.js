// The pictures of the example, drawn as SVG so that they take little room: { name, w, h, draw }.
const ridge = (seed, high, low, color) => { const points = Array.from({ length: 9 }, (_, i) => `${i * 120} ${Math.round(low - (low - high) * Math.abs(Math.sin(seed + i * 1.7)))}`); return `<path d="M0 600L${points.join('L')}L960 600z" fill="${color}"/>`; };
const soft = (y, by, color) => `<path d="M0 ${y}Q240 ${y - by} 480 ${y}T960 ${y}V600H0z" fill="${color}"/>`;
const tower = (x, y, s, wall, roof, light) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30 0L-24 -150H24L30 0z" fill="${wall}"/><path d="M-36 -150H36V-176H-36z" fill="${wall}"/><path d="M-44 -176L0 -232L44 -176z" fill="${roof}"/><path d="M-7 -128h14v26h-14zM-22 -168h12v12h-12zM10 -168h12v12h-12zM-10 -36h20V0h-20z" fill="${light}"/></g>`;
const river = (color) => `<path d="M300 420C400 450 330 490 450 510S560 560 640 600H470C440 570 380 560 340 520S250 450 300 420z" fill="${color}"/>`;
const trees = (spots, color) => spots.map(([x, y, s]) => `<path d="M${x - 16 * s} ${y}L${x} ${y - 62 * s}L${x + 16 * s} ${y}z" fill="${color}"/>`).join('');
const WOOD = [[90, 520, 1.2], [130, 536, 1], [180, 515, 0.8], [840, 540, 1.3], [890, 520, 1], [230, 545, 0.9]];
const sky = (a, b) => `<linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><rect width="960" height="600" fill="url(#g)"/>`;
/** The valley in other colours: two for the sky, three for the hills from far to near, and one for the river. */
const view = (from, to, [far, mid, near], water, sun, wall, roof, light, more = '') => `${sky(from, to)}${sun}${ridge(0.4, 170, 340, far)}${ridge(1.9, 270, 400, mid)}${tower(735, 428, 0.85, wall, roof, light)}${soft(440, 40, near)}${river(water)}${trees(WOOD, mid)}${more}`;
const disc = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const scatter = (n, draw) => Array.from({ length: n }, (_, i) => draw((i * 197) % 960, (i * 331) % 600, i)).join('');
/** One tower on paper. */
const sketch = (shape, paper = '#e9e2d0') => `<rect width="480" height="600" fill="${paper}"/><path d="M40 520H440" stroke="#8a7f68" stroke-width="5"/>${shape}`;
const stones = '<path d="M176 440h30m44 -50h34m-96 -70h30m40 -60h30m-70 -50h30" stroke="#8a7f68" stroke-width="5"/>';
const swatch = (k, color) => `<rect x="${40 + (k % 3) * 300}" y="${50 + Math.floor(k / 3) * 270}" width="280" height="230" rx="10" fill="${color}"/>`;

export const SCENES = {
  valley: { name: 'Valley', w: 960, h: 600, draw: view('#f7c58b', '#fbe6c2', ['#c98a7a', '#8f5f6d', '#57445f'], '#a9cfe0', disc(465, 165, 46, '#fff6da'), '#4a3a50', '#9c4a4a', '#ffe7a8', '<path d="M40 350q90 -46 180 0t150 6v34H40z" fill="#fff" opacity=".35"/>') },
  night: { name: 'Night', w: 960, h: 600, draw: view('#0f1838', '#33477a', ['#26345f', '#1b2749', '#121a33'], '#4d6ea8', `${scatter(40, (x, y) => disc(x, y * 0.5, 1.8, '#fff'))}${disc(250, 120, 38, '#f4f1dc')}`, '#0c1226', '#1b2240', '#ffd76a') },
  autumn: { name: 'Autumn', w: 960, h: 600, draw: view('#dfe6e2', '#f4ead2', ['#d49a5c', '#b8633a', '#7a3d2c'], '#8fb3b8', disc(700, 130, 40, '#fff9e6'), '#5a4038', '#8c3b2a', '#f3d9a0', scatter(50, (x, y) => `<ellipse cx="${x * 0.5}" cy="${440 + y * 0.25}" rx="7" ry="4" fill="#f0a63c"/>`)) },
  snow: { name: 'Snow', w: 960, h: 600, draw: view('#c9d8e6', '#eef3f7', ['#b7c8d8', '#dfe8ef', '#f7fafc'], '#9fc0d6', '', '#5f6f82', '#eef3f7', '#ffe7a8', scatter(70, (x, y) => disc(x, y, 4, '#fff'))) },
  storm: { name: 'Storm', w: 960, h: 600, draw: view('#3c444f', '#77828c', ['#4f5a63', '#39434b', '#262e35'], '#5d7480', '', '#1d2429', '#2b3238', '#ffe7a8', `<path d="M560 0L500 150h46L470 320" stroke="#fff3b0" stroke-width="9" fill="none"/>${scatter(60, (x, y) => `<path d="M${x} ${y}l-10 34" stroke="#c6d3dc" stroke-width="2" opacity=".6"/>`)}`) },
  tower: { name: 'Watchtower', w: 960, h: 700, draw: `<g transform="scale(1 1.17)">${sky('#8fc7e8', '#e2f1f2')}${ridge(2.6, 300, 430, '#7fae8c')}${soft(500, 46, '#4d8f6a')}</g>${tower(480, 620, 2.3, '#b9a98c', '#a8483f', '#3a3230')}${trees([[180, 650, 2], [250, 670, 1.5], [760, 660, 2.2]], '#2f6a4c')}` },
  round: { name: 'Round', w: 480, h: 600, draw: sketch(`<path d="M150 520V220a90 34 0 0 1 180 0V520z" fill="#c9bda2" stroke="#5a5040" stroke-width="7"/><path d="M130 220a110 44 0 0 1 220 0L240 90z" fill="#a8483f" stroke="#5a5040" stroke-width="7"/><path d="M215 520v-70a25 25 0 0 1 50 0v70z" fill="#5a5040"/>${stones}`) },
  broken: { name: 'Ruin', w: 480, h: 600, draw: sketch(`<path d="M150 520V250l34 -46 30 54 40 -80 32 74 44 -20V520z" fill="#b5ab95" stroke="#5a5040" stroke-width="7"/><path d="M205 520v-130l34 -20 32 24v126z" fill="#c9d3c4" stroke="#5a5040" stroke-width="5"/><path d="M90 520l26 -30 30 30zM340 520l34 -40 30 40z" fill="#b5ab95" stroke="#5a5040" stroke-width="5"/>`, '#c9d3c4') },
  square: { name: 'Square', w: 480, h: 600, draw: sketch(`<path d="M150 520V190h180v330z" fill="#c9bda2" stroke="#5a5040" stroke-width="7"/><path d="M132 190v-60h36v26h36v-26h72v26h36v-26h36v60z" fill="#c9bda2" stroke="#5a5040" stroke-width="7"/><path d="M212 520v-76h56v76zM226 260h28v50h-28z" fill="#5a5040"/>${stones}`, '#c3cfd9') },
  bridge: { name: 'Bridge', w: 960, h: 600, draw: `${sky('#a8d3e0', '#eaf3e6')}${ridge(3.3, 220, 360, '#8fb59a')}${soft(430, 30, '#5d8f6e')}<path d="M0 480H960V600H0z" fill="#6fa9c2"/><path d="M120 470Q480 250 840 470V520H760Q700 420 620 420T500 520H440Q400 410 330 420T210 520H120z" fill="#8c7b66"/><path d="M110 462Q480 236 850 462" stroke="#5f5142" stroke-width="16" fill="none"/>${trees([[70, 480, 1.5], [890, 478, 1.7]], '#33684b')}` },
  palette: { name: 'Colours', w: 960, h: 600, draw: `<rect width="960" height="600" fill="#2b2b2f"/>${['#9fd0e6', '#6c9a5b', '#a39a8b', '#a8483f', '#3f7f96', '#d8b04a'].map((color, k) => swatch(k, color)).join('')}` },
};
export const pictureId = (scene) => `example-picture-${scene}`;
export const svgOf = ({ w, h, draw }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${draw}</svg>`;
/** The id of the video, see clip.js. */
export const CLIP = 'example-video';
