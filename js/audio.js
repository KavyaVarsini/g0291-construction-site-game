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
      this.ambientEnabled = true;
      this.ambientVolume = 0.35;
      this._ambientActive = false;
      this._ambientNodes = null;
      this._ambientEventTimer = null;
      this._lastActivityAt = 0;
      this._lastMachineryAt = 0;
      this._lastWarningAt = 0;
    }

    ensureContext(ignoreMute = false) {
      if (!ignoreMute && this.muted) return null;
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
      if (this.muted) {
        this._teardownAmbientNodes();
      } else if (this._ambientActive && this.ambientEnabled) {
        this._ensureAmbientNodes();
      }
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    }

    setAmbientEnabled(enabled) {
      this.ambientEnabled = Boolean(enabled);
      if (!this.ambientEnabled) {
        this._teardownAmbientNodes();
      } else if (this._ambientActive && !this.muted) {
        this._ensureAmbientNodes();
      }
    }

    setAmbientVolume(vol) {
      const parsed = Number(vol);
      this.ambientVolume = Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0.35;
      this._updateAmbientGain();
    }

    startAmbient() {
      this._ambientActive = true;
      if (this.muted || !this.ambientEnabled || this.ambientVolume <= 0) {
        this._teardownAmbientNodes();
        return;
      }
      this._ensureAmbientNodes();
    }

    stopAmbient() {
      this._ambientActive = false;
      this._teardownAmbientNodes();
    }

    _updateAmbientGain() {
      if (!this._ambientNodes || !this.ctx) return;
      const now = this.ctx.currentTime;
      const target =
        this.muted || !this.ambientEnabled ? 0.0001 : Math.max(0.0001, 0.24 * this.ambientVolume);
      this._ambientNodes.master.gain.setTargetAtTime(target, now, 0.08);
    }

    _ensureAmbientNodes() {
      if (this._ambientNodes) {
        this._updateAmbientGain();
        return;
      }
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const master = ctx.createGain();
      const target = Math.max(0.0001, 0.24 * this.ambientVolume);
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(target, now + 0.35);
      master.connect(ctx.destination);

      // 3-second brown/pink-filtered noise bed for distant wind & yard rumble
      const len = Math.max(1, Math.floor(ctx.sampleRate * 3));
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.03 * white) / 1.03;
        data[i] = lastOut * 2.8;
      }
      // Smooth loop seam
      const fadeSamples = Math.min(400, Math.floor(len / 8));
      for (let i = 0; i < fadeSamples; i++) {
        const w = i / fadeSamples;
        data[i] *= w;
        data[len - 1 - i] *= w;
      }

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buffer;
      noiseSrc.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 260;

      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.72;

      // Gentle LFO breathing on the low-pass cutoff
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.16;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 75;
      lfo.connect(lfoDepth);
      lfoDepth.connect(noiseFilter.frequency);

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);

      // Soft distant generator / diesel idle hum
      const humOsc = ctx.createOscillator();
      humOsc.type = 'triangle';
      humOsc.frequency.value = 56;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 135;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.12;
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);

      noiseSrc.start(now);
      lfo.start(now);
      humOsc.start(now);

      this._ambientNodes = { master, noiseSrc, lfo, humOsc };
      this._scheduleAmbientEvent();
    }

    _scheduleAmbientEvent() {
      if (this._ambientEventTimer) {
        clearTimeout(this._ambientEventTimer);
        this._ambientEventTimer = null;
      }
      if (!this._ambientActive || this.muted || !this.ambientEnabled) return;

      const delayMs = 2400 + Math.random() * 3200;
      this._ambientEventTimer = setTimeout(() => {
        this._ambientEventTimer = null;
        if (!this._ambientActive || this.muted || !this.ambientEnabled) return;
        this._playDistantSiteCue();
        this._scheduleAmbientEvent();
      }, delayMs);
    }

    _playDistantSiteCue() {
      const ctx = this.ensureContext();
      if (!ctx || !this._ambientNodes) return;

      const now = ctx.currentTime;
      const roll = Math.random();
      const baseVol = Math.max(0.0001, this.ambientVolume * 0.12);

      if (roll < 0.45) {
        // Distant muffled hammer / steel clink
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520 + Math.random() * 240, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(baseVol * 0.45, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (roll < 0.78) {
        // Distant truck reverse beep pair
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.19;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(920, t);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(baseVol * 0.25, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.1);
        }
      } else {
        // Distant air-brake / pneumatic release
        const dur = 0.22;
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(baseVol * 0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
        src.stop(now + dur + 0.02);
      }
    }

    _teardownAmbientNodes() {
      if (this._ambientEventTimer) {
        clearTimeout(this._ambientEventTimer);
        this._ambientEventTimer = null;
      }
      if (!this._ambientNodes) return;
      const nodes = this._ambientNodes;
      this._ambientNodes = null;
      try {
        if (this.ctx) {
          const now = this.ctx.currentTime;
          nodes.master.gain.setTargetAtTime(0.0001, now, 0.04);
        }
        setTimeout(() => {
          try { nodes.noiseSrc.stop(); } catch (e) {}
          try { nodes.lfo.stop(); } catch (e) {}
          try { nodes.humOsc.stop(); } catch (e) {}
          try { nodes.master.disconnect(); } catch (e) {}
        }, 160);
      } catch (e) {
        // Ignore teardown errors
      }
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
