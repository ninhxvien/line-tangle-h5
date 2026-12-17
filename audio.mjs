/**
 * Web Audio synthesizer for Line Tangle (Soothing cozy acoustic pops, splash chimes & gentle BGM).
 */
export function createAudio({ sound = true, music = true, vibration = true } = {}) {
  let ctx = null;
  let sfxGain = null;
  let bgmGain = null;
  let voices = 0;
  let bgmTimer = 0;
  let bgmStep = 0;
  let paused = false;

  const flags = { sound: Boolean(sound), music: Boolean(music), vibration: Boolean(vibration) };
  // Gentle cozy pentatonic music box notes (C major pentatonic)
  const BGM_NOTES = [
    523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0,
    523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25,
  ];

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtor();
        sfxGain = ctx.createGain();
        sfxGain.gain.value = flags.sound ? 0.62 : 0;
        sfxGain.connect(ctx.destination);
        bgmGain = ctx.createGain();
        bgmGain.gain.value = flags.music && !paused ? 0.036 : 0;
        bgmGain.connect(ctx.destination);
      } catch { ctx = null; }
    }
    return ctx;
  }

  function syncGains() {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (sfxGain) sfxGain.gain.setTargetAtTime(flags.sound ? 0.62 : 0, now, 0.02);
    if (bgmGain) bgmGain.gain.setTargetAtTime(flags.music && !paused ? 0.036 : 0, now, 0.06);
  }

  function unlock() {
    const audio = ensureContext();
    if (!audio) return;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    syncGains();
    if (flags.music && !bgmTimer && !paused) startMusic();
  }

  function tone(f0, f1, dur, vol = 0.12, delay = 0, type = 'sine', dest = 'sfx') {
    if (!ctx || voices >= 18) return;
    if (dest === 'sfx' && !flags.sound) return;
    if (dest === 'bgm' && (!flags.music || paused)) return;
    const target = dest === 'bgm' ? bgmGain : sfxGain;
    if (!target) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const t = ctx.currentTime + Math.max(0, delay);
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + Math.max(0.01, dur));
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, dur));
    osc.connect(env).connect(target);
    voices++;
    osc.onended = () => {
      try { osc.disconnect(); env.disconnect(); } catch {}
      voices = Math.max(0, voices - 1);
    };
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function startMusic() {
    if (bgmTimer || typeof window === 'undefined') return;
    ensureContext();
    syncGains();
    bgmTimer = window.setInterval(() => {
      if (!ctx || ctx.state !== 'running' || !flags.music || paused || document.hidden) return;
      const note = BGM_NOTES[bgmStep++ % BGM_NOTES.length];
      tone(note, note * 0.999, 0.34, 0.32, 0, 'sine', 'bgm');
      if (bgmStep % 4 === 1) tone(note * 0.5, note * 0.5, 0.52, 0.22, 0, 'triangle', 'bgm');
    }, 440);
  }

  function stopMusic() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = 0; }
  }

  function vibrate(pattern = 10) {
    if (!flags.vibration) return;
    try { navigator?.vibrate?.(pattern); } catch {}
  }

  function playSfx(name, opts = {}) {
    if (!flags.sound) return;
    unlock();
    if (!ctx) return;
    switch (name) {
      case 'tap':
        tone(460, 560, 0.06, 0.08);
        vibrate(6);
        break;
      case 'splash': {
        const step = Math.min(7, Math.max(0, (opts.combo || 1) - 1));
        const base = 540 * Math.pow(1.06, step);
        tone(base, base * 1.48, 0.13, 0.13);
        tone(base * 1.5, base * 2.0, 0.16, 0.075, 0.03);
        vibrate(10);
        break;
      }
      case 'hit':
        tone(220, 145, 0.15, 0.14, 0, 'triangle');
        tone(160, 115, 0.18, 0.1, 0.045, 'triangle');
        vibrate([18, 28, 18]);
        break;
      case 'ice':
        tone(1180, 1620, 0.12, 0.09, 0, 'sine');
        tone(880, 1320, 0.14, 0.06, 0.03, 'triangle');
        break;
      case 'hint':
        tone(640, 880, 0.12, 0.09);
        tone(880, 1120, 0.15, 0.07, 0.055);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, f * 1.01, 0.25, 0.11, i * 0.08, 'sine'));
        vibrate([14, 24, 22]);
        break;
      case 'fail':
        [320, 260, 210].forEach((f, i) => tone(f, f - 30, 0.18, 0.1, i * 0.09, 'triangle'));
        vibrate([22, 34, 22]);
        break;
      case 'rescue':
        tone(420, 860, 0.18, 0.11);
        break;
      case 'coin':
        tone(988, 1318, 0.11, 0.1);
        tone(1318, 1568, 0.15, 0.08, 0.055);
        break;
      case 'popupOpen':
        tone(460, 640, 0.08, 0.06);
        break;
      case 'popupClose':
        tone(540, 380, 0.07, 0.05);
        break;
      default:
        tone(600, 760, 0.05, 0.065);
        break;
    }
  }

  return {
    unlock,
    setFlags(next = {}) {
      if (typeof next.sound === 'boolean') flags.sound = next.sound;
      if (typeof next.music === 'boolean') flags.music = next.music;
      if (typeof next.vibration === 'boolean') flags.vibration = next.vibration;
      syncGains();
      if (flags.music && !bgmTimer && ctx) startMusic();
    },
    setPaused(flag) { paused = Boolean(flag); syncGains(); },
    playSfx,
    startMusic,
    stopMusic,
    vibrate,
    destroy() { stopMusic(); if (ctx) { try { ctx.close(); } catch {} ctx = null; } },
  };
}
