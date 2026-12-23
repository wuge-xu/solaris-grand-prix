'use strict';

window.Solaris = window.Solaris || {};

(function initAudioModule(ns) {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.engineOsc = null;
      this.engineSub = null;
      this.engineGain = null;
      this.driftNoise = null;
      this.driftGain = null;
      this.muted = false;
      this.unlocked = false;
      this.musicStep = 0;
      this.musicAcc = 0;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.28;
        this.master.connect(this.ctx.destination);

        // Continuous kart engine hum
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.0001;
        const engineFilter = this.ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 420;

        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 68;

        this.engineSub = this.ctx.createOscillator();
        this.engineSub.type = 'triangle';
        this.engineSub.frequency.value = 34;

        this.engineOsc.connect(engineFilter);
        this.engineSub.connect(engineFilter);
        engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);

        this.engineOsc.start();
        this.engineSub.start();

        // Drift screech noise layer
        const bufferSize = this.ctx.sampleRate * 1;
        const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        this.driftNoise = this.ctx.createBufferSource();
        this.driftNoise.buffer = noiseBuf;
        this.driftNoise.loop = true;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1350;
        bp.Q.value = 2.2;

        this.driftGain = this.ctx.createGain();
        this.driftGain.gain.value = 0.0001;

        this.driftNoise.connect(bp);
        bp.connect(this.driftGain);
        this.driftGain.connect(this.master);
        this.driftNoise.start();

        this.unlocked = true;
      } catch {
        this.ctx = null;
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.03);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    updateContinuous(kart, phase, dt) {
      if (!this.ctx || !this.unlocked) return;
      const now = this.ctx.currentTime;
      const active = phase === 'racing' || phase === 'countdown';
      if (!active || !kart) {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.driftGain.gain.setTargetAtTime(0.0001, now, 0.05);
        return;
      }
      const speedNorm = Math.min(1.4, Math.abs(kart.speed) / 62);
      const boostLift = kart.boostTimer > 0 ? 34 : 0;
      const baseFreq = 62 + speedNorm * 115 + boostLift;
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
      this.engineGain.gain.setTargetAtTime(0.09 + speedNorm * 0.07, now, 0.05);

      const drifting = kart.driftDir !== 0 && phase === 'racing';
      this.driftGain.gain.setTargetAtTime(drifting ? 0.05 + kart.driftTier * 0.025 : 0.0001, now, 0.04);

      // Upbeat procedural coastal synth bassline during race
      if (phase === 'racing' && !this.muted) {
        const tempo = kart.lap >= 3 ? 0.145 : 0.175;
        this.musicAcc += dt;
        if (this.musicAcc >= tempo) {
          this.musicAcc -= tempo;
          const bassNotes = [130.81, 130.81, 164.81, 196.0, 146.83, 146.83, 174.61, 220.0];
          const leadNotes = [523.25, 0, 659.25, 587.33, 783.99, 0, 659.25, 880.0];
          const idx = this.musicStep % bassNotes.length;
          this.playTone(bassNotes[idx], 0.12, 'triangle', 0.045);
          if (leadNotes[idx] > 0 && this.musicStep % 2 === 0) {
            this.playTone(leadNotes[idx], 0.09, 'sine', 0.03);
          }
          this.musicStep++;
        }
      }
    }

    playTone(freq, duration, type, volume, slideTo) {
      if (!this.ctx || !this.unlocked || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(volume || 0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playCountdown(isGo) {
      if (isGo) {
        this.playTone(587.33, 0.14, 'triangle', 0.22);
        setTimeout(() => this.playTone(880, 0.34, 'sawtooth', 0.2), 70);
      } else {
        this.playTone(440, 0.18, 'triangle', 0.18);
      }
    }

    playHop() {
      this.playTone(210, 0.09, 'sine', 0.12, 340);
    }

    playDriftTierUp(tier) {
      const f = tier === 3 ? 980 : tier === 2 ? 740 : 540;
      this.playTone(f, 0.11, 'triangle', 0.14, f * 1.18);
    }

    playBoost(level) {
      const start = 260 + (level || 1) * 70;
      this.playTone(start, 0.32, 'sawtooth', 0.16, start * 2.1);
      this.playTone(start * 1.5, 0.26, 'triangle', 0.12, start * 2.4);
    }

    playItemPickup() {
      this.playTone(523.25, 0.09, 'sine', 0.15);
      setTimeout(() => this.playTone(659.25, 0.11, 'sine', 0.15), 65);
    }

    playItemReady() {
      this.playTone(784, 0.1, 'triangle', 0.16);
      setTimeout(() => this.playTone(1046.5, 0.18, 'triangle', 0.16), 80);
    }

    playProjectileFire(homing) {
      this.playTone(homing ? 660 : 480, 0.22, 'sawtooth', 0.16, homing ? 240 : 180);
    }

    playDropMine() {
      this.playTone(280, 0.14, 'square', 0.12, 130);
    }

    playShieldUp() {
      this.playTone(420, 0.24, 'sine', 0.16, 860);
    }

    playShieldDeflect() {
      this.playTone(920, 0.18, 'triangle', 0.2, 420);
    }

    playSpinHit() {
      this.playTone(340, 0.35, 'sawtooth', 0.22, 95);
    }

    playHitConfirm() {
      this.playTone(620, 0.14, 'triangle', 0.18, 920);
    }

    playBump() {
      this.playTone(125, 0.09, 'square', 0.13, 60);
    }

    playShortcutChime() {
      this.playTone(587.33, 0.1, 'triangle', 0.15);
      setTimeout(() => this.playTone(880, 0.16, 'triangle', 0.16), 80);
    }

    playLapChime(isFinal) {
      const notes = isFinal ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      notes.forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.16, 'triangle', 0.18), i * 85);
      });
    }

    playFinishFanfare(won) {
      const notes = won ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 523.25, 659.25];
      notes.forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.24, 'triangle', 0.2), i * 110);
      });
    }
  }

  ns.audio = new SoundEngine();
})(window.Solaris);
