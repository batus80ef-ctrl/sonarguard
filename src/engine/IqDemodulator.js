/**
 * IqDemodulator.js — Complex Baseband I/Q Quadrature Phase Demodulator
 *
 * Features:
 *  1. Explicit ±π Phase Unwrapping (both in fallback block mode & raw phase stream).
 *  2. 0.15 – 0.60 Hz (9 – 36 BPM) physiological breathing bandpass filter.
 *  3. Spectral Signal Quality Index (SQI %): ratio of dominant breathing peak energy
 *     to total 0.15 – 0.60 Hz band energy.
 *  4. Strict SQI >= 60% & Carrier SNR >= 15 dB gate — never outputs fake BPM; returns
 *     "Sinyal Yetersiz — Göğüs Hizasında Sabitleyin" when below threshold.
 */

export class IqDemodulator {
  constructor() {
    this.loPhase = 0;
    this.iLpf = 0;
    this.qLpf = 0;

    this.hasPrevPhase = false;
    this.prevRawPhase = 0;
    this.unwrappedPhase = 0;

    // 0.15 Hz – 0.60 Hz Bandpass state
    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.lpY = 0;

    // Ambient high-frequency phase noise estimator
    this.prevDispMm = 0;
    this.phaseNoiseEmaMm = 0.08;

    this.startTimeMs = 0;
    this.dispHistory = [];
    this.waveform = new Float32Array(120);
    this.lastFrameMs = 0;
  }

  reset(nowMs = performance.now()) {
    this.loPhase = 0;
    this.iLpf = 0;
    this.qLpf = 0;
    this.hasPrevPhase = false;
    this.prevRawPhase = 0;
    this.unwrappedPhase = 0;
    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.lpY = 0;
    this.prevDispMm = 0;
    this.phaseNoiseEmaMm = 0.08;
    this.startTimeMs = nowMs;
    this.lastFrameMs = nowMs;
    this.dispHistory = [];
    this.waveform.fill(0.5);
  }

  /**
   * Unwraps a raw phase angle in [-π, +π] into continuous unwrapped phase (radians).
   */
  unwrapPhase(rawPhase) {
    const twoPi = 2 * Math.PI;
    if (!this.hasPrevPhase) {
      this.prevRawPhase = rawPhase;
      this.unwrappedPhase = rawPhase;
      this.hasPrevPhase = true;
      return this.unwrappedPhase;
    }
    let delta = rawPhase - this.prevRawPhase;
    if (delta > Math.PI) delta -= twoPi;
    else if (delta < -Math.PI) delta += twoPi;
    this.unwrappedPhase += delta;
    this.prevRawPhase = rawPhase;
    return this.unwrappedPhase;
  }

  processBlock(
    timeBuf,
    carrierFreq,
    sampleRate,
    speedOfSound = 343.4,
    carrierSnrDb = 0,
    nowMs = performance.now()
  ) {
    const N = Math.min(1024, timeBuf.length);
    const omega = (2 * Math.PI * carrierFreq) / sampleRate;
    const twoPi = 2 * Math.PI;
    const alphaIir = 1 - Math.exp((-twoPi * 15) / sampleRate);

    let iState = this.iLpf;
    let qState = this.qLpf;
    let phase = this.loPhase;

    for (let n = 0; n < N; n++) {
      const x = timeBuf[n];
      iState += alphaIir * (x * Math.cos(phase) - iState);
      qState += alphaIir * (-x * Math.sin(phase) - qState);
      phase += omega;
      if (phase >= twoPi) phase -= twoPi;
    }

    this.iLpf = iState;
    this.qLpf = qState;
    this.loPhase = phase;

    const carrierMag = Math.sqrt(iState * iState + qState * qState);
    const rawPhase = Math.atan2(qState, iState);
    const unwrapped = this.unwrapPhase(rawPhase);

    return this.processWorkletPhase(
      unwrapped,
      carrierMag,
      carrierFreq,
      speedOfSound,
      carrierSnrDb,
      nowMs
    );
  }

  processWorkletPhase(
    unwrappedPhase,
    carrierMagnitude,
    carrierFreq,
    speedOfSound = 343.4,
    carrierSnrDb = 0,
    nowMs = performance.now(),
    rawPhase = null
  ) {
    if (this.startTimeMs === 0) this.startTimeMs = nowMs;
    const dtFrameSec = Math.max(0.015, Math.min(0.15, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const twoPi = 2 * Math.PI;

    // Use explicit ±π unwrap if rawPhase is supplied
    const effectiveUnwrapped =
      typeof rawPhase === 'number' ? this.unwrapPhase(rawPhase) : unwrappedPhase;

    // STRICT SNR LOCK: If Carrier SNR < 15 dB, hold flat waveform and return null BPM
    if (carrierSnrDb < 15 || carrierMagnitude < 1e-5) {
      for (let i = 0; i < this.waveform.length - 1; i++) {
        this.waveform[i] = this.waveform[i + 1];
      }
      this.waveform[this.waveform.length - 1] = 0.5;
      return {
        breathingRpm: null,
        amplitudeMm: 0,
        warmupRemainingSec: 12,
        waveform: this.waveform,
        carrierMagnitude,
        sqi: 0,
        locked: false,
        statusMessage: 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
      };
    }

    const lambdaMm = (speedOfSound / carrierFreq) * 1000;
    const totalDispMm = (effectiveUnwrapped * lambdaMm) / (4 * Math.PI);

    // Track frame-to-frame high-frequency phase jitter floor (mm)
    const stepJitter = Math.abs(totalDispMm - this.prevDispMm);
    this.prevDispMm = totalDispMm;
    this.phaseNoiseEmaMm = this.phaseNoiseEmaMm * 0.96 + Math.min(2.0, stepJitter) * 0.04;

    // 0.15 Hz – 0.60 Hz Bandpass Filter (9–36 breaths/min)
    const rcHp = 1 / (twoPi * 0.15);
    const alphaHp = rcHp / (rcHp + dtFrameSec);
    const hpOut = alphaHp * (this.hpPrevY + totalDispMm - this.hpPrevX);
    this.hpPrevX = totalDispMm;
    this.hpPrevY = hpOut;

    const rcLp = 1 / (twoPi * 0.6);
    const alphaLp = dtFrameSec / (rcLp + dtFrameSec);
    this.lpY += alphaLp * (hpOut - this.lpY);

    const breathMm = Math.max(-15, Math.min(15, this.lpY));
    this.dispHistory.push({ t: nowMs, mm: breathMm });
    const cutoff = nowMs - 16000;
    while (this.dispHistory.length > 0 && this.dispHistory[0].t < cutoff) {
      this.dispHistory.shift();
    }

    let minMm = Infinity;
    let maxMm = -Infinity;
    const ampCutoff = nowMs - 6000;
    for (let i = this.dispHistory.length - 1; i >= 0; i--) {
      const pt = this.dispHistory[i];
      if (pt.t < ampCutoff) break;
      if (pt.mm < minMm) minMm = pt.mm;
      if (pt.mm > maxMm) maxMm = pt.mm;
    }
    const amplitudeMm =
      Number.isFinite(minMm) && Number.isFinite(maxMm) ? Math.max(0, maxMm - minMm) : 0;

    const normScale = Math.max(2.0, amplitudeMm * 0.75);
    const normSample = Math.max(0.06, Math.min(0.94, 0.5 + (breathMm / normScale) * 0.42));
    for (let i = 0; i < this.waveform.length - 1; i++) {
      this.waveform[i] = this.waveform[i + 1];
    }
    this.waveform[this.waveform.length - 1] = normSample;

    const elapsedSec = (nowMs - this.startTimeMs) / 1000;
    const warmupRemainingSec = Math.max(0, Math.ceil(12 - elapsedSec));

    // Spectral SQI (%) in 0.15 – 0.60 Hz:
    // Dominant peak band energy (f_peak ± 0.045 Hz) / total 0.15–0.60 Hz band energy
    let sqi = 0;
    let dominantFreqHz = null;
    const validAmp =
      amplitudeMm >= 0.35 &&
      amplitudeMm <= 14.0 &&
      amplitudeMm >= this.phaseNoiseEmaMm * 2.4;

    if (elapsedSec >= 6 && this.dispHistory.length >= 60 && validAmp) {
      const nPts = this.dispHistory.length;
      const t0 = this.dispHistory[0].t / 1000;
      // Mean removal
      let mean = 0;
      for (let i = 0; i < nPts; i++) mean += this.dispHistory[i].mm;
      mean /= nPts;

      // Evaluate DFT power at 0.015 Hz grid across [0.15, 0.60] Hz (31 bins)
      const powers = [];
      let totalBandPower = 0;
      let bestIdx = 0;
      let bestPow = 0;

      for (let f = 0.15; f <= 0.6001; f += 0.015) {
        let re = 0;
        let im = 0;
        const wFreq = twoPi * f;
        for (let i = 0; i < nPts; i++) {
          // Hann window over history for clean spectral concentration
          const win = 0.5 * (1 - Math.cos((twoPi * i) / (nPts - 1)));
          const x = (this.dispHistory[i].mm - mean) * win;
          const dt = this.dispHistory[i].t / 1000 - t0;
          re += x * Math.cos(wFreq * dt);
          im -= x * Math.sin(wFreq * dt);
        }
        const pow = re * re + im * im;
        const idx = powers.length;
        powers.push({ f, pow });
        totalBandPower += pow;
        if (pow > bestPow) {
          bestPow = pow;
          bestIdx = idx;
        }
      }

      if (totalBandPower > 1e-6) {
        // Sum power within ±3 grid steps (±0.045 Hz) around the dominant spectral peak
        let peakBandPower = 0;
        for (let j = Math.max(0, bestIdx - 3); j <= Math.min(powers.length - 1, bestIdx + 3); j++) {
          peakBandPower += powers[j].pow;
        }
        sqi = Math.min(99, Math.max(0, Math.round((peakBandPower / totalBandPower) * 100)));
        dominantFreqHz = powers[bestIdx].f;
      }
    }

    // Strict SQI >= 60% Gate — never display fake BPM below 60% SQI
    let breathingRpm = null;
    let statusMessage = 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin';
    if (sqi >= 60 && dominantFreqHz !== null) {
      const bpm = Math.round(dominantFreqHz * 60);
      if (bpm >= 9 && bpm <= 36) {
        breathingRpm = bpm;
        statusMessage = `Kilitli • ${bpm} BPM (SQI %${sqi})`;
      }
    } else if (warmupRemainingSec > 0) {
      statusMessage = `Sinyal Yetersiz — Göğüs Hizasında Sabitleyin (${warmupRemainingSec} sn)`;
    }

    return {
      breathingRpm,
      amplitudeMm: Number(amplitudeMm.toFixed(2)),
      warmupRemainingSec,
      waveform: this.waveform,
      carrierMagnitude,
      sqi,
      locked: true,
      statusMessage,
    };
  }
}
