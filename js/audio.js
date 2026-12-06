(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});

  /**
   * Synthesized Web Audio sound effects engine with zero external audio assets.
   */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.volume = 0.65;
      this._lastActivityAt = 0;
      this._lastMachineryAt = 0;
      this._lastWarningAt = 0;
    }

    ensureContext() {
      if (this.muted) return null;
      if (typeof window === 'undefined') return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    }

    _tone(freq, duration, type = 'sine', gainLevel = 0.25, delay = 0, slideTo = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }

      const targetGain = Math.max(0.0001, gainLevel * this.volume);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetGain, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    _noise(duration, gainLevel = 0.14, delay = 0, filterFreq = 800) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;

      const gain = ctx.createGain();
      const now = ctx.currentTime + delay;
      const targetGain = Math.max(0.0001, gainLevel * this.volume);
      gain.gain.setValueAtTime(targetGain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.02);
    }

    playClick() {
      this._tone(520, 0.06, 'triangle', 0.15);
    }

    playError() {
      this._tone(190, 0.14, 'sawtooth', 0.2, 0, 130);
      this._tone(150, 0.16, 'sawtooth', 0.18, 0.09, 110);
    }

    playWorkerAssign() {
      // Crisp foreman whistle chirp + confirm tone
      this._tone(660, 0.09, 'triangle', 0.22, 0, 880);
      this._tone(920, 0.11, 'sine', 0.18, 0.07);
    }

    playMaterialAllocate() {
      // Wooden/brick crate clack
      this._tone(240, 0.07, 'square', 0.16, 0, 160);
      this._noise(0.06, 0.16, 0.01, 650);
      this._tone(420, 0.08, 'triangle', 0.14, 0.06);
    }

    playConstructionActivity() {
      const now = Date.now();
      if (now - this._lastActivityAt < 480) return;
      this._lastActivityAt = now;
      // Hammer tap + metallic ping
      this._noise(0.05, 0.12, 0, 1400);
      this._tone(310, 0.06, 'triangle', 0.12, 0, 180);
    }

    playMachineryMove() {
      const now = Date.now();
      if (now - this._lastMachineryAt < 1400) return;
      this._lastMachineryAt = now;
      // Low diesel rumble / reverse beep hint
      this._tone(88, 0.22, 'sawtooth', 0.08, 0, 74);
    }

    playTruckArrival() {
      // Air brake hiss + two-tone truck horn
      this._noise(0.18, 0.16, 0, 1900);
      this._tone(293.66, 0.16, 'sawtooth', 0.16, 0.12);
      this._tone(369.99, 0.24, 'sawtooth', 0.16, 0.26);
    }

    playTaskComplete() {
      this._tone(523.25, 0.12, 'triangle', 0.22, 0);
      this._tone(659.25, 0.12, 'triangle', 0.22, 0.09);
      this._tone(783.99, 0.22, 'triangle', 0.25, 0.18);
    }

    playDeadlineWarning() {
      const now = Date.now();
      if (now - this._lastWarningAt < 1800) return;
      this._lastWarningAt = now;
      this._tone(880, 0.09, 'square', 0.15, 0);
      this._tone(880, 0.09, 'square', 0.15, 0.14);
    }

    playLevelVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this._tone(n, i === 3 ? 0.38 : 0.13, 'triangle', 0.26, i * 0.11);
      });
    }

    playGameFailure() {
      this._tone(311.13, 0.18, 'sawtooth', 0.2, 0, 277.18);
      this._tone(261.63, 0.2, 'sawtooth', 0.2, 0.18, 220);
      this._tone(196.0, 0.36, 'sawtooth', 0.22, 0.38, 130);
    }
  }

  ns.AudioEngine = AudioEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AudioEngine };
  }
})(typeof window !== 'undefined' ? window : globalThis);
