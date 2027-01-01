'use server';

import { authOptions } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { Note } from "@/lib/models/Note";
import { Project } from "@/lib/models/Project";
import { Mom } from "@/lib/models/Mom";
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { projectForWriter, mineOrMyProjects, canDelete } from "@/lib/projectAccess";
import { withinProject } from "@/lib/scope";
import { privacyOnWrite } from "@/lib/privacy";
import { hasSafe } from "@/lib/safeCookie";
import { saveUpload, deleteUpload } from "@/lib/storage";
import { grantProjectReaders } from "@/lib/driveGrants";
import { extractText } from "@/lib/docText";
import { loadProjectsWithPeople } from "@/actions/project";
import { isNoteBodyEmpty, sanitizeNoteBody } from "@/lib/noteHtml";
import { assignMentionLabel } from "@/lib/noteMentionLabels";

async function me() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return { userId: session.user.id, email: (session.user.email || '').toLowerCase() };
}

/**
 * A note is mine if I wrote it, or if it sits in a project I am a member of — the same
 * boundary tasks and meetings already use, so a note taken in a shared meeting is shared.
 */
async function noteIWrite(id: string, userId: string, email: string) {
  const note = await Note.findById(id);
  if (!note) return null;
  // Inside a group, view-only means view-only — including over a note you wrote yourself and
  // somebody later filed here. Authorship is what decides a personal note; the group decides
  // a group's. Checking authorship first would have let a viewer edit inside a shared project.
  if (note.projectId) return (await projectForWriter(String(note.projectId), userId, email)) ? note : null;
  return String(note.userId) === String(userId) ? note : null;
}

/**
 * Every note I may see, or — given a projectId — only that project's.
 *
 * The filter is ANDed onto my read scope rather than replacing it, so a projectId off the wire
 * can only ever narrow what I was already allowed to read. It cannot widen it into someone
 * else's group. The group workspace used to fetch all 500 and throw away everything that was
 * not its own.
 */
async function fetchNotesForUser(userId: string, email: string, projectId?: string, skip = 0, limit = 100) {
  const unlocked = await hasSafe(userId);
  const filter = withinProject(await mineOrMyProjects(userId, email, 'userId', unlocked), projectId);
  const cap = Math.min(Math.max(limit, 1), 200);
  return Note.find(filter).select('-attachments.text')
    .populate('projectId', 'name')
    .populate('userId', 'email name')
    .sort({ pinned: -1, updatedAt: -1 }).skip(skip).limit(cap + 1).lean();
}

async function notesWithMomTitles(notes: Awaited<ReturnType<typeof fetchNotesForUser>>) {
  const momIds = [...new Set(notes.map(n => n.momId).filter(Boolean).map(String))];
  const found = momIds.length
    ? await Mom.find({ _id: { $in: momIds } }).select('title').lean<{ _id: unknown; title?: string }[]>()
    : [];
  const titles = new Map(found.map(m => [String(m._id), m.title || '']));
  return notes.map(n => ({ ...n, momTitle: n.momId ? titles.get(String(n.momId)) : undefined }));
}

/** One server invocation for /notes: all notes + project picker data. */
export async function getNotesWorkspace(skip = 0, limit = 100) {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const raw = await fetchNotesForUser(who.userId, who.email, undefined, skip, limit);
    const hasMore = raw.length > limit;
    const page = hasMore ? raw.slice(0, limit) : raw;
    const [notes, projects] = await Promise.all([
      notesWithMomTitles(page),
      skip === 0 ? loadProjectsWithPeople(who.userId, who.email) : Promise.resolve([]),
    ]);
    return {
      success: true,
      notes: JSON.parse(JSON.stringify(notes)),
      projects: skip === 0 ? projects : undefined,
      hasMore,
    };
  } catch (error) {
    console.error('Failed to load notes workspace:', error);
    return { success: false, error: 'Failed to fetch notes' };
  }
}

/** Project-scoped notes for workspace bundles — caller must already be connected and gated. */
export async function loadNotesForProject(userId: string, email: string, projectId: string) {
  const withOrigin = await notesWithMomTitles(await fetchNotesForUser(userId, email, projectId));
  return JSON.parse(JSON.stringify(withOrigin));
}

export async function getNotes(projectId?: string) {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const withOrigin = projectId
      ? await loadNotesForProject(who.userId, who.email, projectId)
      : await notesWithMomTitles(await fetchNotesForUser(who.userId, who.email));

    return { success: true, notes: withOrigin };
  } catch (error) {
    console.error('Failed to get notes:', error);
    return { success: false, error: 'Failed to fetch notes' };
  }
}

export async function createNote(data: { title?: string; body: string; projectId?: string; isPrivate?: boolean; color?: string }) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    const body = sanitizeNoteBody(data.body || '');
    if (isNoteBodyEmpty(body) && !data.title?.trim()) return { success: false, error: 'Note is empty' };
    if (data.projectId && !(await projectForWriter(data.projectId, who.userId, who.email)))
      return { success: false, error: 'Not a member of that project' };
    // The checkbox is a request, not the answer: a note filed into a group belongs to the group,
    // so the padlock is dropped rather than stored as something the members can open anyway.
    const isPrivate = privacyOnWrite(data.isPrivate, data.projectId);
    const note = await Note.create({
      userId: who.userId, projectId: data.projectId || undefined,
      title: data.title?.trim(), body, isPrivate,
      color: (data.color || '').trim().slice(0, 16),
    });
    revalidatePath('/notes');
    return {
      success: true,
      note: JSON.parse(JSON.stringify(note)),
      privacyDropped: data.isPrivate === true && !isPrivate,
    };
  } catch (error) {
    console.error('Failed to create note:', error);
    return { success: false, error: 'Failed to save note' };
  }
}

export async function updateNote(id: string, data: { title?: string; body?: string; pinned?: boolean; projectId?: string; isPrivate?: boolean; color?: string }) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    const note = await noteIWrite(id, who.userId, who.email);
    if (!note) return { success: false, error: 'Note not found' };
    const wasIn = String(note.projectId || '');

    // Moving a note into a project shares it with that project's members, so verify first.
    // '' is a deliberate choice of Personal; undefined leaves it where it is.
    if (data.projectId !== undefined) {
      if (data.projectId && !(await projectForWriter(data.projectId, who.userId, who.email)))
        return { success: false, error: 'Not a member of that project' };
      note.projectId = (data.projectId || undefined) as any;
    }
    if (data.title !== undefined) note.title = data.title;
    if (data.body !== undefined) note.body = sanitizeNoteBody(data.body);
    if (data.pinned !== undefined) note.pinned = data.pinned;
    if (data.color !== undefined) note.color = (data.color || '').trim().slice(0, 16);
    // Settled AFTER the move, because where the note ends up is what decides whether it may be
    // private at all. A private note dragged into a group loses the padlock instead of keeping
    // one every member could open, and privacyDropped is how the screen gets to say so.
    const wanted = data.isPrivate !== undefined ? data.isPrivate : !!note.isPrivate;
    note.isPrivate = privacyOnWrite(wanted, note.projectId);
    await note.save();
    // The move is the share: a note carrying attachments has just handed them to a new group, so
    // they go into that group's Drives too. Guarded on the projectId actually CHANGING to a group,
    // or every pin and title edit on a shared note would re-run the grants.
    const nowIn = String(note.projectId || '');
    if (nowIn && nowIn !== wasIn) {
      grantProjectReaders({
        projectId: nowIn,
        uploaderId: who.userId,
        uploaderEmail: who.email,
        keys: (note.attachments || []).map(a => a.key),
      });
    }
    revalidatePath('/notes');
    return {
      success: true,
      note: JSON.parse(JSON.stringify(note)),
      privacyDropped: wanted === true && !note.isPrivate,
    };
  } catch (error) {
    console.error('Failed to update note:', error);
    return { success: false, error: 'Failed to update note' };
  }
}

export async function deleteNote(id: string) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    const note = await noteIWrite(id, who.userId, who.email);
    if (!note) return { success: false, error: 'Note not found' };
    // Editable by every member, removable only by a project owner
    if (!await canDelete(note, who.userId, who.email)) {
      return { success: false, error: 'Only a project owner can delete this note' };
    }
    await note.deleteOne();
    // Attachments belong to the note, so they go with it rather than lingering as paid-for bytes
    for (const a of note.attachments || []) await deleteUpload(a.key);
    revalidatePath('/notes');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete note:', error);
    return { success: false, error: 'Failed to delete note' };
  }
}

/**
 * Attach a file to a note. The note may not exist yet — a brand new note is created here so
 * you can attach before typing anything, which is how people actually use this.
 */
export async function attachToNote(noteId: string | null, formData: FormData) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    const userId = who.userId;
    const file = formData.get('file') as File | null;
    if (!file || !file.size) return { success: false, error: 'No file' };
    // Vercel caps a serverless request body at ~4.5MB and next.config's bodySizeLimit cannot
    // raise it, so guard under that: a readable message beats an opaque platform 413.
    // Photos are downscaled in the browser before they get here and land well under it.
    if (file.size > 4 * 1024 * 1024) return { success: false, error: 'File is too large (max 4MB)' };

    // The implicit note has no composer and therefore no checkbox, so it inherits the vault it was
    // born in: attach a file with the safe open and the note it creates is private, or it would be
    // written straight into a list the user cannot currently see.
    const note = noteId
      ? await noteIWrite(noteId, userId, who.email)
      : await Note.create({ userId, body: '', isPrivate: privacyOnWrite(await hasSafe(userId)) });
    if (!note) return { success: false, error: 'Note not found' };

    // A note filed under a group puts its attachment in that group's Drive folder; a personal one
    // goes to ALL-YOU-NEED/personal.
    const projectName = note.projectId
      ? (await Project.findById(note.projectId).select('name').lean<{ name?: string } | null>())?.name
      : null;
    const saved = await saveUpload(userId, file, { source: 'note', projectName });
    if (!saved.ok) return { success: false, error: saved.message, needsDrive: saved.reason === 'no_drive' || saved.reason === 'drive_revoked' };
    const { key, url, mimeType, size, buffer } = saved;
    // Same extraction the Digi Locker uses: '' for images and video, real text for PDFs
    const text = await extractText(buffer, mimeType, file.name);
    const taken = note.attachments.map((a) => a.mentionLabel || a.name);
    const mentionLabel = assignMentionLabel(file.name, taken);
    note.attachments.push({ name: file.name, key, url, mimeType, size, text, mentionLabel });
    await note.save();
    // A group note's attachment is group work — offer it to their own Drives as well, after the
    // response. A personal note is a no-op inside the helper.
    grantProjectReaders({ projectId: note.projectId, uploaderId: userId, uploaderEmail: who.email, keys: [key] });

    revalidatePath('/notes');
    return {
      success: true,
      noteId: String(note._id),
      attachment: { name: file.name, key, url, mimeType, size, mentionLabel },
    };
  } catch (error) {
    console.error('Failed to attach file:', error);
    return { success: false, error: 'Failed to attach file' };
  }
}

export async function removeAttachment(noteId: string, key: string) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    const note = await noteIWrite(noteId, who.userId, who.email);
    if (!note) return { success: false, error: 'Note not found' };
    note.attachments = note.attachments.filter(a => a.key !== key);
    await note.save();
    await deleteUpload(key);
    revalidatePath('/notes');
    return { success: true };
  } catch (error) {
    console.error('Failed to remove attachment:', error);
    return { success: false, error: 'Failed to remove attachment' };
  }
}
