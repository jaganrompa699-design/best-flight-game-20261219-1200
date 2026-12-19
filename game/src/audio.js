// Every sound is synthesized with WebAudio — no files, no network.
// The engine is two detuned saws through a lowpass whose pitch and
// roughness follow the throttle; wind is filtered noise that grows
// with airspeed; rings, warnings and touchdowns get their own voices.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.46;
    this.master.connect(ctx.destination);

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscA.connect(this.engineFilter); this.oscB.connect(this.engineFilter);
    this.oscA.start(); this.oscB.start();

    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer; windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
  }

  update(plane, stalled) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 28 + plane.throttle * 74 + (plane.onGround ? 0 : plane.speed * 0.12);
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + plane.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.028 + plane.throttle * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.14, plane.speed * 0.0016), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + plane.speed * 9, t, 0.2);
    if (stalled && !this.muted && (!this.lastStallBeep || t - this.lastStallBeep > 0.55)) {
      this.lastStallBeep = t;
      this.tone(1180, 0.09, 0.05, 'square');
    }
  }

  tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  thump(strength) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.5, strength), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0); src.stop(t0 + 0.4);
  }

  ring() { this.tone(880, 0.35, 0.09); this.tone(1318, 0.5, 0.08, 'sine', null, 0.09); }
  leg() { this.tone(659, 0.22, 0.07); this.tone(988, 0.34, 0.07, 'sine', null, 0.1); }
  crate() { this.tone(523, 0.3, 0.08); this.tone(784, 0.45, 0.08, 'sine', null, 0.12); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 0.09, 'triangle', null, i * 0.13)); }
  fail() { this.tone(392, 0.7, 0.09, 'triangle', 196); }
  click() { this.tone(740, 0.06, 0.05, 'square'); }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
