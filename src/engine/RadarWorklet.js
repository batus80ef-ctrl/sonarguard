/**
 * RadarWorklet.js — Loads public/sonar-processor.js AudioWorkletProcessor
 * for zero-jitter off-main-thread DSP (I/Q phase, ADC clipping, Chirp ring buffer).
 */

const WORKLET_PROCESSOR_NAME = 'sonar-processor';
const loadedContexts = new WeakSet();

export async function createRadarWorkletNode(audioCtx, carrierFreq = 17500) {
  if (!audioCtx || !audioCtx.audioWorklet || typeof AudioWorkletNode === 'undefined') {
    return null;
  }

  try {
    if (!loadedContexts.has(audioCtx)) {
      await audioCtx.audioWorklet.addModule('./sonar-processor.js');
      loadedContexts.add(audioCtx);
    }

    const node = new AudioWorkletNode(audioCtx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 2,
      channelCountMode: 'max',
      processorOptions: { carrierFreq },
    });

    return node;
  } catch {
    return null;
  }
}
