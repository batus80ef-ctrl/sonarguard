/**
 * ChirpMatchedFilter.js — FDM Channel B (18.50 kHz -> 20.40 kHz) 16 ms Blackman-Harris FMCW Chirp
 * with 2s Differential Static CIR Subtraction, 0.30–4.00 m Range, & 3-of-5 M-of-N (±15 cm) Filter.
 */

export class ChirpMatchedFilter {
  constructor() {
    this.sampleRate = 48000;
    this.refChirp = null;
    this.audioBuffer = null;
    this.fStart = 18500;
    this.fEnd = 20400;

    this.envLen = 768;
    this.liveCir = new Float32Array(this.envLen);
    this.staticCir = new Float32Array(this.envLen);
    this.diffCir = new Float32Array(this.envLen);
    this.calibrationCount = 0;
    this.calibrationStartMs = 0;
    this.cirCalibrated = false;

    // 3-of-5 M-of-N Range Consistency Window (±0.15 m tolerance)
    this.recentDetections = [];
  }

  /**
   * Builds 16 ms Blackman-Harris FMCW chirp strictly in 18.50 kHz -> 20.40 kHz
   * (clamped safely <= 0.44 * fs, always above 18.40 kHz to stay isolated from CW channel).
   */
  prepare(audioCtx) {
    const fs = audioCtx.sampleRate || 48000;
    this.sampleRate = fs;
    const durationSec = 0.016; // 16 ms
    const L = Math.round(durationSec * fs);

    const maxSafeFreq = Math.min(20400, Math.floor(fs * 0.44));
    const fStart = Math.min(18500, Math.max(18400, maxSafeFreq - 1000));
    const fEnd = Math.max(fStart + 800, maxSafeFreq);
    this.fStart = fStart;
    this.fEnd = fEnd;
    const k = (fEnd - fStart) / durationSec;

    const ref = new Float32Array(L);
    const buf = audioCtx.createBuffer(1, L, fs);
    const ch = buf.getChannelData(0);

    const a0 = 0.35875;
    const a1 = 0.48829;
    const a2 = 0.14128;
    const a3 = 0.01168;
    const twoPi = 2 * Math.PI;

    let normSq = 0;
    for (let n = 0; n < L; n++) {
      const t = n / fs;
      const frac = n / (L - 1);
      const w =
        a0 -
        a1 * Math.cos(twoPi * frac) +
        a2 * Math.cos(2 * twoPi * frac) -
        a3 * Math.cos(3 * twoPi * frac);
      const phase = twoPi * (fStart * t + 0.5 * k * t * t);
      const s = Math.sin(phase) * w;
      ref[n] = s;
      ch[n] = s * 0.24;
      normSq += s * s;
    }

    const invNorm = 1 / (Math.sqrt(normSq) + 1e-9);
    for (let n = 0; n < L; n++) ref[n] *= invNorm;

    this.refChirp = ref;
    this.audioBuffer = buf;
    this.staticCir.fill(0);
    this.calibrationCount = 0;
    this.calibrationStartMs = performance.now();
    this.cirCalibrated = false;
    this.recentDetections = [];
  }

  emitChirp(audioCtx) {
    if (!this.audioBuffer || !audioCtx || audioCtx.state !== 'running') return;
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = this.audioBuffer;
      src.connect(audioCtx.destination);
      src.start();
    } catch {
      // Ignore
    }
  }

  correlateAndRange(micBuf, speedOfSound = 343.4, carrierSnrDb = 0, nowMs = performance.now()) {
    if (!this.refChirp || !micBuf || micBuf.length < this.refChirp.length + 1200) {
      return { calibrating: !this.cirCalibrated, distanceMeters: null, confidence: 0 };
    }

    // Strict SNR Hard-Gate: Reject range when Carrier SNR < 12 dB
    if (carrierSnrDb < 12) {
      this.recentDetections.push({ dist: null, snrDb: 0 });
      if (this.recentDetections.length > 5) this.recentDetections.shift();
      return { calibrating: false, distanceMeters: null, confidence: 0 };
    }

    const L = this.refChirp.length;
    const N = micBuf.length;
    const fs = this.sampleRate;

    const searchDirectEnd = Math.min(N - L - 1, Math.floor(N * 0.45));
    let n0 = 0;
    let directPeak = 0;
    for (let lag = 0; lag < searchDirectEnd; lag += 4) {
      let sum = 0;
      for (let j = 0; j < L; j += 2) sum += micBuf[lag + j] * this.refChirp[j];
      const mag = Math.abs(sum);
      if (mag > directPeak) {
        directPeak = mag;
        n0 = lag;
      }
    }

    if (directPeak < 0.003) {
      return { calibrating: !this.cirCalibrated, distanceMeters: null, confidence: 0 };
    }

    for (let lag = Math.max(0, n0 - 3); lag <= Math.min(searchDirectEnd, n0 + 3); lag++) {
      let sum = 0;
      for (let j = 0; j < L; j += 2) sum += micBuf[lag + j] * this.refChirp[j];
      const mag = Math.abs(sum);
      if (mag > directPeak) {
        directPeak = mag;
        n0 = lag;
      }
    }

    const stride = 2;
    const maxBins = Math.min(this.envLen, Math.floor((N - L - n0) / stride));
    if (maxBins < 120) {
      return { calibrating: !this.cirCalibrated, distanceMeters: null, confidence: 0 };
    }

    const invDirect = 1 / (directPeak + 1e-9);
    for (let k = 0; k < maxBins; k++) {
      const lag = n0 + k * stride;
      let sum = 0;
      for (let j = 0; j < L; j += 2) sum += micBuf[lag + j] * this.refChirp[j];
      this.liveCir[k] = Math.abs(sum) * invDirect;
    }

    // 2-Second Static CIR Calibration
    const inCalibration = nowMs - this.calibrationStartMs < 2000 || this.calibrationCount < 6;
    if (inCalibration) {
      this.calibrationCount++;
      const w = 1 / this.calibrationCount;
      for (let k = 0; k < maxBins; k++) {
        this.staticCir[k] = this.staticCir[k] * (1 - w) + this.liveCir[k] * w;
      }
      return { calibrating: true, distanceMeters: null, confidence: 0 };
    }

    this.cirCalibrated = true;

    // Strict 0.30 m – 4.00 m Search Window
    const alphaSub = 1.08;
    const minBin = Math.ceil((((2 * 0.3) / speedOfSound) * fs) / stride);
    const maxBin = Math.min(maxBins - 1, Math.floor((((2 * 4.0) / speedOfSound) * fs) / stride));
    if (maxBin <= minBin + 10) {
      return { calibrating: false, distanceMeters: null, confidence: 0 };
    }

    const diffSamples = [];
    let bestK = -1;
    let bestVal = 0;
    for (let k = minBin; k <= maxBin; k++) {
      const d = Math.max(0, this.liveCir[k] - alphaSub * this.staticCir[k]);
      this.diffCir[k] = d;
      diffSamples.push(d);
      if (d > bestVal) {
        bestVal = d;
        bestK = k;
      }
    }

    diffSamples.sort((a, b) => a - b);
    const osFloor = diffSamples[Math.floor(diffSamples.length * 0.6)] + 0.0028;
    const cfarThreshold = Math.max(osFloor * 3.55, 0.032); // +11 dB OS-CFAR

    let frameDist = null;
    let frameSnrDb = 0;
    if (bestK >= 0 && bestVal >= cfarThreshold) {
      const dMeters = ((bestK * stride) * speedOfSound) / (2 * fs);
      if (dMeters >= 0.3 && dMeters <= 4.0) {
        frameDist = dMeters;
        frameSnrDb = 20 * Math.log10(bestVal / osFloor);
      }
    } else {
      for (let k = 0; k < maxBins; k++) {
        this.staticCir[k] = this.staticCir[k] * 0.992 + this.liveCir[k] * 0.008;
      }
    }

    // M-of-N Detector: Require >= 3 of last 5 chirps within ±15 cm
    this.recentDetections.push({ dist: frameDist, snrDb: frameSnrDb });
    if (this.recentDetections.length > 5) this.recentDetections.shift();

    const validPts = this.recentDetections.filter((p) => p.dist !== null);
    if (validPts.length < 3) {
      return { calibrating: false, distanceMeters: null, confidence: 0 };
    }

    let bestCluster = [];
    for (const seed of validPts) {
      const cluster = validPts.filter((p) => Math.abs(p.dist - seed.dist) <= 0.15);
      if (cluster.length > bestCluster.length) bestCluster = cluster;
    }

    if (bestCluster.length < 3) {
      return { calibrating: false, distanceMeters: null, confidence: 0 };
    }

    const avgDist = bestCluster.reduce((acc, p) => acc + p.dist, 0) / bestCluster.length;
    const avgEchoSnr = bestCluster.reduce((acc, p) => acc + p.snrDb, 0) / bestCluster.length;
    const maxConfByCarrierSnr = Math.min(98, Math.round(carrierSnrDb * 3.6));
    const echoConf = Math.round(Math.min(98, 45 + avgEchoSnr * 2.4));

    return {
      calibrating: false,
      distanceMeters: Number(avgDist.toFixed(2)),
      confidence: Math.min(maxConfByCarrierSnr, echoConf),
    };
  }
}
