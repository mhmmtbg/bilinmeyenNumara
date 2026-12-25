// Mesaj gelince kısa, yumuşak bir ses ve hafif titreşim.
let ctx = null;
export function blip() {
  try {
    navigator.vibrate?.(14);
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') { ctx.resume(); if (ctx.state === 'suspended') return; }
    const t = ctx.currentTime;
    for (const [f, d, g] of [[587, 0, .05], [880, .055, .035]]) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; a.gain.setValueAtTime(0, t + d); a.gain.linearRampToValueAtTime(g, t + d + .008); a.gain.exponentialRampToValueAtTime(.0001, t + d + .16); o.connect(a).connect(ctx.destination); o.start(t + d); o.stop(t + d + .2); }
  } catch {}
}
