import type { GoogleSignInPlugin } from './googleSignInPlugin';

const unavailable = () => Promise.reject(new Error('Google sign-in is only available in the Android app'));

const GoogleSignInWeb: GoogleSignInPlugin = {
  isAvailable: async () => ({ available: false }),
  signIn: unavailable,
};

export default GoogleSignInWeb;