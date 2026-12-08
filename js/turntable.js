'use strict';
/* Turn the record to move through the song: clockwise forwards, anticlockwise back, 10 seconds per
   full turn. While a finger holds the record the music pauses and a crackle plays, louder and
   brighter the faster it turns; on release the song continues from the new spot. A short tap
   still plays or pauses. */

const SECONDS_PER_TURN = 10;

/* Crackle: soft surface hiss with random pops, looped, through a filter that opens up with speed.
   Made with Web Audio like the key clicks, so there is no sound file to load. */
let crackleBuffer = null;
function crackleStart() {
  try {
    clickCtx ||= new AudioContext();
    const ctx = clickCtx;
    if (ctx.state === 'suspended') ctx.resume();
    if (!crackleBuffer) {
      crackleBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = crackleBuffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * .07;
      for (let n = 0; n < 70; n++) {                       // pops: short decaying bursts
        const at = Math.floor(Math.random() * (d.length - 200)), amp = .3 + Math.random() * .7, len = 20 + Math.random() * 120;
        for (let k = 0; k < len; k++) d[at + k] += (Math.random() * 2 - 1) * amp * (1 - k / len) ** 2;
      }
    }
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = crackleBuffer; src.loop = true;
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = .7;
    gain.gain.value = .04;
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start();
    return { ctx, src, band, gain };
  } catch { return null; }
}
function crackleSpeed(c, degPerSec) {
  if (!c) return;
  const v = Math.min(1, Math.abs(degPerSec) / 900), t = c.ctx.currentTime;
  c.gain.gain.setTargetAtTime(.04 + v * .5, t, .03);
  c.band.frequency.setTargetAtTime(500 + v * 3500, t, .03);
  c.src.playbackRate.setTargetAtTime(.6 + v * 1.6, t, .03);
}
function crackleStop(c) {
  if (!c) return;
  const t = c.ctx.currentTime;
  c.gain.gain.setTargetAtTime(0, t, .03);
  c.src.stop(t + .2);
}

/* disc: the record button; hooks.ready() says whether a song is loaded; hooks.show(seconds)
   moves the progress display while turning. */
function makeTurnable(disc, hooks) {
  const vinyl = disc.querySelector('.vinyl');
  let drag = null, suppressClick = false;

  const angleAt = (e, r) => Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
  // The record's current angle, taken from the running animation so it does not jump when grabbed.
  const currentRotation = () => {
    const m = getComputedStyle(vinyl).transform;
    if (!m || m === 'none') return 0;
    const [a, b] = m.slice(m.indexOf('(') + 1).split(',').map(parseFloat);
    return Math.atan2(b, a) * 180 / Math.PI;
  };

  disc.addEventListener('pointerdown', e => {
    if (!hooks.ready() || !audio.duration || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const r = disc.getBoundingClientRect();
    drag = { id: e.pointerId, r, last: angleAt(e, r), turned: 0, x: e.clientX, y: e.clientY, from: audio.currentTime,
             rot: currentRotation(), wasPlaying: !audio.paused, active: false, time: e.timeStamp, speed: 0, crackle: null, idle: 0 };
  });

  disc.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const r = drag.r, dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) < r.width * .1) return;           // too close to the spindle to tell the angle
    const a = angleAt(e, r);
    let d = a - drag.last;
    if (d > 180) d -= 360; else if (d < -180) d += 360;
    drag.last = a;
    drag.turned += d;
    // Start turning only after a clear movement, so a tap stays a tap.
    if (!drag.active) {
      if (Math.abs(drag.turned) < 8 && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
      drag.active = true;
      disc.setPointerCapture(e.pointerId);
      vinyl.style.setProperty('--rot', drag.rot + 'deg');
      disc.classList.add('turning');
      if (drag.wasPlaying) audio.pause();
      drag.crackle = crackleStart();
    }
    const dt = Math.max(1, e.timeStamp - drag.time) / 1000;
    drag.time = e.timeStamp;
    drag.speed = drag.speed * .6 + (d / dt) * .4;
    crackleSpeed(drag.crackle, drag.speed);
    clearTimeout(drag.idle);                                  // finger resting on the record: quiet hiss
    drag.idle = setTimeout(() => { if (drag) { drag.speed = 0; crackleSpeed(drag.crackle, 0); } }, 80);
    vinyl.style.setProperty('--rot', drag.rot + drag.turned + 'deg');
    hooks.show(target());
  });

  const target = () => Math.min(Math.max(0, drag.from + drag.turned / 360 * SECONDS_PER_TURN), Math.max(0, audio.duration - .5));

  const release = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    clearTimeout(d.idle);
    if (!d.active) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    crackleStop(d.crackle);
    disc.classList.remove('turning');
    audio.currentTime = Math.min(Math.max(0, d.from + d.turned / 360 * SECONDS_PER_TURN), Math.max(0, audio.duration - .5));
    hooks.show(audio.currentTime);
    if (d.wasPlaying) audio.play().catch(() => {});
  };
  disc.addEventListener('pointerup', release);
  disc.addEventListener('pointercancel', release);
  // After turning, the release must not also count as a tap on the record.
  disc.addEventListener('click', e => { if (suppressClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

// Game: only the progress bar and the tonearm move; the game shows no time on purpose.
makeTurnable($('disc'), {
  ready: () => inGame && !!song && !!audio.src,
  show: t => { const p = audio.duration ? t / audio.duration : 0; $('bar').style.width = 100 * p + '%'; $('deck').style.setProperty('--p', p); },
});
// Player: the seek slider, times and the mini player's line follow the record.
makeTurnable($('pDisc'), {
  ready: () => !inGame && P.loaded,
  show: t => {
    const p = audio.duration ? t / audio.duration : 0;
    $('pSeek').value = Math.round(p * 1000); $('pTime').textContent = clock(t);
    $('dockBar').style.width = 100 * p + '%'; $('pDeck').style.setProperty('--p', p);
  },
});
