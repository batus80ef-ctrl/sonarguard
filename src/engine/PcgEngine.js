/**
 * PcgEngine V2 — Real Acoustic Phonocardiogram (PCG) with 25–105 Hz Envelope Autocorrelation & SQI Gate
 *
 * Strictly requires Signal Quality Index (SQI) >= 65% and physiological range 45–175 BPM.
 * If SQI < 65% (phone not pressed firmly on left chest or room too noisy), refuses to output fake BPM.
 */

export class PcgEngine {
  constructor() {
    this.audioCtx = null;
    this.micStream = null;
    this.source = null;
    this.analyser = null;
    this.timeData = null;
    this.isRunning = false;

    // 60 FPS Phonocardiogram trace
    this.pcgTrace = new Float32Array(180);

    // 60 Hz heart-sound envelope buffer for Autocorrelation (last 7 seconds = ~420 samples)
    this.envSamples = []; // { t, e }
    this.envSmooth = 0;
    this.lastSummary = { bpm: null, regularityPct: null, sqi: 0 };
  }

  async start() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'UNSUPPORTED' };
    }

    try {
      this.audioCtx = new AudioContextClass({ latencyHint: 'interactive' });
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });

      this.source = this.audioCtx.createMediaStreamSource(this.micStream);

      // Hardware 25 Hz – 105 Hz Bandpass Filter Chain for Cardiac S1/S2 Sounds
      const hpf = this.audioCtx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 25;
      hpf.Q.value = 0.707;

      const lpf = this.audioCtx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 105;
      lpf.Q.value = 0.707;

      const bpf = this.audioCtx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 58;
      bpf.Q.value = 0.75;

      const preGain = this.audioCtx.createGain();
      preGain.gain.value = 6.5;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.1;
      this.timeData = new Float32Array(this.analyser.fftSize);

      this.source.connect(hpf);
      hpf.connect(lpf);
      lpf.connect(bpf);
      bpf.connect(preGain);
      preGain.connect(this.analyser);

      this.pcgTrace.fill(0);
      this.envSamples = [];
      this.envSmooth = 0;
      this.lastSummary = { bpm: null, regularityPct: null, sqi: 0 };
      this.isRunning = true;

      return { ok: true, error: null };
    } catch (err) {
      this.stop();
      return { ok: false, error: err?.name || 'PermissionDenied' };
    }
  }

  stop() {
    this.isRunning = false;
    try {
      this.source?.disconnect();
    } catch {
      // Ignore
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
  }

  sampleFrame() {
    if (!this.isRunning || !this.analyser || !this.timeData) {
      return {
        trace: this.pcgTrace,
        bpm: null,
        regularityPct: null,
        sqi: 0,
        beatDetected: false,
      };
    }

    const nowMs = performance.now();
    this.analyser.getFloatTimeDomainData(this.timeData);

    let sumSq = 0;
    let peakSigned = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const s = this.timeData[i];
      sumSq += s * s;
      if (Math.abs(s) > Math.abs(peakSigned)) peakSigned = s;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);

    // Update scrolling Phonocardiogram trace
    for (let i = 0; i < this.pcgTrace.length - 1; i++) {
      this.pcgTrace[i] = this.pcgTrace[i + 1];
    }
    this.pcgTrace[this.pcgTrace.length - 1] = Math.max(-1, Math.min(1, peakSigned * 3.0));

    // Smooth energy envelope for autocorrelation
    this.envSmooth = this.envSmooth * 0.72 + rms * 0.28;
    this.envSamples.push({ t: nowMs, e: this.envSmooth });

    // Retain rolling 7-second window
    const cutoff = nowMs - 7000;
    while (this.envSamples.length > 0 && this.envSamples[0].t < cutoff) {
      this.envSamples.shift();
    }

    const summary = this.getSummary();
    this.lastSummary = summary;

    return {
      trace: this.pcgTrace,
      bpm: summary.bpm,
      regularityPct: summary.regularityPct,
      sqi: summary.sqi,
      beatDetected: rms > this.envSmooth * 1.45 && rms > 0.008,
    };
  }

  /**
   * Computes Normalized Autocorrelation over the 25–105 Hz heart-sound envelope
   * across physiological lags 45–175 BPM (0.343 s – 1.333 s).
   * Strictly enforces SQI >= 65% before confirming BPM.
   */
  getSummary() {
    const N = this.envSamples.length;
    if (N < 120) {
      return { bpm: null, regularityPct: null, sqi: 0 };
    }

    const spanSec = (this.envSamples[N - 1].t - this.envSamples[0].t) / 1000;
    if (spanSec < 2.8) {
      return { bpm: null, regularityPct: null, sqi: 0 };
    }
    const effFs = (N - 1) / spanSec;

    // Mean-remove envelope
    let mean = 0;
    for (let i = 0; i < N; i++) mean += this.envSamples[i].e;
    mean /= N;

    // Reject near-silent / disconnected mic
    if (mean < 0.0025) {
      return { bpm: null, regularityPct: null, sqi: Math.min(25, Math.round(mean * 6000)) };
    }

    let varSum = 0;
    const centered = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const c = this.envSamples[i].e - mean;
      centered[i] = c;
      varSum += c * c;
    }
    if (varSum < 1e-8) {
      return { bpm: null, regularityPct: null, sqi: 10 };
    }

    // Physiological BPM range: 45 BPM (lag 1.333s) to 175 BPM (lag 0.343s)
    const minLag = Math.max(8, Math.floor(0.343 * effFs));
    const maxLag = Math.min(Math.floor(N * 0.55), Math.ceil(1.333 * effFs));
    if (maxLag <= minLag + 4) {
      return { bpm: null, regularityPct: null, sqi: 0 };
    }

    let bestLag = -1;
    let bestCorr = -1;
    let secondPeakCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let acc = 0;
      const limit = N - lag;
      for (let i = 0; i < limit; i++) {
        acc += centered[i] * centered[i + lag];
      }
      const normCorr = acc / (varSum * (limit / N));
      if (normCorr > bestCorr) {
        bestCorr = normCorr;
        bestLag = lag;
      }
    }

    // Check harmonic consistency at 2 * bestLag if within window
    if (bestLag > 0 && bestLag * 2 < N - 10) {
      const lag2 = bestLag * 2;
      let acc2 = 0;
      const limit2 = N - lag2;
      for (let i = 0; i < limit2; i++) acc2 += centered[i] * centered[i + lag2];
      secondPeakCorr = Math.max(0, acc2 / (varSum * (limit2 / N)));
    }

    // Signal Quality Index (SQI %) from autocorrelation peak prominence
    const rawSqi = Math.max(0, bestCorr) * 85 + secondPeakCorr * 25;
    const sqi = Math.round(Math.max(0, Math.min(99, rawSqi)));

    // STRICT SQI GATE: Never output fake BPM when SQI < 65%
    if (sqi < 65 || bestLag <= 0) {
      return { bpm: null, regularityPct: null, sqi };
    }

    const periodSec = bestLag / effFs;
    const bpm = Math.round(60 / periodSec);
    if (bpm < 45 || bpm > 175) {
      return { bpm: null, regularityPct: null, sqi: Math.min(sqi, 58) };
    }

    const regularityPct = Math.round(Math.max(60, Math.min(99, 55 + bestCorr * 45)));
    return { bpm, regularityPct, sqi };
  }
}
