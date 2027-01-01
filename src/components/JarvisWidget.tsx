'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Sparkles, X, Send, ArrowUpRight, Mic, Square, Volume2, VolumeX, Trash2, MessageSquare, Users } from 'lucide-react';
import {
  askJarvis, transcribeQuestion, getJarvisSessions, getJarvisSession, saveJarvisSession,
  deleteJarvisSession, runJarvisActions, JarvisItem, JarvisTurn, Msg, JarvisSessionMeta, JarvisPending,
} from '@/actions/jarvis';
import { capMessage, JARVIS_DAILY_LIMIT, SHARED_OUT_MESSAGE } from '@/lib/jarvisLimit';
import { pickVoice } from '@/lib/voice';
import { mergeFinals, joinTranscripts } from '@/lib/transcript';
import { syncTask } from '@/lib/taskNotifications';
import { getProjects } from '@/actions/project';
import { markIntro } from '@/actions/intro';
import { formatTime, formatDay } from '@/lib/time';
import { ownsItsFrame } from '@/lib/nav';
import { useNavIntent } from '@/components/NavIntentContext';
import {
  JARVIS_HIGHPASS_HZ, JARVIS_MIC_CONSTRAINTS, emptySpeechGate, jarvisSpeechDetected,
  meterSpeech, shouldUploadClip, speechGateSpoke, tickSpeechGate,
} from '@/lib/jarvisMic';
import { isJarvisLaunchUrl } from '@/lib/jarvisLaunch';
import { pickJarvisGreeting } from '@/lib/jarvisGreeting';
import { matchesHeyJarvis, type HeyJarvisMode } from '@/lib/heyJarvis';
import { Capacitor } from '@capacitor/core';
import { HeyJarvisNative } from '@/lib/native/heyJarvisPlugin';
import { syncHeyJarvisNative, stopHeyJarvisNative } from '@/lib/heyJarvisSync';
import { useUser } from '@/components/UserContext';
import FeatureTabs from '@/components/ui/FeatureTabs';
import { hrefForSearchHit } from '@/lib/searchHrefs';

type Mode = 'idle' | 'capturing';
type Tab = 'chat' | 'sessions';

const NATIVE_MIC_RELEASE_MS = 320;
const isNative = () => Capacitor.isNativePlatform();
const nativeMicRelease = () =>
  isNative() ? new Promise<void>(r => { setTimeout(r, NATIVE_MIC_RELEASE_MS); }) : Promise.resolve();
const BASE_SUGGESTIONS = ['What is urgent today?', 'What did I save this week?'];

/** After you've spoken, this much quiet auto-sends. No speech yet → stop and wait for tap or Hey Jarvis. */
const SILENCE_MS = 2000;
const MIN_SPEECH_MS = 800;
const MAX_RECORD_MS = 120_000;

function itemHref(i: JarvisItem) {
  if (i.type === 'link') return hrefForSearchHit('link', { _id: i.id });
  if (i.type === 'project') return `/projects/${i.id}`;
  if (i.type === 'sms') return '/sms-inbox';
  const kind =
    i.type === 'task' ? 'task'
      : i.type === 'mom' ? 'mom'
        : i.type === 'contact' ? 'contact'
          : i.type === 'note' ? 'note'
            : i.type === 'document' ? 'document'
              : i.type === 'expense' ? 'expense'
                : 'link';
  return hrefForSearchHit(kind, { _id: i.id, projectId: i.project || null });
}
const speakable = (s: string) => s.replace(/^[-*•]\s*/gm, '').replace(/\s+/g, ' ').trim();
// Round 5: male whenever the speech comes from the non-Sarvam path, which today is every word the
// widget says — the browser synthesiser here, Gemini TTS when that lands. Sarvam speaks female;
// lib/sarvam is transcription-only so far, so nothing calls pickVoice with 'female' yet, and the
// day it does it is this one argument.
const JARVIS_VOICE = 'male' as const;
// Speak Hindi replies with a Hindi voice; Hinglish comes back in Latin script and stays on en-IN.
const voiceLang = (s: string) => /[ऀ-ॿ]/.test(s) ? 'hi-IN' : 'en-IN';
const when = (iso: string) => {
  const t = new Date(iso);
  return `${formatDay(t)} · ${formatTime(t)}`;
};

/** Round-trip time in seconds, one decimal, for the small label under assistant replies. */
const responseSec = (t0: number) => Math.max(0.1, Math.round((performance.now() - t0) / 100) / 10);

function WisprWaveform({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="wispr-waveform" title="Wispr Flow Streaming Dictation">
      <span className="bar bar1" />
      <span className="bar bar2" />
      <span className="bar bar3" />
      <span className="bar bar4" />
      <span className="bar bar5" />
    </div>
  );
}

export default function JarvisWidget() {
  const { status } = useSession();
  const { heyJarvis, saveHeyJarvis } = useUser();
  const router = useRouter();
  const { effectivePath } = useNavIntent();
  const [open, setOpen] = useState(false);
  const [greeting, setGreeting] = useState("What's up?");
  const [q, setQ] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(BASE_SUGGESTIONS);
  const [heard, setHeard] = useState(false);   // have you said anything this turn?
  const [tab, setTab] = useState<Tab>('chat');
  const [sessions, setSessions] = useState<JarvisSessionMeta[]>([]);
  const [left, setLeft] = useState<number | null>(null);   // questions left today; null = not counted / unknown
  const [pending, setPending] = useState<JarvisPending[]>([]);   // writes into a group, waiting on a yes
  const busyRef = useRef(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  /**
   * Same claim MomSection makes, for the same reason: `setModeBoth('capturing')` is on the far
   * side of the getUserMedia await, so `micTap`'s `mode === 'capturing'` test cannot see a start
   * that is still in flight. A second tap — or `listenAgainRef` firing again — would build a
   * second MediaRecorder pushing into this same `chunksRef` while `mediaRef` forgot the first,
   * and the question came back with its own words repeated. `startRecognition` already refuses to
   * run two sessions; this is that guard for the Android path, which has no Web Speech API.
   */
  const micBusy = useRef(false);
  /** MediaRecorder clip uploads only when this is true at stop (speech + pause / cap / mic tap). */
  const sendClipRef = useRef(false);
  const finalRef = useRef('');        // finals of the live recognition session, rebuilt each event
  const committedRef = useRef('');    // finals banked from earlier sessions this turn
  const silenceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppingRef = useRef(false);
  const heardRef = useRef(false);        // has the user actually said anything this turn?
  const modeRef = useRef<Mode>('idle');
  const startedRef = useRef(false);      // did the browser actually open a mic session?
  const retriedRef = useRef(false);
  const [voiceBlocked, setVoiceBlocked] = useState(false);
  const mutedRef = useRef(false);
  const speakingRef = useRef(false);     // our own flag: speechSynthesis.speaking gets stuck in Chrome
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const msgsRef = useRef<Msg[]>([]);
  const sessionIdRef = useRef<string | null>(null);   // null until this conversation's first save
  const openRef = useRef(false);
  const loopRef = useRef(false);              // conversation mode: reopen the mic after each answer
  const sharedOutRef = useRef(false);         // provider quota empty — do not keep calling the LLM
  const listenAgainRef = useRef<() => void>(() => {});   // set below; breaks the ask ⇄ startRecognition cycle
  const wakeRecRef = useRef<any>(null);
  const wakeStoppingRef = useRef(false);
  const heyJarvisRef = useRef<HeyJarvisMode>('off');
  const saveHeyJarvisRef = useRef(saveHeyJarvis);
  const openPanelRef = useRef<() => void>(() => {});
  const [wakeArmed, setWakeArmed] = useState(false);
  const setModeBoth = (m: Mode) => { modeRef.current = m; setMode(m); };
  const setHeardBoth = (v: boolean) => { heardRef.current = v; setHeard(v); };

  useEffect(() => {
    msgsRef.current = msgs;
    openRef.current = open;
  }, [msgs, open]);

  const hasSR = typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const hasTTS = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => { try { const m = localStorage.getItem('jarvisMuted') === '1'; setMuted(m); mutedRef.current = m; } catch {} }, []);
  // getVoices() is empty on first call in Chrome and fills in later, so listen as well as ask.
  useEffect(() => {
    if (!hasTTS) return;
    const load = () => { voicesRef.current = window.speechSynthesis.getVoices() || []; };
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, [hasTTS]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);
  // Keep the tail of a long dictation visible instead of the first few words
  useEffect(() => { const el = inputRef.current; if (el) el.scrollLeft = el.scrollWidth; }, [q]);

  // Prompt examples that name the user's own projects, not made-up ones
  useEffect(() => {
    if (!open) return;
    getProjects().then(res => {
      const names = (res.success ? res.projects || [] : []).slice(0, 2).map((p: any) => p.name);
      setSuggestions([
        BASE_SUGGESTIONS[0],
        ...names.map((n: string) => `Tell me about recent tasks in ${n}`),
        BASE_SUGGESTIONS[1],
      ].slice(0, 3));
    }).catch(() => {});
  }, [open]);

  const clearSilence = () => { if (silenceRef.current) { clearTimeout(silenceRef.current); silenceRef.current = null; } };

  const stopListening = useCallback(() => {
    stoppingRef.current = true;
    sendClipRef.current = false;
    clearSilence();
    try { recRef.current?.stop(); } catch {}
    if (mediaRef.current?.state === 'recording') mediaRef.current.stop();
    setModeBoth('idle');
  }, []);

  const stopMedia = (reason: 'silence' | 'cap' | 'tap' | 'discard', rec: MediaRecorder) => {
    sendClipRef.current = shouldUploadClip(heardRef.current, reason);
    if (rec.state === 'recording') rec.stop();
  };

  heyJarvisRef.current = heyJarvis;
  saveHeyJarvisRef.current = saveHeyJarvis;

  const stopWakeWeb = useCallback(() => {
    wakeStoppingRef.current = true;
    try { wakeRecRef.current?.stop(); } catch {}
    wakeRecRef.current = null;
    setWakeArmed(false);
  }, []);

  const startWakeWeb = useCallback(() => {
    const SR = typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;
    if (!SR || Capacitor.isNativePlatform()) return;
    if (heyJarvisRef.current !== 'open') return;
    if (modeRef.current === 'capturing' || speakingRef.current) return;
    if (document.visibilityState !== 'visible') return;
    stopWakeWeb();
    wakeStoppingRef.current = false;
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e: any) => {
      if (speakingRef.current || modeRef.current === 'capturing') return;
      for (let i = 0; i < e.results.length; i++) {
        if (!e.results[i]?.isFinal) continue;
        const t = e.results[i]?.[0]?.transcript as string | undefined;
        if (t && matchesHeyJarvis(t)) {
          stopWakeWeb();
          if (openRef.current) listenAgainRef.current();
          else openPanelRef.current();
          return;
        }
      }
    };
    rec.onerror = (e: any) => {
      if (e?.error === 'aborted') return;
    };
    rec.onend = () => {
      if (wakeStoppingRef.current) return;
      if (heyJarvisRef.current === 'open' && modeRef.current !== 'capturing' && !speakingRef.current && document.visibilityState === 'visible') {
        try { rec.start(); } catch { setWakeArmed(false); }
      }
    };
    wakeRecRef.current = rec;
    try {
      rec.start();
      setWakeArmed(true);
    } catch {
      setWakeArmed(false);
    }
  }, [stopWakeWeb]);

  const pauseWake = useCallback(async () => {
    stopWakeWeb();
    await stopHeyJarvisNative();
    setWakeArmed(false);
  }, [stopWakeWeb]);

  const resumeWake = useCallback(async () => {
    const mode = heyJarvisRef.current;
    if (mode === 'off') return;
    if (modeRef.current === 'capturing' || speakingRef.current) return;
    if (Capacitor.isNativePlatform()) {
      try {
        await syncHeyJarvisNative(mode);
        const st = await HeyJarvisNative.getWakeStatus();
        setWakeArmed(st.listening);
      } catch {
        setWakeArmed(false);
      }
      return;
    }
    if (mode === 'open') startWakeWeb();
  }, [startWakeWeb]);

  // ---------- speaking ----------
  const stopSpeaking = useCallback(() => {
    if (isNative()) void HeyJarvisNative.stopSpeak().catch(() => {});
    else if (hasTTS) window.speechSynthesis.cancel();
    speakingRef.current = false;
    setSpeaking(false);
  }, [hasTTS]);

  /** Closes the mic first — Jarvis must never hear itself. Callers reopen it when they want you back. */
  const speak = useCallback(async (text: string) => {
    speakingRef.current = true;
    setSpeaking(true);
    stopListening();
    if (mutedRef.current || !text) { speakingRef.current = false; setSpeaking(false); return; }
    const spoken = speakable(text);
    const lang = voiceLang(text);
    if (isNative()) {
      try {
        speakingRef.current = true;
        setSpeaking(true);
        await HeyJarvisNative.speak({ text: spoken, lang });
      } catch {
        /* no engine */
      } finally {
        speakingRef.current = false;
        setSpeaking(false);
      }
      return;
    }
    if (!hasTTS) { speakingRef.current = false; return; }
    await new Promise<void>(resolve => {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(spoken);
      u.lang = lang;
      const chosen = pickVoice(voicesRef.current, u.lang, JARVIS_VOICE);
      if (chosen) u.voice = chosen as SpeechSynthesisVoice;
      u.rate = 1.02;
      const keepAlive = setInterval(() => { try { window.speechSynthesis.resume(); } catch {} }, 9000);
      const done = () => { clearInterval(keepAlive); speakingRef.current = false; setSpeaking(false); resolve(); };
      u.onstart = () => { speakingRef.current = true; setSpeaking(true); };
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    });
  }, [hasTTS, stopListening]);

  // ---------- asking ----------
  const introMarkedRef = useRef(false);   // the checklist's "Ask Jarvis" step, ticked once per mount
  const refuseAsk = useCallback(async (question: string, error: string) => {
    const last = msgsRef.current.at(-1);
    if (last?.role === 'assistant' && last.content === error) {
      stopListening();
      return;
    }
    const t0 = performance.now();
    setMsgs(m => [...m, { role: 'user', content: question }, { role: 'assistant', content: error, responseSec: responseSec(t0) }]);
    loopRef.current = false;
    stopListening();
    await speak(error);
  }, [speak, stopListening]);

  const ask = useCallback(async (text: string) => {
    const question = text.trim();
    if (!question) return;
    setQ('');
    finalRef.current = '';
    committedRef.current = '';
    stopSpeaking();

    if (sharedOutRef.current) {
      await refuseAsk(question, SHARED_OUT_MESSAGE);
      return;
    }
    if (left === 0) {
      await refuseAsk(question, capMessage(JARVIS_DAILY_LIMIT));
      return;
    }

    const history: JarvisTurn[] = msgsRef.current.map(m => ({ role: m.role, content: m.content, ids: m.items?.map(i => i.id) }));
    setMsgs(m => [...m, { role: 'user', content: question }]);
    setBusy(true);
    busyRef.current = true;
    const t0 = performance.now();
    const res = await askJarvis(question, history, Intl.DateTimeFormat().resolvedOptions().timeZone);
    setBusy(false);
    busyRef.current = false;
    // -1 means this account is not counted (an admin); undefined means the turn never reached the
    // counter at all. Neither is a number to show anyone.
    if (typeof res.remaining === 'number' && res.remaining >= 0) setLeft(res.remaining);
    if (res.success) for (const t of res.createdTasks || []) syncTask(t);
    if (res.success && !introMarkedRef.current) { introMarkedRef.current = true; markIntro('jarvis').catch(() => {}); }
    // A sheet is waiting on an answer — do not reopen the mic behind it
    if (res.success && res.pending?.length) { loopRef.current = false; setPending(res.pending); }
    const sec = responseSec(t0);
    const reply: Msg = res.success
      ? { role: 'assistant', content: res.answer || '…', items: res.items, responseSec: sec }
      : { role: 'assistant', content: res.error || 'Something went wrong.', responseSec: sec };
    setMsgs(m => [...m, reply]);
    // A failed turn ends the loop — otherwise a rate limit would keep firing more requests at it
    if (!res.success) {
      loopRef.current = false;
      stopListening();
      if (res.error === SHARED_OUT_MESSAGE) sharedOutRef.current = true;
      if (res.remaining === 0 || res.error === capMessage(JARVIS_DAILY_LIMIT)) setLeft(0);
    }
    // The session row is born here, on the first turn, and updated in place after that
    saveJarvisSession(sessionIdRef.current, [...history, { role: 'user', content: question }, reply])
      .then(r => { if (r.success && r.id) sessionIdRef.current = r.id; })
      .catch(() => {});
    await speak(reply.content);
    // "Show my tasks" — spoken first, then we actually go. The panel closes with it, because
    // landing on a page behind a covering sheet is not arriving anywhere.
    if (res.success && res.nav) {
      loopRef.current = false; stopListening(); setOpen(false);   // closePanel, minus the cycle it would create
      router.push(res.nav);
      return;
    }
    // A beat before the mic reopens — otherwise it starts capturing the moment Jarvis stops,
    // which reads as being cut off. Muted means nothing was spoken at all, so leave roughly
    // the time it takes to read the reply instead.
    await new Promise(r => setTimeout(r, mutedRef.current ? Math.min(8000, 1200 + reply.content.length * 28) : 900));
    if (loopRef.current) listenAgainRef.current();   // keep talking until you stop the mic or close
  }, [speak, stopSpeaking, stopListening, router, refuseAsk, left]);

  // ---------- listening ----------
  const submitNow = useCallback(() => {
    clearSilence();
    const text = mergeFinals(committedRef.current, finalRef.current).trim();
    committedRef.current = '';
    finalRef.current = '';
    stoppingRef.current = true;
    try { recRef.current?.stop(); } catch {}
    setModeBoth('idle');
    setHeardBoth(false);
    if (text) ask(text);
  }, [ask]);

  /** Once you've started talking, send after a pause. Before that, just wait. */
  const armSubmit = useCallback(() => {
    clearSilence();
    silenceRef.current = setTimeout(submitNow, SILENCE_MS);
  }, [submitNow]);

  /** Listens continuously and only sends after a real pause, so you can think mid-sentence. */
  const startRecognition = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return false;
    if (modeRef.current === 'capturing') return true;   // already live — never run two sessions
    clearSilence();
    try { recRef.current?.stop(); } catch {}

    const rec = new SR();
    // Web Speech takes exactly one language — there is no both. hi-IN transliterated spoken
    // English into Devanagari, which is the wrong way round for a vault kept in English, so
    // en-IN it is: English is exact and Hindi comes back as Latin-script Hinglish, which the
    // system prompt already reads. Whisper (Android path) auto-detects and handles both.
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = true;
    stoppingRef.current = false;
    startedRef.current = false;
    setHeardBoth(false);
    finalRef.current = '';
    committedRef.current = '';
    setModeBoth('capturing');

    rec.onstart = () => { startedRef.current = true; retriedRef.current = false; setVoiceBlocked(false); };

    rec.onresult = (e: any) => {
      // Ignore our own voice coming back through the mic
      if (speakingRef.current) return;
      if (modeRef.current !== 'capturing') return;

      // Rebuild the transcript from the whole result list rather than appending this event's
      // slice. e.results is cumulative for the session and Chrome re-fires over indices it has
      // already settled, so appending turned "do you have any contact about Sarabjit Bal" into
      // "do do you do you have do you have any…". Deriving it fresh makes this handler
      // idempotent: however many times an index is replayed, the text cannot double up.
      // Merged pairwise, never concatenated. Chrome's results are disjoint pieces of the sentence,
      // but Android's WebView emits each result as a longer PREFIX of the same sentence — so
      // joining them built "I am / I am checking / I am checking if" into a ladder before anything
      // else got involved. joinTranscripts collapses that and still joins genuine pieces. The same
      // rule then merges the bank from earlier sessions, which a WebView also repeats.
      const finalParts: string[] = [];
      const interimParts: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        (r.isFinal ? finalParts : interimParts).push(r[0].transcript);
      }
      const finals = joinTranscripts(finalParts);
      finalRef.current = finals;
      const shown = mergeFinals(mergeFinals(committedRef.current, finals), joinTranscripts(interimParts));
      setQ(shown);
      if (shown) {
        setHeardBoth(true);
        armSubmit();   // pause timer starts only once you speak
      }
    };

    rec.onerror = (e: any) => {
      console.warn('Jarvis WebSpeech error:', e?.error);
      if (e?.error === 'no-speech' || e?.error === 'aborted') return;
      stoppingRef.current = true;
      setModeBoth('idle');
      setTimeout(() => { recordOnce(); }, 100);
    };
    rec.onend = () => {
      if (stoppingRef.current) { setModeBoth('idle'); return; }
      if (!startedRef.current) {
        console.warn('Jarvis WebSpeech failed to start. Automatically switching to MediaRecorder + Whisper...');
        stoppingRef.current = true;
        setModeBoth('idle');
        setTimeout(() => { recordOnce(); }, 100);
        return;
      }
      committedRef.current = mergeFinals(committedRef.current, finalRef.current);
      finalRef.current = '';
      try { rec.start(); } catch { setModeBoth('idle'); recordOnce(); }
    };

    recRef.current = rec;
    try { rec.start(); } catch { return false; }
    clearSilence();
    silenceRef.current = setTimeout(() => {
      if (heardRef.current) return;
      loopRef.current = false;
      stopListening();
    }, SILENCE_MS);
    return true;
  }, [armSubmit, hasTTS, stopListening]);

  /** Fallback for the Android app (no Web Speech API): tap-to-talk, stops on silence. */
  const useJarvisMic = !isNative() && hasSR;

  const recordOnce = useCallback(async () => {
    if (micBusy.current) return;   // a start is already in flight, or one is already running
    micBusy.current = true;
    try {
      await nativeMicRelease();
      const stream = await navigator.mediaDevices.getUserMedia(JARVIS_MIC_CONSTRAINTS);
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = JARVIS_HIGHPASS_HZ;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      const recordDest = ctx.createMediaStreamDestination();
      source.connect(highpass);
      highpass.connect(analyser);
      highpass.connect(recordDest);

      const recordStream = recordDest.stream;
      const rec = new MediaRecorder(recordStream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : undefined,
      });
      chunksRef.current = [];
      rec.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        micBusy.current = false;
        stream.getTracks().forEach(t => t.stop());
        recordStream.getTracks().forEach(t => t.stop());
        setModeBoth('idle');
        const send = sendClipRef.current;
        sendClipRef.current = false;
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (!send || blob.size < 1200) {
          setQ('');
          if (!heardRef.current) loopRef.current = false;
          return;
        }
        setQ('Transcribing…'); setBusy(true);
        const t0 = performance.now();
        const fd = new FormData(); fd.append('audio', blob, 'q.webm');
        const tr = await transcribeQuestion(fd);
        setBusy(false);
        if (!openRef.current) { setQ(''); return; }
        if (tr.success && tr.text) { setQ(tr.text); ask(tr.text); }
        else if (tr.error) {   // rate limit or server error — stop, don't retry straight into it
          setQ('');
          loopRef.current = false;
          setMsgs(m => [...m, { role: 'assistant', content: tr.error!, responseSec: responseSec(t0) }]);
          await speak(tr.error!);
        }
        else { setQ(''); speak("Sorry, I didn't catch that."); }
      };
      mediaRef.current = rec;
      sendClipRef.current = false;
      setHeardBoth(false);
      setModeBoth('capturing');
      rec.start();

      const buf = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now();
      let quietSince: number | null = null;
      let gate = emptySpeechGate();

      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        ctx.close().catch(() => {});
      };

      const tick = () => {
        if (rec.state !== 'recording') { release(); return; }
        analyser.getByteTimeDomainData(buf);
        const { peak, rms } = meterSpeech(buf);
        const now = Date.now();
        gate = tickSpeechGate(gate, jarvisSpeechDetected(peak, rms), now);
        if (speechGateSpoke(gate)) {
          if (!heardRef.current) setHeardBoth(true);
          quietSince = null;
        } else if (heardRef.current && quietSince === null) {
          quietSince = now;
        }

        if (!heardRef.current) {
          const lastSound = gate.lastVoicedAt != null ? gate.lastVoicedAt : startedAt;
          if (now - lastSound > SILENCE_MS) {
            loopRef.current = false;
            stopMedia('discard', rec); release(); return;
          }
        }
        if (heardRef.current && quietSince && now - startedAt > MIN_SPEECH_MS && now - quietSince > SILENCE_MS) {
          stopMedia('silence', rec); release(); return;
        }
        if (now - startedAt > MAX_RECORD_MS) {
          stopMedia(heardRef.current ? 'cap' : 'discard', rec); release(); return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      micBusy.current = false;   // nothing to stop, so nothing else will release it
      speak('Microphone is not available.');
      setModeBoth('idle');
    }
  }, [ask, speak]);

  // Mic button: start listening; once you've spoken it doubles as "send now"
  const micTap = () => {
    if (mode === 'capturing') {
      if (mediaRef.current?.state === 'recording') {
        if (heardRef.current) stopMedia('tap', mediaRef.current);
        else { loopRef.current = false; stopMedia('discard', mediaRef.current); }
        return;
      }
      if (heardRef.current) { clearSilence(); submitNow(); return; }   // mid-sentence: send what you said
      loopRef.current = false;                                          // silent tap = mic off, conversation over
      stopListening();
      return;
    }
    stopSpeaking();
    setVoiceBlocked(false);
    retriedRef.current = false;
    loopRef.current = true;
    void pauseWake().then(() => {
      if (!openRef.current) return;
      if (useJarvisMic) startRecognition();
      else recordOnce();
    });
  };

  // Reopen the mic after each answer so you can just keep talking.
  const listenAgain = useCallback(() => {
    if (!openRef.current) return;
    loopRef.current = true;
    void pauseWake().then(() => {
      if (!openRef.current || !loopRef.current) return;
      if (useJarvisMic) startRecognition();
      else recordOnce();
    });
  }, [useJarvisMic, startRecognition, recordOnce, pauseWake]);

  useEffect(() => {
    listenAgainRef.current = listenAgain;
  }, [listenAgain]);

  // ---------- panel lifecycle ----------
  const closePanel = useCallback(() => {
    sharedOutRef.current = false;
    loopRef.current = false; stopListening(); stopSpeaking(); setPending([]); setOpen(false);
    openRef.current = false;
    void resumeWake();
  }, [stopListening, stopSpeaking, resumeWake]);

  /** Greets, then listens; every answer reopens the mic until you stop it or close the panel. */
  const openPanel = useCallback(async () => {
    if (openRef.current) return;
    await pauseWake();
    await nativeMicRelease();
    setGreeting(pickJarvisGreeting());
    setOpen(true);
    openRef.current = true;
    sharedOutRef.current = false;
    loopRef.current = true;
    // Every open is a fresh conversation; the previous one is already saved under Chats
    setMsgs([]);
    sessionIdRef.current = null;
    setTab('chat');
    stopSpeaking();
    setVoiceBlocked(false);
    retriedRef.current = false;
  }, [stopSpeaking, pauseWake]);

  useEffect(() => { openPanelRef.current = () => { void openPanel(); }; }, [openPanel]);

  // After the overlay has painted — not from openPanel itself — so React is not still placing it
  // when the greeting promise resolves and the mic starts (that was "hasn't mounted yet").
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    speak(greeting).then(() => { if (!cancelled) listenAgainRef.current(); });
    return () => { cancelled = true; };
    // Only when the overlay opens. `speak` is from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleOpen = () => (openRef.current ? closePanel() : openPanel());

  useEffect(() => () => { stopListening(); stopSpeaking(); stopWakeWeb(); void stopHeyJarvisNative(); }, [stopListening, stopSpeaking, stopWakeWeb]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (heyJarvis === 'off') { void pauseWake(); return; }
    if (mode === 'capturing' || speaking) { void pauseWake(); return; }
    void resumeWake();
  }, [heyJarvis, status, open, mode, speaking, pauseWake, resumeWake]);

  useEffect(() => {
    const onVis = () => {
      if (Capacitor.isNativePlatform()) return;
      if (heyJarvisRef.current !== 'open' || openRef.current) return;
      if (document.visibilityState === 'visible') startWakeWeb();
      else stopWakeWeb();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [startWakeWeb, stopWakeWeb]);

  const pauseWakeRef = useRef(pauseWake);
  pauseWakeRef.current = pauseWake;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remWake: { remove: () => Promise<void> } | undefined;
    let remStop: { remove: () => Promise<void> } | undefined;
    let remUnavail: { remove: () => Promise<void> } | undefined;
    (async () => {
      remWake = await HeyJarvisNative.addListener('wake', async () => {
        await pauseWakeRef.current();
        await nativeMicRelease();
        if (openRef.current) {
          listenAgainRef.current();
          return;
        }
        openPanelRef.current();
      });
      remStop = await HeyJarvisNative.addListener('stopped', () => {
        void saveHeyJarvisRef.current('off');
      });
      remUnavail = await HeyJarvisNative.addListener('unavailable', () => {
        setWakeArmed(false);
      });
    })();
    return () => {
      void remWake?.remove();
      void remStop?.remove();
      void remUnavail?.remove();
    };
  }, []);

  // Esc closes the assistant; translucent backdrop stays tappable only on ✕ / FAB / system back.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePanel(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [open, closePanel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); toggleOpen(); }
    };
    // Home's checklist opens the assistant without a keyboard; a ?jarvis=1 link does the same
    const onOpen = () => { if (!openRef.current) openPanel(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('jarvis:open', onOpen);
    if (new URLSearchParams(window.location.search).get('jarvis') === '1') {
      window.history.replaceState(null, '', window.location.pathname);
      onOpen();
    }
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('jarvis:open', onOpen); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPanel, closePanel]);

  // Android launcher shortcut: com.allyouneed.app://jarvis
  useEffect(() => {
    if (status !== 'authenticated') return;
    let disposed = false;
    let remove: (() => void) | undefined;

    const tryLaunch = (url: string) => {
      if (disposed || !isJarvisLaunchUrl(url) || openRef.current) return;
      openPanel();
    };

    const attach = async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;
      const { App } = await import('@capacitor/app');
      const launch = await App.getLaunchUrl();
      if (launch?.url) tryLaunch(launch.url);
      const handle = await App.addListener('appUrlOpen', ({ url }) => tryLaunch(url));
      remove = () => { void handle.remove(); };
    };

    attach().catch(() => {});
    return () => { disposed = true; remove?.(); };
  }, [status, openPanel]);

  // ---------- saved chats ----------
  const showSessions = () => {
    loopRef.current = false;                // browsing history, not talking
    stopListening(); stopSpeaking();
    setTab('sessions');
    getJarvisSessions().then(r => { if (r.success) setSessions(r.sessions || []); }).catch(() => {});
  };

  const openSession = async (id: string) => {
    const r = await getJarvisSession(id);
    if (!r.success) return;
    sessionIdRef.current = id;
    setMsgs(r.messages || []);
    setTab('chat');
  };

  const removeSession = async (id?: string) => {
    const r = await deleteJarvisSession(id);
    if (!r.success) return;
    setSessions(s => (id ? s.filter(x => x.id !== id) : []));
    // Deleting the chat you're in leaves the transcript on screen but detached — the next
    // turn starts a new row rather than resurrecting the deleted one.
    if (!id || id === sessionIdRef.current) sessionIdRef.current = null;
  };

  /**
   * Round 2's share sheet, in Jarvis's shape: before the assistant writes into a group, say who
   * will see it. Personal writes never reach here — the server only holds an action that has a
   * group behind it — and the whole gate can be switched off in Profile.
   */
  const settlePending = async (ok: boolean) => {
    const held = pending;
    setPending([]);
    if (!ok || !held.length) {
      if (held.length) {
        const t0 = performance.now();
        setMsgs(m => [...m, { role: 'assistant', content: 'Left it alone.', responseSec: responseSec(t0) }]);
      }
      return;
    }
    setBusy(true);
    const t0 = performance.now();
    const r = await runJarvisActions(held.map(p => p.action), Intl.DateTimeFormat().resolvedOptions().timeZone);
    setBusy(false);
    if (r.success) for (const t of r.createdTasks || []) syncTask(t);
    const sec = responseSec(t0);
    setMsgs(m => [...m, r.success
      ? { role: 'assistant', content: `Done — it's in ${[...new Set(held.map(h => h.group))].join(' and ')}.`, items: r.items, responseSec: sec }
      : { role: 'assistant', content: r.error || 'Could not do that.', responseSec: sec }]);
  };

  const toggleMute = () => {
    const next = !muted; setMuted(next); mutedRef.current = next;
    try { localStorage.setItem('jarvisMuted', next ? '1' : '0'); } catch {}
    if (next) stopSpeaking();
  };

  // A suspended account keeps a session object with no `user` on it, so `status` still reads
  // 'authenticated' — the assistant would float over the one screen meant to be a dead end. Every
  // action behind it refuses anyway; offering it is a button that can only fail.
  if (status !== 'authenticated' || ownsItsFrame(effectivePath)) return null;

  const statusLabel =
    busy ? 'Thinking'
    : mode === 'capturing' ? 'Listening'
    : speaking ? 'Speaking'
    : voiceBlocked ? 'Tap the mic'
    : '';

  return (
    <>
      <button ref={fabRef} className={`jarvis-fab ${open ? 'is-open' : ''} ${mode === 'capturing' ? 'listening' : ''} ${wakeArmed && !open ? 'armed' : ''}`} onClick={toggleOpen} title="Jarvis (Ctrl+J)" aria-label="Jarvis">
        {open ? <X size={22} /> : <Sparkles size={22} />}
      </button>

      {pending.length > 0 && (
        <div className="confirm-overlay" onClick={() => settlePending(false)}>
          <div className="confirm-box" onClick={e => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="confirm-icon"><Users size={20} /></div>
            <h3>Everyone in {[...new Set(pending.map(p => p.group))].join(' and ')} will see this</h3>
            <p>
              {pending[0].people === 1
                ? 'Only you are in it right now — anyone you add later sees it too.'
                : `${pending[0].people} people are in this group.`}
              {' '}Jarvis will {pending.length === 1 ? 'make this change' : `make these ${pending.length} changes`} once you say so.
            </p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => settlePending(false)}>Cancel</button>
              <button className="confirm-ok" onClick={() => settlePending(true)} autoFocus>Go ahead</button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="jarvis-overlay">
        <div className="jarvis-panel" ref={panelRef} role="dialog" aria-label="Jarvis">
          <div className="jarvis-head">
            <span className={`jarvis-dot ${mode === 'capturing' ? 'live' : ''} ${wakeArmed && mode !== 'capturing' ? 'armed' : ''}`} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div>
                <div style={{ fontWeight: 800 }}>Jarvis</div>
                {statusLabel ? (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{statusLabel}</div>
                ) : null}
              </div>
              <WisprWaveform active={mode === 'capturing'} />
            </div>
            {hasTTS && (
              <button className="icon-btn" onClick={toggleMute} title={muted ? 'Unmute voice' : 'Mute voice'} style={{ width: '32px', height: '32px' }}>
                {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            )}
            <button className="icon-btn" onClick={closePanel}
              title="Close Jarvis" aria-label="Close Jarvis" style={{ width: '32px', height: '32px' }}>
              <X size={16} />
            </button>
          </div>

          <div style={{ padding: '0 12px 8px' }}>
            <FeatureTabs
              active={tab}
              onChange={(t) => (t === 'sessions' ? showSessions() : setTab('chat'))}
              tabs={[
                { id: 'chat' as const, label: 'Chat' },
                { id: 'sessions' as const, label: 'Chats' },
              ]}
            />
          </div>

          {tab === 'sessions' ? (
            <div className="jarvis-body">
              {sessions.length === 0
                ? <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>No saved chats yet.</p>
                : <>
                    <button className="jarvis-sess-all" onClick={() => removeSession()}>
                      <Trash2 size={13} /> Delete all {sessions.length}
                    </button>
                    {sessions.map(s => (
                      <div key={s.id} className="jarvis-sess">
                        <button className="jarvis-sess-open" onClick={() => openSession(s.id)}>
                          <span style={{ display: 'block', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                          <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{when(s.updatedAt)}</span>
                        </button>
                        <button className="jarvis-sess-del" onClick={() => removeSession(s.id)} aria-label="Delete chat" title="Delete chat">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </>}
            </div>
          ) : (
          <div className="jarvis-body">
            {msgs.length === 0 && (
              <div>
                <p style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: '4px' }}>{greeting}</p>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                  Tap the mic and ask, or tap one:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {suggestions.map(s => <button key={s} className="jarvis-suggest" onClick={() => ask(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`jarvis-msg ${m.role}`}>
                <div className="jarvis-bubble">{m.content}</div>
                {m.items && m.items.length > 0 && (
                  <div className="jarvis-items">
                    {m.items.map(it => {
                      const href = itemHref(it);
                      const external = href.startsWith('http');
                      return (
                        <a key={it.id} className={`jarvis-item ${it.urgent ? 'urgent' : ''}`} href={href}
                          target={external ? '_blank' : undefined} rel="noreferrer"
                          onClick={e => { if (!external) { e.preventDefault(); closePanel(); router.push(href); } }}>
                          <span className="jarvis-type">{it.urgent ? 'URGENT' : it.type}</span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: 'block', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                            {(it.detail || it.project) && (
                              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                                {it.project && <span className="chip">{it.project}</span>}
                                {it.detail && <span style={{ minWidth: 0 }}>{it.detail}</span>}
                              </span>
                            )}
                          </span>
                          <ArrowUpRight size={14} style={{ flexShrink: 0, opacity: 0.6 }} />
                        </a>
                      );
                    })}
                  </div>
                )}
                {m.role === 'assistant' && m.responseSec != null && (
                  <span className="jarvis-timing" aria-label={`Responded in ${m.responseSec} seconds`}>
                    Responded in {m.responseSec} s
                  </span>
                )}
              </div>
            ))}
            {mode === 'capturing' && q.trim() ? (
              <div className="jarvis-msg user">
                <div className="jarvis-bubble live">{q}</div>
              </div>
            ) : null}
            {busy && (
              <div className="jarvis-msg assistant" aria-busy="true">
                <div className="jarvis-bubble" style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: 0.85 }}>
                  <div className="loading-spinner" style={{ width: 18, height: 18, borderWidth: 2, flexShrink: 0 }} />
                  <span>Looking in your vault…</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          )}

          {tab === 'chat' && (
          <div className="jarvis-input">
            <button type="button" className={`jarvis-mic ${mode === 'capturing' ? 'on' : ''}`}
              onClick={micTap} disabled={busy} aria-label={mode === 'capturing' && heard ? 'Send' : 'Speak'}>
              {mode === 'capturing' && heard ? <Square size={18} fill="currentColor" /> : <Mic size={20} />}
            </button>
            <form style={{ display: 'flex', gap: '8px', flex: 1 }} onSubmit={e => { e.preventDefault(); ask(q); }}>
              <input ref={inputRef} value={q} spellCheck lang="en"
                onChange={e => setQ(e.target.value)}
                placeholder={mode === 'capturing' ? 'Listening…' : 'Ask anything…'} />
              <button type="submit" disabled={!q.trim() || busy || mode === 'capturing'} aria-label="Send">
                {busy ? <div className="loading-spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : <Send size={16} />}
              </button>
            </form>
          </div>
          )}

          {/* Only near the end. Counting down from five on every turn makes the app feel metered;
              running out with no warning at all feels broken. */}
          {tab === 'chat' && left !== null && left <= 2 && (
            <p className="jarvis-left">
              {left === 0 ? 'That was today\u2019s last question.' : `${left} question${left === 1 ? '' : 's'} left today.`}
              {' '}The free AI allowance is shared by everyone; it resets tomorrow.
            </p>
          )}
        </div>
        </div>
      )}
    </>
  );
}
