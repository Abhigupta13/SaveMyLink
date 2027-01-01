import connectToDatabase from '@/lib/mongodb';
import { getEnvKey } from '@/lib/llm';
import { APP_SETTINGS_ID, AppSettings } from '@/lib/models/AppSettings';

export type JarvisChatMode = 'free' | 'grok' | 'claude';

/** Active Jarvis chat tier: admin choice plus matching env key, else free. */
export async function jarvisPaidMode(): Promise<JarvisChatMode> {
  await connectToDatabase();
  const row = await AppSettings.findById(APP_SETTINGS_ID)
    .select('jarvisPaid jarvisPaidGrok')
    .lean<{ jarvisPaid?: string; jarvisPaidGrok?: boolean } | null>();

  let pick: 'grok' | 'claude' | null = null;
  if (row?.jarvisPaid === 'grok' || row?.jarvisPaid === 'claude') pick = row.jarvisPaid;
  else if (row?.jarvisPaidGrok === true) pick = 'grok';

  if (pick === 'grok' && getEnvKey('PAID_GROK_API_KEY')) return 'grok';
  if (pick === 'claude' && getEnvKey('PAID_CLAUDE_API_KEY')) return 'claude';
  return 'free';
}