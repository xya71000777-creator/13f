/* -------------------------------------------------------------------------
   13F — synthesized room tone, heartbeat, lift chimes and bad intentions.
   No audio files; everything is generated inside the Web Audio graph.
   ------------------------------------------------------------------------- */

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.reverb = null;
    this.reverbGain = null;
    this.droneFilter = null;
    this.droneGain = null;
    this.windGain = null;
    this.started = false;
    this.enabled = false;
    this.volume = 0.62;
    this._heartbeatTimer = null;
    this._nodes = [];
    this._mood = 0;
    this.bgm = null;
    this.bgmSource = null;
    this.bgmGain = null;
    this.bgmAnalyser = null;
    this.bgmData = null;
    this.beatTimer = 0;
    this.beatBaseline = 0;
    this.beatPrevious = 0;
    this.beatLastAt = 0;
    this.beatLastFrame = 0;
    this.beatPulse = 0;
    this.beatCss = -1;
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.beatLight = document.getElementById("beat-light");
    this.beatNodes = [
      ...document.querySelectorAll(".logo-glow, .room-progress i, .rail-line i, .room-next-lamp"),
    ];
  }

  async start() {
    if (!this.ctx) this._create();
    this._initBgm();
    this._startBeatLoop();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    if (!this.started) this._buildBed();
    this.started = true;
    this.setEnabled(true);
  }

  _create() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 24;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.35;
    this.compressor.connect(this.master);

    // a dark, long decay room — the corridor has no soft surfaces
    const seconds = 3.4;
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(2, Math.floor(rate * seconds), rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.4);
      }
    }
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = buffer;
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.34;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.compressor);
  }

  _buildBed() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // low, unstable building hum
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = "lowpass";
    this.droneFilter.frequency.value = 190;
    this.droneFilter.Q.value = 1.3;
    this.droneGain.connect(this.droneFilter);
    this.droneFilter.connect(this.compressor);
    this.droneFilter.connect(this.reverb);

    const droneFreqs = [36.7, 55.1, 73.4];
    droneFreqs.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = index === 1 ? "triangle" : "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = index === 0 ? 0.16 : index === 1 ? 0.08 : 0.035;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.07 + index * 0.033;
      lfoGain.gain.value = 0.018;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      osc.connect(g);
      g.connect(this.droneGain);
      osc.start(now);
      lfo.start(now);
      this._nodes.push(osc, lfo, g, lfoGain);
    });
    this.droneGain.gain.setTargetAtTime(0.44, now, 2.2);

    // an airy, wet draught moving through the atrium
    const windBuffer = this._makeNoiseBuffer(5.5);
    const wind = ctx.createBufferSource();
    wind.buffer = windBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 320;
    windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.compressor);
    this.windGain.connect(this.reverb);
    wind.start(now);
    this._nodes.push(wind, windFilter, this.windGain);

    const windLfo = ctx.createOscillator();
    const windLfoGain = ctx.createGain();
    windLfo.frequency.value = 0.045;
    windLfoGain.gain.value = 160;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windLfo.start(now);
    this._nodes.push(windLfo, windLfoGain);
    this.windGain.gain.setTargetAtTime(0.065, now, 3.0);

    // a thin fluorescent whine, almost below conscious hearing
    const whine = ctx.createOscillator();
    whine.type = "sawtooth";
    whine.frequency.value = 4820;
    const whineFilter = ctx.createBiquadFilter();
    whineFilter.type = "highpass";
    whineFilter.frequency.value = 3200;
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0.0012;
    whine.connect(whineFilter);
    whineFilter.connect(whineGain);
    whineGain.connect(this.compressor);
    whine.start(now);
    this._nodes.push(whine, whineFilter, whineGain);

    this._heartbeatTimer = setInterval(() => {
      if (this.enabled && !document.hidden) this.heartbeat();
    }, 2600);
  }

  _makeNoiseBuffer(seconds) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      data[i] = last * 3.4;
    }
    return buffer;
  }

  _initBgm() {
    if (this.bgm) return;
    const audio = new Audio("./assets/bgm-anti-general-infernal.flac");
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 1;
    audio.addEventListener("error", () => {
      console.warn("[13F] BGM load failed.");
    });
    this.bgm = audio;
    try {
      this.bgmSource = this.ctx.createMediaElementSource(audio);
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.28;
      this.bgmAnalyser = this.ctx.createAnalyser();
      this.bgmAnalyser.fftSize = 2048;
      this.bgmAnalyser.smoothingTimeConstant = 0.16;
      this.bgmData = new Uint8Array(this.bgmAnalyser.frequencyBinCount);
      this.bgmSource.connect(this.bgmAnalyser);
      this.bgmAnalyser.connect(this.bgmGain);
      this.bgmGain.connect(this.master);
    } catch (error) {
      console.warn("[13F] BGM unavailable:", error);
      this.bgm = null;
    }
  }

  _playBgm() {
    if (!this.bgm || !this.enabled) return;
    const playback = this.bgm.play();
    if (playback?.catch) {
      playback.catch((error) => {
        if (error?.name !== "AbortError") console.warn("[13F] BGM play blocked:", error);
      });
    }
  }

  _setBeat(value) {
    const clamped = this.reduceMotion ? 0 : Math.max(0, Math.min(1, value));
    if (Math.abs(clamped - this.beatCss) < 0.004) return;
    this.beatCss = clamped;
    const beat = clamped.toFixed(3);
    this.beatLight?.style.setProperty("--beat", beat);
    for (const node of this.beatNodes) node.style.setProperty("--beat", beat);
  }

  _startBeatLoop() {
    if (this.beatTimer || !this.ctx) return;
    this.beatTimer = window.setInterval(() => {
      const now = performance.now();
      if (!this.enabled || !this.bgmAnalyser || !this.bgmData) {
        this._setBeat(0);
        return;
      }

      this.bgmAnalyser.getByteFrequencyData(this.bgmData);
      let low = 0;
      for (let bin = 1; bin <= 7; bin++) low += this.bgmData[bin];
      low /= 7;

      const flux = low - this.beatPrevious;
      this.beatPrevious = low;
      if (!this.beatBaseline) this.beatBaseline = low;
      this.beatBaseline = this.beatBaseline * 0.992 + low * 0.008;

      const elapsed = Math.min(80, now - (this.beatLastFrame || now));
      this.beatLastFrame = now;
      this.beatPulse *= Math.pow(0.92, elapsed / 16.67);

      if (
        low > 30 &&
        flux > 8 &&
        low > this.beatBaseline * 1.22 &&
        now - this.beatLastAt > 140
      ) {
        this.beatLastAt = now;
        this.beatPulse = Math.min(1, 0.64 + flux / 90);
      }

      this._setBeat(this.beatPulse);
    }, 20);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const target = enabled ? this.volume : 0;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, enabled ? 1.8 : 0.55);
    if (enabled) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      this._playBgm();
      this._startBeatLoop();
    }
  }

  async toggle() {
    if (!this.started) {
      await this.start();
      return true;
    }
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  _envelope(node, time, peak, attack, decay, destination = this.compressor) {
    node.gain.cancelScheduledValues(time);
    node.gain.setValueAtTime(0.0001, time);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    node.connect(destination);
  }

  heartbeat() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const thump = (at, gain, freq) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(24, at + 0.2);
      const g = ctx.createGain();
      this._envelope(g, at, gain, 0.012, 0.28);
      osc.connect(g);
      osc.start(at);
      osc.stop(at + 0.36);
      const click = ctx.createBufferSource();
      click.buffer = this._makeNoiseBuffer(0.08);
      const cf = ctx.createBiquadFilter();
      cf.type = "lowpass";
      cf.frequency.value = 160;
      const cg = ctx.createGain();
      this._envelope(cg, at, gain * 0.45, 0.004, 0.11);
      click.connect(cf);
      cf.connect(cg);
      click.start(at);
      click.stop(at + 0.12);
    };
    thump(now, 0.13, 57);
    thump(now + 0.24, 0.09, 49);
  }

  chime() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.03;
    [880, 660, 440].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      const pan = ctx.createStereoPanner();
      pan.pan.value = i === 1 ? -0.3 : 0.25;
      g.gain.setValueAtTime(0.0001, now + i * 0.34);
      g.gain.exponentialRampToValueAtTime(0.06, now + i * 0.34 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.34 + 1.9);
      osc.connect(g);
      g.connect(pan);
      pan.connect(this.compressor);
      pan.connect(this.reverb);
      osc.start(now + i * 0.34);
      osc.stop(now + i * 0.34 + 2.0);
    });
  }

  rumble(duration = 2.0) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = this._makeNoiseBuffer(Math.min(4, duration + 0.4));
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + duration);
    filter.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.23, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.compressor);
    g.connect(this.reverb);
    src.start(now);
    src.stop(now + duration + 0.2);

    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(44, now);
    sub.frequency.exponentialRampToValueAtTime(27, now + duration);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.exponentialRampToValueAtTime(0.16, now + 0.2);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    sub.connect(sg);
    sg.connect(this.compressor);
    sub.start(now);
    sub.stop(now + duration + 0.1);
  }

  sting() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    const hit = ctx.createBufferSource();
    hit.buffer = this._makeNoiseBuffer(0.9);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.16, now);
    hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    hit.connect(hp);
    hp.connect(hg);
    hg.connect(this.compressor);
    hg.connect(this.reverb);
    hit.start(now);
    hit.stop(now + 0.9);

    [146.8, 311.1, 466.2, 932.3].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, now + 2.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.036 / (i + 1), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2400;
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.compressor);
      g.connect(this.reverb);
      osc.start(now);
      osc.stop(now + 2.7);
    });
  }

  whisper() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.03;
    const src = ctx.createBufferSource();
    src.buffer = this._makeNoiseBuffer(1.5);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 830 + Math.random() * 600;
    bp.Q.value = 5.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.026, now + 0.2);
    g.gain.linearRampToValueAtTime(0.0001, now + 1.2);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    pan.connect(this.compressor);
    pan.connect(this.reverb);
    src.start(now);
    src.stop(now + 1.5);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 7.4;
    lfoGain.gain.value = 380;
    lfo.connect(lfoGain);
    lfoGain.connect(bp.frequency);
    lfo.start(now);
    lfo.stop(now + 1.4);
  }

  click() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = 1220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.009, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  staticBurst(duration = 0.22, gain = 0.09) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const src = ctx.createBufferSource();
    src.buffer = this._makeNoiseBuffer(Math.max(0.12, duration + 0.08));
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 900;
    hp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.setValueAtTime(gain * (0.7 + Math.random() * 0.3), now + duration * 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.compressor);
    src.start(now);
    src.stop(now + duration + 0.1);

    const crackle = ctx.createOscillator();
    crackle.type = "square";
    crackle.frequency.setValueAtTime(74, now);
    crackle.frequency.exponentialRampToValueAtTime(41, now + duration);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.02, now);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.9);
    crackle.connect(cg);
    cg.connect(this.compressor);
    crackle.start(now);
    crackle.stop(now + duration);
  }

  dreadDing() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    [196, 233.1, 392, 466.2].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.055 / (i + 1), now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 4.2 + i * 0.3);
      const pan = ctx.createStereoPanner();
      pan.pan.value = i === 1 ? -0.5 : i === 3 ? 0.4 : 0;
      osc.connect(g);
      g.connect(pan);
      pan.connect(this.compressor);
      pan.connect(this.reverb);
      osc.start(now);
      osc.stop(now + 4.6 + i * 0.3);
    });
  }

  footstep(gain = 0.08) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.exponentialRampToValueAtTime(31, now + 0.16);
    const g = ctx.createGain();
    this._envelope(g, now, gain, 0.006, 0.2);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + 0.24);
    const click = ctx.createBufferSource();
    click.buffer = this._makeNoiseBuffer(0.08);
    const cf = ctx.createBiquadFilter();
    cf.type = "lowpass";
    cf.frequency.value = 210;
    const cg = ctx.createGain();
    this._envelope(cg, now, gain * 0.4, 0.002, 0.08);
    click.connect(cf);
    cf.connect(cg);
    click.start(now);
    click.stop(now + 0.09);
  }

  setMood(value) {
    if (!this.ctx) return;
    this._mood = value;
    const now = this.ctx.currentTime;
    if (this.droneFilter) {
      this.droneFilter.frequency.setTargetAtTime(155 + value * 120, now, 0.8);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.05 + value * 0.055, now, 1.5);
    }
  }

  dispose() {
    clearInterval(this._heartbeatTimer);
    if (this.beatTimer) clearInterval(this.beatTimer);
    this.bgm?.pause?.();
    this._nodes.forEach((node) => {
      try { node.stop?.(); } catch (e) { /* already stopped */ }
      try { node.disconnect?.(); } catch (e) { /* already disconnected */ }
    });
    this.ctx?.close();
  }
}
