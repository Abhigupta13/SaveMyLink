'use server';

import { authOptions } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { Mom } from "@/lib/models/Mom";
import { Note } from "@/lib/models/Note";
import { Project } from "@/lib/models/Project";
import { Contact } from "@/lib/models/Contact";
import Task from "@/lib/models/Task";
import { User } from "@/lib/models/User";
import { projectForMember, projectForWriter, canAccess, canDelete, myProjectFilter, projectPeople } from "@/lib/projectAccess";
import { allowedAssignees } from "@/lib/validation";
import { chatJSON } from "@/lib/llm";
import { transcribeAudio } from "@/lib/geminiAudio";
import {
  createTranscriptionJob, getUploadUrl, uploadAudio,
  startTranscriptionJob, jobStatus, jobTranscript, type SarvamResult,
} from "@/lib/sarvam";
import { hinglishEnabled, sarvamKeyFor } from "@/lib/sarvamAccess";
import { privateFilter, privacyOnWrite, assistantFilter } from "@/lib/privacy";
import { hasSafe } from "@/lib/safeCookie";
import { DEFAULT_TZ, safeZone, zonedToUtc } from "@/lib/time";
import { dateTitle, cleanMeetingTitle } from "@/lib/meetingTitle";
import { asChoice } from "@/lib/reminderRule";
import { recordEvent } from "@/lib/models/Event";
import { getServerSession } from "next-auth";
import { Types } from "mongoose";
import { revalidatePath } from "next/cache";
import { featureIsHidden } from "@/actions/features";
import { featureOffError } from "@/lib/features";
import path from 'path';
import { unlink } from 'fs/promises';

// Groq Whisper is now the FALLBACK for the free path — Gemini (lib/geminiAudio) goes first because
// it is the only free engine that gets Hindi/Hinglish right. Whisper stays because it is what
// worked yesterday: Gemini's free audio quota is 20 requests/day/model, so it runs out, and a
// meeting that transcribes badly beats a meeting that does not transcribe at all. Groq also bills
// audio against a separate quota from the chat tokens that kept running out.
const GROQ_BASE = 'https://api.groq.com/openai/v1';

// Inline base64 is what bounds this: the request carries the audio as text, so a bigger file is a
// rejected request rather than a slow one. Past this, go straight to Whisper (which streams it).
const GEMINI_MAX_BYTES = 15 * 1024 * 1024;

/**
 * The ceiling for a submitted recording, and the SELF-HOSTED one: a serverless host caps the
 * request body far lower (~4.5MB on Vercel), where the upload dies before this line ever runs.
 * It is here so a local or self-hosted deployment has a bound at all — without one, an arbitrary
 * body is read into memory and base64'd for Gemini.
 */
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;

/**
 * Both upload entry points take a file straight off the wire and hand it to a paid API, so the
 * checks live here rather than in either one of them.
 *
 * An empty Content-Type still counts as a recording — geminiAudio's audioMime says the same, and a
 * mobile webview that strips the header should not lose a meeting. Anyone crafting a request would
 * simply set `audio/webm` anyway; the point of the type check is to stop a video or a PDF being
 * spent as transcription quota, not to authenticate the caller.
 */
function audioProblem(audio: File): string | null {
  if (audio.size < 1000) return 'Nothing was recorded';
  if (audio.type && !audio.type.toLowerCase().startsWith('audio/')) return 'That file is not audio — record or attach an audio file';
  if (audio.size > MAX_AUDIO_BYTES) return 'That recording is too large (16MB max) — record it in shorter parts';
  return null;
}

/**
 * Whether the meeting about to be saved is private. A group meeting never is — every member has
 * to be able to read the minutes of a meeting filed under their group, so privacyOnWrite drops
 * the flag rather than storing a padlock they can all open.
 *
 * With no checkbox on the wire it inherits the vault the recording was started in: recording with
 * the safe open and landing outside it would put the meeting in a list the user cannot see.
 */
async function momPrivacy(formData: FormData, userId: string, projectId?: string | null) {
  const wanted = formData.has('isPrivate') ? formData.get('isPrivate') === 'true' : await hasSafe(userId);
  return privacyOnWrite(wanted, projectId);
}

// Transcripts mis-spell project names; match on letters only, then by containment
const norm = (v: string) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function matchProject(name: string, projects: any[]) {
  if (!name) return null;
  const n = norm(name);
  if (!n) return null;
  return projects.find(p => norm(p.name) === n)
      || projects.find(p => norm(p.name).includes(n) || n.includes(norm(p.name)))
      || null;
}

// The gate for "I am about to CREATE something here": no projectId means a personal meeting, which
// belongs to the recorder alone and has no group to be a member of.
//
// It cannot gate an EXISTING meeting — "no project" there means "no project check", which let any
// signed-in user with a momId read, re-transcribe and overwrite someone else's personal meeting.
// Anything holding a Mom document uses projectAccess's canAccess instead, which owns that branch.
//
// `write` defaults to TRUE deliberately. Nearly everything here writes — recording, extracting,
// confirming, editing the minutes — and a gate whose safe setting is the one you have to
// remember is a gate that eventually gets forgotten. A new caller is strict until someone opts
// it out on purpose, and the only opt-out today is getMoms.
async function memberSession(projectId?: string | null, write = true) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectToDatabase();
  if (!projectId) return { session, project: null };
  const gate = write ? projectForWriter : projectForMember;
  const project = await gate(projectId, session.user.id, session.user.email);
  if (!project) return null;
  return { session, project };
}

export async function getMoms(projectId?: string | null) {
  try {
    const ctx = await memberSession(projectId, false);   // the one read on this page
    if (!ctx) return { success: false, error: 'Not a member' };
    // A group's meetings are the group's and never swap. The personal shelf does: locked shows
    // the meetings that are not private, unlocked shows the ones that are.
    const moms = await Mom.find(projectId
      ? { projectId }
      : { projectId: null, userId: ctx.session.user.id, ...privateFilter(await hasSafe(ctx.session.user.id)) })
      .sort({ createdAt: -1 }).limit(200).lean();
    // Which recorder the client should use. Display and branching only — uploadMomAudioSarvam
    // re-resolves the key, so removing access actually cuts it rather than hiding a button.
    return {
      success: true,
      moms: JSON.parse(JSON.stringify(moms)),
      hinglish: await hinglishEnabled(ctx.session.user.id),
    };
  } catch (error) {
    console.error('Failed to get MOMs:', error);
    return { success: false, error: 'Failed to fetch MOMs' };
  }
}

/**
 * The free chain, in one place: Gemini (Hindi + English, 20/day/model) then Whisper (English
 * only, effectively unlimited). Both the free path and the paid path's fallback come through
 * here, so "what happens when the good engine is unavailable" has exactly one answer, and a
 * fix to it cannot land on one caller and miss the other.
 */
async function freeTranscript(audio: File): Promise<SarvamResult<{ transcript: string; engine: 'gemini' | 'whisper' }>> {
  if (audio.size <= GEMINI_MAX_BYTES) {
    const gem = await transcribeAudio(audio);
    if (gem.ok) return { ok: true, data: { transcript: gem.data.text, engine: 'gemini' } };
    // Quota, contention or a rejected file — all of them mean "use the other engine", and
    // none of them are worth showing a user who just wants their meeting written down.
    console.warn('Gemini transcription unavailable, falling back to Whisper:', gem.error);
  }

  if (!process.env.GROQ_API_KEY) return { ok: false, error: 'GROQ_API_KEY not configured' };

  const form = new FormData();
  form.append('file', audio, 'meeting.webm');
  // English-only in practice. Whisper cannot emit romanized Hinglish and mis-detects spoken
  // Hindi as Urdu; its `prompt` field is context conditioning, not an instruction, and only
  // covers the first 30 seconds — so there is nothing to tune here. This is the floor, not
  // the plan: Gemini above is what a Hindi meeting is meant to land on.
  form.append('model', 'whisper-large-v3');

  const res = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
  });
  if (!res.ok) {
    console.error('Groq transcription failed:', await res.text().catch(() => ''));
    return { ok: false, error: `Transcription failed (${res.status})` };
  }
  const { text } = await res.json();
  return { ok: true, data: { transcript: String(text || ''), engine: 'whisper' } };
}

/** Shown to whoever recorded the meeting when the paid engine could not take it. */
const FELL_BACK = 'Upgraded engine unavailable — used the free one.';

/**
 * Records straight to a transcript. The audio is never written to disk: nothing plays it
 * back, the only thing that ever read it was transcription, and on a serverless host the
 * filesystem is read-only (and per-instance), so storing it failed in production and left
 * the meeting stuck with no transcript.
 *
 * Two engines, tried in order, and the user picks neither: Gemini (Hindi + English, free, slow,
 * 20/day/model) then Whisper (English only, free, instant). The fallback is the point — Gemini's
 * daily quota WILL run out, and the recording is already gone by then.
 */
export async function uploadMomAudio(formData: FormData) {
  try {
    const projectId = (formData.get('projectId') as string) || '';   // empty = personal meeting
    // A recording is named before anything has been said, so the date is a placeholder rather than
    // a title — summariseMom replaces it once the transcript says what this actually was.
    const given = ((formData.get('title') as string) || '').trim();
    const title = given || dateTitle(new Date(), DEFAULT_TZ);
    const audio = formData.get('audio');
    if (!(audio instanceof File)) return { success: false, error: 'Nothing was recorded' };
    const bad = audioProblem(audio);
    if (bad) return { success: false, error: bad };

    const ctx = await memberSession(projectId);
    if (!ctx) return { success: false, error: 'Not a member' };
    if (await featureIsHidden(ctx.session.user.id, 'mom')) {
      return { success: false, error: featureOffError('mom') };
    }

    const free = await freeTranscript(audio);
    if (!free.ok) return { success: false, error: free.error };

    const mom = await Mom.create({
      projectId: projectId || undefined,
      userId: ctx.session.user.id,
      title,
      autoTitle: !given,
      transcript: free.data.transcript,
      engine: free.data.engine,
      isPrivate: await momPrivacy(formData, ctx.session.user.id, projectId),
    });
    await recordEvent({ projectId: mom.projectId, actorId: ctx.session.user.id, verb: 'meeting_recorded', subject: mom.title });
    return { success: true, mom: JSON.parse(JSON.stringify(mom)) };
  } catch (error) {
    console.error('Failed to record meeting:', error);
    return { success: false, error: 'Failed to save recording' };
  }
}

/**
 * Paid path. The audio is relayed through here rather than PUT from the browser: Sarvam's
 * presigned URLs point at Azure blob storage, which rejects cross-origin browser requests
 * outright (verified — the PUT fails CORS while the identical one from a server succeeds).
 *
 * next.config's serverActions bodySizeLimit claims 30mb, but a serverless host caps request
 * bodies well below that (~4.5MB on Vercel — see note.ts). At the recorder's 32kbps that is
 * roughly 20 minutes, which is why MomSection stops the recorder there rather than at Sarvam's
 * 2-hour per-file ceiling. Longer meetings need an S3 upload instead of a body — its own round.
 *
 * The MOM row is only created once the job is genuinely running, so a failed upload leaves
 * nothing behind that would sit on the page claiming to be transcribing.
 *
 * A dead Sarvam balance used to kill the meeting outright. Every step BEFORE the job is running
 * now falls through to the free chain instead: the recording is still in memory here, so nothing
 * is lost, and a lapsed subscription costs a nicer transcript rather than the whole meeting.
 * Once the job IS running the audio is gone from here and only Sarvam can finish it — which is
 * why the fallback stops at that line rather than covering polling too.
 *
 * One failure, one fallback. Sarvam is never retried automatically: an exhausted balance would
 * otherwise eat a retry on every upload for as long as it stayed exhausted.
 */
export async function uploadMomAudioSarvam(formData: FormData) {
  try {
    const projectId = (formData.get('projectId') as string) || '';
    // A recording is named before anything has been said, so the date is a placeholder rather than
    // a title — summariseMom replaces it once the transcript says what this actually was.
    const given = ((formData.get('title') as string) || '').trim();
    const title = given || dateTitle(new Date(), DEFAULT_TZ);
    const audio = formData.get('audio');
    if (!(audio instanceof File)) return { success: false, error: 'Nothing was recorded' };
    const bad = audioProblem(audio);
    if (bad) return { success: false, error: bad };

    const ctx = await memberSession(projectId || null);
    if (!ctx) return { success: false, error: 'Not a member' };
    if (await featureIsHidden(ctx.session.user.id, 'mom')) {
      return { success: false, error: featureOffError('mom') };
    }
    // The key decides access — there is no separate flag to drift out of sync with it.
    const sarvam = await sarvamKeyFor(ctx.session.user.id);
    if (!sarvam) {
      return { success: false, error: 'Upgraded transcription is not enabled for this account' };
    }

    // Quota gone, key revoked, Sarvam down — from here they are all the same decision, and the
    // user finds out in a toast rather than by losing the meeting.
    const fallBackToFree = async (step: string, why: string) => {
      console.warn(`Sarvam ${step} failed (${why}) — transcribing on the free engine instead`);
      const free = await freeTranscript(audio);
      if (!free.ok) return { success: false, error: free.error };
      const fallbackMom = await Mom.create({
        projectId: projectId || undefined,
        userId: ctx.session.user.id,
        title,
        autoTitle: !given,
        transcript: free.data.transcript,
        engine: free.data.engine,
        isPrivate: await momPrivacy(formData, ctx.session.user.id, projectId),
      });
      await recordEvent({ projectId: fallbackMom.projectId, actorId: ctx.session.user.id, verb: 'meeting_recorded', subject: fallbackMom.title });
      // momId, like the paid path — but with a transcript already on it, so the client extracts
      // straight away instead of polling a job that does not exist.
      return { success: true, momId: String(fallbackMom._id), fallback: FELL_BACK };
    };

    const job = await createTranscriptionJob(sarvam.key);
    if (!job.ok) return fallBackToFree('job creation', job.error);

    const upload = await getUploadUrl(sarvam.key, job.data.jobId, 'meeting.webm');
    if (!upload.ok) return fallBackToFree('upload URL', upload.error);

    const put = await uploadAudio(upload.data.uploadUrl, audio);
    if (!put.ok) return fallBackToFree('audio upload', put.error);

    // Sarvam answers "No files found" if this runs before the blob lands, so it stays here —
    // after an awaited upload — rather than on the first poll.
    const started = await startTranscriptionJob(sarvam.key, job.data.jobId);
    if (!started.ok) return fallBackToFree('job start', started.error);

    const mom = await Mom.create({
      projectId: projectId || undefined,
      userId: ctx.session.user.id,
      title,
      autoTitle: !given,
      sarvamJobId: job.data.jobId,
      engine: 'sarvam',
      isPrivate: await momPrivacy(formData, ctx.session.user.id, projectId),
    });
    await recordEvent({ projectId: mom.projectId, actorId: ctx.session.user.id, verb: 'meeting_recorded', subject: mom.title });
    // `fallback` spelled out even when there wasn't one: both returns then carry the field, so
    // the client can read it without narrowing the union first.
    return { success: true, momId: String(mom._id), fallback: undefined as string | undefined };
  } catch (error) {
    console.error('Failed to upload meeting audio:', error);
    return { success: false, error: 'Could not upload the recording' };
  }
}

/**
 * The job lives on Sarvam's side, so closing the app mid-transcription no longer loses the
 * meeting — any MOM with a job id and no transcript is still in flight, and polling resumes
 * on the next page load.
 */
export async function pollMomTranscription(momId: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const mom = await Mom.findById(momId);
    if (!mom?.sarvamJobId) return { success: false, error: 'Meeting not found' };
    // Before the key resolution below, which spends the RECORDER's Sarvam balance.
    if (!await canAccess(mom, session.user.id, session.user.email)) return { success: false, error: 'Not a member' };

    if (mom.transcript) return { success: true, done: true, transcript: mom.transcript };

    // The RECORDER's key, not the reader's: the job lives on the key that created it, and a
    // teammate opening the page has no way to read it with their own.
    const sarvam = await sarvamKeyFor(String(mom.userId));
    if (!sarvam) return { success: false, error: 'The account that recorded this no longer has upgraded transcription' };

    const status = await jobStatus(sarvam.key, mom.sarvamJobId);
    if (!status.ok) return { success: false, error: status.error };

    if (status.data.state === 'Failed') {
      mom.transcriptionError = 'Transcription failed';
      await mom.save();
      return { success: false, error: 'Transcription failed — record it again' };
    }
    if (status.data.state !== 'Completed') {
      return { success: true, done: false, state: status.data.state };
    }

    const result = await jobTranscript(sarvam.key, mom.sarvamJobId);
    if (!result.ok) {
      mom.transcriptionError = result.error;
      await mom.save();
      return { success: false, error: result.error };
    }
    mom.transcript = result.data.transcript;
    mom.transcriptionError = undefined;
    await mom.save();
    return { success: true, done: true, transcript: mom.transcript };
  } catch (error) {
    console.error('Failed to poll transcription:', error);
    return { success: false, error: 'Could not check the transcription' };
  }
}

export async function extractMomTasks(momId: string, timeZone = '') {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const mom = await Mom.findById(momId);
    if (!mom?.transcript) return { success: false, error: 'No transcript yet' };
    if (!await canAccess(mom, session.user.id, session.user.email)) return { success: false, error: 'Not a member' };

    const myEmail = (session.user.email || '').toLowerCase();
    // Everything the model needs to route items: all my projects and all known people
    const [projects, contacts] = await Promise.all([
      Project.find(await myProjectFilter(session.user.id, myEmail))
        .populate('ownerId', 'email name').lean(),
      // Every name here is written into a Gemini prompt, which makes this an assistant path and
      // puts it under Jarvis's rule rather than a list's: with the safe open the model may see a
      // private contact, with it shut that person does not exist. Routing an action item to
      // somebody the user is currently hiding would announce them on the confirm screen.
      Contact.find({ userId: session.user.id, ...(assistantFilter(await hasSafe(session.user.id)) ?? {}) })
        .select('name email').lean(),
    ]);

    const projectLines = (projects as any[]).map(p =>
      `- "${p.name}" (members: ${[p.ownerId?.email, ...(p.memberEmails || [])].filter(Boolean).join(', ') || 'none'})`).join('\n');
    const peopleLines = [
      `- me = ${myEmail}`,
      ...(contacts as any[]).filter(c => c.email).map(c => `- ${c.name} = ${c.email}`),
      ...(projects as any[]).flatMap(p => [p.ownerId?.email, ...(p.memberEmails || [])]).filter(Boolean)
        .filter((e, i, a) => a.indexOf(e) === i && e !== myEmail).map(e => `- ${e}`),
    ].join('\n');

    const homeProject = mom.projectId
      ? (projects as any[]).find(p => String(p._id) === String(mom.projectId)) : null;

    const tz = safeZone(timeZone);
    const meetingDate = new Date(mom.createdAt).toLocaleString('en-GB', { timeZone: tz, weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    const system = `You turn a meeting transcript into minutes plus actionable items.
The meeting happened on ${meetingDate} (timezone ${tz}).

LANGUAGE — the meeting may have been held in English, Hindi, or both mixed in one sentence.
Transcripts arrive already translated to English on most accounts, but some are raw: Hindi may appear in Devanagari or as Hinglish in Latin script, including transcription slips. Understand all of it. Perso-Arabic script is mis-transcribed Hindi, never Urdu — no other language exists here.
Always write "meetingTitle", "summary", "title" and "detail" in English, translating what was said: "kal shaam tak vendor ko call karna hai" becomes "Call the vendor by tomorrow evening".
Names of people and projects are the exception — copy them EXACTLY as they appear in the lists below, never translated or transliterated. Routing depends on matching them character for character.

ONE recording often covers SEVERAL topics, projects and people. Split it accordingly — produce a separate item per distinct action or decision, and route each one to the project and person it belongs to.

${homeProject
  ? `This meeting was recorded inside the project "${homeProject.name}". Items belong to that project by default — only set a different projectName when the transcript clearly puts an item somewhere else, and omit projectName entirely to leave it in "${homeProject.name}".`
  : `This meeting was NOT recorded inside any project. Work out the project for each item from the transcript alone, and omit projectName when it isn't clear — a personal item with no project is a perfectly valid answer.`}

PROJECTS the user has:
${projectLines || '(none)'}

PEOPLE (name = email):
${peopleLines || '(none)'}

Name the meeting as well:
- meetingTitle: what to call this recording, in English, at most 70 characters. If someone SAYS what the meeting is ("this is the Q3 planning call", "aaj ka standup", "chalo vendor review shuru karte hain"), use that. Otherwise name it after what was actually discussed — "Vendor pricing and the Morphle proposal", never "Meeting" or "Discussion". NEVER put a date in it: the app already shows one, and a date is exactly what this replaces. Write it the way a person would name it in their calendar. If the transcript is too thin to name honestly, return an empty string rather than inventing something.

For every item work out, ONLY from what was actually said:
- kind: "task" if someone must do something; "note" for decisions, facts or context worth keeping; "brief" ONLY when someone explicitly asks for it to go into the project's own notes / description / brief ("add this to the project notes", "isko project ke notes me daal do"). Never choose "brief" on your own — it edits the project itself.
- title: short imperative for tasks ("Send the proposal to Morphle"), a clear line for notes.
- detail: one sentence of context from the transcript (who said it / why).
- projectName: the project it belongs to, copied EXACTLY from the list above. Omit if the transcript doesn't make it clear.
- assigneeEmail: the person's email from the list above, if the transcript clearly gives them the work ("Abhi will…", "tum kar lena" addressed to someone). Omit if unclear.
- dueAt: "YYYY-MM-DDTHH:mm" resolved against the meeting date above ("by Friday" → that Friday 17:00, "kal shaam" → next day 17:00, "parso" → +2 days 17:00, "agle hafte" → +7 days 17:00, "is mahine ke end tak" → last day of that month 17:00, "in two weeks" → +14 days 17:00). Omit if no deadline was mentioned. Default a bare date to 17:00.
- missing: array listing which of "project", "assignee", "due" you could NOT determine — the user will be asked to fill those in.

Never guess a project or person that isn't in the lists. Never invent deadlines. It is correct and expected to return missing entries.

Reply ONLY with JSON:
{"meetingTitle":"what this meeting was","summary":"concise minutes in English: what was discussed and decided, grouped by topic","items":[{"kind":"task|note|brief","title":"...","detail":"...","projectName":"...","assigneeEmail":"...","dueAt":"YYYY-MM-DDTHH:mm","missing":["project","assignee","due"]}]}`;

    const res = await chatJSON([
      { role: 'system', content: system },
      { role: 'user', content: mom.transcript.slice(0, 100000) },
    ]);
    if (!res.ok) return { success: false, error: `Task extraction failed — ${res.error}` };
    const parsed = res.data;

    const knownEmails = new Set([myEmail, ...(contacts as any[]).map(c => c.email).filter(Boolean),
      ...(projects as any[]).flatMap(p => [p.ownerId?.email, ...(p.memberEmails || [])]).filter(Boolean)].map(String));

    mom.tasksConfirmed = false; // re-opening the review
    /* Only ever over the placeholder. Somebody who typed a title meant it, and re-running the
       extraction is something they can do repeatedly — silently renaming their meeting each time
       would make the field feel broken. cleanMeetingTitle returns null for the answers that would
       be worse than the date they replace. */
    if (mom.autoTitle) {
      const named = cleanMeetingTitle(parsed.meetingTitle);
      if (named) mom.title = named;
    }
    mom.summary = parsed.summary || '';
    mom.candidates = (parsed.items || []).filter((i: any) => i?.title).slice(0, 25).map((i: any) => {
      // A meeting recorded inside a project already knows where its items go — the model
      // only has to name a project when it wants a *different* one, or when there is no home.
      const projectId = matchProject(i.projectName, projects as any[])?._id || mom.projectId || null;
      const assignee = i.assigneeEmail && knownEmails.has(String(i.assigneeEmail).toLowerCase())
        ? String(i.assigneeEmail).toLowerCase() : undefined;
      // "by Friday 17:00" arrives as a bare wall clock with no zone. Read here it would take the
      // server's zone, not the speaker's — on a UTC server that made every deadline 5.5h late.
      const dueValid = zonedToUtc(i.dueAt, tz);
      const kind = i.kind === 'note' || i.kind === 'brief' ? i.kind : 'task';

      // Recompute the gaps ourselves rather than trusting the model's own list
      const missing: string[] = [];
      if (!projectId) missing.push('project');
      if (kind === 'task' && !assignee) missing.push('assignee');
      if (kind === 'task' && !dueValid) missing.push('due');

      return { kind, title: String(i.title), detail: i.detail ? String(i.detail) : undefined,
        dueAt: dueValid, assigneeEmail: assignee, projectId, missing };
    });
    await mom.save();
    return { success: true, mom: JSON.parse(JSON.stringify(mom)) };
  } catch (error) {
    console.error('Failed to extract MOM tasks:', error);
    return { success: false, error: 'Task extraction failed' };
  }
}

export async function confirmMomTasks(
  momId: string,
  items: { kind?: 'task' | 'note' | 'brief'; title: string; detail?: string; assigneeEmail?: string; dueAt?: string; projectId?: string; reminder?: string }[]
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const mom = await Mom.findById(momId);
    if (!mom) return { success: false, error: 'MOM not found' };
    if (!await canAccess(mom, session.user.id, session.user.email)) return { success: false, error: 'Not a member' };

    const myEmail = (session.user.email || '').toLowerCase();
    let tasks = 0, notes = 0, briefs = 0;
    // Read once for the batch, not once per action item. Same rule as createTask: whatever the
    // confirm row chose, else the profile default, and anything unrecognised is not stored.
    const me = await User.findById(session.user.id).select('reminderDefault').lean<{ reminderDefault?: string } | null>();
    const fallbackReminder = asChoice(me?.reminderDefault);
    // One roster read per group for the whole batch, not one per action item. A meeting can file
    // 25 items into the same project, and each of them asks the same question.
    const roster = new Map<string, string[]>();

    for (const item of items) {
      if (!item.title?.trim()) continue;

      // Each item can land in a different project — verify membership for each.
      // '' means the user picked Personal; undefined means it was never asked, so inherit the meeting's.
      let projectId: any = item.projectId === undefined ? mom.projectId : undefined;
      if (item.projectId) {
        const allowed = await projectForWriter(item.projectId, session.user.id, myEmail);
        if (!allowed) continue; // silently skip groups the user cannot write to
        projectId = allowed._id as any;
      }

      // Appended, never overwritten — the brief is shared, and a meeting should not be able
      // to wipe what the team wrote there.
      if (item.kind === 'brief') {
        if (!projectId) continue;   // nothing to append to without a project
        const line = [item.title.trim(), item.detail].filter(Boolean).join(' — ');
        const proj = await Project.findById(projectId);
        if (!proj) continue;
        proj.notes = [proj.notes?.trim(), line].filter(Boolean).join('\n');
        await proj.save();
        briefs++;
        continue;
      }

      // What comes out of a private meeting stays in the safe with it — extracting the action
      // items should not be the thing that copies the contents into a list anyone can read over
      // your shoulder. Filing an item into a group drops it, exactly like every other write.
      const isPrivate = privacyOnWrite(mom.isPrivate, projectId);

      if (item.kind === 'note') {
        await Note.create({ userId: session.user.id, projectId: projectId || undefined, title: item.title.trim(), body: item.detail || '', momId: mom._id, isPrivate });
        notes++;
        continue;
      }

      /* Assignment only exists inside a group — the same rule createTask states, and the one this
         path was missing. It used to look item.assigneeEmail up in User and store whatever came
         back, with no roster check and no project required. From a PERSONAL meeting (no projectId,
         so no membership gate runs at all) that let anyone file a task onto any registered address:
         the title and description then surface in that person's My Tasks, cross-entity search,
         weekly digest, phone reminders and the Jarvis prompt — and they cannot delete it, because
         canDelete falls back to the creator for a task with no project. lib/dropAssignee states the
         invariant it broke: being an assignee is read access.
         Now it goes through the roster gate every other write uses, so an address that is not on
         the project is dropped in silence like an unticked chip, rather than failing the save. */
      let assigneeEmails: string[] = [];
      const byEmail = new Map<string, Types.ObjectId>();
      if (projectId) {
        const key = String(projectId);
        if (!roster.has(key)) roster.set(key, await projectPeople(projectId));
        assigneeEmails = allowedAssignees(item.assigneeEmail, null, roster.get(key)!);
        if (assigneeEmails.length) {
          const found = await User.find({ email: { $in: assigneeEmails } }).select('_id email').lean();
          for (const u of found) byEmail.set(String(u.email).toLowerCase(), u._id);
        }
      }
      // Already a real ISO instant by the time it round-trips back from the confirm screen —
      // zonedToUtc passes those straight through, so it cannot be shifted a second time.
      const due = zonedToUtc(item.dueAt);

      await Task.create({
        title: item.title.trim(),
        description: item.detail,
        dueAt: due || undefined,
        userId: session.user.id,
        projectId: projectId || undefined,
        assigneeId: byEmail.get(assigneeEmails[0]),
        assigneeEmail: assigneeEmails[0],
        momId: mom._id,
        reminder: asChoice(item.reminder) ?? fallbackReminder,
        isPrivate,
      });
      await recordEvent({ projectId, actorId: session.user.id, verb: 'task_created', subject: item.title.trim() });
      tasks++;
    }

    mom.tasksConfirmed = true;
    await mom.save();
    revalidatePath('/tasks');
    revalidatePath('/notes');
    revalidatePath('/projects');
    return { success: true, tasks, notes, briefs };
  } catch (error) {
    console.error('Failed to confirm MOM items:', error);
    return { success: false, error: 'Failed to create items' };
  }
}

/**
 * What this meeting actually produced. Asked before the delete confirm, so an owner tidying up
 * old recordings is told what is about to be at stake rather than finding out afterwards.
 */
export async function momImpact(momId: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const mom = await Mom.findById(momId);
    if (!mom) return { success: false, error: 'MOM not found' };
    // Same gate as the delete it precedes — the counts are about shared work.
    if (!await canAccess(mom, session.user.id, session.user.email)) return { success: false, error: 'Not a member' };

    const [notes, tasks] = await Promise.all([
      Note.countDocuments({ momId: mom._id }),
      Task.countDocuments({ momId: mom._id }),
    ]);
    return { success: true, notes, tasks };
  } catch (error) {
    console.error('Failed to measure MOM impact:', error);
    return { success: false, error: 'Could not check what this meeting produced' };
  }
}

/**
 * `alsoDeleteWork` defaults to false, and that default is the decision.
 *
 * A meeting becoming real work is the entire pitch of this product. Routine cleanup of old
 * recordings must never quietly undo it, so the tasks and notes stay unless somebody chooses
 * otherwise — and the ones that stay keep their momId, which is what lets them go on saying
 * "from a deleted meeting" instead of passing themselves off as typed.
 */
export async function deleteMom(momId: string, opts: { alsoDeleteWork?: boolean } = {}) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    // A project meeting is the owner's to remove; a personal one, the recorder's.
    const mom = await Mom.findById(momId);
    if (!mom) return { success: false, error: 'MOM not found' };
    if (!await canDelete(mom, session.user.id, session.user.email)) {
      return { success: false, error: 'Only a project owner can delete this meeting' };
    }

    if (opts.alsoDeleteWork === true) {
      await Promise.all([
        Note.deleteMany({ momId: mom._id }),
        Task.deleteMany({ momId: mom._id }),
      ]);
    }

    await mom.deleteOne();
    // Recordings made before transcripts replaced stored audio may still have a file
    if (mom.audioUrl) await unlink(path.join(process.cwd(), 'public', mom.audioUrl)).catch(() => {});
    revalidatePath('/notes');
    revalidatePath('/tasks');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete MOM:', error);
    return { success: false, error: 'Failed to delete' };
  }
}

export async function updateMom(momId: string, data: { title?: string; summary?: string; transcript?: string; isPrivate?: boolean }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const mom = await Mom.findById(momId);
    if (!mom) return { success: false, error: 'MOM not found' };
    if (!await canAccess(mom, session.user.id, session.user.email)) return { success: false, error: 'Not a member' };

    if (data.title !== undefined && data.title.trim()) {
      mom.title = data.title.trim();
      mom.autoTitle = false;   // named by a person; extraction must stop overwriting it
    }
    if (data.summary !== undefined) mom.summary = data.summary;
    if (data.transcript !== undefined) mom.transcript = data.transcript;
    // The meeting's own projectId decides, never one off the wire — a member cannot padlock the
    // group's minutes, and the padlock on a personal meeting is the recorder's to set.
    if (data.isPrivate !== undefined) mom.isPrivate = privacyOnWrite(data.isPrivate, mom.projectId);
    await mom.save();
    return {
      success: true,
      mom: JSON.parse(JSON.stringify(mom)),
      privacyDropped: data.isPrivate === true && !mom.isPrivate,
    };
  } catch (error) {
    console.error('Failed to update MOM:', error);
    return { success: false, error: 'Failed to save changes' };
  }
}
