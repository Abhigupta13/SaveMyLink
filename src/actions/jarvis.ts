'use server';

import { authOptions } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { Link } from "@/lib/models/Link";
import Task from "@/lib/models/Task";
import { Project } from "@/lib/models/Project";
import { Mom } from "@/lib/models/Mom";
import { Contact } from "@/lib/models/Contact";
import { Note } from "@/lib/models/Note";
import { JarvisSession } from "@/lib/models/JarvisSession";
import { SavedSms } from "@/lib/models/SavedSms";
import { chatJSON, getEnvKey } from "@/lib/llm";
import { jarvisPaidMode } from "@/lib/jarvisPaidMode";
import { formatInZone, formatStamp, safeZone, zonedToUtc } from "@/lib/time";
import { myProjectFilter } from "@/lib/projectAccess";
import { retrieve, promptLineFor, type Candidate } from "@/lib/retrieval";
import { parseJarvisQuery, type JarvisQueryIntent } from "@/lib/jarvisQuery";
import { expandJarvisQuery } from "@/lib/jarvisUnderstand";
import { isProjectOwner, isProjectCreator, canWrite, type OwnableProject } from "@/lib/scope";
import { hasSafe } from "@/lib/safeCookie";
import { assistantFilter, privacyOnWrite } from "@/lib/privacy";
import { isAdmin } from "@/lib/isAdmin";
import { dayKey, spendQuestion, capMessage, SHARED_OUT_MESSAGE, JARVIS_DAILY_LIMIT } from "@/lib/jarvisLimit";
import { isJarvisWriteAction, jarvisDoneLine } from "@/lib/jarvisWriteConfirm";
import {
  JARVIS_ASK_AGAIN_NOTE, JARVIS_ASK_AGAIN_TASK, prepareJarvisActions,
} from "@/lib/jarvisPolish";
import { isHowTo, HOW_IT_WORKS, EXTRA_PAGES } from "@/lib/manual";
import { cleanWhisperText, isPersoArabic, type WhisperSegment } from "@/lib/whisperText";
import { NAV } from "@/lib/nav";
import { FEATURE_META, featureForHref, normalizeHidden, type HideableFeature } from "@/lib/features";
import { HEY_JARVIS_MODES, normalizeHeyJarvis, type HeyJarvisMode } from "@/lib/heyJarvis";
import { memberCount } from "@/lib/visibility";
import { dropAssignee } from "@/lib/dropAssignee";
import { extractUrl, hostnameOf } from "@/lib/url";
import { Category } from "@/lib/models/Category";
import { createLink, deleteLink, updateLink } from "@/actions/link";
import { createTask, updateTask, toggleTask, deleteTask } from "@/actions/task";
import { deleteNote } from "@/actions/note";
import { prepareNoteBodyFromJarvis } from "@/lib/jarvisNoteBody";
import Expense from "@/lib/models/Expense";
import { createExpense, updateExpense as updateExpenseAction, deleteExpense } from "@/actions/expense";
import { deleteContact } from "@/actions/contact";
import { deleteProject } from "@/actions/project";
import { deleteMom } from "@/actions/mom";
import { canDelete } from "@/lib/projectAccess";
import { User } from "@/lib/models/User";
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";

export interface JarvisItem {
  id: string;
  type: 'link' | 'note' | 'task' | 'project' | 'mom' | 'contact' | 'document' | 'expense' | 'sms';
  title: string;
  url?: string | null;
  detail?: string;
  urgent?: boolean;
  project?: string;   // the group that can see it; absent = personal
}
export interface JarvisTurn {
  role: 'user' | 'assistant';
  content: string;
  /** Ids this turn cited. Sent back so "the one after that" still has something to point at.
   *  Never trusted: an id only survives if it is also in the caller's own scoped context. */
  ids?: string[];
}
export type Msg = JarvisTurn & { items?: JarvisItem[]; /** Wall-clock seconds for this assistant turn (client-measured). */ responseSec?: number };
export interface JarvisSessionMeta { id: string; title: string; updatedAt: string }

/**
 * A write Jarvis wants to make into a shared group, held back until the user says yes.
 * `action` is the model's own request, handed to the client and handed straight back — the server
 * revalidates every field of it either way, so nothing here is trusted on the return trip.
 */
export interface JarvisPending { action: unknown; group: string; people: number }

async function jarvisRemaining(userId: string, email: string, tz: string) {
  const exempt = isAdmin(email);
  if (exempt) return -1;
  const today = dayKey(Date.now(), tz);
  const me = await User.findById(userId).select('jarvisCount jarvisCountDate')
    .lean<{ jarvisCount?: number; jarvisCountDate?: string } | null>();
  const used = me?.jarvisCountDate === today ? Math.max(0, Math.floor(Number(me?.jarvisCount) || 0)) : 0;
  return Math.max(0, JARVIS_DAILY_LIMIT - used);
}

function revalidateJarvisPaths() {
  revalidatePath('/tasks'); revalidatePath('/notes'); revalidatePath('/projects'); revalidatePath('/contacts');
  revalidatePath('/expenses'); revalidatePath('/links'); revalidatePath('/d-locker'); revalidatePath('/mom');
}

/** Runs write actions from the shared-group confirm sheet. No LLM call. */
async function applyJarvisHeldWrites(
  actions: unknown[], userId: string, email: string, tz: string, confirmOn: boolean,
  hidden: ReadonlySet<HideableFeature>,
) {
  const d = fmtIn(tz);
  const projects = await Project.find(await myProjectFilter(userId, email)).lean();
  const unlocked = await hasSafe(userId);
  const { created, createdTasks, nav, pending } = await applyActions(actions, {
    userId, email, tz, d, projects, question: '', confirmOn, unlocked, hidden,
  });
  if (created.length) revalidateJarvisPaths();
  return { created, createdTasks, nav, pending };
}

/** Every page Jarvis may open. An href not in this set is dropped, whatever the model wrote. */
const DESTINATIONS = new Set<string>([...NAV.map(n => n.href), ...EXTRA_PAGES.map(p => p.href)]);

/* The zone belongs to the request, not the process. It used to live in a module-level `let`,
   which two people asking at the same moment would overwrite for each other — rare with one
   user, certain with a team. Each call builds its own formatter instead. */
type Fmt = (v?: Date | string | null) => string;
const fmtIn = (tz: string): Fmt => v => formatInZone(v, tz);
/* The same instant WITH the year, for every string the model reads. A person reading their own
   task list knows the year; the model is asked to emit dueAt as "YYYY-MM-DDTHH:mm" and cannot
   write one without it. See formatStamp in lib/time for what that cost. */
const stampIn = (tz: string): Fmt => v => formatStamp(v, tz);

// Every item the user may read, each as one line the model can cite by id — and as the fields
// lib/retrieval scores against, so only the few dozen that answer the question are actually sent.
async function gatherContext(userId: string, email: string, includePrivate: boolean, d: Fmt, intent?: JarvisQueryIntent) {
  const ids = new Set<string>();
  const groupOf = new Map<string, string>();   // id → group name, for the shared chip on cited items

  /**
   * Jarvis is the ONE place the safe adds instead of swapping, and this is the fragment that does
   * it: `{}` with the safe open — everything, private and not — and an exclusion with it shut.
   * A list that answers "your notes" with only the secret ones is a list; an assistant that
   * answers "what are my tasks?" with only the secret ones is broken.
   *
   * The other half of the bargain is that shut means SHUT. Every personal query below carries
   * this, so with the safe locked a private record cannot be cited, summarised, counted or even
   * acknowledged — it is not in the context at all, and Jarvis can only speak from the context.
   * It was on links alone, which is why locked Jarvis would happily read out a private note.
   *
   * Project branches never carry it. A group record cannot be private (lib/privacy) and hiding
   * shared work because you opened your own safe would be the exact opposite of the rule.
   */
  const personal = assistantFilter(includePrivate) ?? {};

  const linkQuery: any = { userId, ...personal };
  const projects = await Project.find(await myProjectFilter(userId, email)).lean();
  const projectIds = projects.map(p => p._id);
  const pname = new Map(projects.map(p => [String(p._id), p.name]));
  // Where an assignee branch may look: my own personal work, or a group I can actually open.
  const reachable = [{ projectId: null }, { projectId: { $in: projectIds } }];

  const expenseOnly = intent?.narrow && intent.types.size === 1 && intent.types.has('expense');
  const taskOnly = intent?.narrow && intent.types.size === 1 && intent.types.has('task');
  const smsOnly = intent?.narrow && intent.types.size === 1 && intent.types.has('sms');
  const slim = expenseOnly || taskOnly || smsOnly;

  const expenseQuery: Record<string, unknown> = { userId, ...personal };
  if (expenseOnly && intent?.dateWindow) {
    expenseQuery.date = {
      $gte: new Date(intent.dateWindow.start),
      $lt: new Date(intent.dateWindow.end),
    };
  }

  const [links, tasks, moms, contacts, notes, savedSms, expenses] = await Promise.all([
    Link.find(linkQuery).populate('category', 'name').sort({ createdAt: -1 }).limit(slim ? 12 : 600).lean(),
    /* The assignee branches are group work — someone else handed it to me — so they stay open.
       Open in BOTH safe states, which is what that meant, but not open to every group: they used
       to carry no project scope, so a task in a group I am not on became prompt context and Jarvis
       could quote work I have no way to open. Scoped to what I can actually reach, exactly as
       lib/digest, getMyOpenTasks and search now are. */
    Task.find({ $or: [
      { userId, ...personal },
      { assigneeId: userId, $or: reachable },
      { assigneeIds: userId, $or: reachable },
      { projectId: { $in: projectIds } },
    ] })
      .populate('assigneeId', 'email').sort({ completed: 1, dueAt: 1 }).limit(slim ? 40 : 400).lean(),
    // my project meetings + my personal ones, which have no project to match on
    Mom.find({ $or: [{ projectId: { $in: projectIds } }, { userId, ...personal }] }).sort({ createdAt: -1 }).limit(slim ? 8 : 60).lean(),
    Contact.find({ userId, ...personal }).limit(slim ? 30 : 500).lean(),
    // Mine plus my projects' — a shared note or contract is context I am expected to know
    Note.find({ $or: [{ userId, ...personal }, { projectId: { $in: projectIds } }] }).sort({ updatedAt: -1 }).limit(slim ? 15 : 300).lean(),
    // Cards and Digi Locker files stay off the prompt. Saved SMS is personal vault content.
    SavedSms.find({ userId, ...personal }).sort({ receivedAt: -1 }).limit(smsOnly ? 80 : slim ? 20 : 200).lean(),
    Expense.find(expenseQuery).sort({ date: -1 }).limit(expenseOnly && intent?.dateWindow ? 60 : 200).lean(),
  ]);

  const items: Candidate[] = [];
  const track = (id: any, projectId?: unknown) => {
    ids.add(String(id));
    const g = projectId ? pname.get(String(projectId)) : undefined;
    if (g) groupOf.set(String(id), g);
    return String(id);
  };
  const ms = (v: unknown) => (v ? new Date(v as string).getTime() : undefined);

  for (const l of links as any[]) {
    const kind = l.url ? 'LINK' : 'NOTE';
    const id = track(l._id);
    items.push({
      id, type: 'link', title: l.title || l.url || '', at: ms(l.createdAt),
      body: `${l.url || ''} ${l.category?.name || ''} ${(l.tags || []).join(' ')}`,
      line: `${kind} id=${id} | ${l.title || l.url} | ${l.url || ''} | cat=${l.category?.name || '-'} | tags=${(l.tags || []).join(',')}${l.isFavorite ? ' | fav' : ''}${l.isDead ? ' | DEAD' : ''} | saved=${d(l.createdAt)}`,
      shortLine: `${kind} id=${id} | ${l.title || l.url} | ${l.url || ''}`,
    });
  }
  for (const t of tasks as any[]) {
    const id = track(t._id, t.projectId);
    const desc = (t.description || '').slice(0, 800).replace(/\s+/g, ' ');
    items.push({
      id, type: 'task', title: t.title || '', at: ms(t.dueAt) || ms(t.updatedAt) || ms(t.createdAt),
      overdue: !t.completed && !!t.dueAt && new Date(t.dueAt).getTime() < Date.now(),
      body: `${desc} ${pname.get(String(t.projectId)) || 'personal'} ${t.assigneeId?.email || t.assigneeEmail || ''}`,
      line: `TASK id=${id} | ${t.title} | due=${d(t.dueAt) || 'none'} | ${t.completed ? 'done' : 'open'} | project=${pname.get(String(t.projectId)) || 'personal'} | assignee=${t.assigneeId?.email || t.assigneeEmail || '-'} | desc=${desc}`,
      shortLine: `TASK id=${id} | ${t.title} | due=${d(t.dueAt) || 'none'} | ${t.completed ? 'done' : 'open'}`,
    });
  }
  for (const p of projects as any[]) {
    const id = track(p._id);
    items.push({
      id, type: 'project', title: p.name || '', at: ms(p.updatedAt) || ms(p.createdAt),
      body: `${(p.memberEmails || []).join(' ')} ${(p.notes || '').slice(0, 600)}`,
      line: `PROJECT id=${id} | ${p.name} | members=${(p.memberEmails || []).join(',')} | notes=${(p.notes || '').slice(0, 600).replace(/\s+/g, ' ')}`,
    });
  }
  for (const m of moms as any[]) {
    const id = track(m._id, m.projectId);
    const actions = (m.candidates || []).map((c: any) => c.title).join('; ');
    items.push({
      id, type: 'mom', title: m.title || '', at: ms(m.createdAt),
      body: `${(m.summary || '').slice(0, 600)} ${actions} ${pname.get(String(m.projectId)) || ''}`,
      line: `MOM id=${id} | ${m.title} | project=${pname.get(String(m.projectId)) || '-'} | date=${d(m.createdAt)} | summary=${(m.summary || '').slice(0, 600).replace(/\s+/g, ' ')} | actions=${actions} | projectId=${m.projectId}`,
    });
  }
  for (const n of notes as any[]) {
    // Files attached to a note are part of the note — same treatment as a DOC line
    const att = (n.attachments || []).map((a: any) =>
      `${a.name}${a.text ? `: ${String(a.text).slice(0, 2000)}` : ' (not readable — image or scan)'}`).join(' || ');
    const id = track(n._id, n.projectId);
    const body = (n.body || '').slice(0, 800).replace(/\s+/g, ' ');
    items.push({
      id, type: 'note', title: n.title || '', at: ms(n.updatedAt) || ms(n.createdAt),
      body: `${body} ${att} ${pname.get(String(n.projectId)) || 'personal'}`,
      line: `NOTE id=${id} | ${n.title || '(untitled)'} | ${body} | project=${pname.get(String(n.projectId)) || 'personal'} | updated=${d(n.updatedAt)}${att ? ` | attached=${att}` : ''}`,
    });
  }
  for (const c of contacts as any[]) {
    const id = track(c._id);
    items.push({
      id, type: 'contact', title: c.name || '', at: ms(c.updatedAt) || ms(c.createdAt),
      body: `${c.company || ''} ${c.phone || ''} ${c.email || ''} ${c.note || ''}`,
      line: `CONTACT id=${id} | ${c.name} | ${c.company || ''} | ${c.phone || ''} | ${c.email || ''} | ${c.note || ''}`,
    });
  }
  for (const s of savedSms as any[]) {
    const id = track(s._id);
    const from = s.senderName || s.address || 'SMS';
    const body = (s.body || '').slice(0, 800).replace(/\s+/g, ' ');
    items.push({
      id, type: 'sms', title: from, at: ms(s.receivedAt) || ms(s.createdAt),
      body: `${s.address || ''} ${body}`,
      line: `SMS id=${id} | from=${from} | ${s.address || '-'} | received=${d(s.receivedAt)} | ${body}`,
      shortLine: `SMS id=${id} | from=${from} | received=${d(s.receivedAt)}`,
    });
  }
  for (const exp of expenses as any[]) {
    const id = track(exp._id);
    items.push({
      id, type: 'expense', title: `${exp.title} (${exp.currency || 'INR'} ${exp.amount})`, at: ms(exp.date),
      body: `${exp.title} ${exp.amount} ${exp.category || ''} ${exp.classification || ''} ${exp.merchant || ''} ${exp.notes || ''}`,
      line: `EXPENSE id=${id} | ${exp.title} | amount=${exp.currency || 'INR'} ${exp.amount} | cat=${exp.category || 'other'} | class=${exp.classification || 'expense'} | merchant=${exp.merchant || '-'} | date=${d(exp.date)} | notes=${exp.notes || ''}`,
      shortLine: `EXPENSE id=${id} | ${exp.title} | amount=${exp.currency || 'INR'} ${exp.amount} | date=${d(exp.date)}`,
    });
  }
  return { items, ids, projects, groupOf };
}

/**
 * The ONE place a Jarvis action is executed, whether the model just asked for it or the user has
 * since confirmed it. Two entry points, one executor: a permission check that exists on one path
 * and not the other is how a view-only client ends up with write access.
 *
 * `confirmOn` turns the shared-write gate on. When it holds an action, nothing is written and the
 * action comes back in `pending` for the client to ask about — then straight back here with the
 * gate off, revalidated from scratch, because the client is never the authority on any of this.
 */
async function applyActions(actions: any[], env: {
  userId: string; email: string; tz: string; d: Fmt;
  projects: any[]; question: string; confirmOn: boolean; unlocked: boolean;
  hidden: ReadonlySet<HideableFeature>;
}) {
    actions = prepareJarvisActions(actions).actions as typeof actions;
    const { userId, email, tz, d, projects, question, confirmOn, unlocked, hidden } = env;
    const projectIds = projects.map(p => p._id);
    /* The same safe rule the context was built under, carried onto the writes. With it shut a
       private record is not in DATA, so the model has no id to send — but every update_ branch
       below fetches by an id off the wire and then reports the title back, and "cannot even
       acknowledge" has to survive an id arriving from anywhere else. Safe to AND over the whole
       lookup rather than a branch of it: a group record can never be private, so this narrows
       nothing shared. */
    const personal = assistantFilter(unlocked) ?? {};
    const pending: JarvisPending[] = [];
    // Personal writes stay silent; a write landing in a group asks first, exactly like the sheet
    // the Links and Notes composers already show before the first share into a group.
    const hold = (action: unknown, projectId: unknown) => {
      if (!confirmOn || !projectId) return false;
      const project = projects.find(p => String(p._id) === String(projectId));
      pending.push({
        action,
        group: project?.name || 'that group',
        // The caller is added to the count because these rows are read with .lean() and an
        // unpopulated ownerId has no email for memberCount to see — without this, a group with
        // one other person in it says "only you are in it right now", which is the opposite of
        // what the sheet exists to tell you. memberCount dedupes, so being listed twice is free.
        people: memberCount({ ...project, memberEmails: [...(project?.memberEmails || []), email] }),
      });
      return true;
    };
    const created: JarvisItem[] = [];
    let nav = '';                     // a page the user asked to be taken to; the client pushes it
    // Handed to the widget so the phone can schedule this task's reminders straight away.
    // createdAt and reminder travel with it: lib/reminderRule measures the 85% point from the
    // original creation instant, and Jarvis never asks for a choice — createTask has already
    // stamped it with the user's profile default.
    // ponytail: a task written BEFORE this setting existed still has no stamp, so if Jarvis edits
    // one the widget schedules it on the 85% default rather than that person's chosen default —
    // one notification, on legacy rows only, repaired by reconcile() the next time /tasks opens.
    // Thread reminderDefault through applyActions' env if that ever actually bites.
    const createdTasks: { _id: string; title: string; dueAt?: string | null; completed?: boolean; createdAt?: string | null; reminder?: string | null }[] = [];
    const str = (v: any) => String(v ?? '').trim();
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const CONTACT_FIELDS = { name: str, phone: str, email: (v: any) => str(v).toLowerCase(), company: str, note: str };
    const contactLine = (c: any) => [c.phone, c.email, c.company].filter(Boolean).join(' · ') || 'no details yet';
    // Only the fields the model actually sent get written; everything else is left alone.
    // An empty string counts as "not sent" — a model that echoes back "phone":"" must never
    // wipe a saved number. Clearing is always explicit instead (dueAt: "none").
    const patch = (a: any, map: Record<string, (v: any) => any>) => {
      const set: any = {};
      for (const [key, take] of Object.entries(map)) {
        if (a[key] === undefined || a[key] === null) continue;
        const v = take(a[key]);
        if (v !== '') set[key] = v;
      }
      return set;
    };
    /**
     * Everything in ctx is READABLE. Only some of it is writable.
     *
     * gatherContext builds ctx.projects from myProjectFilter, which now includes groups you can
     * only view — deliberately, so Jarvis can answer questions about them. That makes "it is in
     * my context" stop meaning "I may change it", and the three write branches below have to ask
     * separately. Without this a view-only client could say "rename that project" or "mark that
     * task done" and Jarvis would do it.
     */
    const writable = new Set(
      projects.filter(p => canWrite(p as unknown as OwnableProject, email, userId)).map(p => String(p._id))
    );
    const mayWrite = (projectId: unknown) => !projectId || writable.has(String(projectId));

    for (const a of (actions || []).slice(0, 5)) {
      try {
        if (a?.type === 'update_task' && a.id) {
          const set = patch(a, { title: str, description: str });
          if (a.dueAt !== undefined) {
            // The model writes a bare wall clock ("2026-08-26T17:00") in the user's zone.
            // Parsed here it would take the server's zone instead — 17:00 becoming 22:30 in India.
            const due = a.dueAt === null || /^(none|null|clear)$/i.test(str(a.dueAt)) ? null : zonedToUtc(a.dueAt, tz);
            set.dueAt = due ? due.toISOString() : null;
          }
          // Append instead of replace, so a long description is never lost to a rewrite
          const add = str(a.appendDescription);
          /* Ownership, asked as a query rather than assumed from the prompt. This used to lean on
             ctx.ids — "the id was in the context we built, so it must be mine" — which was true
             only while the context held the whole vault. It is a scope check either way, but a
             real one belongs here, next to the write, not in a set assembled a hundred lines up. */
          const task = await Task.findOne({ _id: a.id, ...personal, $or: [{ userId }, { assigneeId: userId }, { assigneeIds: userId }, { projectId: { $in: projectIds } }] });
          if (!task) continue;
          if (!mayWrite(task.projectId)) continue;   // visible in a view-only group is not editable
          if (hold(a, task.projectId)) continue;
          if (add) set.description = [str(set.description ?? task.description), add].filter(Boolean).join('\n');
          const want = a.completed === undefined || a.completed === null ? undefined : a.completed === true || a.completed === 'true';
          const flip = want !== undefined && want !== !!task.completed;
          if (!Object.keys(set).length && !flip) continue;
          /* The write itself goes through the SAME two actions the checkbox and the edit sheet on
             /tasks call. mayWrite above only asks "am I a writer in this group", which let a plain
             member complete, reopen, retitle or rewrite a teammate's task through Jarvis while the
             checkbox correctly refused her — and Object.assign here skipped the rule that a reopen
             drops the sign-off, so "signed off" stopped being a subset of "completed" and the
             admin funnel counted approvals for work that was open again.
             Both actions re-check the session themselves, exactly like createLink below. */
          let saved: any = null;
          if (Object.keys(set).length) {
            const res = await updateTask(String(task._id), set);
            if (!res.success) continue;
            saved = res.task;
          }
          if (flip) {
            const res = await toggleTask(String(task._id));
            if (!res.success) continue;
            saved = res.task;
          }
          if (!saved) continue;
          const dueAt = saved.dueAt ? new Date(saved.dueAt) : null;
          created.push({ id: String(saved._id), type: 'task', title: saved.title, detail: `Updated${dueAt ? ` · due ${d(dueAt)}` : ''}`, urgent: !saved.completed && !!dueAt && dueAt.getTime() - Date.now() < 48 * 3600e3 });
          createdTasks.push({ _id: String(saved._id), title: saved.title, dueAt: dueAt ? dueAt.toISOString() : null, completed: saved.completed, createdAt: saved.createdAt ?? null, reminder: saved.reminder ?? null });
        } else if (a?.type === 'delete_task' && a.id) {
          const task = await Task.findOne({ _id: a.id, ...personal, $or: [{ userId }, { assigneeId: userId }, { assigneeIds: userId }, { projectId: { $in: projectIds } }] });
          if (!task) continue;
          if (!mayWrite(task.projectId)) continue;
          if (hold(a, task.projectId)) continue;
          const title = task.title;
          const res = await deleteTask(String(task._id));
          if (!res.success) continue;
          created.push({ id: String(task._id), type: 'task', title, detail: 'Deleted' });
        } else if (a?.type === 'update_note' && a.id) {
          const note = await Note.findOne({ _id: a.id, userId, ...personal });
          if (!note) continue;
          const set = patch(a, { title: str, text: str });
          if (set.text !== undefined) { note.body = prepareNoteBodyFromJarvis(set.text); delete set.text; }
          const add = str(a.appendText);
          if (add) {
            const chunk = prepareNoteBodyFromJarvis(add);
            note.body = note.body ? `${note.body}${chunk}` : chunk;
          }
          if (set.title !== undefined) note.title = set.title;
          if (!note.isModified()) continue;
          if (hold(a, note.projectId)) continue;
          await note.save();
          created.push({ id: String(note._id), type: 'note', title: note.title || note.body.slice(0, 60), detail: 'Updated in Notes' });
        } else if (a?.type === 'delete_note' && a.id) {
          const note = await Note.findOne({
            _id: a.id, ...personal,
            $or: [{ userId }, { projectId: { $in: projectIds } }],
          });
          if (!note) continue;
          if (note.projectId && !mayWrite(note.projectId)) continue;
          if (hold(a, note.projectId)) continue;
          const title = note.title || String(note.body || '').slice(0, 60) || 'Note';
          const res = await deleteNote(String(note._id));
          if (!res.success) continue;
          created.push({ id: String(note._id), type: 'note', title, detail: 'Deleted' });
        } else if (a?.type === 'update_contact' && a.id) {
          const contact = await Contact.findOne({ _id: a.id, userId, ...personal });
          if (!contact) continue;
          Object.assign(contact, patch(a, CONTACT_FIELDS));
          const add = str(a.appendNote);
          if (add) contact.note = [str(contact.note), add].filter(Boolean).join('\n');
          if (!contact.isModified()) continue;
          await contact.save();
          created.push({ id: String(contact._id), type: 'contact', title: contact.name, detail: `Updated · ${contactLine(contact)}` });
        } else if (a?.type === 'create_contact' && a.name) {
          const set = patch(a, CONTACT_FIELDS);
          // "save Abhishek's number" when Abhishek is already saved should fill him in, not clone him
          const byEmail = str(a.email).toLowerCase();
          const existing = await Contact.findOne({
            userId,
            $or: [{ name: new RegExp(`^${esc(str(a.name))}$`, 'i') }, ...(byEmail ? [{ email: byEmail }] : [])],
          });
          const contact = existing || new Contact({ userId });
          Object.assign(contact, set);
          await contact.save();
          created.push({ id: String(contact._id), type: 'contact', title: contact.name, detail: `${existing ? 'Updated' : 'Saved to Contacts'} · ${contactLine(contact)}` });
        } else if (a?.type === 'create_project' && a.name) {
          if (hidden.has('projects')) continue;
          const name = str(a.name);
          const dup = projects.find((p: any) => p.name?.toLowerCase() === name.toLowerCase());
          if (dup) {
            created.push({ id: String(dup._id), type: 'project', title: dup.name, detail: 'Already exists' });
          } else {
            const project = await Project.create({ name, ownerId: userId, memberEmails: [] });
            // So a create_task later in the same reply can file itself under the new project
            projects.push(project.toObject() as any);
            writable.add(String(project._id));
            created.push({ id: String(project._id), type: 'project', title: project.name, detail: 'Project created' });
          }
        } else if (a?.type === 'update_project' && a.id) {
          const project = await Project.findOne({ _id: a.id });
          if (!project) continue;
          if (!writable.has(String(project._id))) continue;   // view-only: readable, never editable
          const isOwner = isProjectOwner(project as unknown as OwnableProject, email, userId);
          const changes: string[] = [];

          if (a.notes !== undefined) { project.notes = str(a.notes); changes.push('notes'); }   // any member
          const addNotes = str(a.appendNotes);
          if (addNotes) { project.notes = [str(project.notes), addNotes].filter(Boolean).join('\n'); changes.push('notes'); }

          // Renaming and membership are an owner's alone, same as the Projects page
          if (str(a.name) && isOwner && str(a.name) !== project.name) { project.name = str(a.name); changes.push('renamed'); }
          const add = str(a.addMember).toLowerCase();
          if (add && isOwner && /^\S+@\S+\.\S+$/.test(add) && !project.memberEmails.includes(add)) {
            project.memberEmails.push(add); changes.push(`added ${add}`);
          }
          // Removal here has to mean exactly what it means on the Projects page. Filtering only
          // memberEmails left a co-owner holding rename and delete powers no screen still shows,
          // and a viewer still reading the group — so every role goes, the creator is refused, and
          // their claim on the group's tasks leaves with them (see removeMember in project.ts).
          const drop = str(a.removeMember).toLowerCase();
          const onProject = drop
            && (project.memberEmails.includes(drop)
              || (project.ownerEmails || []).includes(drop)
              || (project.viewerEmails || []).includes(drop));
          const removed = onProject && isOwner && drop !== email
            && !isProjectCreator(project as unknown as OwnableProject, drop);
          if (removed) {
            project.memberEmails = project.memberEmails.filter(e => e !== drop);
            project.ownerEmails = (project.ownerEmails || []).filter((e: string) => e !== drop);
            project.viewerEmails = (project.viewerEmails || []).filter((e: string) => e !== drop);
            changes.push(`removed ${drop}`);
          }

          if (!changes.length) continue;
          if (hold(a, project._id)) continue;
          await project.save();
          // Same rule as removeMember in actions/project.ts, and for the same reason: an assignee
          // still reads the task. Only after the save, so a removal that never landed cannot
          // strip anybody's work.
          if (removed) await dropAssignee(project._id, drop, userId);
          created.push({ id: String(project._id), type: 'project', title: project.name, detail: `Updated · ${[...new Set(changes)].join(', ')}` });
        } else if (a?.type === 'create_task' && a.title) {
          const named = a.projectName ? projects.find((p: any) => p.name?.toLowerCase() === String(a.projectName).toLowerCase()) : null;
          // Refuse rather than quietly filing it somewhere else: silently turning "add this to
          // the client's project" into a personal task is a worse answer than not doing it.
          if (named && !writable.has(String(named._id))) continue;
          if (named && hold(a, named._id)) continue;
          const due = zonedToUtc(a.dueAt, tz);
          /* The same action the composer on /tasks calls. The Task.create that used to live here
             took the model's assigneeEmail on trust — any address at all, member or not — which is
             the create half of the hole allowedAssignees closes on the update half. */
          const res = await createTask(String(a.title), {
            description: a.description ? String(a.description) : undefined,
            dueAt: due ? due.toISOString() : undefined,
            projectId: named ? String(named._id) : undefined,
            assigneeEmail: a.assigneeEmail ? String(a.assigneeEmail) : undefined,
          });
          if (!res.success || !res.task) continue;
          const task = res.task;
          const dueAt = task.dueAt ? new Date(task.dueAt) : null;
          created.push({ id: String(task._id), type: 'task', title: task.title, detail: dueAt ? `Created · due ${d(dueAt)}` : 'Created', urgent: !!dueAt && dueAt.getTime() - Date.now() < 48 * 3600e3 });
          createdTasks.push({ _id: String(task._id), title: task.title, dueAt: dueAt ? dueAt.toISOString() : null, createdAt: task.createdAt ?? null, reminder: task.reminder ?? null });
        } else if (a?.type === 'create_note' && (a.text || a.title)) {
          // Personal by construction — Jarvis has no way to file a note into a group — but it still
          // goes through the rule rather than around it, so a model that one day starts emitting
          // isPrivate cannot store a padlock the rest of the app would not have allowed.
          const note = await Note.create({
            userId,
            title: a.title ? String(a.title) : undefined,
            body: prepareNoteBodyFromJarvis(String(a.text || '')),
            isPrivate: privacyOnWrite(a.isPrivate),
          });
          created.push({ id: String(note._id), type: 'note', title: note.title || String(a.text).slice(0, 60), detail: 'Saved to Notes' });
        } else if (a?.type === 'save_link') {
          // extractUrl, not the raw string: a dictated URL arrives inside a sentence, and a model
          // that answers "sure, saving https://x.com for you" must not create a link titled that.
          const url = extractUrl(str(a.url)) || extractUrl(question);
          if (!url) continue;
          // File it where the same link saved by hand would land — a Jarvis link that ignores the
          // user's own domain rules is a link they then have to go and move.
          // Same rule AddLinkForm applies in the browser: exact host, or a subdomain of one.
          // Matched in JS because "endsWith a stored value" is not a query mongo can index;
          // the fetch itself rides the existing { userId, isPrivate, name } index.
          const host = hostnameOf(url);
          const cats = host
            ? await Category.find({ userId, domains: { $exists: true, $ne: [] } }).select('_id name domains').lean()
            : [];
          const cat = cats.find(c => (c.domains || []).some((dm: string) => host === dm || host.endsWith('.' + dm)));
          // createLink re-checks the session itself and scrapes the title and thumbnail
          const res2 = await createLink(url, cat ? String(cat._id) : '');
          if (!res2?.success || !res2.link) continue;
          created.push({
            id: String(res2.link._id), type: 'link', title: res2.link.title || url, url,
            detail: `Saved to Links${cat ? ` · ${cat.name}` : ''}`,
          });
        } else if (a?.type === 'create_expense' && (a.title || a.amount)) {
          if (hidden.has('expenses')) continue;
          const res = await createExpense({
            title: String(a.title || 'Expense'),
            amount: Number(a.amount || 0),
            category: a.category,
            classification: a.classification,
            merchant: a.merchant ? String(a.merchant) : undefined,
            date: a.date ? String(a.date) : undefined,
            notes: a.notes ? String(a.notes) : undefined,
            isPrivate: privacyOnWrite(a.isPrivate),
          });
          if (res.success && res.expense) {
            created.push({
              id: String(res.expense._id),
              type: 'expense',
              title: `${res.expense.title} (₹${res.expense.amount})`,
              detail: `Logged Expense · ${res.expense.category || 'other'} (${res.expense.classification || 'expense'})`,
            });
            revalidatePath('/expenses');
          }
        } else if (a?.type === 'update_expense' && a.id) {
          const expense = await Expense.findOne({ _id: a.id, userId, ...personal });
          if (!expense) continue;
          const res = await updateExpenseAction(String(expense._id), {
            title: a.title ? String(a.title) : undefined,
            amount: a.amount ? Number(a.amount) : undefined,
            category: a.category,
            classification: a.classification,
            merchant: a.merchant ? String(a.merchant) : undefined,
            date: a.date ? String(a.date) : undefined,
            notes: a.notes ? String(a.notes) : undefined,
          });
          if (res.success && res.expense) {
            created.push({
              id: String(res.expense._id),
              type: 'expense',
              title: `${res.expense.title} (₹${res.expense.amount})`,
              detail: `Updated Expense`,
            });
            revalidatePath('/expenses');
          }
        } else if (a?.type === 'delete_expense' && a.id) {
          const expense = await Expense.findOne({ _id: a.id, userId, ...personal });
          if (!expense) continue;
          const title = `${expense.title} (₹${expense.amount})`;
          const res = await deleteExpense(String(expense._id));
          if (!res.success) continue;
          created.push({ id: String(expense._id), type: 'expense', title, detail: 'Deleted' });
          revalidatePath('/expenses');
        } else if (a?.type === 'update_link' && a.id) {
          const link = await Link.findOne({ _id: a.id, userId, ...personal });
          if (!link) continue;
          const res = await updateLink(String(link._id), {
            title: a.title != null ? String(a.title) : undefined,
            url: a.url != null ? String(a.url) : undefined,
            tagsInput: a.tags != null ? String(a.tags) : undefined,
            categoryId: a.categoryId != null ? String(a.categoryId) : undefined,
            isFavorite: typeof a.isFavorite === 'boolean' ? a.isFavorite : undefined,
            isPrivate: typeof a.isPrivate === 'boolean' ? a.isPrivate : undefined,
          });
          if (res.error) continue;
          created.push({ id: String(link._id), type: 'link', title: link.title || link.url, url: link.url, detail: 'Updated' });
          revalidatePath('/links');
        } else if (a?.type === 'delete_link' && a.id) {
          const link = await Link.findOne({ _id: a.id, userId, ...personal });
          if (!link) continue;
          const title = link.title || link.url || 'Link';
          const res = await deleteLink(String(link._id));
          if (res.error) continue;
          created.push({ id: String(link._id), type: 'link', title, url: link.url, detail: 'Deleted' });
          revalidatePath('/links');
        } else if (a?.type === 'delete_contact' && a.id) {
          const contact = await Contact.findOne({ _id: a.id, userId, ...personal });
          if (!contact) continue;
          const title = contact.name;
          const res = await deleteContact(String(contact._id));
          if (!res.success) continue;
          created.push({ id: String(contact._id), type: 'contact', title, detail: 'Deleted' });
          revalidatePath('/contacts');
        } else if (a?.type === 'delete_mom' && a.id) {
          const mom = await Mom.findById(a.id);
          if (!mom) continue;
          if (!await canDelete(mom, userId, email)) continue;
          if (mom.projectId && hold(a, mom.projectId)) continue;
          const title = mom.title || 'Meeting';
          const alsoDeleteWork = a.alsoDeleteWork === true || a.alsoDeleteWork === 'true';
          const res = await deleteMom(String(mom._id), { alsoDeleteWork });
          if (!res.success) continue;
          created.push({
            id: String(mom._id), type: 'mom', title,
            detail: alsoDeleteWork ? 'Deleted meeting and its tasks/notes' : 'Deleted meeting',
          });
          revalidatePath('/mom');
        } else if (a?.type === 'delete_project' && a.id) {
          const project = await Project.findOne({ _id: a.id, ownerId: userId });
          if (!project) continue;
          if (hold(a, project._id)) continue;
          const title = project.name;
          const res = await deleteProject(String(project._id));
          if (!res.success) continue;
          created.push({ id: String(project._id), type: 'project', title, detail: 'Project deleted' });
          revalidatePath('/projects');
        } else if (a?.type === 'navigate' && !nav) {
          // The model is told which pages exist; this is the gate that means it does not matter
          // if it invents one. Only an exact known route ever reaches the router.
          const href = str(a.href);
          const blocked = featureForHref(href);
          if (DESTINATIONS.has(href) && !(blocked && hidden.has(blocked))) nav = href;
        }
      } catch (e) { console.error('Jarvis action failed:', e); }
    }
    return { created, createdTasks, nav, pending };
}

export async function askJarvis(question: string, history: JarvisTurn[] = [], timeZone = '') {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    if (!question.trim()) return { success: false, error: 'Ask something' };

    await connectToDatabase();
    const tz = safeZone(timeZone);
    const userId = session.user.id;
    const email = (session.user.email || '').toLowerCase();
    const meEarly = await User.findById(userId).select('jarvisCount jarvisCountDate jarvisConfirmShared hiddenFeatures')
      .lean<{ jarvisCount?: number; jarvisCountDate?: string; jarvisConfirmShared?: boolean; hiddenFeatures?: string[] } | null>();
    const confirmOn = meEarly?.jarvisConfirmShared !== false;
    const hidden = new Set(normalizeHidden(meEarly?.hiddenFeatures));

    const jarvisChatMode = await jarvisPaidMode();
    const paidJarvis = jarvisChatMode === 'grok' || jarvisChatMode === 'claude';

    // Bail before reading the whole vault if no LLM key is configured
    if (!getEnvKey('GEMINI_API_KEY') && !getEnvKey('GROQ_API_KEY') && !paidJarvis) {
      return { success: false, error: 'GEMINI_API_KEY or GROQ_API_KEY not configured' };
    }

    const d = fmtIn(tz);           // what the USER reads back in the chat
    const stamp = stampIn(tz);     // what the MODEL reads, year included

    /* The daily allowance, spent BEFORE the call and refunded if the call itself fails — charging
       someone for an answer they never got is the kind of small dishonesty that loses trust.
       ponytail: read-then-write, so two questions fired at the same instant can both pass the
       check and spend one slot between them. The cost of that race is one extra question; making
       it atomic costs an update pipeline nobody can read at 3am. Revisit if it ever matters. */
    const today = dayKey(Date.now(), tz);
    const exempt = isAdmin(email);
    const spent = spendQuestion({ count: meEarly?.jarvisCount, date: meEarly?.jarvisCountDate }, today, JARVIS_DAILY_LIMIT, exempt);
    if (!spent.allowed) return { success: false, error: capMessage(JARVIS_DAILY_LIMIT), remaining: 0 };
    await User.updateOne({ _id: userId }, { jarvisCount: spent.count, jarvisCountDate: today });
    const refund = () => User.updateOne(
      { _id: userId, jarvisCountDate: today, jarvisCount: { $gt: 0 } }, { $inc: { jarvisCount: -1 } },
    ).catch(() => {});

    // Read once and used twice: the context Jarvis is built from and the writes it is allowed to
    // make have to be looking at the same safe, or it could edit what it cannot see.
    const unlocked = await hasSafe(userId);
    // Retrieval reads the CONVERSATION, not just the latest string. "and the one after that?" has
    // no searchable words of its own; the question before it does.
    const lastAsked = [...history].reverse().find(h => h.role === 'user')?.content || '';
    const queryText = expandJarvisQuery(`${lastAsked} ${question}`.trim());
    const nowMs = Date.now();
    const intent = parseJarvisQuery(queryText, nowMs, tz);

    // `stamp`, not `d`: every date in DATA carries its year, so the model can both reason about
    // relative dates and copy the right year into a dueAt it writes back.
    const ctx = await gatherContext(userId, email, unlocked, stamp, intent);

    // Retrieval, not a dump: score the vault against the question here and send only what answers
    // it. ctx.items already holds nothing but rows myProjectFilter let through, and retrieve()
    // can only return members of what it is given, so this narrows the prompt without ever
    // widening what is readable.
    const pinned = history.slice(-2).flatMap(h => h.ids || []).map(String);
    const picked = retrieve(ctx.items, queryText, {
      pinned,
      limit: intent.limit,
      maxChars: intent.maxChars,
      dateWindow: intent.dateWindow,
      narrowDateType: intent.narrow,
    });
    const dataText = picked.map((p, idx) => promptLineFor(p, idx)).join('\n');
    const wholeVault = ctx.items.reduce((n, i) => n + i.line.length + 1, 0);
    console.log(
      `Jarvis context: ${picked.length}/${ctx.items.length} items, ${dataText.length} chars`
      + ` (whole vault: ${wholeVault}, narrow=${intent.narrow}${intent.dateWindow ? ', dated' : ''})`,
    );

    // The manual costs a few hundred tokens and answers maybe one question in ten. A local regex
    // decides — loading it every turn is exactly the inflation the retrieval work just removed.
    const manual = isHowTo(question) || isHowTo(lastAsked)
      ? `\n${HOW_IT_WORKS}\n${NAV.map(n => `- ${n.title} (${n.href}): ${n.hint}`).join('\n')}\n`
      : '';

    // Everything down to DATA is byte-identical every turn, on purpose. Groq caches repeated
    // prompt prefixes and cached tokens do not count against the rate limit — but any variable
    // near the top (the clock used to be the very first line) invalidates everything behind it.
    // The current time now lives at the END, after DATA, where it costs only itself.
    const system = `You are Jarvis, the personal assistant inside the user's own vault app.
Answer ONLY from the DATA below — the items from everything the user has saved (links, notes, tasks, projects, meeting minutes "MOM", contacts, EXPENSE logs, and SMS messages they saved from their inbox) that best match this question. Never invent items.
DATA is a SEARCH RESULT, not the whole vault: it holds the most relevant items, not all of them. So never answer with a total ("you have 12 links"), never claim something does not exist because it is missing here, and if the user seems to want a full list say what you found and point them at the page for the rest.
You cannot see Digi Locker files or card numbers. If asked about a PDF, ID, or card, say those stay on Digi Locker and Cards and you cannot read them.
An SMS line is a message the user chose to save from their phone — not the whole inbox. Answer from the sender and the body.
Match meaning, not just words (e.g. "site that turns code into pretty images" should match a saved ray.so link; "anything about Morphle Labs" should match links, tasks, meetings, contacts, notes, or saved SMS mentioning it).
SPELLING, GRAMMAR AND SPEECH MISTAKES — users type quickly or dictate; fix errors mentally before answering. Interpret typos, missing words, wrong homophones, and voice-to-text slips (e.g. "wat r my taks due tomoro" → tasks due tomorrow; "expnse on amzon" → Amazon expenses). Never lecture about spelling. Only ask a brief clarifying question when two meanings stay equally likely after you correct.
When you create or update vault items from messy input, write clear English in titles and bodies, but keep proper names, numbers, emails, and URLs exactly as intended.
LANGUAGE — you understand English and Hindi, and you always answer in English.
Hindi reaches you in Devanagari or as Hinglish (Latin script, mixed with English); understand all of it, including transcription slips, then reply in plain English. Never answer in Hindi, Devanagari or Hinglish, even when that is what the user wrote.
Text the user dictates to be saved is translated to English too, so the vault stays in one language: "kal shaam tak vendor ko call karna hai" becomes the task "Call the vendor by tomorrow evening". Titles of items already saved are quoted exactly as they are stored, never re-translated.
No other language exists here — not Urdu, not Punjabi, not Marathi, nothing. Spoken Hindi is often mis-transcribed as Urdu, so treat Perso-Arabic script as mis-transcribed Hindi. If asked what languages you handle: you understand English and Hindi and reply in English.
Be concise and direct, like a sharp assistant: lead with the answer, then what's urgent (overdue/due-soon tasks first), then useful details. If nothing matches, say so plainly and suggest what to save.
"answer" IS THE ANSWER — it is read aloud, and the user may never look at the screen. It must stand on its own with the actual facts in it: the titles, who is assigned, when things are due, what the meeting decided. "items" is only a set of tappable shortcuts to things you already said; it is never where the substance lives.
So never write a pointer sentence and stop. NOT "Here are the items related to the block tray elevator:" — instead say it: "Three things on the block tray elevator. The Aug 23 meeting decided to add it to the Mogli robot home, with actions for Abhishek, Bistu and Sikha. Abhishek has 'Walk on block tray elevator' due 26 Aug at 5pm. Two more from that meeting — 'Work on cartridge' and 'Do mapping', same deadline, both still unassigned."
Cover every item you cite, grouped sensibly rather than listed one by one, and keep it natural to listen to.
When an item is shared with a group (its project= is not "personal"), say so by naming the group — the user needs to know who else can see it.
WHAT YOU CAN DO
1. Answer questions from DATA.
2. Create or change things, ONLY by emitting an "actions" entry — you have no other way to touch anything:
   - {"type":"create_task","title":"...","description":"<optional>","dueAt":"YYYY-MM-DDTHH:mm" (local time, optional),"projectName":"<exact project name from DATA, optional>","assigneeEmail":"<optional>"}
   - {"type":"create_note","title":"<short title, optional>","text":"the note body — plain text or note HTML (see NOTE FORMATTING)"}
   - {"type":"create_expense","title":"...","amount":450,"category":"food|health|gym|travel|shopping|bills|entertainment|other","classification":"expense|investment|waste","merchant":"<Amazon|Flipkart|Swiggy|etc, optional>","date":"YYYY-MM-DD (optional)"}
   - {"type":"update_expense","id":"<EXPENSE id from DATA>","title":"<optional>","amount":<optional number>,"category":"food|health|gym|travel|shopping|bills|entertainment|other","classification":"expense|investment|waste","merchant":"<optional>"}
   - {"type":"delete_expense","id":"<EXPENSE id from DATA>"}
   - {"type":"update_task","id":"<TASK id from DATA>","title":"<optional>","description":"<optional, REPLACES the whole description>","appendDescription":"<optional, adds this as a new line at the end>","dueAt":"YYYY-MM-DDTHH:mm | none (clears it)","completed":true|false}
   - {"type":"delete_task","id":"<TASK id from DATA>"}
   - {"type":"update_note","id":"<NOTE id from DATA>","title":"<optional>","text":"<optional, REPLACES the whole body>","appendText":"<optional, adds this as a new line at the end>"}
   - {"type":"delete_note","id":"<NOTE id from DATA>"}
   - {"type":"delete_link","id":"<LINK id from DATA>"}
   - {"type":"delete_contact","id":"<CONTACT id from DATA>"}
   - {"type":"delete_mom","id":"<MOM id from DATA>","alsoDeleteWork":true|false (default false — only set true if the user explicitly wants tasks and notes from that meeting removed too)}
   - {"type":"delete_project","id":"<PROJECT id from DATA>"} — only if you created that project; erases the whole group
   - {"type":"create_contact","name":"...","phone":"<optional>","email":"<optional>","company":"<optional>","note":"<optional, anything worth remembering about them>"}
   - {"type":"update_contact","id":"<CONTACT id from DATA>","name":"<optional>","phone":"<optional>","email":"<optional>","company":"<optional>","note":"<optional, REPLACES the whole note>","appendNote":"<optional, adds this as a new line at the end>"}
   - {"type":"create_project","name":"..."}
   - {"type":"update_project","id":"<PROJECT id from DATA>","name":"<optional, renames it>","notes":"<optional, REPLACES the whole notes>","appendNotes":"<optional, adds this as a new line at the end>","addMember":"<optional email>","removeMember":"<optional email>"}
   A project groups tasks, meetings and people. Only its owner can rename it or change who is on it; any member can edit its notes. If the user asks for something you are not allowed to do, say so rather than pretending it worked.
   A contact is a person the user knows. Write phone numbers as plain digits, no spaces or words ("nine eight seven six" dictated becomes "9876"). Saving someone who is already in DATA fills in the missing fields on that contact instead of making a second one — so prefer update_contact with their id, and only use create_contact for someone genuinely new.
   When the user mentions spending, buying, shopping, paying bills, eating out, ordering on Amazon/Flipkart/Swiggy or logging expenses, create an expense log using create_expense. Categorize into food, health, gym, travel, shopping, bills, entertainment, or other. Classify as investment (e.g. health, gym, education, asset), waste (e.g. impulse purchase, junk food), or expense (standard regular cost).
   You can create, update, and delete tasks, notes, expenses, links, and contacts when the user asks — use the matching create_/update_/delete_ action with the id from DATA. Deleting a meeting uses delete_mom; deleting a whole project uses delete_project (creator only). You cannot open, quote, or delete Digi Locker files or cards.
   WRITES — personal create/update/delete run as soon as you emit the action. In "answer" you may say it is saved once the app applies it (short done line). Writes into a shared project may still ask on screen first — still emit the action. For questions and summaries with no write, put the full answer in "answer" and leave "actions" empty.
   If a task or note request is still gibberish after you clean it, emit no create/update for that item; put a short ask in "answer" ("I didn't catch that — what should the task be?").
   Emit an action whenever the user asks to add/remind/save/log something, or to change/rename/reschedule/append/tick off/delete/remove something that already exists.
   Only send the fields that change — omitted fields are left alone. To add a point or line to an existing task or note, use appendDescription / appendText; only use description / text when the user wants the whole thing rewritten.
   NOTE FORMATTING — notes render rich HTML in the app. When the user asks for a checklist, shopping list, or tick list, put a divider, the checklist, then another divider (the app also builds this from plain bullet lines). Use this HTML shape:
   - Divider: <hr class="note-divider" contenteditable="false" />
   - Checklist: <ul class="note-checklist"><li><input type="checkbox" contenteditable="false" /> Item one</li><li><input type="checkbox" contenteditable="false" checked /> Done item</li></ul>
   - Table: <table class="note-table"><thead><tr><th>Col A</th><th>Col B</th></tr></thead><tbody><tr><td>…</td><td>…</td></tr></tbody></table>
   Plain text still works: a paragraph, then lines like "- Milk" / "- [ ] Eggs" / "- [x] Bread" on their own, separated by blank lines, become a checklist with dividers. Markdown pipe tables (header row, --- separator, body rows) become a table.
   Resolve relative times ("tomorrow 5pm", "in 2 hours", "move it to Friday") against NOW, given at the very end of this message.
   Match the item the user means by its meaning, not exact wording ("my website redesign task" → the TASK whose title is about redesigning the website), and copy its id from DATA.
3. Save a link the user gives you: {"type":"save_link","url":"https://…"}
   Update an existing link: {"type":"update_link","id":"<LINK id from DATA>","title":"…","url":"…","tags":"comma, separated","isFavorite":true|false,"isPrivate":true|false} — for "save this link", "bookmark that", or a URL pasted or dictated with no other instruction. Write the URL properly even when it was dictated ("ray dot so" → "https://ray.so"). Never invent a URL you were not given, and never use this to save a note — that is create_note.
4. Open a page for them: {"type":"navigate","href":"/tasks"} — for "show my tasks", "open the meetings page", "take me to my links". Only these destinations exist:
${[...NAV.filter(n => { const f = featureForHref(n.href); return !(f && hidden.has(f)); }).map(n => `   ${n.href} — ${n.title}: ${n.desc}`), ...EXTRA_PAGES.map(p => `   ${p.href} — ${p.title}: ${p.what}`)].join('\n')}
${hidden.size ? `The user turned off ${[...hidden].map(f => FEATURE_META[f].title).join(', ')}. Do not navigate there, and do not create an expense or a project for a screen that is off.` : ''}
   Emit at most ONE navigate, and only when the user actually asked to go somewhere — answering a question is not a reason to move them off the page they are on. Say where you are taking them in the answer.
5. Explain the app itself when asked how something works. Only answer this from HOW THE APP WORKS below; if that section is not present, say you are not certain rather than inventing a feature.${manual}

HARD RULES — breaking these is a serious failure:
- This is the user's own private vault. Do not refuse, judge, or lecture about what they want saved. For tasks and notes they dictate: store the meaning in clear grammatical English titles and bodies — fix spelling and speech slips, keep proper names, numbers, emails, and URLs as intended. Do not copy raw transcript noise into a title. If you still cannot tell what task or note they want, ask briefly and emit no write action for it.
- When you emit a write in "actions", the app saves personal items immediately. You may say it is done in "answer" after restating what was saved. Group writes may still wait for the on-screen confirm.
- Every id in "items" MUST be copied character-for-character from DATA. Never invent an id, a title, or an item that is not in DATA.
- If DATA has no match, say so plainly. Do not fabricate a result to be helpful.

Reply ONLY with JSON: {"answer": "plain text that fully answers the question on its own, short paragraphs, may use bullet lines starting with -", "items": [{"id": "<id from DATA>", "type": "link|note|task|project|mom|contact|expense|sms", "title": "...", "url": "<for links: the saved url, else null>", "detail": "one line: why it matters / key facts (due date, status, summary)", "urgent": true|false}], "actions": []}
Put at most 12 items, most relevant first; mark urgent=true only for open tasks overdue or due within 48h.

DATA (${picked.length} of ${ctx.items.length} saved items, the closest matches to this question):
${dataText || '(nothing matched — the vault may be empty, or the words used may not appear in it)'}

NOW: ${stamp(new Date())} (${tz}), which is ${new Date().toLocaleDateString('en-CA', { timeZone: tz })} in YYYY-MM-DD form. Dates in DATA use this same timezone and carry their year.
Any dueAt you write MUST use the year from NOW unless the user names a different one — never assume a year.`;

    const res = await chatJSON([
      { role: 'system', content: system },
      // Eight turns, not four: a real conversation is "what's urgent" → "and after that?" →
      // "add that to my tasks", and four turns lost the thread halfway through. Each turn still
      // rides trimmed — the substance is in DATA, and re-sending verbose replies in full is
      // most of a wasted budget.
      ...history.slice(-8).map(h => ({ role: h.role, content: h.content.slice(0, 700) })),
      { role: 'user', content: question },
    ], { paid: jarvisChatMode === 'free' ? undefined : jarvisChatMode });
    if (!res.ok) {
      await refund();   // they asked, nothing answered — it should not count against their five
      // A 429 after the whole fallback chain means the shared free quota is gone for today. Say
      // that, because "Assistant unavailable" reads as "this app is broken" and it is not.
      return { success: false, error: res.code === 'rate_limited' ? SHARED_OUT_MESSAGE : res.error, remaining: spent.remaining };
    }
    const parsed = res.data;
    const allActions = ((parsed.actions || []) as any[]).slice(0, 5);
    const prepared = prepareJarvisActions(allActions);
    const hadWrites = allActions.some(isJarvisWriteAction);

    // Anti-hallucination: citations from DATA only
    const validIds = new Set([...ctx.ids]);
    const cited: JarvisItem[] = (parsed.items || [])
      .filter((i: any) => i?.id && i?.title && validIds.has(String(i.id)))
      .slice(0, 12)
      .map((i: any) => ({ ...i, project: ctx.groupOf.get(String(i.id)) }));

    const { created, createdTasks, nav, pending } = await applyActions(prepared.actions as any[], {
      userId, email, tz, d, projects: ctx.projects, question, confirmOn, unlocked, hidden,
    });
    if (created.length) revalidateJarvisPaths();

    const validAfter = new Set([...ctx.ids, ...created.map(c => c.id)]);
    const citedAfter: JarvisItem[] = (parsed.items || [])
      .filter((i: any) => i?.id && i?.title && validAfter.has(String(i.id)))
      .slice(0, 12)
      .map((i: any) => ({ ...i, project: ctx.groupOf.get(String(i.id)) }));
    const items = [...created, ...citedAfter.filter(c => !created.some(x => x.id === c.id))];

    const wantedNote = allActions.some((a: any) => typeof a?.type === 'string' && a.type.includes('note'));
    let answer = '';
    if (prepared.droppedAllTaskNote && !created.length && !pending.length) {
      answer = wantedNote ? JARVIS_ASK_AGAIN_NOTE : JARVIS_ASK_AGAIN_TASK;
    } else if (hadWrites && created.length) {
      answer = jarvisDoneLine(created);
    } else {
      answer = String(parsed.answer || '').trim();
    }
    if (prepared.droppedAllTaskNote && (created.length || pending.length)) {
      answer += ` ${wantedNote ? JARVIS_ASK_AGAIN_NOTE : JARVIS_ASK_AGAIN_TASK}`;
    }
    if (pending.length) {
      answer += ` ${pending.length === 1 ? 'That goes into' : 'Those go into'} ${[...new Set(pending.map(p => p.group))].join(' and ')}, where everyone in the group can see it — confirm below and I'll do it.`;
    }

    return { success: true, answer, items, createdTasks, nav, pending, remaining: spent.remaining, heldWrites: [] as unknown[] };
  } catch (error) {
    console.error('Jarvis failed:', error);
    return { success: false, error: 'Assistant failed' };
  }
}

/**
 * "Yes, put it in the group." The client hands back the pending actions from the confirm sheet, and every one of
 * them is checked again from scratch — session, ownership, view-only, the lot — because between
 * the two calls the only thing that has happened is a round trip through a browser.
 *
 * The confirmation itself is deliberately NOT a token we minted and stored: a stored token would
 * be a second thing that can be replayed, and re-running the same checks is both cheaper and
 * stricter than trusting a token that says the checks already passed.
 */
export async function runJarvisActions(actions: unknown[], timeZone = '', opts?: { confirmShared?: boolean }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    if (!Array.isArray(actions) || !actions.length) return { success: false, error: 'Nothing to do' };

    await connectToDatabase();
    const tz = safeZone(timeZone);
    const userId = session.user.id;
    const email = (session.user.email || '').toLowerCase();
    const me = await User.findById(userId).select('jarvisConfirmShared hiddenFeatures')
      .lean<{ jarvisConfirmShared?: boolean; hiddenFeatures?: string[] } | null>();
    // Group round 2: confirmOn false. After the user's write confirm: still ask before shared writes.
    const confirmOn = opts?.confirmShared ? me?.jarvisConfirmShared !== false : false;

    const { created, createdTasks, nav, pending } = await applyJarvisHeldWrites(
      actions, userId, email, tz, confirmOn, new Set(normalizeHidden(me?.hiddenFeatures)),
    );
    return { success: true, items: created, createdTasks, nav, pending: pending || [] };
  } catch (error) {
    console.error('runJarvisActions failed:', error);
    return { success: false, error: 'Could not do that' };
  }
}

/** Whether Jarvis asks before writing into a shared group. Default on. */
export async function getJarvisConfirm() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { on: true };
  await connectToDatabase();
  const user = await User.findById(session.user.id).select('jarvisConfirmShared')
    .lean<{ jarvisConfirmShared?: boolean } | null>();
  return { on: user?.jarvisConfirmShared !== false };
}

export async function setJarvisConfirm(on: boolean) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { success: false };
  await connectToDatabase();
  await User.updateOne({ _id: session.user.id }, { jarvisConfirmShared: on === true });
  return { success: true };
}

export async function getHeyJarvis(): Promise<{ mode: HeyJarvisMode }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { mode: 'off' };
  await connectToDatabase();
  const user = await User.findById(session.user.id).select('heyJarvis')
    .lean<{ heyJarvis?: string } | null>();
  return { mode: normalizeHeyJarvis(user?.heyJarvis) };
}

export async function setHeyJarvis(mode: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { success: false as const };
  if (!(HEY_JARVIS_MODES as readonly string[]).includes(mode)) return { success: false as const };
  const next = mode as HeyJarvisMode;
  await connectToDatabase();
  if (next === 'off') {
    await User.updateOne({ _id: session.user.id }, { $unset: { heyJarvis: 1 } });
  } else {
    await User.updateOne({ _id: session.user.id }, { heyJarvis: next });
  }
  return { success: true as const, mode: next };
}

// Voice fallback for environments without the Web Speech API (Android WebView):
// the widget records audio and we transcribe it here with Groq Whisper.
export async function transcribeQuestion(formData: FormData) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    const groqKey = getEnvKey('GROQ_API_KEY');
    if (!groqKey) return { success: false, error: 'GROQ_API_KEY not configured' };
    const audio = formData.get('audio') as File | null;
    if (!audio || audio.size < 1000) return { success: false, error: "Didn't catch that" };

    const post = async (language?: string) => {
      const form = new FormData();
      form.append('file', audio, 'question.webm');
      form.append('model', 'whisper-large-v3');
      // Whisper treats `prompt` as preceding text, not an instruction — keep it a short hint.
      form.append('prompt', 'English, Hinglish, हिन्दी.');
      form.append('temperature', '0');
      form.append('response_format', 'verbose_json');
      if (language) form.append('language', language);
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}` },
        body: form,
      });
      if (!res.ok) {
        const body = await res.text();
        return { ok: false as const, status: res.status, body };
      }
      const data = await res.json() as { text?: string; segments?: WhisperSegment[] };
      return { ok: true as const, text: String(data.text || ''), segments: data.segments };
    };

    const first = await post();
    if (!first.ok) {
      console.error('Jarvis transcription failed:', first.status, first.body);
      return { success: false, error: first.status === 429 ? 'Rate limited. Give it a minute.' : 'Transcription failed' };
    }
    let text = cleanWhisperText(first.text, first.segments);
    // No language on the first pass (Hinglish mixes mid-sentence). Retry Hindi only when
    // Whisper still emitted Perso-Arabic, which here is mis-detected Hindi, never Urdu.
    if (isPersoArabic(text)) {
      const retry = await post('hi');
      if (retry.ok) text = cleanWhisperText(retry.text, retry.segments);
    }
    return { success: true, text };
  } catch (error) {
    console.error('transcribeQuestion failed:', error);
    return { success: false, error: 'Transcription failed' };
  }
}

// ---------- chat sessions ----------
// One session per time the panel is opened. The row is created on the first message rather
// than on open, so closing the panel without asking anything leaves nothing behind.

export async function getJarvisSessions() {
  try {
    await connectToDatabase();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    const rows = await JarvisSession.find({ userId: session.user.id })
      .select('title updatedAt').sort({ updatedAt: -1 }).limit(50).lean();
    return { success: true, sessions: rows.map(r => ({ id: String(r._id), title: r.title, updatedAt: String(r.updatedAt) })) };
  } catch (error) {
    console.error('getJarvisSessions failed:', error);
    return { success: false, error: 'Failed to load chats' };
  }
}

export async function getJarvisSession(id: string) {
  try {
    await connectToDatabase();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    const row = await JarvisSession.findOne({ _id: id, userId: session.user.id }).lean();
    if (!row) return { success: false, error: 'Chat not found' };
    return { success: true, messages: JSON.parse(JSON.stringify(row.messages || [])) };
  } catch (error) {
    console.error('getJarvisSession failed:', error);
    return { success: false, error: 'Failed to load chat' };
  }
}

/** Upsert: pass null to start a session, then pass back the id it returns. */
export async function saveJarvisSession(id: string | null, messages: Msg[]) {
  try {
    await connectToDatabase();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    if (!messages?.length) return { success: false, error: 'Nothing to save' };
    const title = (messages.find(m => m.role === 'user')?.content || 'New chat').slice(0, 80);
    const trimmed = messages.slice(-60);   // a session is a conversation, not an archive
    if (id) {
      const row = await JarvisSession.findOneAndUpdate({ _id: id, userId: session.user.id }, { messages: trimmed }, { new: true });
      if (row) return { success: true, id: String(row._id) };
    }
    const row = await JarvisSession.create({ userId: session.user.id, title, messages: trimmed });
    return { success: true, id: String(row._id) };
  } catch (error) {
    console.error('saveJarvisSession failed:', error);
    return { success: false, error: 'Failed to save chat' };
  }
}

export async function deleteJarvisSession(id?: string) {
  try {
    await connectToDatabase();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return { success: false, error: 'Unauthorized' };
    // No id means "all of mine" — scoped by userId either way, so it can never reach someone else's
    await JarvisSession.deleteMany(id ? { _id: id, userId: session.user.id } : { userId: session.user.id });
    return { success: true };
  } catch (error) {
    console.error('deleteJarvisSession failed:', error);
    return { success: false, error: 'Failed to delete' };
  }
}
