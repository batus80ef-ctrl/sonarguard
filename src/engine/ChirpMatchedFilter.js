/**
 * ChirpMatchedFilter.js — 15 ms Tukey-Windowed Linear FMCW Chirp (18.5 kHz -> 21.5 kHz),
 * Matched-Filter Cross-Correlation, Direct-Path t=0 Lock, MTI EMA Subtraction, & 1D Kalman Filter.
 */

class RangeKalman1D {
  constructor() {
    this.initialized = false;
    this.r = 1.2; // meters
    this.v = 0; // m/s
    this.pR = 0.5;
    this.pV = 0.5;
    this.lastMs = 0;
  }

  reset() {
    this.initialized = false;
    this.v = 0;
    this.lastMs = 0;
  }

  update(measR, nowMs) {
    if (!this.initialized || nowMs - this.lastMs > 1800) {
      this.initialized = true;
      this.r = measR;
      this.v = 0;
      this.pR = 0.25;
      this.pV = 0.25;
      this.lastMs = nowMs;
      return { r: this.r, vCmS: 0 };
    }

    const dt = Math.max(0.05, Math.min(0.6, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;

    // Predict
    const rPred = Math.max(0.3, Math.min(4.0, this.r + this.v * dt));
    const pRPred = this.pR + this.pV * dt * dt + 0.04 * dt;

    // Update
    const measNoise = 0.09;
    const kR = pRPred / (pRPred + measNoise);
    const innov = measR - rPred;
    this.r = Math.max(0.3, Math.min(4.0, rPred + kR * innov));
    this.v = this.v * 0.65 + (innov / dt) * 0.35;
    this.pR = (1 - kR) * pRPred;

    // Sign convention: approaching = positive cm/s (-v * 100)
    return { r: Number(this.r.toFixed(2)), vCmS: Number((-this.v * 100).toFixed(1)) };
  }
}

export class ChirpMatchedFilter {
  constructor() {
    this.sampleRate = 48000;
    this.refChirp = null;
    this.audioBuffer = null;
    this.fStart = 18500;
    this.fEnd = 21500;

    this.envLen = 768;
    this.liveCir = new Float32Array(this.envLen);
    this.staticCir = new Float32Array(this.envLen);
    this.diffCir = new Float32Array(this.envLen);
    this.calibrationCount = 0;
    this.calibrationStartMs = 0;
    this.cirCalibrated = false;

    this.recentDetections = [];
    this.kalman1D = new RangeKalman1D();
  }

  /**
   * Builds 15 ms Tukey-windowed (alpha=0.25, click-free) linear FMCW chirp (18.5 kHz -> 21.5 kHz,
   * clamped safely below Nyquist 0.45 * fs).
   */
  prepare(audioCtx) {
    const fs = audioCtx.sampleRate || 48000;
    this.sampleRate = fs;
    const durationSec = 0.015; // 15 ms
    const L = Math.round(durationSec * fs);

    const maxSafeFreq = Math.min(21500, Math.floor(fs * 0.45));
    const fStart = Math.min(18500, Math.max(18200, maxSafeFreq - 1200));
    const fEnd = Math.max(fStart + 800, maxSafeFreq);
    this.fStart = fStart;
    this.fEnd = fEnd;
    const k = (fEnd - fStart) / durationSec;

    const ref = new Float32Array(L);
    const buf = audioCtx.createBuffer(1, L, fs);
    const ch = buf.getChannelData(0);

    // Tukey window (tapered cosine, alpha = 0.25 -> full chirp energy + zero click!)
    const alpha = 0.25;
    const edge = Math.floor((alpha * (L - 1)) / 2);
    const twoPi = 2 * Math.PI;

    let normSq = 0;
    for (let n = 0; n < L; n++) {
      const t = n / fs;
      let w = 1.0;
      if (n < edge) {
        w = 0.5 * (1 + Math.cos(Math.PI * ((2 * n) / (alpha * (L - 1)) - 1)));
      } else if (n > L - 1 - edge) {
        w = 0.5 * (1 + Math.cos(Math.PI * ((2 * n) / (alpha * (L - 1)) - 2 / alpha + 1)));
      }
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
    this.kalman1D.reset();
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
      return { calibrating: !this.cirCalibrated, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    if (carrierSnrDb < 12) {
      this.recentDetections.push({ dist: null, snrDb: 0 });
      if (this.recentDetections.length > 5) this.recentDetections.shift();
      return { calibrating: false, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    const L = this.refChirp.length;
    const N = micBuf.length;
    const fs = this.sampleRate;

    // Lock first speaker-to-mic direct leakage peak n0 as t = 0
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
      return { calibrating: !this.cirCalibrated, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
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
      return { calibrating: !this.cirCalibrated, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    const invDirect = 1 / (directPeak + 1e-9);
    for (let k = 0; k < maxBins; k++) {
      const lag = n0 + k * stride;
      let sum = 0;
      for (let j = 0; j < L; j += 2) sum += micBuf[lag + j] * this.refChirp[j];
      this.liveCir[k] = Math.abs(sum) * invDirect;
    }

    // 2s MTI Static Room Echo Calibration
    const inCalibration = nowMs - this.calibrationStartMs < 2000 || this.calibrationCount < 6;
    if (inCalibration) {
      this.calibrationCount++;
      const w = 1 / this.calibrationCount;
      for (let k = 0; k < maxBins; k++) {
        this.staticCir[k] = this.staticCir[k] * (1 - w) + this.liveCir[k] * w;
      }
      return { calibrating: true, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    this.cirCalibrated = true;

    const alphaSub = 1.08;
    const minBin = Math.ceil((((2 * 0.3) / speedOfSound) * fs) / stride);
    const maxBin = Math.min(maxBins - 1, Math.floor((((2 * 4.0) / speedOfSound) * fs) / stride));
    if (maxBin <= minBin + 10) {
      return { calibrating: false, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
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
    const cfarThreshold = Math.max(osFloor * 3.55, 0.032);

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

    this.recentDetections.push({ dist: frameDist, snrDb: frameSnrDb });
    if (this.recentDetections.length > 5) this.recentDetections.shift();

    const validPts = this.recentDetections.filter((p) => p.dist !== null);
    if (validPts.length < 3) {
      return { calibrating: false, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    let bestCluster = [];
    for (const seed of validPts) {
      const cluster = validPts.filter((p) => Math.abs(p.dist - seed.dist) <= 0.15);
      if (cluster.length > bestCluster.length) bestCluster = cluster;
    }

    if (bestCluster.length < 3) {
      return { calibrating: false, distanceMeters: null, kalmanVelCmS: 0, confidence: 0 };
    }

    const avgDist = bestCluster.reduce((acc, p) => acc + p.dist, 0) / bestCluster.length;
    const avgEchoSnr = bestCluster.reduce((acc, p) => acc + p.snrDb, 0) / bestCluster.length;

    // Stabilize distance & radial velocity via 1D Kalman Filter
    const kalmanOut = this.kalman1D.update(avgDist, nowMs);
    const maxConfByCarrierSnr = Math.min(98, Math.round(carrierSnrDb * 3.6));
    const echoConf = Math.round(Math.min(98, 45 + avgEchoSnr * 2.4));

    return {
      calibrating: false,
      distanceMeters: kalmanOut.r,
      kalmanVelCmS: kalmanOut.vCmS,
      confidence: Math.min(maxConfByCarrierSnr, echoConf),
    };
  }
}
