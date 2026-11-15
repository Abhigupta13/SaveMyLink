'use server';

import { authOptions } from '@/lib/auth';
import connectToDatabase from '@/lib/mongodb';
import { Card } from '@/lib/models/Card';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { privacyOnWrite, privateFilter } from '@/lib/privacy';
import { hasSafe } from '@/lib/safeCookie';
import { featureIsHidden } from '@/actions/features';
import { featureOffError } from '@/lib/features';
import { normalizeCard } from '@/lib/cardFields';

async function me() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return { userId: session.user.id };
}

async function cardsOff(userId: string) {
  return featureIsHidden(userId, 'cards');
}

/**
 * A card belongs only to the person who saved it. It is never filed into a project.
 */
async function cardMine(id: string, userId: string) {
  const card = await Card.findOne({ _id: id, userId });
  return card;
}

async function fetchCardsForUser(userId: string) {
  const unlocked = await hasSafe(userId);
  return Card.find({ userId, ...privateFilter(unlocked) })
    .sort({ updatedAt: -1 })
    .limit(500)
    .lean();
}

export async function getCardsWorkspace() {
  try {
    const who = await me();
    if (!who) return { success: false as const, error: 'Unauthorized' };
    if (await cardsOff(who.userId)) return { success: false as const, error: featureOffError('cards') };
    await connectToDatabase();
    const cards = await fetchCardsForUser(who.userId);
    return {
      success: true as const,
      cards: JSON.parse(JSON.stringify(cards)),
    };
  } catch (error) {
    console.error('Failed to load cards:', error);
    return { success: false as const, error: 'Failed to fetch cards' };
  }
}

export async function createCard(data: {
  type?: string;
  nickname?: string;
  fields?: unknown;
  isPrivate?: boolean;
}) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false as const, error: 'Unauthorized' };
    if (await cardsOff(who.userId)) return { success: false as const, error: featureOffError('cards') };
    const normalized = normalizeCard(data.type, data.nickname, data.fields);
    if (!normalized.ok) return { success: false as const, error: normalized.error };
    const isPrivate = privacyOnWrite(data.isPrivate);
    const card = await Card.create({
      userId: who.userId,
      type: normalized.type,
      nickname: normalized.nickname,
      fields: normalized.fields,
      isPrivate,
    });
    revalidatePath('/cards');
    return { success: true as const, card: JSON.parse(JSON.stringify(card)) };
  } catch (error) {
    console.error('Failed to create card:', error);
    return { success: false as const, error: 'Failed to save card' };
  }
}

export async function updateCard(id: string, data: {
  type?: string;
  nickname?: string;
  fields?: unknown;
  isPrivate?: boolean;
}) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false as const, error: 'Unauthorized' };
    if (await cardsOff(who.userId)) return { success: false as const, error: featureOffError('cards') };
    const card = await cardMine(id, who.userId);
    if (!card) return { success: false as const, error: 'Card not found' };

    const nextType = data.type ?? card.type;
    const nextName = data.nickname !== undefined ? data.nickname : card.nickname;
    const nextFields = data.fields !== undefined ? data.fields : card.fields;
    const normalized = normalizeCard(nextType, nextName, nextFields);
    if (!normalized.ok) return { success: false as const, error: normalized.error };
    card.type = normalized.type;
    card.nickname = normalized.nickname;
    card.fields = normalized.fields;
    card.projectId = null;
    const wanted = data.isPrivate !== undefined ? data.isPrivate : !!card.isPrivate;
    card.isPrivate = privacyOnWrite(wanted);
    await card.save();
    revalidatePath('/cards');
    return { success: true as const, card: JSON.parse(JSON.stringify(card)) };
  } catch (error) {
    console.error('Failed to update card:', error);
    return { success: false as const, error: 'Failed to update card' };
  }
}

export async function deleteCard(id: string) {
  try {
    await connectToDatabase();
    const who = await me();
    if (!who) return { success: false as const, error: 'Unauthorized' };
    if (await cardsOff(who.userId)) return { success: false as const, error: featureOffError('cards') };
    const card = await cardMine(id, who.userId);
    if (!card) return { success: false as const, error: 'Card not found' };
    await card.deleteOne();
    revalidatePath('/cards');
    return { success: true as const };
  } catch (error) {
    console.error('Failed to delete card:', error);
    return { success: false as const, error: 'Failed to delete card' };
  }
}
