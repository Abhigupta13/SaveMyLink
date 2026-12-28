'use server';

import { authOptions } from '@/lib/auth';
import connectToDatabase from '@/lib/mongodb';
import { SavedSms, type SmsConvertedKind } from '@/lib/models/SavedSms';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { privateFilter, privacyOnWrite } from '@/lib/privacy';
import { hasSafe } from '@/lib/safeCookie';
import { digestSha256Hex, smsSourceRaw, trimSmsBody } from '@/lib/smsSourceKey';

async function sourceKeyFor(input: { address?: string; body?: string; date: number }) {
  return (await digestSha256Hex(smsSourceRaw(input))).slice(0, 40);
}

const BATCH_MAX = 40;

export type SavedSmsRow = {
  _id: string;
  sourceKey: string;
  address: string;
  senderName: string;
  body: string;
  receivedAt: string;
  isPrivate: boolean;
  convertedTo?: { kind: SmsConvertedKind; recordId: string };
};

export type InboxSaveInput = {
  address?: string;
  senderName: string;
  body: string;
  date: number;
};

async function me() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return { userId: session.user.id };
}

function serialize(row: {
  _id: unknown;
  sourceKey: string;
  address?: string;
  senderName?: string;
  body: string;
  receivedAt: Date;
  isPrivate?: boolean;
  convertedTo?: { kind: SmsConvertedKind; recordId: string };
}): SavedSmsRow {
  return {
    _id: String(row._id),
    sourceKey: row.sourceKey,
    address: row.address || '',
    senderName: row.senderName || '',
    body: row.body,
    receivedAt: row.receivedAt.toISOString(),
    isPrivate: !!row.isPrivate,
    convertedTo: row.convertedTo,
  };
}

export async function listSavedSms(): Promise<{ success: true; rows: SavedSmsRow[] } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const unlocked = await hasSafe(who.userId);
    const rows = await SavedSms.find({ userId: who.userId, ...privateFilter(unlocked) })
      .sort({ receivedAt: -1 })
      .limit(500)
      .lean();
    return { success: true, rows: rows.map(serialize) };
  } catch (error) {
    console.error('listSavedSms:', error);
    return { success: false, error: 'Could not load saved messages' };
  }
}

export async function getSavedSmsSourceKeys(): Promise<{ success: true; keys: string[] } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const keys = await SavedSms.distinct('sourceKey', { userId: who.userId });
    return { success: true, keys: keys.map(String) };
  } catch (error) {
    console.error('getSavedSmsSourceKeys:', error);
    return { success: false, error: 'Could not read saved keys' };
  }
}

export async function saveSmsFromInbox(
  items: InboxSaveInput[],
): Promise<{ success: true; saved: SavedSmsRow[]; keys: string[] } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    if (!items.length) return { success: false, error: 'Nothing to save' };
    if (items.length > BATCH_MAX) return { success: false, error: `Save at most ${BATCH_MAX} messages at once` };

    await connectToDatabase();
    const saved: SavedSmsRow[] = [];
    const keys: string[] = [];

    for (const item of items) {
      const sourceKey = await sourceKeyFor({ address: item.address, body: item.body, date: item.date });
      keys.push(sourceKey);
      const receivedAt = new Date(item.date || Date.now());
      const body = trimSmsBody(item.body || '');
      if (!body) continue;

      const doc = await SavedSms.findOneAndUpdate(
        { userId: who.userId, sourceKey },
        {
          $setOnInsert: {
            userId: who.userId,
            sourceKey,
            address: (item.address || '').trim().slice(0, 120),
            senderName: (item.senderName || '').trim().slice(0, 120),
            body,
            receivedAt,
            isPrivate: false,
          },
        },
        { upsert: true, new: true },
      ).lean();

      if (doc) saved.push(serialize(doc));
    }

    revalidatePath('/sms-inbox');
    return { success: true, saved, keys };
  } catch (error) {
    console.error('saveSmsFromInbox:', error);
    return { success: false, error: 'Could not save messages' };
  }
}

export async function deleteSavedSms(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const res = await SavedSms.deleteOne({ _id: id, userId: who.userId });
    if (!res.deletedCount) return { success: false, error: 'Message not found' };
    revalidatePath('/sms-inbox');
    return { success: true };
  } catch (error) {
    console.error('deleteSavedSms:', error);
    return { success: false, error: 'Could not delete' };
  }
}

export async function setSavedSmsPrivate(
  id: string,
  isPrivate: boolean,
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const flag = privacyOnWrite(isPrivate);
    const res = await SavedSms.updateOne({ _id: id, userId: who.userId }, { $set: { isPrivate: flag } });
    if (!res.matchedCount) return { success: false, error: 'Message not found' };
    revalidatePath('/sms-inbox');
    return { success: true };
  } catch (error) {
    console.error('setSavedSmsPrivate:', error);
    return { success: false, error: 'Could not update' };
  }
}

export async function markSavedSmsConverted(
  id: string,
  kind: SmsConvertedKind,
  recordId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const who = await me();
    if (!who) return { success: false, error: 'Unauthorized' };
    await connectToDatabase();
    const res = await SavedSms.updateOne(
      { _id: id, userId: who.userId },
      { $set: { convertedTo: { kind, recordId: String(recordId) } } },
    );
    if (!res.matchedCount) return { success: false, error: 'Message not found' };
    revalidatePath('/sms-inbox');
    return { success: true };
  } catch (error) {
    console.error('markSavedSmsConverted:', error);
    return { success: false, error: 'Could not update' };
  }
}