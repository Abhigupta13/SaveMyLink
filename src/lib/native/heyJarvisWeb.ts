import type { HeyJarvisPlugin } from '@/lib/native/heyJarvisPlugin';

const noop = async () => {};

const HeyJarvisWeb: HeyJarvisPlugin = {
  checkPermissions: async () => ({ microphone: 'prompt' }),
  requestPermissions: async () => ({ microphone: 'prompt' }),
  requestMicAccess: async () => ({ microphone: 'prompt' }),
  start: async () => {},
  stop: noop,
  addListener: async () => ({ remove: async () => {} }),
};

export default HeyJarvisWeb;