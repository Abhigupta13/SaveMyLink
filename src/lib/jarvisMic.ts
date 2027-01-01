/**
 * Jarvis voice capture on the MediaRecorder + Whisper path (Android app and Web Speech fallback).
 * Browser Web Speech already runs AEC/NS; this turns the same knobs on for getUserMedia.
 */

export const JARVIS_MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
  },
};

/** ~80 Hz — drops rumble before VAD and before Whisper sees the clip. */
export const JARVIS_HIGHPASS_HZ = 80;

/** Time-domain frame from AnalyserNode.getByteTimeDomainData. */
export function meterSpeech(buf: Uint8Array): { peak: number; rms: number } {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] - 128;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sumSq += v * v;
  }
  return { peak, rms: Math.sqrt(sumSq / buf.length) };
}

/** Room hiss used to trip peak > 6; need both a little energy and RMS, not line noise alone. */
export function jarvisSpeechDetected(peak: number, rms: number): boolean {
  return peak >= 14 && rms >= 9;
}