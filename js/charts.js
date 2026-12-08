'use strict';

/* ---------- Library charts ----------
   Drawn for the songs that match the current game mode, so changing the mode shows its effect.
   Only songs with a year are counted. */
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (parent, tag, attrs) => { const e = document.createElementNS(SVG_NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
let statsQueued = false;
const drawStats = () => { if (!statsQueued) { statsQueued = true; requestAnimationFrame(() => { statsQueued = false; renderStats(); }); } };

// Tooltip above point (x, y) in the chart's own coordinates; text null hides it.
function chartTip(svg, x, y, text) {
  const tip = $('chartTip');
  if (text == null) { tip.style.opacity = 0; return; }
  const b = svg.getBoundingClientRect(), c = $('stats').getBoundingClientRect(), s = b.width / svg.viewBox.baseVal.width;
  tip.textContent = text;
  const half = tip.offsetWidth / 2 + 4;
  tip.style.left = Math.min(c.width - half, Math.max(half, b.left - c.left + x * s)) + 'px';
  tip.style.top = (b.top - c.top + y * s) + 'px';
  tip.style.opacity = 1;
}
const svgPoint = (svg, ev) => { const b = svg.getBoundingClientRect(), s = svg.viewBox.baseVal.width / b.width; return [(ev.clientX - b.left) * s, (ev.clientY - b.top) * s]; };
const median = ys => { ys.sort((a, b) => a - b); const m = ys.length >> 1; return ys.length % 2 ? ys[m] : Math.round((ys[m - 1] + ys[m]) / 2); };

function renderStats() {
  const dated = lib.tracks.filter(t => validYear(t[2]));
  show('stats', dated.length > 0 && !$('modeCard').classList.contains('hidden') && !$('library').classList.contains('hidden'));
  if (!dated.length) return;
  const f = filters(), hit = dated.filter(t => matches(t, f)), filtered = hit.length < dated.length;
  const first = dated.reduce((m, t) => Math.min(m, t[2]), 9999), lo = Math.max(1920, first), hi = dated.reduce((m, t) => Math.max(m, t[2]), 0);
  const yearOf = t => Math.max(lo, t[2]);
  $('statsInfo').textContent = (filtered ? hit.length.toLocaleString() + ' of ' + dated.length.toLocaleString() + ' songs match this game mode' : dated.length.toLocaleString() + ' songs with a year')
    + (hit.length ? ' · median year ' + median(hit.map(t => t[2])) : '');

  /* Songs per year, scaled to the matching songs. */
  const all = new Map(), sel = new Map();
  dated.forEach(t => all.set(yearOf(t), (all.get(yearOf(t)) || 0) + 1));
  hit.forEach(t => sel.set(yearOf(t), (sel.get(yearOf(t)) || 0) + 1));
  const ys = $('yearChart'); ys.textContent = '';
  const X0 = 34, X1 = 474, T = 8, B = 170, bw = (X1 - X0) / (hi - lo + 1);
  const peak = Math.max(...sel.values(), 1);
  const step = [5, 10, 20, 50, 100, 200, 500, 1000].find(s => peak / s <= 4) || 2000, top = Math.ceil(peak / step) * step;
  const yv = v => B - Math.min(v, top) / top * (B - T);
  for (let v = 0; v <= top; v += step) {
    svgEl(ys, 'line', { class: 'grid', x1: X0, x2: X1, y1: yv(v), y2: yv(v) });
    svgEl(ys, 'text', { class: 'ax', x: X0 - 5, y: yv(v) + 3.5, 'text-anchor': 'end' }).textContent = v.toLocaleString();
  }
  const every = hi - lo > 60 ? 20 : 10;
  for (let y = Math.ceil(lo / every) * every; y <= hi; y += every)
    svgEl(ys, 'text', { class: 'ax', x: X0 + (y - lo + .5) * bw, y: B + 15, 'text-anchor': 'middle' }).textContent = y;
  const hover = svgEl(ys, 'rect', { class: 'hover', y: T, height: B - T, width: bw, x: -99 });
  for (let y = lo; y <= hi; y++) {
    const x = X0 + (y - lo) * bw + .3, w = Math.max(bw - .6, .5);
    if (sel.get(y)) svgEl(ys, 'rect', { class: 'bar', x, width: w, y: yv(sel.get(y)), height: B - yv(sel.get(y)) });
  }
  ys.onpointermove = ev => {
    const [mx] = svgPoint(ys, ev), y = lo + Math.floor((mx - X0) / bw);
    if (y < lo || y > hi) { hover.setAttribute('x', -99); return chartTip(ys, 0, 0, null); }
    hover.setAttribute('x', X0 + (y - lo) * bw);
    const n = sel.get(y) || 0, label = y === lo && first < lo ? '≤' + y : y;
    chartTip(ys, X0 + (y - lo + .5) * bw, yv(n), label + ': ' + n.toLocaleString() + (filtered ? ' of ' + (all.get(y) || 0).toLocaleString() : '') + ' song' + (n === 1 && !filtered ? '' : 's'));
  };
  ys.onpointerleave = () => { hover.setAttribute('x', -99); chartTip(ys, 0, 0, null); };

  /* Radar: one wedge per letter, one ring per year, shaded by the number of matching songs. */
  const rs = $('radarChart'); rs.textContent = '';
  const C = 240, R0 = 34, R1 = 196, Y0 = Math.max(lo, 1930), wedge = 2 * Math.PI / LETTERS.length;
  const rad = y => R0 + (Math.min(hi, Math.max(Y0, y)) - Y0) / Math.max(1, hi - Y0) * (R1 - R0);
  const ang = i => -Math.PI / 2 + i * wedge, xy = (a, r) => [C + r * Math.cos(a), C + r * Math.sin(a)];
  for (let y = Math.ceil(Y0 / 10) * 10; y <= hi; y += 10) svgEl(rs, 'circle', { class: 'grid', cx: C, cy: C, r: rad(y) });
  const cells = new Map(), byLetter = new Map();
  hit.forEach(t => {
    const L = letterOf(t), y = Math.max(Y0, t[2]), k = L + y;
    cells.set(k, (cells.get(k) || 0) + 1);
    if (!byLetter.has(L)) byLetter.set(L, []);
    byLetter.get(L).push(t[2]);
  });
  const maxc = Math.max(1, ...cells.values());
  LETTERS.forEach((L, i) => {
    const [x1, y1] = xy(ang(i) - wedge / 2, R0), [x2, y2] = xy(ang(i) - wedge / 2, R1);
    svgEl(rs, 'line', { class: 'grid', x1, y1, x2, y2 });
    const [lx, ly] = xy(ang(i), R1 + 16);
    svgEl(rs, 'text', { class: 'letter' + (byLetter.has(L) ? '' : ' off'), x: lx, y: ly + 4, 'text-anchor': 'middle' }).textContent = L;
  });
  const arc = (i, y) => {
    const a0 = ang(i) - wedge / 2 + .01, a1 = ang(i) + wedge / 2 - .01, ri = rad(y) - (R1 - R0) / Math.max(1, hi - Y0) / 2, ro = 2 * rad(y) - ri;
    const p = (a, r) => xy(a, Math.max(R0 - 2, r)).map(v => v.toFixed(1)).join(',');
    return `M${p(a0, ri)}A${ri},${ri} 0 0 1 ${p(a1, ri)}L${p(a1, ro)}A${ro},${ro} 0 0 0 ${p(a0, ro)}Z`;
  };
  const cellNodes = new Map();
  LETTERS.forEach((L, i) => { for (let y = Y0; y <= hi; y++) { const n = cells.get(L + y); if (n) cellNodes.set(L + y, svgEl(rs, 'path', { class: 'cell', d: arc(i, y), 'fill-opacity': (.15 + .85 * Math.sqrt(n / maxc)).toFixed(2) })); } });
  const meds = LETTERS.map((L, i) => byLetter.has(L) ? { L, i, n: byLetter.get(L).length, m: median(byLetter.get(L)) } : null).filter(Boolean);
  meds.forEach(d => { [d.x, d.y] = xy(ang(d.i), rad(d.m)); });
  if (meds.length > 2) svgEl(rs, 'polygon', { class: 'median', points: meds.map(d => d.x.toFixed(1) + ',' + d.y.toFixed(1)).join(' ') });
  meds.forEach(d => svgEl(rs, 'circle', { class: 'mdot', cx: d.x.toFixed(1), cy: d.y.toFixed(1), r: 3.5 }));
  for (let y = Math.ceil(Y0 / 20) * 20; y <= hi; y += 20) svgEl(rs, 'text', { class: 'ax ax-y', x: C + 4, y: C - rad(y) - 3 }).textContent = y;
  let lit = null;
  rs.onpointermove = ev => {
    const [mx, my] = svgPoint(rs, ev);
    if (lit) lit.classList.remove('hl'); lit = null;
    const near = meds.find(d => (d.x - mx) ** 2 + (d.y - my) ** 2 < 49);
    if (near) return chartTip(rs, near.x, near.y, 'Letter ' + near.L + ' · ' + near.n.toLocaleString() + ' songs\nmedian year ' + near.m);
    let a = Math.atan2(my - C, mx - C) + Math.PI / 2; if (a < 0) a += 2 * Math.PI;
    const i = Math.round(a / wedge) % LETTERS.length, y = Math.round(Y0 + (Math.hypot(mx - C, my - C) - R0) / (R1 - R0) * (hi - Y0));
    const n = cells.get(LETTERS[i] + y);
    if (!n) return chartTip(rs, 0, 0, null);
    lit = cellNodes.get(LETTERS[i] + y); lit.classList.add('hl');
    chartTip(rs, ...xy(ang(i), rad(y)), 'Letter ' + LETTERS[i] + ' · ' + (y === Y0 && first < Y0 ? '≤' : '') + y + '\n' + n + ' song' + (n === 1 ? '' : 's'));
  };
  rs.onpointerleave = () => { if (lit) lit.classList.remove('hl'); chartTip(rs, 0, 0, null); };
}
