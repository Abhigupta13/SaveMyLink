'use server';

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import connectToDatabase from '@/lib/mongodb';
import { User } from '@/lib/models/User';
import { isHideable, normalizeHidden, type HideableFeature } from '@/lib/features';

export async function getHiddenFeatures(): Promise<HideableFeature[]> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return [];
  await connectToDatabase();
  const user = await User.findById(session.user.id).select('hiddenFeatures')
    .lean<{ hiddenFeatures?: string[] } | null>();
  return normalizeHidden(user?.hiddenFeatures);
}

export async function setFeatureHidden(feature: string, hidden: boolean) {
  if (!isHideable(feature)) return { success: false as const };
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { success: false as const };
  await connectToDatabase();
  if (hidden) {
    await User.updateOne({ _id: session.user.id }, { $addToSet: { hiddenFeatures: feature } });
  } else {
    await User.updateOne({ _id: session.user.id }, { $pull: { hiddenFeatures: feature } });
  }
  return { success: true as const };
}

/** True when this person has turned the screen off. A missing field means it is on. */
export async function featureIsHidden(userId: string, feature: HideableFeature) {
  await connectToDatabase();
  const user = await User.findById(userId).select('hiddenFeatures')
    .lean<{ hiddenFeatures?: string[] } | null>();
  return normalizeHidden(user?.hiddenFeatures).includes(feature);
}
