/**
 * Ulrion Voice website configuration
 * ------------------------------------------------------------------
 * apiBase : URL of your deployed Ulrion Voice TTS backend (no trailing slash).
 *           Example: "https://your-username-vocalis-tts.hf.space"
 *           Leave "" to run with the built-in in-browser engines only.
 * apiKey  : Only needed if your server sets the API_KEY environment variable.
 *
 * Visitors can also override these from the website itself:
 * click the engine status pill in the top-right corner → "Cloud server".
 */
window.ULRION_CONFIG = window.VOCALIS_CONFIG = {
  apiBase: "https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev",
  apiKey: "",
};
