import { CONFIG } from '../config.js';

const SILENT_GAIN = 0.0001;

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.heli = null;
    this.pickup = null;
    this.plane = null;
    this.buffet = null;
  }

  #ensure() {
    if (this.muted || this.unavailable) return null;
    if (typeof window === 'undefined' || (!window.AudioContext && !window.webkitAudioContext)) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      try {
        this.ctx = new Ctx();
      } catch {
        this.unavailable = true;
        return null;
      }
    }
    return this.ctx;
  }

  #tone(ctx, freq, time, duration, type, gain) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(SILENT_GAIN, time + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration);
  }

  #noiseBurst(ctx, time, duration, gain, lowpassFreq = 900) {
    const source = ctx.createBufferSource();
    source.buffer = this.#getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpassFreq, time);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(SILENT_GAIN, time + duration);
    source.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    source.start(time);
    source.stop(time + duration);
  }

  #getNoiseBuffer(ctx) {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      prev = prev * 0.86 + white * 0.14;
      data[i] = prev;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  #createNoiseSource(ctx) {
    const source = ctx.createBufferSource();
    source.buffer = this.#getNoiseBuffer(ctx);
    source.loop = true;
    return source;
  }

  #ensureHeliVoice(ctx) {
    if (this.heli) return this.heli;

    // Three complete revolutions. Pulses are generated at audio rate so a
    // slow display or irregular animation frames won't scramble the beat.
    const { hoverRps, blades } = CONFIG.rotor;
    const length = Math.round(ctx.sampleRate * 3 / hoverRps);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const pcm = buffer.getChannelData(0);
    const noise = this.#getNoiseBuffer(ctx).getChannelData(0);
    const wave = cycles => Math.sin(2 * Math.PI * cycles);
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate;
      const beats = 3 * blades * i / length;
      const phase = beats % 1;
      const hit = phase / (blades * hoverRps);
      const impulse = (1 - Math.exp(-phase * 120)) * Math.exp(-phase * 5.4);
      const strength = Math.floor(beats) % blades === 0 ? 1 : 0.82;
      const slap = wave(114 * hit - 41 * hit * hit) + 0.57 * wave(227 * hit - 85 * hit * hit);
      const exhaust = wave(84 * t + 0.15 * wave(beats)) + 0.45 * wave(168 * t + 0.3);
      const whine = wave(427 * t + 0.22 * wave(beats));
      pcm[i] = 0.21 * strength * impulse * (slap + 1.9 * noise[i % noise.length])
        + 0.049 * exhaust + 0.013 * whine + 0.065 * noise[i % noise.length];
    }

    const source = ctx.createBufferSource();
    source.loop = true;
    source.buffer = buffer;
    const master = ctx.createGain();
    master.gain.value = 0;
    source.connect(master);
    master.connect(ctx.destination);
    source.start();
    this.heli = { master, source };
    return this.heli;
  }

  #ensurePickupVoice(ctx) {
    if (this.pickup) return this.pickup;

    const master = ctx.createGain();
    const toneGain = ctx.createGain();
    const gritGain = ctx.createGain();
    const gritFilter = ctx.createBiquadFilter();
    const toneOsc = ctx.createOscillator();
    const gritSource = this.#createNoiseSource(ctx);

    master.gain.value = SILENT_GAIN;
    toneGain.gain.value = 0.08;
    gritGain.gain.value = 0.02;
    gritFilter.type = 'bandpass';
    gritFilter.frequency.value = 280;
    gritFilter.Q.value = 2.4;
    toneOsc.type = 'sawtooth';
    toneOsc.frequency.value = 180;

    toneOsc.connect(toneGain);
    toneGain.connect(master);
    gritSource.connect(gritFilter);
    gritFilter.connect(gritGain);
    gritGain.connect(master);
    master.connect(ctx.destination);

    toneOsc.start();
    gritSource.start();

    this.pickup = {
      master,
      toneGain,
      gritGain,
      gritFilter,
      toneOsc,
    };
    return this.pickup;
  }

  #ensurePlaneVoice(ctx) {
    if (this.plane) return this.plane;

    const master = ctx.createGain();
    const bodyGain = ctx.createGain();
    const hissGain = ctx.createGain();
    const hissFilter = ctx.createBiquadFilter();
    const bodyOsc = ctx.createOscillator();
    const hissSource = this.#createNoiseSource(ctx);
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

    master.gain.value = SILENT_GAIN;
    bodyGain.gain.value = 0.14;
    hissGain.gain.value = 0.02;
    hissFilter.type = 'bandpass';
    hissFilter.frequency.value = 320;
    hissFilter.Q.value = 0.9;
    bodyOsc.type = 'sawtooth';
    bodyOsc.frequency.value = 110;

    bodyOsc.connect(bodyGain);
    hissSource.connect(hissFilter);
    hissFilter.connect(hissGain);
    if (panner) {
      bodyGain.connect(panner);
      hissGain.connect(panner);
      panner.connect(master);
    } else {
      bodyGain.connect(master);
      hissGain.connect(master);
    }
    master.connect(ctx.destination);

    bodyOsc.start();
    hissSource.start();

    this.plane = {
      master,
      bodyGain,
      hissGain,
      hissFilter,
      bodyOsc,
      panner,
    };
    return this.plane;
  }

  #ensureBuffetVoice(ctx) {
    if (this.buffet) return this.buffet;

    const master = ctx.createGain();
    const noiseGain = ctx.createGain();
    const lowpass = ctx.createBiquadFilter();
    const bandpass = ctx.createBiquadFilter();
    const source = this.#createNoiseSource(ctx);

    master.gain.value = SILENT_GAIN;
    noiseGain.gain.value = 0.08;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 260;
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 90;
    bandpass.Q.value = 0.65;

    source.connect(lowpass);
    lowpass.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(master);
    master.connect(ctx.destination);

    source.start();

    this.buffet = {
      master,
      noiseGain,
      lowpass,
      bandpass,
    };
    return this.buffet;
  }

  enable() {
    const ctx = this.#ensure();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopWorldAudio();
      this.ctx?.suspend().catch(() => {});
    } else if (this.ctx) this.enable();
  }

  setHelicopterRotor({ rps, load = 0 }) {
    const ctx = this.#ensure();
    if (!ctx) return;
    const { source, master } = this.#ensureHeliVoice(ctx);
    const { hoverRps, maxRps } = CONFIG.rotor;
    const pitch = rps / hoverRps;
    const power = clamp01((rps - hoverRps) / (maxRps - hoverRps));
    const volume = clamp01(pitch) * (0.93 + 0.37 * power + 0.09 * load);
    source.playbackRate.setTargetAtTime(Math.max(0.08, pitch), ctx.currentTime, 0.025);
    master.gain.setTargetAtTime(volume, ctx.currentTime, 0.035);
  }

  setPickupWinch(mode = null, progress = 0) {
    const ctx = this.#ensure();
    if (!ctx) return;
    const pickup = this.#ensurePickupVoice(ctx);
    const t = ctx.currentTime;
    if (!mode) {
      pickup.master.gain.setTargetAtTime(SILENT_GAIN, t, 0.06);
      return;
    }

    const lift = clamp01(1 - progress);
    const isRefugee = mode === 'refugee';
    const buzz = Math.abs(Math.sin(t * (11 + lift * 6)));
    pickup.toneOsc.frequency.setTargetAtTime((isRefugee ? 220 : 160) + lift * 90 + buzz * 16, t, 0.04);
    pickup.gritFilter.frequency.setTargetAtTime((isRefugee ? 380 : 250) + lift * 180, t, 0.05);
    pickup.toneGain.gain.setTargetAtTime((isRefugee ? 0.05 : 0.07) + buzz * 0.03, t, 0.05);
    pickup.gritGain.gain.setTargetAtTime((isRefugee ? 0.012 : 0.02) + lift * 0.02, t, 0.05);
    pickup.master.gain.setTargetAtTime(isRefugee ? 0.58 : 0.54, t, 0.05);
  }

  setAircraftFlyby(distance = Infinity, relX = 0, speed = 0) {
    const ctx = this.#ensure();
    if (!ctx) return;
    const plane = this.#ensurePlaneVoice(ctx);
    const t = ctx.currentTime;
    const activeRange = 72;
    if (!Number.isFinite(distance) || distance > activeRange) {
      plane.master.gain.setTargetAtTime(SILENT_GAIN, t, 0.14);
      return;
    }

    const close = clamp01(1 - distance / activeRange);
    const bodyFreq = 88 + close * 135 + speed * 0.4;
    const hissFreq = 260 + close * 420;
    plane.bodyOsc.frequency.setTargetAtTime(bodyFreq, t, 0.06);
    plane.hissFilter.frequency.setTargetAtTime(hissFreq, t, 0.08);
    plane.bodyGain.gain.setTargetAtTime(0.04 + close * 0.14, t, 0.08);
    plane.hissGain.gain.setTargetAtTime(0.01 + close * 0.05, t, 0.08);
    if (plane.panner) plane.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, relX / 55)), t, 0.08);
    plane.master.gain.setTargetAtTime(0.015 + close * close * 0.55, t, 0.08);
  }

  setCycloneBuffet(intensity = 0) {
    const ctx = this.#ensure();
    if (!ctx) return;
    const buffet = this.#ensureBuffetVoice(ctx);
    const t = ctx.currentTime;
    if (intensity <= 0.001) {
      buffet.master.gain.setTargetAtTime(SILENT_GAIN, t, 0.12);
      return;
    }

    const force = clamp01(intensity);
    buffet.lowpass.frequency.setTargetAtTime(350 + force * 650, t, 0.08);
    buffet.bandpass.frequency.setTargetAtTime(115 + force * 340, t, 0.08);
    buffet.noiseGain.gain.setTargetAtTime(0.28 + force * 0.45, t, 0.08);
    buffet.master.gain.setTargetAtTime(0.02 + force * 0.85, t, 0.08);
  }

  stopWorldAudio() {
    if (!this.ctx) return;
    if (this.heli) this.heli.master.gain.setTargetAtTime(SILENT_GAIN, this.ctx.currentTime, 0.08);
    if (this.pickup) this.pickup.master.gain.setTargetAtTime(SILENT_GAIN, this.ctx.currentTime, 0.06);
    if (this.plane) this.plane.master.gain.setTargetAtTime(SILENT_GAIN, this.ctx.currentTime, 0.12);
    if (this.buffet) this.buffet.master.gain.setTargetAtTime(SILENT_GAIN, this.ctx.currentTime, 0.12);
  }

  play(name) {
    const ctx = this.#ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (name === 'complete') {
      [392, 494, 587, 784].forEach((freq, i) => this.#tone(ctx, freq, t + i * 0.14, 0.42, 'triangle', 0.07));
      return;
    }
    if (name === 'drop') {
      this.#tone(ctx, 380, t, 0.08, 'square', 0.084);
      this.#tone(ctx, 260, t + 0.07, 0.1, 'triangle', 0.105);
      return;
    }
    if (name === 'fuelTick') {
      this.#tone(ctx, 1050, t, 0.062, 'square', 0.11);
      this.#tone(ctx, 520, t + 0.008, 0.084, 'triangle', 0.15);
      this.#noiseBurst(ctx, t, 0.045, 0.21, 2400);
      return;
    }
    if (name === 'tick') {
      this.#tone(ctx, 900, t, 0.045, 'square', 0.074);
      return;
    }
    if (name === 'pickupCrateAttach') {
      this.#tone(ctx, 150, t, 0.12, 'square', 0.095);
      this.#tone(ctx, 210, t + 0.03, 0.14, 'triangle', 0.084);
      return;
    }
    if (name === 'pickupCrateComplete' || name === 'cargoReady') {
      this.#tone(ctx, 320, t, 0.08, 'triangle', 0.105);
      this.#tone(ctx, 460, t + 0.07, 0.12, 'triangle', 0.095);
      if (name === 'cargoReady') this.#tone(ctx, 640, t + 0.18, 0.34, 'triangle', 0.12);
      return;
    }
    if (name === 'pickupRefugeeAttach') {
      this.#tone(ctx, 620, t, 0.08, 'sine', 0.074);
      this.#tone(ctx, 780, t + 0.05, 0.1, 'sine', 0.063);
      return;
    }
    if (name === 'pickupRefugeeComplete') {
      this.#tone(ctx, 720, t, 0.08, 'triangle', 0.084);
      this.#tone(ctx, 980, t + 0.06, 0.12, 'triangle', 0.08);
      return;
    }
    if (name === 'crashImpact') {
      this.#noiseBurst(ctx, t, 0.28, 0.09, 720);
      this.#tone(ctx, 120, t, 0.22, 'sawtooth', 0.126);
      this.#tone(ctx, 78, t + 0.03, 0.35, 'triangle', 0.126);
    }
  }
}
