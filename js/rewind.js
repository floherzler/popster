'use strict';
/* ---------- Rewind: a flight back through the years ----------
   Every song with a year is a star. Its direction comes from the artist letter (the radar chart's
   wedge), its depth from its year. Opening it, the radar's dots rush into the centre, then the camera
   flies back in time; the stars of the year being passed streak outwards, and now and then one lights
   up with its artist and title. A half-visible dial at the bottom shows the years: drag or flick it to
   travel by hand. "Play" plays the year on the counter in the player.
   Camera: at rest on year Y the camera sits at Y + 1, so that year's songs are the nearest stars. */
(function () {
  const box = $('rewind'), c = $('rwCanvas'), g = c.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NEON = ['#2ef2ff', '#ff4fb4', '#ffb347', '#a77bff'];
  const FONT = '"Share Tech Mono", monospace';
  let stars = [], perYear = new Map(), byYear = new Map(), builtFor = null, MIN_Y = 1950, MAX_Y = 2025;
  let W, H, F, cx0, cy0, haze, open = false, running = false;
  let cam = 0, prevCam = 0, vel = 0, flying = false, dragging = false, snapTo = null, intro = 1, last = 0;
  const labels = []; let nextLabel = 0;

  // Fixed pseudo-random numbers, so the sky looks the same every time.
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  function build() {
    if (builtFor === lib.tracks) return;
    builtFor = lib.tracks; seed = 7;
    perYear = new Map(); byYear = new Map();
    stars = [];
    for (const t of lib.tracks) {
      if (!validYear(t[2])) continue;
      const y = t[2], L = Math.max(0, LETTERS.indexOf(letterOf(t))), i = info(t);
      const a = (L + .5 + (rnd() - .5) * .9) / LETTERS.length * Math.PI * 2 - Math.PI / 2;
      stars.push({ cx: Math.cos(a), cy: Math.sin(a), d: y + rnd(), h: .35 + rnd() * 1.1, k: (rnd() * 4) | 0, y, artist: i.artist, title: i.title });
      perYear.set(y, (perYear.get(y) || 0) + 1);
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(t);
    }
    stars.sort((p, q) => p.d - q.d);
    MIN_Y = stars.length ? Math.max(1920, stars[0].y) : 1950;
    MAX_Y = stars.length ? stars[stars.length - 1].y : 2025;
  }
  const firstAt = d => { let lo = 0, hi = stars.length; while (lo < hi) { const m = (lo + hi) >> 1; if (stars[m].d < d) lo = m + 1; else hi = m; } return lo; };
  const yearNow = () => Math.max(MIN_Y, Math.min(MAX_Y, Math.floor(cam - .5)));
  const clampCam = v => Math.max(MIN_Y + 1, Math.min(MAX_Y + 1, v));

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    F = Math.min(W, H) * .16; cx0 = W / 2; cy0 = H * .42;
    haze = g.createRadialGradient(cx0, cy0, 0, cx0, cy0, Math.max(W, H) * .7);
    haze.addColorStop(0, '#2a0f3a'); haze.addColorStop(.35, '#12091f'); haze.addColorStop(1, '#05030b00');
  }

  /* ---- Dial ---- */
  const DEG = 3.2;                                                     // degrees of dial per year
  const dialR = () => Math.max(W * .9, 330), dialTop = () => H - 112;
  const pxPerYear = () => dialR() * DEG * Math.PI / 180;
  // Years per second in the automatic flight: slower where there are many songs.
  const flightSpeed = y => 8 / Math.sqrt(1 + (perYear.get(Math.floor(y)) || 0) / 60);

  /* ---- Lit songs: only from the year on the counter ---- */
  function spawnLabel(now) {
    if (labels.length >= 3 || now < nextLabel || intro < 1) return;
    const Y = yearNow(), cand = [];
    for (let i = firstAt(Y), end = firstAt(Y + 1); i < end; i++) {
      const s = stars[i], z = cam - s.d;
      if (z < .2 || z > 1.6) continue;
      const r = F * s.h / z, x = cx0 + s.cx * r, y = cy0 + s.cy * r;
      // Clear of the year counter, the keys and the other labels.
      if (x > 30 && x < W - 30 && y > 160 && y < dialTop() - 130 && !labels.some(l => l.s === s || Math.abs(l.y - y) < 70)) cand.push([s, r, x, y]);
    }
    if (!cand.length) return;
    const [s, r, x, y] = cand[(Math.random() * cand.length) | 0];
    // The text goes on the side with more room, so the edge does not cut it off.
    labels.push({ s, born: now, life: flying ? 2.6 : 3.2, r0: r, y, side: W - x > x ? 1 : -1 });
    nextLabel = now + (flying ? 650 : 1100);
  }

  function fit(t, w) { if (g.measureText(t).width <= w) return t; while (t.length > 3 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }

  function drawLabel(l, now) {
    const s = l.s, age = (now - l.born) / 1000;
    // Some years further on, the label goes quickly, so names never lag far behind the counter.
    if (Math.abs(s.y - yearNow()) > 4 && l.life > age + .3) l.life = age + .3;
    if (age > l.life) return false;
    // A lit song drifts outwards slowly on its own clock, so it stays readable however fast the flight is.
    const r = l.r0 * (1 + age * .25), x = cx0 + s.cx * r, y = cy0 + s.cy * r;
    if (x < -50 || x > W + 50 || y < -50 || y > H) return false;
    const col = NEON[s.k], side = l.side, lx = x + side * 26, ly = y - 18;
    l.y = y;
    g.globalAlpha = Math.min(1, age * 4) * Math.min(1, (l.life - age) * 2.5);
    g.shadowColor = col; g.shadowBlur = 18;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2.6 + 3 / (1 + age), 0, 7); g.fill();
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(lx, ly); g.lineTo(lx + side * 14, ly); g.stroke();
    g.textAlign = side < 0 ? 'right' : 'left';
    const tx = lx + side * 18, maxW = side < 0 ? tx - 12 : W - tx - 12;
    g.font = '11px ' + FONT; const top = fit((s.artist + '  ·  ' + s.y).toUpperCase(), maxW), w1 = g.measureText(top).width;
    g.font = '15px ' + FONT; const title = fit(s.title, maxW), w2 = g.measureText(title).width;
    // A dark plate behind the text keeps it readable over the streaks.
    const bw = Math.max(w1, w2) + 12;
    g.shadowBlur = 0; g.fillStyle = '#05030bd0';
    g.fillRect(side < 0 ? tx - bw + 6 : tx - 6, ly - 17, bw, 36);
    g.fillStyle = col; g.fillRect(side < 0 ? tx + 5 : tx - 6, ly - 17, 1.5, 36);
    g.shadowBlur = 10;
    g.font = '11px ' + FONT; g.fillStyle = col; g.fillText(top, tx, ly - 4);
    g.font = '15px ' + FONT; g.fillStyle = '#f4fdff'; g.fillText(title, tx, ly + 13);
    g.shadowBlur = 0; g.globalAlpha = 1;
    return true;
  }

  /* ---- Drawing ---- */
  function draw(now) {
    g.fillStyle = '#05030b'; g.fillRect(0, 0, W, H);
    g.fillStyle = haze; g.fillRect(0, 0, W, H);
    // The radar picture holds for a moment, then dives.
    const e0 = Math.max(0, (intro - .25) / .75), ease = e0 * e0 * (3 - 2 * e0);

    // Decade gates: a neon ring at the start of each decade ahead, which the camera flies through.
    g.textAlign = 'center'; g.font = '12px ' + FONT;
    for (let d = Math.floor(cam / 10) * 10; d > cam - 14; d -= 10) {
      const z = cam - d; if (z < .15) continue;
      const r = F * 1.6 / z, a = ease * Math.min(1, (z - .15) * 3) * Math.max(0, 1 - z / 14);
      g.strokeStyle = '#ff4fb4'; g.beginPath(); g.arc(cx0, cy0, r, 0, 7);
      g.globalAlpha = a * .18; g.lineWidth = 7; g.stroke();
      g.globalAlpha = a * .8; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#ff9bd6'; g.fillText(d + 's', cx0, cy0 - r - 6);
    }
    g.globalAlpha = 1;

    // Stars, one stroke per colour. Streaks point back to where the star was a moment ago.
    const paths = NEON.map(() => new Path2D()), dim = new Path2D(), maxR = Math.hypot(W, H);
    if (intro < 1) {
      // Opening: every song starts where the radar chart has it and rushes to its place in the sky.
      const R0 = Math.min(W, H) * .07, R1 = Math.min(W, H) * .44, span = MAX_Y - MIN_Y || 1;
      for (const s of stars) {
        const z = cam - s.d, rr = R0 + (R1 - R0) * (Math.max(MIN_Y, s.y) - MIN_Y) / span;
        const rf = z > .03 ? Math.min(maxR, F * s.h / z) : maxR;
        const r = rr + (rf - rr) * ease, x = cx0 + s.cx * r, y = cy0 + s.cy * r;
        paths[s.k].moveTo(x, y); paths[s.k].lineTo(x + s.cx * (1 + 6 * ease), y + s.cy * (1 + 6 * ease));
      }
    } else {
      const dv = cam - prevCam, stretch = Math.min(.3, Math.abs(dv) * 1.6 + .01) * Math.sign(dv || -1);
      for (let i = firstAt(cam - 9), end = firstAt(cam - .03); i < end; i++) {
        const s = stars[i], z = cam - s.d, r = F * s.h / z;
        if (r > maxR) continue;
        const r2 = Math.min(r * 2.5, F * s.h / Math.max(.03, z - stretch));
        const p = z > 5 ? dim : paths[s.k];
        p.moveTo(cx0 + s.cx * r, cy0 + s.cy * r); p.lineTo(cx0 + s.cx * r2 + .6, cy0 + s.cy * r2);
      }
    }
    g.lineCap = 'round';
    g.globalAlpha = .45; g.strokeStyle = '#7c6fb0'; g.lineWidth = .8; g.stroke(dim);
    g.globalAlpha = .95; g.lineWidth = 1.5;
    paths.forEach((p, k) => { g.strokeStyle = NEON[k]; g.stroke(p); });
    g.globalAlpha = 1;

    for (let i = labels.length - 1; i >= 0; i--) if (!drawLabel(labels[i], now)) labels.splice(i, 1);
    drawDial();
  }

  function drawDial() {
    const R = dialR(), top = dialTop(), ox = W / 2, oy = top + R, pos = cam - 1;
    const body = g.createLinearGradient(0, top, 0, H);
    body.addColorStop(0, '#140b24'); body.addColorStop(1, '#05030b');
    g.fillStyle = body; g.beginPath(); g.arc(ox, oy, R, 0, 7); g.fill();
    g.strokeStyle = '#2ef2ff';
    g.beginPath(); g.arc(ox, oy, R, Math.PI, 2 * Math.PI);
    g.globalAlpha = .2; g.lineWidth = 9; g.stroke(); g.globalAlpha = 1; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(ox, oy, R - 64, Math.PI, 2 * Math.PI); g.globalAlpha = .35; g.stroke(); g.globalAlpha = 1;
    // Ticks every year, longer every five, labelled every ten. The amber bars show how many songs a year has.
    const span = Math.ceil(70 / DEG);
    g.textAlign = 'center';
    for (let y = Math.floor(pos) - span; y <= Math.ceil(pos) + span; y++) {
      if (y < MIN_Y || y > MAX_Y) continue;
      const ang = (y - pos) * DEG * Math.PI / 180 - Math.PI / 2, cos = Math.cos(ang), sin = Math.sin(ang);
      const len = y % 10 === 0 ? 18 : y % 5 === 0 ? 12 : 7;
      g.globalAlpha = .25 + .75 * Math.max(0, 1 - Math.abs(y - pos) / span);
      g.strokeStyle = y % 10 === 0 ? '#ff4fb4' : '#7fdcff'; g.lineWidth = y % 10 === 0 ? 2 : 1;
      g.beginPath(); g.moveTo(ox + cos * (R - 3), oy + sin * (R - 3)); g.lineTo(ox + cos * (R - 3 - len), oy + sin * (R - 3 - len)); g.stroke();
      const bar = Math.min(22, Math.sqrt(perYear.get(y) || 0) * 1.1);
      g.strokeStyle = '#ffb347'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(ox + cos * (R - 40), oy + sin * (R - 40)); g.lineTo(ox + cos * (R - 40 - bar), oy + sin * (R - 40 - bar)); g.stroke();
      if (y % 10 === 0) {
        g.save(); g.translate(ox + cos * (R - 30), oy + sin * (R - 30)); g.rotate(ang + Math.PI / 2);
        g.fillStyle = '#ffd1ec'; g.font = '13px ' + FONT; g.fillText(String(y), 0, 4); g.restore();
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = '#e9fdff';
    g.beginPath(); g.moveTo(ox, top + 4); g.lineTo(ox - 8, top - 10); g.lineTo(ox + 8, top - 10); g.closePath(); g.fill();
  }

  /* ---- Loop ---- */
  let shownYear = null;
  function frame(now) {
    if (!open) { running = false; return; }
    const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    prevCam = cam;
    if (intro < 1) {
      intro = Math.min(1, intro + dt / 1.5);
      if (intro === 1 && !reduce) setFlying(true);
    } else if (flying) {
      cam -= flightSpeed(cam) * dt;
      if (cam <= MIN_Y + 1) { cam = MIN_Y + 1; setFlying(false); }
    } else if (!dragging) {
      if (Math.abs(vel) > .4) { cam += vel * dt; vel *= Math.pow(.15, dt); }   // flicked: coast, then slow down
      else {
        if (snapTo === null) snapTo = Math.round(cam);
        cam += (snapTo - cam) * Math.min(1, dt * 8);                         // settle on a whole year
        vel = 0;
      }
      cam = clampCam(cam);
    }
    spawnLabel(now);
    draw(now);
    const Y = yearNow();
    if (Y !== shownYear) {
      shownYear = Y;
      $('rwYear').textContent = Y;
      $('rwCount').textContent = tt('rwCount', { n: fmt(perYear.get(Y) || 0) });
      setLabel($('rwPlay'), tt('rwPlay', { y: Y }));
      $('rwPlay').disabled = !perYear.get(Y);
    }
    requestAnimationFrame(frame);
  }
  function setFlying(on) {
    flying = on; snapTo = null; vel = 0;
    setLabel($('rwGo'), on ? tt('rwPause') : tt('rwGo'));
  }

  function openRewind() {
    build();
    if (!stars.length) return;
    resize();
    cam = prevCam = MAX_Y + 1; vel = 0; dragging = false; snapTo = null; labels.length = 0; shownYear = null;
    intro = reduce ? 1 : 0;
    setFlying(false);
    show('rewind', true); show('rwHint', true);
    document.body.classList.add('rewinding');
    open = true; last = 0;
    history.pushState({ rewind: true }, '');
    if (!running) { running = true; requestAnimationFrame(frame); }
  }
  // Closing goes through the history, so the phone's back gesture closes it too.
  function closeRewind() { if (history.state && history.state.rewind) history.back(); else hide(); }
  function hide() {
    open = false; flying = false;
    show('rewind', false);
    document.body.classList.remove('rewinding');
  }
  addEventListener('popstate', () => { if (open) hide(); });

  $('rewindKey').onclick = openRewind;
  $('rwClose').onclick = closeRewind;
  addEventListener('keydown', e => { if (open && e.key === 'Escape') closeRewind(); });
  addEventListener('resize', () => { if (open) resize(); });
  $('rwGo').onclick = () => {
    if (flying) return setFlying(false);
    if (cam <= MIN_Y + 1.5) cam = MAX_Y + 1;
    intro = 1;
    setFlying(true);
  };
  // Play the year on the counter: its songs in random order, on the player's turntable.
  $('rwPlay').onclick = () => {
    const list = byYear.get(yearNow());
    if (!list) return;
    closeRewind();
    tab = 'player'; store.set('tab', tab);
    playList(shuffled(list), 0);
    openNowPlaying(true);
  };
  let lastX = 0, lastT = 0;
  c.addEventListener('pointerdown', e => {
    if (e.clientY < dialTop() - 30) return;
    intro = 1; setFlying(false); dragging = true;
    show('rwHint', false);
    lastX = e.clientX; lastT = performance.now(); c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', e => {
    if (!dragging) return;
    const t = performance.now(), dy = -(e.clientX - lastX) / pxPerYear();
    cam = clampCam(cam + dy);
    vel = .7 * vel + .3 * dy / Math.max(.008, (t - lastT) / 1000);
    lastX = e.clientX; lastT = t;
  });
  const release = () => { if (dragging) { dragging = false; snapTo = null; } };
  c.addEventListener('pointerup', release); c.addEventListener('pointercancel', release);
})();
