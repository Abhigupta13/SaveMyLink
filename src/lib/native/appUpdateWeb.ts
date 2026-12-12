import type { AppUpdatePlugin } from './appUpdatePlugin';

/** Browser / old shells: no native installer. */
const AppUpdateWeb: AppUpdatePlugin = {
  async install() {
    throw new Error('App updates install only in the Android app.');
  },
  async addListener() {
    return { remove: async () => {} };
  },
};

export default AppUpdateWeb;