// Authentic Shinjuku Kabukicho Procedural Web Audio BGM Radio
// Features 3-note jazz/city-pop chord voicings, synthesized kick/snare/hi-hat drums,
// and Japanese Miyako-bushi / minor-9th scales for unmistakable Kabukicho atmosphere!

export const RADIO_STATIONS = [
  { id: 'off', name: 'RADIO OFF', genre: '' },
  {
    // 1. 90s Shinjuku Neon City-Pop / Yakuza-style night groove (Fm9 - Bb13 - Ebmaj7 - Cm7)
    id: 'kabuki_neon',
    name: 'KABUKI NEON 89.7',
    genre: 'SHINJUKU CITY POP',
    bpm: 114,
    bass: [87.3, 0, 87.3, 174.6, 116.5, 0, 116.5, 103.8, 77.8, 0, 77.8, 155.6, 65.4, 0, 98.0, 116.5],
    chords: [
      [349.2, 415.3, 523.3, 622.3], // Fm7
      null, null, [349.2, 415.3, 523.3],
      [233.1, 349.2, 415.3, 587.3], // Bb9
      null, null, null,
      [311.1, 392.0, 466.2, 587.3], // Ebmaj7
      null, null, [311.1, 392.0, 466.2],
      [261.6, 311.1, 392.0, 466.2], // Cm7
      null, [293.7, 349.2, 440.0], null,
    ],
    lead: [622.3, 0, 523.3, 587.3, 622.3, 0, 698.5, 622.3, 587.3, 0, 466.2, 523.3, 466.2, 392.0, 349.2, 0],
    kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    leadType: 'triangle',
    chordType: 'sine',
    pluck: false,
  },
  {
    // 2. Golden Gai Shamisen x Lo-Fi Beat (Japanese Miyako-bushi scale: D, Eb, G, A, Bb, D!)
    id: 'golden_gai',
    name: 'GOLDEN GAI 77.3',
    genre: '和風三味線ビート',
    bpm: 92,
    bass: [73.4, 0, 0, 73.4, 77.8, 0, 73.4, 0, 98.0, 0, 110.0, 0, 116.5, 0, 110.0, 77.8],
    chords: [
      [293.7, 311.1, 440.0], null, null, null,
      [311.1, 392.0, 466.2], null, null, null,
      [293.7, 392.0, 440.0], null, null, null,
      [233.1, 311.1, 440.0], null, [293.7, 440.0], null,
    ],
    // Shamisen-style Miyako-bushi riff (D4-Eb4-G4-A4-Bb4-D5)
    lead: [587.3, 622.3, 587.3, 440.0, 466.2, 440.0, 392.0, 0, 440.0, 466.2, 587.3, 0, 622.3, 587.3, 440.0, 311.1],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    leadType: 'sawtooth',
    chordType: 'triangle',
    pluck: true,
  },
  {
    // 3. Shinjuku Midnight Noir Jazz (Dm9 - G13 - Cmaj9 - A7)
    id: 'shinjuku_noir',
    name: 'SHINJUKU NOIR 92.4',
    genre: 'MIDNIGHT JAZZ',
    bpm: 88,
    bass: [73.4, 0, 87.3, 98.0, 98.0, 0, 110.0, 123.5, 65.4, 0, 82.4, 98.0, 110.0, 0, 98.0, 82.4],
    chords: [
      [293.7, 349.2, 440.0, 523.3], null, null, [293.7, 349.2, 440.0],
      [246.9, 349.2, 440.0, 493.9], null, null, null,
      [261.6, 329.6, 392.0, 493.9], null, null, [261.6, 329.6, 392.0],
      [220.0, 277.2, 349.2, 440.0], null, null, null,
    ],
    lead: [440.0, 0, 523.3, 587.3, 659.3, 0, 587.3, 523.3, 493.9, 0, 392.0, 440.0, 349.2, 0, 329.6, 0],
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    leadType: 'triangle',
    chordType: 'sine',
    pluck: false,
  },
  {
    // 4. Wangan Midnight Drive (Dark driving minor synthwave: Am - F - G - Em)
    id: 'wangan',
    name: 'WANGAN 101.5',
    genre: 'MIDNIGHT DRIVE',
    bpm: 128,
    bass: [110, 110, 220, 110, 87.3, 87.3, 174.6, 87.3, 98.0, 98.0, 196.0, 98.0, 82.4, 82.4, 164.8, 98.0],
    chords: [
      [220.0, 261.6, 329.6], null, null, null,
      [174.6, 220.0, 261.6], null, null, null,
      [196.0, 246.9, 293.7], null, null, null,
      [164.8, 196.0, 246.9], null, null, null,
    ],
    lead: [440, 0, 523.3, 659.3, 587.3, 523.3, 440, 0, 392.0, 440, 493.9, 587.3, 659.3, 587.3, 493.9, 0],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    leadType: 'sawtooth',
    chordType: 'triangle',
    pluck: false,
  },
];

export class RadioEngine {
  constructor() {
    this.ctx = null;
    this.stationIndex = 0;
    this.step = 0;
    this.timer = 0;
    this.muted = false;
  }

  get currentStation() {
    return RADIO_STATIONS[this.stationIndex];
  }

  ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setStation(index) {
    this.stationIndex = ((index % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    this.step = 0;
    this.timer = 0;
    if (this.stationIndex !== 0) this.ensureCtx();
    return this.currentStation;
  }

  nextStation() {
    return this.setStation(this.stationIndex + 1);
  }

  setMuted(muted) {
    this.muted = muted;
  }

  playTone(freq, dur, type, vol, filterFreq = 1400, pluck = false) {
    if (!this.ctx || !freq || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(pluck ? 2600 : filterFreq, now);
    if (pluck) {
      filter.frequency.exponentialRampToValueAtTime(420, now + dur * 0.85);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + (pluck ? 0.006 : 0.018));
    gain.gain.exponentialRampToValueAtTime(0.001, now + (pluck ? dur * 0.72 : dur));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playChord(freqs, dur, type, vol) {
    if (!freqs) return;
    const perNote = vol / freqs.length;
    for (const f of freqs) {
      this.playTone(f, dur, type, perNote, 1100, false);
    }
  }

  playKick() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playSnare() {
    if (!this.ctx || this.muted) return;
    const len = Math.floor(this.ctx.sampleRate * 0.09);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.09);
  }

  playHat(vol = 0.018) {
    if (!this.ctx || this.muted) return;
    const len = Math.floor(this.ctx.sampleRate * 0.03);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.03);
  }

  update(dt, active) {
    if (!active || this.muted || this.stationIndex === 0) return;
    const st = this.currentStation;
    const stepDur = 60 / st.bpm / 2;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer += stepDur;
      const idx = this.step % 16;

      if (st.kick[idx]) this.playKick();
      if (st.snare[idx]) this.playSnare();
      this.playHat(idx % 2 === 1 ? 0.018 : 0.009);

      if (st.bass[idx]) {
        this.playTone(st.bass[idx], stepDur * 1.15, 'triangle', 0.075, 420, false);
      }
      if (st.chords[idx]) {
        this.playChord(st.chords[idx], stepDur * 2.4, st.chordType, 0.055);
      }
      if (st.lead[idx]) {
        this.playTone(st.lead[idx], stepDur * 1.1, st.leadType, 0.038, 1650, st.pluck);
      }

      this.step++;
    }
  }
}

export const radio = new RadioEngine();
