'use strict';

/* Key clicks: a short synthesized click when a key goes down and a lighter one when it comes back up,
   plus a tiny vibration on phones that support it. Made with Web Audio, so no sound files are needed. */
let clickCtx = null;
function keyClick(down) {
  try {
    clickCtx ||= new AudioContext();
    const ctx = clickCtx, t = ctx.currentTime;
    if (ctx.state === 'suspended') ctx.resume();
    const len = down ? .03 : .02, buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** (down ? 5 : 8);
    const noise = ctx.createBufferSource(); noise.buffer = buf;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = down ? 2200 : 3800; band.Q.value = 1.4;
    const level = ctx.createGain(); level.gain.value = down ? .55 : .3;
    noise.connect(band).connect(level).connect(ctx.destination);
    noise.start(t);
    if (down) {                                   // a low thump as the key bottoms out
      const thump = ctx.createOscillator(), env = ctx.createGain();
      thump.frequency.setValueAtTime(180, t); thump.frequency.exponentialRampToValueAtTime(70, t + .05);
      env.gain.setValueAtTime(.35, t); env.gain.exponentialRampToValueAtTime(.001, t + .06);
      thump.connect(env).connect(ctx.destination); thump.start(t); thump.stop(t + .07);
    }
  } catch {}
  if (down && navigator.vibrate) navigator.vibrate(10);
}
let pressedKey = null;
document.addEventListener('pointerdown', e => {
  const key = e.target.closest('button.btn');
  if (key && !key.disabled) { pressedKey = key; keyClick(true); }
});
document.addEventListener('pointerup', () => { if (pressedKey) { pressedKey = null; keyClick(false); } });
document.addEventListener('pointercancel', () => { pressedKey = null; });
