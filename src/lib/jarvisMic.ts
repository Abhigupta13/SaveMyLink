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

/** Voiced time that must accumulate before a clip counts as speech. */
export const SUSTAINED_SPEECH_MS = 250;

/** A gap longer than this between voiced frames resets the sustain counter. */
export const SPEECH_GAP_CAP_MS = 100;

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

export type SpeechGate = {
  voicedMs: number;
  lastVoicedAt: number | null;
};

export function emptySpeechGate(): SpeechGate {
  return { voicedMs: 0, lastVoicedAt: null };
}

/**
 * Accumulate voiced time across analyser frames. Short gaps stay in the same utterance;
 * a gap longer than SPEECH_GAP_CAP_MS starts over so a click or one loud frame never counts.
 */
export function tickSpeechGate(gate: SpeechGate, voiced: boolean, now: number): SpeechGate {
  if (!voiced) {
    if (gate.lastVoicedAt !== null && now - gate.lastVoicedAt > SPEECH_GAP_CAP_MS) {
      return emptySpeechGate();
    }
    return gate;
  }
  if (gate.lastVoicedAt === null) return { voicedMs: 0, lastVoicedAt: now };
  const dt = now - gate.lastVoicedAt;
  if (dt > SPEECH_GAP_CAP_MS) return { voicedMs: 0, lastVoicedAt: now };
  return { voicedMs: gate.voicedMs + dt, lastVoicedAt: now };
}

export function speechGateSpoke(gate: SpeechGate): boolean {
  return gate.voicedMs >= SUSTAINED_SPEECH_MS;
}

/** Why the MediaRecorder stopped. Default is discard — only these three upload. */
export type RecordStopReason = 'silence' | 'cap' | 'tap' | 'discard';

export function shouldUploadClip(spoke: boolean, reason: RecordStopReason): boolean {
  return spoke && (reason === 'silence' || reason === 'cap' || reason === 'tap');
}
