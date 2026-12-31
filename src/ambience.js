// Procedural Shinjuku Ambient Audio & Dynamic Vehicle Engine Synthesizer (Web Audio API)
// Zero external audio files; shares AudioContext and mute state with sfx.
import { sfx } from './audio.js';

export class AmbienceEngine {
  constructor() {
    this.initialized = false;
    this.engineOsc = null;
    this.engineSub = null;
    this.engineGain = null;
    this.rainNode = null;
    this.rainGain = null;
    this.trainClackTimer = 0;
  }

  init() {
    if (this.initialized) return;
    sfx.ensure();
    const ctx = sfx.ctx;
    if (!ctx) return;

    // 1. Dynamic vehicle engine synth (sawtooth + sub triangle through warm lowpass filter)
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.value = 55;
    sub.frequency.value = 28;
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    gain.gain.value = 0.0001;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    sub.start();

    this.engineOsc = osc;
    this.engineSub = sub;
    this.engineFilter = filter;
    this.engineGain = gain;

    // 2. Looping soft Shinjuku rainfall ambience (filtered noise buffer)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 2.4;
    }
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.6;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(ctx.destination);
    rainSrc.start();

    this.rainNode = rainSrc;
    this.rainGain = rainGain;
    this.initialized = true;
  }

  update(dt, world) {
    if (!world.started || sfx.muted) {
      if (this.initialized && sfx.ctx) {
        const now = sfx.ctx.currentTime;
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.rainGain.gain.setTargetAtTime(0.0001, now, 0.12);
      }
      return;
    }

    if (!this.initialized) this.init();
    if (!this.initialized || !sfx.ctx) return;
    const now = sfx.ctx.currentTime;

    // 1. Engine / Rotor audio
    const v = !world.interiors.isInside ? world.player.vehicle : null;
    if (v && !v.destroyed) {
      const ratio = Math.min(1.4, v.speed / Math.max(1, v.maxSpeed));
      let baseFreq = 48;
      let topFreq = 148;
      let targetGain = 0.026;
      let cutoff = 280 + ratio * 460;

      if (v.isBike) {
        baseFreq = 78;
        topFreq = 250;
        targetGain = 0.024;
        cutoff = 420 + ratio * 750;
      } else if (v.isTank) {
        baseFreq = 32;
        topFreq = 68;
        targetGain = 0.036;
        cutoff = 190 + ratio * 160;
      } else if (v.isHeli) {
        baseFreq = 26;
        topFreq = 46;
        targetGain = 0.034;
        cutoff = 240 + (v.altitude / 64) * 260;
      }

      if (v.nitroActive) {
        topFreq *= 1.25;
        cutoff *= 1.4;
        targetGain *= 1.25;
      }

      const freq = baseFreq + (topFreq - baseFreq) * ratio;
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
      this.engineSub.frequency.setTargetAtTime(freq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.1);
    }

    // 2. Rain ambience (muffled indoors!)
    const rainTarget = world.weather === 'rain' ? (world.interiors.isInside ? 0.012 : 0.042) : 0.0001;
    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.25);

    // 3. JR Yamanote Line rhythmic rail clack when standing near the elevated viaduct as the train passes!
    if (!world.interiors.isInside) {
      const tr = world.city.train;
      const dTrain = Math.hypot(world.player.x - tr.x, world.player.y - (tr.y - 140));
      if (dTrain < 460) {
        this.trainClackTimer -= dt;
        if (this.trainClackTimer <= 0) {
          this.trainClackTimer = 0.26;
          const vol = (1 - dTrain / 460) * 0.048;
          sfx.playNoise(0.05, 580, vol, 'bandpass');
          sfx.playTone(92, 54, 0.045, 'triangle', vol * 0.65);
        }
      }
    }
  }

  propSmash(kind) {
    if (sfx.muted) return;
    if (kind === 'hydrant') {
      sfx.playTone(280, 110, 0.12, 'triangle', 0.13);
      sfx.playNoise(0.32, 2200, 0.11, 'bandpass');
    } else if (kind === 'bench') {
      sfx.playNoise(0.14, 900, 0.16, 'lowpass');
      sfx.playTone(165, 65, 0.1, 'square', 0.09);
    } else {
      // Metallic streetlamp clang
      sfx.playTone(540, 180, 0.16, 'triangle', 0.12);
      sfx.playNoise(0.1, 1600, 0.1, 'bandpass');
    }
  }
}
