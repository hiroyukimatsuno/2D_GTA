// Procedural retro Web Audio API SFX synthesizer (zero external audio files needed)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sirenTimer = 0;
    this.sirenHigh = false;
  }

  ensure() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freq, endFreq, duration, type = 'square', gainVal = 0.12) {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise(duration, filterFreq = 1200, gainVal = 0.18, filterType = 'lowpass') {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;

    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration);
  }

  gunshot(weaponId) {
    if (weaponId === 'fist') {
      this.playTone(170, 65, 0.08, 'triangle', 0.14);
    } else if (weaponId === 'pistol') {
      this.playNoise(0.11, 1800, 0.22, 'bandpass');
      this.playTone(320, 70, 0.09, 'sawtooth', 0.12);
    } else if (weaponId === 'smg') {
      this.playNoise(0.07, 2400, 0.16, 'bandpass');
      this.playTone(420, 110, 0.06, 'square', 0.08);
    } else if (weaponId === 'shotgun') {
      this.playNoise(0.24, 950, 0.34, 'lowpass');
      this.playTone(180, 40, 0.19, 'sawtooth', 0.18);
    } else if (weaponId === 'rpg') {
      this.playNoise(0.32, 650, 0.32, 'bandpass');
      this.playTone(150, 55, 0.28, 'sawtooth', 0.18);
    }
  }

  spray() {
    this.playNoise(0.35, 3200, 0.16, 'bandpass');
    setTimeout(() => this.playTone(520, 780, 0.14, 'triangle', 0.12), 140);
  }

  explosion() {
    this.playNoise(0.65, 520, 0.42, 'lowpass');
    this.playTone(110, 24, 0.55, 'sawtooth', 0.24);
  }

  crash(intensity = 0.5) {
    const g = Math.min(0.3, 0.08 + intensity * 0.2);
    this.playNoise(0.14, 700, g, 'lowpass');
    this.playTone(130, 45, 0.12, 'triangle', g * 0.7);
  }

  skid() {
    this.playNoise(0.06, 2600, 0.035, 'bandpass');
  }

  nitro() {
    this.playNoise(0.11, 1650, 0.075, 'bandpass');
    this.playTone(185, 360, 0.1, 'sawtooth', 0.045);
  }

  horn() {
    this.playTone(340, 338, 0.22, 'sawtooth', 0.09);
    this.playTone(428, 426, 0.22, 'sawtooth', 0.07);
  }

  door() {
    this.playTone(190, 90, 0.09, 'square', 0.11);
  }

  pickup() {
    this.playTone(660, 880, 0.09, 'square', 0.1);
    setTimeout(() => this.playTone(880, 1180, 0.12, 'square', 0.1), 70);
  }

  missionStart() {
    this.playTone(440, 440, 0.1, 'square', 0.1);
    setTimeout(() => this.playTone(554, 554, 0.1, 'square', 0.1), 100);
    setTimeout(() => this.playTone(659, 659, 0.18, 'square', 0.11), 200);
  }

  missionComplete() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n, 0.15, 'square', 0.11), idx * 95);
    });
  }

  wasted() {
    this.playTone(220, 75, 0.55, 'sawtooth', 0.18);
  }

  updateSiren(dt, active) {
    if (!active || this.muted) return;
    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = 0.42;
      this.sirenHigh = !this.sirenHigh;
      this.playTone(this.sirenHigh ? 860 : 620, this.sirenHigh ? 640 : 840, 0.36, 'sine', 0.045);
    }
  }
}

export const sfx = new SoundEngine();
