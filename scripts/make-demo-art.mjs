// Draws the demo gallery's pictures: small abstract SVGs, the same every run.
// Run once (`node scripts/make-demo-art.mjs`); the files are committed.
import { mkdirSync, writeFileSync } from 'node:fs';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const palettes = [
  ['#1d3557', '#457b9d', '#a8dadc', '#f1faee', '#e63946'],
  ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'],
  ['#2b2d42', '#8d99ae', '#edf2f4', '#ef233c', '#d90429'],
  ['#3a5a40', '#588157', '#a3b18a', '#dad7cd', '#bc6c25'],
  ['#22223b', '#4a4e69', '#9a8c98', '#c9ada7', '#f2e9e4'],
  ['#003049', '#d62828', '#f77f00', '#fcbf49', '#eae2b7'],
];

const pictures = [
  { name: 'lake-at-dawn', w: 400, h: 300, kind: 'hills' },
  { name: 'red-roofs', w: 300, h: 400, kind: 'blocks' },
  { name: 'three-suns', w: 400, h: 400, kind: 'circles' },
  { name: 'pine-ridge', w: 480, h: 300, kind: 'hills' },
  { name: 'harbour-grid', w: 400, h: 300, kind: 'blocks' },
  { name: 'orchard', w: 300, h: 380, kind: 'circles' },
  { name: 'low-tide', w: 480, h: 280, kind: 'hills' },
  { name: 'market-day', w: 360, h: 360, kind: 'blocks' },
];

function draw({ w, h, kind }, r, pal) {
  const pick = () => pal[Math.floor(r() * pal.length)];
  let body = `<rect width="${w}" height="${h}" fill="${pal[3]}"/>`;
  if (kind === 'hills') {
    body += `<circle cx="${w * (0.2 + r() * 0.6)}" cy="${h * 0.3}" r="${h * 0.12}" fill="${pal[4]}"/>`;
    for (let i = 0; i < 5; i++) {
      const base = h * (0.4 + i * 0.12);
      let d = `M0 ${h} L0 ${base}`;
      for (let x = 0; x <= w; x += w / 6) d += ` L${x.toFixed(0)} ${(base - r() * h * 0.16).toFixed(0)}`;
      body += `<path d="${d} L${w} ${h} Z" fill="${pal[i % 3]}" opacity="${0.75 + i * 0.05}"/>`;
    }
  } else if (kind === 'blocks') {
    const n = 5;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (r() < 0.25) continue;
        const pad = 6;
        body += `<rect x="${(x * w) / n + pad}" y="${(y * h) / n + pad}" width="${w / n - pad * 2}" height="${h / n - pad * 2}" fill="${pick()}"/>`;
      }
  } else {
    for (let i = 0; i < 9; i++) {
      body += `<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * h).toFixed(0)}" r="${(20 + r() * Math.min(w, h) * 0.22).toFixed(0)}" fill="${pick()}" opacity="0.85"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
}

mkdirSync('public/demo/images', { recursive: true });
pictures.forEach((p, i) => {
  writeFileSync(`public/demo/images/${p.name}.svg`, draw(p, rng(1000 + i * 77), palettes[i % palettes.length]));
});
console.log(`wrote ${pictures.length} pictures`);
