/**
 * public/sonar-processor.js — Real-Time Zero-Jitter AudioWorkletProcessor
 *
 * Runs entirely on the high-priority audio rendering thread:
 *  1. Sample-accurate Complex Baseband I/Q Demodulation (atan2 + ±π phase unwrapping)
 *  2. Raw ADC Peak Amplitude & Clipping Detector (peak > 0.95)
 *  3. Jitter-free 4096-sample ring buffer snapshot for Chirp Matched-Filter correlation
 *  4. 20–110 Hz Mass Impact vs 400–4000 Hz Speech/Music Energy Ratio & EMA Noise Floor
 *  5. True Stereo Independence Check: RMS(L - R) vs RMS(L)
 */

class SonarProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.carrierFreq = opts.carrierFreq || 17500;
    this.fs = sampleRate || 48000;
    this.twoPi = 2 * Math.PI;
    this.omega = (this.twoPi * this.carrierFreq) / this.fs;
    this.loPhase = 0;

    // 15 Hz IIR Low-Pass for I/Q baseband
    this.alphaIq = 1 - Math.exp((-this.twoPi * 15) / this.fs);
    this.iLpf = 0;
    this.qLpf = 0;

    // Phase unwrapping across ±π boundaries
    this.hasPrevPhase = false;
    this.prevRawPhase = 0;
    this.unwrappedPhase = 0;

    // Band filters: 20-110 Hz (mass impact) vs 400-4000 Hz (speech/noise)
    this.alphaMassLp = 1 - Math.exp((-this.twoPi * 110) / this.fs);
    this.alphaMassHp = 1 - Math.exp((-this.twoPi * 20) / this.fs);
    this.massLp = 0;
    this.massDc = 0;

    this.alphaVoiceLp = 1 - Math.exp((-this.twoPi * 4000) / this.fs);
    this.alphaVoiceHp = 1 - Math.exp((-this.twoPi * 400) / this.fs);
    this.voiceLp = 0;
    this.voiceDc = 0;

    // 50 ms telemetry packet accumulator (20 Hz)
    this.samplesPerPacket = Math.max(256, Math.round(this.fs * 0.05));
    this.sampleCount = 0;
    this.sumSqL = 0;
    this.sumSqR = 0;
    this.sumSqDiff = 0;
    this.sumSqMass = 0;
    this.sumSqVoice = 0;
    this.peakAmp = 0;
    this.emaRmsDb = -78;
    this.emaInit = false;

    // Zero-jitter 4096-sample ring buffer for Chirp Matched-Filter
    this.ringLen = 4096;
    this.ring = new Float32Array(this.ringLen);
    this.ringIdx = 0;
    this.packetCounter = 0;

    this.port.onmessage = (e) => {
      if (!e.data) return;
      if (typeof e.data.carrierFreq === 'number') {
        this.carrierFreq = e.data.carrierFreq;
        this.omega = (this.twoPi * this.carrierFreq) / this.fs;
      }
      if (e.data.requestSnapshot) {
        this._postRingSnapshot();
      }
    };
  }

  _postRingSnapshot() {
    const out = new Float32Array(this.ringLen);
    const tail = this.ringLen - this.ringIdx;
    out.set(this.ring.subarray(this.ringIdx), 0);
    out.set(this.ring.subarray(0, this.ringIdx), tail);
    this.port.postMessage({ type: 'chirpFrame', buffer: out }, [out.buffer]);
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
    let peak = this.peakAmp;
    let rIdx = this.ringIdx;

    for (let n = 0; n < len; n++) {
      const xL = ch0[n];
      const xR = ch1[n];

      // Raw ADC peak amplitude tracking
      const absL = xL < 0 ? -xL : xL;
      if (absL > peak) peak = absL;

      // Store in zero-jitter ring buffer
      this.ring[rIdx] = xL;
      rIdx++;
      if (rIdx >= this.ringLen) rIdx = 0;

      // 1. Sample-accurate I/Q Complex Baseband Demodulation
      const iMix = xL * Math.cos(phase);
      const qMix = -xL * Math.sin(phase);
      iS += this.alphaIq * (iMix - iS);
      qS += this.alphaIq * (qMix - qS);
      phase += this.omega;
      if (phase >= this.twoPi) phase -= this.twoPi;

      // 2. Band energy split: 20-110 Hz (mass impact) vs 400-4000 Hz (speech/music)
      mDc += this.alphaMassHp * (xL - mDc);
      mLp += this.alphaMassLp * (xL - mDc - mLp);
      this.sumSqMass += mLp * mLp;

      vDc += this.alphaVoiceHp * (xL - vDc);
      vLp += this.alphaVoiceLp * (xL - vDc - vLp);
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
    this.peakAmp = peak;
    this.ringIdx = rIdx;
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
        this.emaRmsDb = this.emaRmsDb * 0.995 + rmsDb * 0.005;
      }

      // Unwrap baseband phase across ±π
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
      const adcClipping = this.peakAmp > 0.95;

      this.port.postMessage({
        type: 'telemetry',
        unwrappedPhase: this.unwrappedPhase,
        rawPhase,
        carrierMag,
        rmsDb,
        emaRmsDb: this.emaRmsDb,
        massDb,
        voiceDb,
        rmsL,
        rmsR,
        rmsDiff,
        peakAmp: this.peakAmp,
        adcClipping,
        hasTwoInputs: hasCh1,
        sampleRate: this.fs,
      });

      this.sampleCount = 0;
      this.sumSqL = 0;
      this.sumSqR = 0;
      this.sumSqDiff = 0;
      this.sumSqMass = 0;
      this.sumSqVoice = 0;
      this.peakAmp = 0;
      this.packetCounter++;
    }

    return true;
  }
}

registerProcessor('sonar-processor', SonarProcessor);
