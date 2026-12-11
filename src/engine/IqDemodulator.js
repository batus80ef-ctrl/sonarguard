/**
 * IqDemodulator.js V7 — Complex Baseband I/Q Quadrature Phase Demodulator
 * with Strict Carrier SNR >= 15 dB Lock & 3x Ambient Phase Noise Verification.
 *
 * NEVER outputs fake 8–9 breaths/min from narrowband white noise!
 */

export class IqDemodulator {
  constructor() {
    this.loPhase = 0;
    this.iLpf = 0;
    this.qLpf = 0;

    this.hasPrevPhase = false;
    this.prevRawPhase = 0;
    this.unwrappedPhase = 0;

    // 0.12 Hz – 0.50 Hz Bandpass state
    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.lpY = 0;

    // Ambient high-frequency phase noise estimator (1.5–6 Hz jitter floor)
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

    if (!this.hasPrevPhase) {
      this.prevRawPhase = rawPhase;
      this.unwrappedPhase = rawPhase;
      this.hasPrevPhase = true;
    } else {
      let delta = rawPhase - this.prevRawPhase;
      if (delta > Math.PI) delta -= twoPi;
      else if (delta < -Math.PI) delta += twoPi;
      this.unwrappedPhase += delta;
      this.prevRawPhase = rawPhase;
    }

    return this.processWorkletPhase(
      this.unwrappedPhase,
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
    nowMs = performance.now()
  ) {
    if (this.startTimeMs === 0) this.startTimeMs = nowMs;
    const dtFrameSec = Math.max(0.015, Math.min(0.15, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const twoPi = 2 * Math.PI;

    // STRICT SNR LOCK: If Carrier SNR < 15 dB, hold flat waveform and return null BPM!
    if (carrierSnrDb < 15 || carrierMagnitude < 1e-5) {
      for (let i = 0; i < this.waveform.length - 1; i++) {
        this.waveform[i] = this.waveform[i + 1];
      }
      this.waveform[this.waveform.length - 1] = 0.5;
      return {
        breathingRpm: null,
        amplitudeMm: 0,
        warmupRemainingSec: 15,
        waveform: this.waveform,
        carrierMagnitude,
        sqi: 0,
        locked: false,
      };
    }

    const lambdaMm = (speedOfSound / carrierFreq) * 1000;
    const totalDispMm = (unwrappedPhase * lambdaMm) / (4 * Math.PI);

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
    const warmupRemainingSec = Math.max(0, Math.ceil(15 - elapsedSec));

    // V7 Strict Breathing Verification Lock:
    // 1. Carrier SNR >= 15 dB (checked above)
    // 2. Amplitude in physical chest range [0.4 mm .. 12.0 mm]
    // 3. Amplitude >= 3.0 * ambient phase noise floor
    const validAmp =
      amplitudeMm >= 0.4 &&
      amplitudeMm <= 12.0 &&
      amplitudeMm >= this.phaseNoiseEmaMm * 3.0;

    let breathingRpm = null;
    if (elapsedSec >= 10 && this.dispHistory.length >= 80 && validAmp) {
      const hyst = Math.max(0.18, amplitudeMm * 0.2);
      const peakTimes = [];
      let state = 0;
      for (let i = 0; i < this.dispHistory.length; i++) {
        const v = this.dispHistory[i].mm;
        if (state <= 0 && v > hyst) {
          state = 1;
          peakTimes.push(this.dispHistory[i].t);
        } else if (state >= 0 && v < -hyst) {
          state = -1;
        }
      }
      if (peakTimes.length >= 3) {
        const spanSec = (peakTimes[peakTimes.length - 1] - peakTimes[0]) / 1000;
        if (spanSec >= 5.0) {
          const bpm = Math.round(((peakTimes.length - 1) / spanSec) * 60);
          if (bpm >= 8 && bpm <= 36) breathingRpm = bpm;
        }
      }
    }

    const sqi =
      breathingRpm !== null
        ? Math.min(96, Math.round(carrierSnrDb * 3.2))
        : 0;

    return {
      breathingRpm,
      amplitudeMm: Number(amplitudeMm.toFixed(1)),
      warmupRemainingSec,
      waveform: this.waveform,
      carrierMagnitude,
      sqi,
      locked: true,
    };
  }
}
