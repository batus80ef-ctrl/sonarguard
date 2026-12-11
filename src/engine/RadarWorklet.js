/**
 * RadarWorklet.js — Inline Blob AudioWorkletProcessor Loader (Vite-Safe, Zero External Chunk)
 *
 * Runs sample-accurately on the real-time audio rendering thread:
 *  1. Sample-accurate 17.75 kHz Complex Baseband I/Q Demodulation (atan2 + 2π phase unwrapping)
 *  2. Sample-accurate EMA noise floor (dBFS)
 *  3. 20–110 Hz mass impact vs 400–4000 Hz speech/music energy ratio
 *  4. Real Stereo Verification: RMS(L - R) vs RMS(L) to detect duplicated mono
 *  5. Posts clean 20 Hz (every 50 ms) telemetry packet to main UI thread
 */

const WORKLET_PROCESSOR_NAME = 'sonarguard-dsp-worklet';

const WORKLET_CODE = `
class SonarGuardDspWorklet extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.carrierFreq = opts.carrierFreq || 17750;
    this.fs = sampleRate || 48000;
    this.twoPi = 2 * Math.PI;
    this.omega = (this.twoPi * this.carrierFreq) / this.fs;
    this.loPhase = 0;

    // 15 Hz IIR Low-Pass for I/Q baseband
    this.alphaIq = 1 - Math.exp((-this.twoPi * 15) / this.fs);
    this.iLpf = 0;
    this.qLpf = 0;

    // Phase unwrapping
    this.hasPrevPhase = false;
    this.prevRawPhase = 0;
    this.unwrappedPhase = 0;

    // Simple 1-pole filters for 20-110 Hz (mass impact) vs 400-4000 Hz (speech/noise)
    this.alphaMassLp = 1 - Math.exp((-this.twoPi * 110) / this.fs);
    this.alphaMassHp = 1 - Math.exp((-this.twoPi * 20) / this.fs);
    this.massLp = 0;
    this.massDc = 0;

    this.alphaVoiceLp = 1 - Math.exp((-this.twoPi * 4000) / this.fs);
    this.alphaVoiceHp = 1 - Math.exp((-this.twoPi * 400) / this.fs);
    this.voiceLp = 0;
    this.voiceDc = 0;

    // 50 ms packet accumulator (20 Hz telemetry)
    this.samplesPerPacket = Math.max(256, Math.round(this.fs * 0.05));
    this.sampleCount = 0;
    this.sumSqL = 0;
    this.sumSqR = 0;
    this.sumSqDiff = 0;
    this.sumSqMass = 0;
    this.sumSqVoice = 0;
    this.emaRmsDb = -78;
    this.emaInit = false;

    this.port.onmessage = (e) => {
      if (e.data && typeof e.data.carrierFreq === 'number') {
        this.carrierFreq = e.data.carrierFreq;
        this.omega = (this.twoPi * this.carrierFreq) / this.fs;
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const ch0 = input[0];
    const hasCh1 = input.length > 1 && input[1] && input[1].length === ch0.length;
    const ch1 = hasCh1 ? input[1] : ch0;
    const len = ch0.length;

    let phase = this.loPhase;
    let iS = this.iLpf;
    let qS = this.qLpf;
    let mLp = this.massLp;
    let mDc = this.massDc;
    let vLp = this.voiceLp;
    let vDc = this.voiceDc;

    for (let n = 0; n < len; n++) {
      const xL = ch0[n];
      const xR = ch1[n];

      // 1. Sample-accurate I/Q Complex Baseband Demodulation at f_cw (17.75 kHz)
      const iMix = xL * Math.cos(phase);
      const qMix = -xL * Math.sin(phase);
      iS += this.alphaIq * (iMix - iS);
      qS += this.alphaIq * (qMix - qS);
      phase += this.omega;
      if (phase >= this.twoPi) phase -= this.twoPi;

      // 2. Band energy split: 20-110 Hz (mass impact) vs 400-4000 Hz (voice/music)
      mDc += this.alphaMassHp * (xL - mDc);
      mLp += this.alphaMassLp * ((xL - mDc) - mLp);
      this.sumSqMass += mLp * mLp;

      vDc += this.alphaVoiceHp * (xL - vDc);
      vLp += this.alphaVoiceLp * ((xL - vDc) - vLp);
      this.sumSqVoice += vLp * vLp;

      // 3. Stereo independence RMS(L - R)
      this.sumSqL += xL * xL;
      this.sumSqR += xR * xR;
      const diff = xL - xR;
      this.sumSqDiff += diff * diff;
    }

    this.loPhase = phase;
    this.iLpf = iS;
    this.qLpf = qS;
    this.massLp = mLp;
    this.massDc = mDc;
    this.voiceLp = vLp;
    this.voiceDc = vDc;
    this.sampleCount += len;

    if (this.sampleCount >= this.samplesPerPacket) {
      const N = this.sampleCount;
      const rmsL = Math.sqrt(this.sumSqL / N);
      const rmsR = Math.sqrt(this.sumSqR / N);
      const rmsDiff = Math.sqrt(this.sumSqDiff / N);
      const rmsMass = Math.sqrt(this.sumSqMass / N);
      const rmsVoice = Math.sqrt(this.sumSqVoice / N);

      const rmsDb = 20 * Math.log10(rmsL + 1e-7);
      const massDb = 20 * Math.log10(rmsMass + 1e-7);
      const voiceDb = 20 * Math.log10(rmsVoice + 1e-7);

      if (!this.emaInit) {
        this.emaRmsDb = rmsDb;
        this.emaInit = true;
      } else {
        // 10s EMA at 20 Hz packet rate -> alpha = 0.005
        this.emaRmsDb = this.emaRmsDb * 0.995 + rmsDb * 0.005;
      }

      // Unwrap baseband phase
      const rawPhase = Math.atan2(qS, iS);
      if (!this.hasPrevPhase) {
        this.prevRawPhase = rawPhase;
        this.unwrappedPhase = rawPhase;
        this.hasPrevPhase = true;
      } else {
        let delta = rawPhase - this.prevRawPhase;
        if (delta > Math.PI) delta -= this.twoPi;
        else if (delta < -Math.PI) delta += this.twoPi;
        this.unwrappedPhase += delta;
        this.prevRawPhase = rawPhase;
      }

      const carrierMag = Math.sqrt(iS * iS + qS * qS);

      this.port.postMessage({
        unwrappedPhase: this.unwrappedPhase,
        carrierMag,
        rmsDb,
        emaRmsDb: this.emaRmsDb,
        massDb,
        voiceDb,
        rmsL,
        rmsR,
        rmsDiff,
        hasTwoInputs: hasCh1,
      });

      this.sampleCount = 0;
      this.sumSqL = 0;
      this.sumSqR = 0;
      this.sumSqDiff = 0;
      this.sumSqMass = 0;
      this.sumSqVoice = 0;
    }

    return true;
  }
}

registerProcessor('${WORKLET_PROCESSOR_NAME}', SonarGuardDspWorklet);
`;

const registeredContexts = new WeakSet();

export async function createRadarWorkletNode(audioCtx, carrierFreq = 17750) {
  if (!audioCtx || !audioCtx.audioWorklet || typeof AudioWorkletNode === 'undefined') {
    return null;
  }

  try {
    if (!registeredContexts.has(audioCtx)) {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      try {
        await audioCtx.audioWorklet.addModule(url);
        registeredContexts.add(audioCtx);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    return new AudioWorkletNode(audioCtx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 2,
      channelCountMode: 'explicit',
      processorOptions: { carrierFreq },
    });
  } catch {
    return null;
  }
}
