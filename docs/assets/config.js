/**
 * Ulrion Voice website configuration
 * ------------------------------------------------------------------
 * apiBase  : URL of your deployed Ulrion Voice TTS backend (no trailing slash).
 *            Example: "https://your-username-vocalis-tts.hf.space"
 *            Leave "" to run with the built-in in-browser engines only.
 * apiKey   : Only needed if your server sets the API_KEY environment variable.
 * firebase : Public Firebase web config for optional Google / email-password
 *            accounts (Firebase Authentication). These values are public by
 *            design — access is controlled by Firebase authorized domains and
 *            security rules, not by hiding the web API key.
 *
 * Visitors can also override apiBase/apiKey from the website itself:
 * click the engine status pill in the top-right corner → "Cloud server".
 */
window.ULRION_CONFIG = window.VOCALIS_CONFIG = {
  apiBase: "https://undertake-conservative-charter-silent.trycloudflare.com",
  apiKey: "",
  firebase: {
    apiKey: "AIzaSyDEEKuszfzr1CTk9OzszzhtIO8kWYqQujw",
    authDomain: "ulrion-voice.firebaseapp.com",
    projectId: "ulrion-voice",
    storageBucket: "ulrion-voice.firebasestorage.app",
    messagingSenderId: "53395739419",
    appId: "1:53395739419:web:fac0c3dd6e9f65192cb9be",
  },
};
