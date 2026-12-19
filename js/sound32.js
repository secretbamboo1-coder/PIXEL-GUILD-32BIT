/**
 * PIXEL GUILD 32-BIT — Warm 32-Bit RPG Web Audio Synth Engine
 * Layered FM-bell / polyphonic triangle+sine+saw chimes (PS1/GBA-SP RPG feel).
 */
(function (global) {
  'use strict';

  class Sound32 {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.bgmPlaying = false;
      this.bgmTimer = null;
      this.bgmStep = 0;
    }

    _ctx() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _voice(freq, startOffset, duration, type = 'triangle', volume = 0.06, cutoff = 2400) {
      if (!this.enabled) return;
      const ctx = this._ctx();
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const now = ctx.currentTime + startOffset;

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    click() {
      this._voice(659.25, 0, 0.05, 'triangle', 0.05, 2800);
      this._voice(987.77, 0.03, 0.07, 'sine', 0.04, 3200);
    }

    tab() {
      this._voice(523.25, 0, 0.045, 'triangle', 0.04, 2000);
      this._voice(783.99, 0.025, 0.06, 'sine', 0.035, 2600);
    }

    questAdd() {
      this._voice(523.25, 0, 0.09, 'triangle', 0.055);
      this._voice(659.25, 0.07, 0.09, 'triangle', 0.055);
      this._voice(783.99, 0.14, 0.18, 'sine', 0.06);
      this._voice(1046.5, 0.14, 0.22, 'triangle', 0.035);
    }

    questComplete() {
      // Rich 32-bit RPG Victory Chime (+10 XP!)
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._voice(n, idx * 0.07, 0.24, 'triangle', 0.06, 3000);
        this._voice(n * 2, idx * 0.07 + 0.01, 0.16, 'sine', 0.022, 4200);
      });
    }

    assistBonus() {
      // Sparkle chime for +2 XP Assist Bonus!
      this._voice(880, 0, 0.1, 'sine', 0.05, 3600);
      this._voice(1174.66, 0.07, 0.16, 'triangle', 0.05, 3800);
      this._voice(1567.98, 0.14, 0.24, 'sine', 0.045, 4200);
    }

    levelUp() {
      // Grand 32-bit RPG Level-Up Fanfare!
      const seq = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
      seq.forEach((n, idx) => {
        const dur = idx === seq.length - 1 ? 0.45 : 0.1;
        this._voice(n, idx * 0.085, dur, 'triangle', 0.065, 3400);
        this._voice(n * 0.5, idx * 0.085, dur, 'sine', 0.04, 1200);
      });
    }

    invite() {
      this._voice(587.33, 0, 0.08, 'sine', 0.05);
      this._voice(880.0, 0.08, 0.18, 'triangle', 0.05);
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) this.click();
      return this.enabled;
    }
  }

  global.Sound32 = new Sound32();
})(window);
