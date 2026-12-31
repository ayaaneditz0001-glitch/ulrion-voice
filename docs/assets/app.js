/* ============================================================================
   Ulrion Voice — free, unlimited text to speech
   Frontend app: three speech engines + waveform player + history + server setup
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ Config */
  const CONFIG = Object.assign({ apiBase: '', apiKey: '' }, window.ULRION_CONFIG || window.VOCALIS_CONFIG || {});
  const NEURAL_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1';
  const NEURAL_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
  const MAX_CHARS = 5000;
  const NEURAL_CHUNK = 320;
  const PEAK_BUCKETS = 480;
  const HISTORY_LIMIT = 6;
  const PROJECT_SCENE_LIMIT = 20;

  const ENGINE_LABEL = { cloud: 'Cloud server', neural: 'In-browser AI', device: 'Device voices' };
  const MOD_KEY = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '') ? '⌘' : 'Ctrl';

  const SAMPLE_TEXTS = [
    "Hey there! Welcome to Ulrion Voice — the free text to speech studio that never asks for a credit card. Type anything you like, pick one of the neural voices, and press Generate. In just a moment your words come alive: natural, clear, and ready to download as a WAV file.",
    "The lighthouse keeper had not spoken to another soul in eleven days. Still, every evening at dusk, he climbed the spiral stairs, polished the great lens and lit the lamp — because somewhere out on the dark water, someone might be looking for home.",
    "Here is a fun fact: the human voice can produce a sound that is barely a whisper, and seconds later a shout heard across a stadium. Now your words can do the same. Write a script, paste an article or compose a poem — then sit back and listen.",
    "Stop scrolling — this is the one AI voice trick nobody told you about. In the next thirty seconds, I'm going to show you how to turn any script into a studio-quality voiceover, without a microphone, without a subscription, and without spending a single rupee. Save this video before it disappears.",
    "In this video, we're breaking down three simple habits that can change the way you create content forever. Number one is easier than you think, and by the end you'll be ready to try it today. Let's get into it.",
  ];

  /* Short phrases used when auditioning a voice from the picker. */
  const PREVIEW_TEXTS = {
    en: 'Hi! This is how I sound in Ulrion Voice. Pretty natural, right?',
    hi: 'नमस्ते! यह उल्रियन वॉइस में मेरी आवाज़ है।',
    bn: 'নমস্কার! উলরিয়ন ভয়েসে আমার কণ্ঠ এমন শোনায়।',
    ta: 'வணக்கம்! உல்ரியன் வாய்ஸில் என் குரல் இப்படி ஒலிக்கும்.',
    te: 'నమస్తే! ఉల్రియన్ వాయిస్‌లో నా స్వరం ఇలా ఉంటుంది.',
    mr: 'नमस्कार! उल्रियन व्हॉइसमध्ये माझा आवाज असा आहे.',
    es: '¡Hola! Así suena mi voz en Ulrion Voice.',
    fr: 'Bonjour ! Voici à quoi ressemble ma voix dans Ulrion Voice.',
    de: 'Hallo! So klinge ich in Ulrion Voice.',
    pt: 'Olá! É assim que eu soo no Ulrion Voice.',
    it: 'Ciao! Ecco come suono in Ulrion Voice.',
    nl: 'Hallo! Zo klink ik in Ulrion Voice.',
    pl: 'Cześć! Tak brzmi mój głos w Ulrion Voice.',
    ru: 'Привет! Так звучит мой голос в Ulrion Voice.',
    uk: 'Привіт! Так звучить мій голос в Ulrion Voice.',
    tr: 'Merhaba! Ulrion Voice’ta sesim böyle geliyor.',
    ar: 'مرحباً! هكذا يبدو صوتي في Ulrion Voice.',
    id: 'Halo! Beginilah suara saya di Ulrion Voice.',
    vi: 'Xin chào! Giọng của tôi trong Ulrion Voice nghe như thế này.',
    th: 'สวัสดี! นี่คือเสียงของฉันใน Ulrion Voice',
    ja: 'こんにちは！Ulrion Voiceでの私の声はこんな感じです。',
    ko: '안녕하세요! Ulrion Voice에서 제 목소리는 이렇게 들립니다.',
    zh: '你好！这是我在 Ulrion Voice 里的声音。',
    sv: 'Hej! Så här låter jag i Ulrion Voice.',
    fa: 'سلام! صدای من در Ulrion Voice این‌گونه است.',
    ur: 'سلام! Ulrion Voice میں میری آواز ایسی سنائی دیتی ہے۔',
    he: 'שלום! כך נשמע הקול שלי ב-Ulrion Voice.',
  };
  const PREVIEW_FALLBACK = PREVIEW_TEXTS.en;

  const TOP_VOICES = new Set(['af_heart', 'af_bella', 'bf_emma', 'af_nicole']);
  const VOICE_LABELS = { af_heart: 'Heart', af_bella: 'Bella', bf_emma: 'Emma' };

  /* Creator-focused presets: popular YouTube / Instagram / storytelling styles.
     "edge" is the cloud (Edge Neural) voice; "kokoro" is the in-browser fallback. */
  const CREATOR_PRESETS = [
    { id: 'narrator', label: 'YouTube Narrator', tone: 'Warm · confident', edge: 'edge:en-US-AndrewNeural', kokoro: 'am_michael', speed: 1.0 },
    { id: 'reel', label: 'Reel / Shorts Hook', tone: 'Bright · fast', edge: 'edge:en-US-AvaNeural', kokoro: 'af_heart', speed: 1.1 },
    { id: 'story', label: 'Storytime', tone: 'Calm · expressive', edge: 'edge:en-GB-HollieNeural', kokoro: 'bf_emma', speed: 0.95 },
    { id: 'documentary', label: 'Documentary', tone: 'Deep · cinematic', edge: 'edge:en-US-ChristopherNeural', kokoro: 'am_onyx', speed: 0.9 },
    { id: 'podcast', label: 'Podcast Host', tone: 'Casual · clear', edge: 'edge:en-US-BrianNeural', kokoro: 'am_adam', speed: 1.0 },
    { id: 'motivation', label: 'Motivational', tone: 'Bold · punchy', edge: 'edge:en-US-GuyNeural', kokoro: 'am_fenrir', speed: 1.0 },
    { id: 'ad', label: 'Ad / Promo', tone: 'Friendly · upbeat', edge: 'edge:en-US-JennyNeural', kokoro: 'af_nicole', speed: 1.05 },
    { id: 'calm', label: 'Calm / ASMR', tone: 'Soft · soothing', edge: 'edge:en-US-EmmaNeural', kokoro: 'af_bella', speed: 0.9 },
    { id: 'india', label: 'Indian Creator', tone: 'Expressive Indian English', edge: 'edge:en-IN-NeerjaExpressiveNeural', kokoro: 'af_heart', speed: 1.0 },
    { id: 'gaming', label: 'Gaming / Energy', tone: 'Lively · playful', edge: 'edge:en-US-EricNeural', kokoro: 'am_puck', speed: 1.1 },
  ];

  /* English voices bundled with kokoro-js (in-browser engine) */
  const NEURAL_IDS = [
    'af_heart', 'af_bella', 'af_nicole', 'af_aoede', 'af_kore', 'af_sarah', 'af_nova', 'af_sky',
    'af_alloy', 'af_jessica', 'af_river',
    'am_michael', 'am_fenrir', 'am_puck', 'am_onyx', 'am_echo', 'am_eric', 'am_liam', 'am_adam', 'am_santa',
    'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily',
    'bm_george', 'bm_fable', 'bm_lewis', 'bm_daniel',
  ];

  const ICON_PLAY_SM = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.52.85l11-6.8a1 1 0 0 0 0-1.7l-11-6.8A1 1 0 0 0 8 5.2Z"/></svg>';
  const ICON_PAUSE_SM = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.4"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4"/></svg>';
  const ICON_DOWNLOAD_SM = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  /* ------------------------------------------------------------------ Helpers */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function abortError() {
    try { return new DOMException('Aborted', 'AbortError'); }
    catch (e) { const err = new Error('Aborted'); err.name = 'AbortError'; return err; }
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function hashHue(key) { let h = 7; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360; return (h + 360) % 360; }
  function initialsOf(name) {
    const clean = String(name || '').replace(/[^A-Za-z0-9\u00C0-\uFFFF]/g, '');
    return (clean.slice(0, 2) || 'V').toUpperCase();
  }
  function setAvatar(node, key, name) {
    node.style.setProperty('--h', String(hashHue(String(key || name || 'voice'))));
    node.textContent = initialsOf(name);
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function setRangeFill(input, pct) { input.style.setProperty('--fill', clamp(pct, 0, 100) + '%'); }

  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } },
    set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* private mode */ } },
    remove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };

  function makeVoice(id, langCode, langName, flag) {
    const part = id.indexOf('_') >= 0 ? id.split('_')[1] : id;
    return {
      id,
      name: VOICE_LABELS[id] || cap(part),
      gender: id.charAt(1) === 'f' ? 'female' : 'male',
      language: langCode,
      language_name: langName,
      flag,
      top: TOP_VOICES.has(id),
      kind: 'kokoro',
    };
  }
  const NEURAL_VOICES = NEURAL_IDS.map((id) =>
    id.charAt(0) === 'a'
      ? makeVoice(id, 'en-us', 'English (US)', '🇺🇸')
      : makeVoice(id, 'en-gb', 'English (UK)', '🇬🇧')
  );

  /* ------------------------------------------------------------------ DOM refs */
  const el = {
    statusPill: $('#status-pill'), statusText: $('#status-text'),
    textarea: $('#text'), charCount: $('#char-count'), counter: $('.counter'),
    btnSample: $('#btn-sample'), btnClear: $('#btn-clear'), studioCard: $('.studio-card'),
    engineButtons: $('#engine-buttons'), cloudBadge: $('#cloud-badge'),
    voiceBtn: $('#voice-button'), voiceAvatar: $('#voice-avatar'), voiceName: $('#voice-name'), voiceSub: $('#voice-sub'), voicePop: $('#voice-pop'),
    speed: $('#speed'), speedValue: $('#speed-value'), pitchControl: $('#pitch-control'), pitch: $('#pitch'), pitchValue: $('#pitch-value'),
    generate: $('#btn-generate'), genIdle: $('#btn-generate .gen-idle'), genIdleText: $('#gen-idle-text'), genBusy: $('#btn-generate .gen-busy'), genBusyText: $('#gen-busy-text'),
    cancel: $('#btn-cancel'), hint: $('#gen-hint'),
    modeTabs: $('#studio-mode-tabs'), quickEditor: $('#quick-editor'), creatorPresets: $('#creator-presets'), presetRow: $('#preset-row'),
    voiceLabel: $('#voice-label'), projectPanel: $('#project-panel'), projectTitle: $('#project-title'), projectScenes: $('#scenes'),
    projectStats: $('#project-stats'), btnAddScene: $('#btn-add-scene'), btnProjectExample: $('#btn-project-example'), btnProjectClear: $('#btn-project-clear'),
    alert: $('#alert'), alertText: $('#alert-text'),
    playerCard: $('#player-card'), playerAvatar: $('#player-avatar'), playerVoice: $('#player-voice'), playerMeta: $('#player-meta'), download: $('#btn-download'), downloadLabel: $('#download-label'),
    waveWrap: $('#wave-wrap'), waveCanvas: $('#wave'), playBtn: $('#btn-play'), iconPlay: $('#icon-play'), iconPause: $('#icon-pause'),
    timeCurrent: $('#time-current'), seek: $('#seek'), timeTotal: $('#time-total'),
    recent: $('#recent'), recentList: $('#recent-list'), clearRecent: $('#btn-clear-recent'),
    dialog: $('#server-dialog'), serverForm: $('#server-form'), serverUrl: $('#server-url'), serverKey: $('#server-key'), serverResult: $('#server-result'),
    serverBuiltinNote: $('#server-builtin-note'), btnServerCustom: $('#btn-server-custom'), serverCustomFields: $('#server-custom-fields'),
    btnServerX: $('#btn-server-x'), btnServerClose: $('#btn-server-close'), btnServerClear: $('#btn-server-clear'), btnServerSave: $('#btn-server-save'),
    toast: $('#toast'), audio: $('#audio'), footerApi: $('#footer-api'),
  };
  const audio = el.audio;

  /* ------------------------------------------------------------------ State */
  function normalizeLoose(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(s);
      s = (local ? 'http://' : 'https://') + s;
    }
    return s.replace(/\/+$/, '');
  }

  function loadServerSettings() {
    const def = { base: normalizeLoose(CONFIG.apiBase), key: String(CONFIG.apiKey || '').trim() };
    try {
      const raw = store.get('vocalis.server', '');
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o.base === 'string') return { base: normalizeLoose(o.base), key: String(o.key || '') };
      }
    } catch (e) { /* ignore corrupt value */ }
    return def;
  }

  const savedSpeed = parseFloat(store.get('vocalis.speed', '1'));
  const savedPitch = parseFloat(store.get('vocalis.pitch', '1'));

  const state = {
    engine: 'neural',
    server: loadServerSettings(),
    serverStatus: 'checking',      // unconfigured | checking | loading | online | offline
    serverInfo: null,
    voices: { cloud: [], neural: NEURAL_VOICES, device: [] },
    voiceQuery: '',
    voiceTopOnly: false,
    voice: {
      cloud: store.get('vocalis.voice.cloud', 'edge:en-US-AvaNeural'),
      neural: store.get('vocalis.voice.neural', 'af_heart'),
      device: store.get('vocalis.voice.device', ''),
    },
    speed: clamp(Number.isFinite(savedSpeed) ? savedSpeed : 1, 0.5, 2),
    pitch: clamp(Number.isFinite(savedPitch) ? savedPitch : 1, 0, 2),
    busy: false,
    userChoseEngine: false,
    abort: null,
    history: [],
    sampleIdx: 0,
    neuralProgressCb: null,
    studioMode: 'quick',
  };

  /* Creator project state (multi-scene, multi-voice script). Persisted locally. */
  const project = { title: '', scenes: [] };
  let projectDecodeCtx = null;

  let pollTimer = 0;
  let toastTimer = 0;

  /* ------------------------------------------------------------------ Voice audition */
  const preview = { audio: null, url: '', id: '', ctrl: null, btn: null, token: 0, device: false };

  function previewIcon(btn, playing, loading, playingIcon) {
    if (!btn) return;
    btn.classList.toggle('playing', !!playing);
    btn.classList.toggle('loading', !!loading);
    btn.disabled = false;
    btn.innerHTML = playing && playingIcon ? playingIcon : ICON_PLAY_SM;
    const label = playing ? 'Stop preview' : 'Preview voice';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
  function stopVoicePreview() {
    preview.token++;
    if (preview.ctrl) { try { preview.ctrl.abort(); } catch (e) { /* ignore */ } preview.ctrl = null; }
    if (preview.audio) {
      try { preview.audio.pause(); preview.audio.src = ''; } catch (e) { /* ignore */ }
      preview.audio = null;
    }
    if (preview.url) { try { URL.revokeObjectURL(preview.url); } catch (e) { /* ignore */ } preview.url = ''; }
    if (preview.device && 'speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
    if (preview.btn) previewIcon(preview.btn, false, false);
    preview.id = '';
    preview.btn = null;
    preview.device = false;
  }
  function previewTextFor(v) {
    const code = String((v && (v.group || v.language)) || 'en').toLowerCase().split(/[-_]/)[0];
    return PREVIEW_TEXTS[code] || PREVIEW_FALLBACK;
  }
  function cloudVoiceFor(v) {
    const cloud = state.voices.cloud || [];
    if (!cloud.length) return v;
    return cloud.find((x) => x.id === v.id)
      || cloud.find((x) => (x.name || '').toLowerCase() === (v.name || '').toLowerCase() && x.language === v.language)
      || cloud.find((x) => (x.name || '').toLowerCase() === (v.name || '').toLowerCase())
      || v;
  }
  async function togglePreview(v, btn, ev) {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (preview.id === v.id) { stopVoicePreview(); return; }
    stopVoicePreview();
    const token = ++preview.token;
    preview.id = v.id;
    preview.btn = btn;
    const text = previewTextFor(v);

    if (v.kind === 'device') {
      if (!('speechSynthesis' in window)) { stopVoicePreview(); showToast('Voice preview is not supported in this browser.'); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v.language || 'en-US';
      const sys = (window.speechSynthesis.getVoices() || []).find((x) => x.voiceURI === v.id || (x.name === v.name && (x.lang || '').toLowerCase() === (v.language || '').toLowerCase()))
        || (window.speechSynthesis.getVoices() || []).find((x) => x.name === v.name);
      if (sys) u.voice = sys;
      preview.device = true;
      previewIcon(btn, true, false, ICON_PAUSE_SM);
      const done = () => { if (preview.token === token) stopVoicePreview(); };
      u.onend = done;
      u.onerror = done;
      try { window.speechSynthesis.speak(u); } catch (e) { stopVoicePreview(); }
      return;
    }

    if (!state.server.base || !isCloudReachable()) {
      stopVoicePreview();
      showToast('Voice previews need the cloud server online. Connect the server first.');
      return;
    }
    const target = cloudVoiceFor(v);
    previewIcon(btn, true, true, ICON_PAUSE_SM);
    try {
      const ctrl = new AbortController();
      preview.ctrl = ctrl;
      const result = await generateCloud(text, target, 1, { signal: ctrl.signal, onProgress: () => {} });
      if (preview.token !== token) return;
      preview.ctrl = null;
      const url = URL.createObjectURL(result.blob);
      preview.url = url;
      const audio = new Audio(url);
      preview.audio = audio;
      previewIcon(btn, true, false, ICON_PAUSE_SM);
      const done = () => { if (preview.token === token) stopVoicePreview(); };
      audio.onended = done;
      audio.onerror = done;
      audio.play().catch(() => {
        if (preview.token !== token) return;
        stopVoicePreview();
        showToast('Tap the preview button again to hear this voice.');
      });
    } catch (err) {
      if (preview.token !== token) return;
      stopVoicePreview();
      if (err && err.name === 'AbortError') return;
      showToast(err && err.message ? err.message : 'Could not preview that voice.');
    }
  }

  /* ------------------------------------------------------------------ Small UI feedback */
  function showToast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 3400);
  }
  function showAlert(msg) { el.alertText.textContent = msg; el.alert.hidden = false; }
  function hideAlert() { el.alert.hidden = true; }

  /* ============================================================================
     CLOUD SERVER CONNECTIVITY
     ========================================================================== */
  function isBuiltInServer() {
    return !!state.server.base && state.server.base === normalizeLoose(CONFIG.apiBase);
  }
  async function authHeaders(extra) {
    const headers = Object.assign({}, extra || {});
    if (state.server.key) headers['X-API-Key'] = state.server.key;
    if (isBuiltInServer() && window.UlrionAuth && typeof window.UlrionAuth.getIdToken === 'function') {
      try {
        const token = await window.UlrionAuth.getIdToken(false);
        if (token) headers.Authorization = 'Bearer ' + token;
      } catch (e) { /* ignore token errors; request will 401 and prompt sign-in */ }
    }
    return headers;
  }
  function isCloudReachable() {
    return !!state.server.base && ['online', 'loading', 'checking'].indexOf(state.serverStatus) >= 0;
  }
  function resetPolling() { clearTimeout(pollTimer); pollTimer = 0; }

  async function fetchHealth(timeoutMs, outerSignal) {
    timeoutMs = timeoutMs || 7000;
    if (!state.server.base) return { status: 'unconfigured' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onOuter = () => ctrl.abort();
    if (outerSignal) {
      if (outerSignal.aborted) ctrl.abort();
      else outerSignal.addEventListener('abort', onOuter, { once: true });
    }
    try {
      const headers = await authHeaders({ Accept: 'application/json' });
      const res = await fetch(state.server.base + '/health', {
        signal: ctrl.signal, cache: 'no-store', headers,
      });
      let data = null;
      try { data = await res.json(); } catch (e) { /* not JSON */ }
      if (res.ok && data && (data.ready === true || data.status === 'ready')) return { status: 'online', data };
      if (data && data.status === 'loading') return { status: 'loading', data };
      if (res.status === 502 || res.status === 503 || res.status === 504) return { status: 'loading', http: res.status };
      if (res.status === 401 || res.status === 403) return { status: 'offline', error: 'auth' };
      return { status: 'offline', http: res.status };
    } catch (err) {
      if (outerSignal && outerSignal.aborted) return { status: 'aborted' };
      return { status: 'unreachable', error: err && err.name === 'AbortError' ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener('abort', onOuter);
    }
  }

  const STATUS_TEXT = {
    unconfigured: 'Connect cloud server',
    checking: 'Checking cloud server\u2026',
    loading: 'Cloud server waking\u2026',
    online: 'Cloud server online',
    offline: 'Cloud server offline',
    unreachable: "Can't reach cloud server",
  };
  const STATUS_DATA = { unconfigured: 'idle', checking: 'loading', loading: 'loading', online: 'online', offline: 'offline', unreachable: 'offline' };

  function setServerStatus(status, data) {
    state.serverStatus = status;
    if (data && typeof data === 'object' && !data.reason) state.serverInfo = data;
    if (data && data.reason) state.serverStatusReason = data.reason;
    else if (status !== 'offline' && status !== 'unreachable') state.serverStatusReason = '';
    el.statusPill.dataset.state = STATUS_DATA[status] || 'idle';
    el.statusText.textContent = STATUS_TEXT[status] || 'Cloud server';
    const reason = state.serverStatusReason ? ` (${state.serverStatusReason})` : '';
    el.statusPill.title = status === 'online' && state.serverInfo
      ? `Cloud server online (${state.serverInfo.model_name || 'Kokoro'} \u00b7 ${state.serverInfo.voice_count || '?'} voices) \u2014 click for status`
      : `Cloud server status${reason} \u2014 click for details`;
    if (el.footerApi) { el.footerApi.hidden = true; el.footerApi.removeAttribute('href'); }
    updateEngineUI();
  }

  function onServerOnline(data) {
    const wasOnline = state.serverStatus === 'online';
    resetPolling();
    setServerStatus('online', data);
    loadCloudVoices();
    const pref = store.get('vocalis.engine', '');
    if (!wasOnline && !state.busy && !state.userChoseEngine && state.engine !== 'cloud' && (pref === 'cloud' || pref === '')) {
      if (selectEngine('cloud', { user: false })) showToast('Cloud server is online — switched to the cloud engine.');
    } else {
      updateEngineUI();
    }
  }

  function startWakePolling(interval, maxMs) {
    if (pollTimer || !state.server.base) return;
    const expected = state.server.base;
    const endAt = Date.now() + (maxMs || 160000);
    const run = async () => {
      pollTimer = 0;
      if (Date.now() > endAt || state.server.base !== expected || state.serverStatus === 'online') return;
      const h = await fetchHealth(6500);
      if (state.server.base !== expected) return;
      if (h.status === 'online') { onServerOnline(h.data); return; }
      if (h.status === 'offline') { setServerStatus('offline'); return; }
      if (h.status === 'loading') setServerStatus('loading');
      if (Date.now() < endAt) pollTimer = setTimeout(run, interval);
      else if (state.serverStatus === 'loading') setServerStatus('offline');
    };
    pollTimer = setTimeout(run, interval);
  }

  async function loadCloudVoices() {
    if (!state.server.base || state.voices.cloud.length) return;
    const expected = state.server.base;
    try {
      const headers = await authHeaders({ Accept: 'application/json' });
      const res = await fetch(state.server.base + '/api/voices', { cache: 'no-store', headers });
      if (!res.ok) return;
      const data = await res.json();
      if (state.server.base !== expected) return;
      if (data && Array.isArray(data.voices) && data.voices.length) {
        state.voices.cloud = data.voices;
        if (state.engine === 'cloud') {
          ensureVoice();
          renderVoiceButton();
          updateHint();
          if (!el.voicePop.hidden) renderVoicePopover();
        }
        if (state.studioMode === 'project') renderProjectScenes();
        updatePresetActive();
      }
    } catch (e) { /* voices will be fetched again on next probe */ }
  }

  /* Wait until a sleeping server is ready. Throws on hard failure. */
  async function waitForServer(onProgress, signal) {
    const started = Date.now();
    while (true) {
      if (signal && signal.aborted) throw abortError();
      const elapsed = (Date.now() - started) / 1000;
      if (onProgress) onProgress(`Waking the cloud server\u2026 ${Math.floor(elapsed)}s`, Math.min(92, 8 + elapsed * 1.5));
      const h = await fetchHealth(6500, signal);
      if (signal && signal.aborted) throw abortError();
      if (h.status === 'online') { onServerOnline(h.data); return; }
      if (h.status === 'loading') {
        setServerStatus('loading');
      } else if (h.status === 'offline') {
        setServerStatus('offline', { reason: h.error === 'auth' ? 'API key rejected' : (h.http ? 'HTTP ' + h.http : '') });
        if (h.error === 'auth') throw new Error('The cloud server rejected the API key. Open the server settings (top-right) and update the key.');
        throw new Error('The cloud server is offline right now. Switch to \u201cIn-browser AI\u201d or try again shortly.');
      } else if (h.status === 'unreachable') {
        // A sleeping host may not answer for a bit, but DNS/network failures also look like this.
        if (elapsed > 45) {
          const reason = h.error === 'timeout' ? 'timeout' : 'network/DNS';
          setServerStatus('unreachable', { reason });
          const detail = isBuiltInServer()
            ? 'The speech server may be running, but this network/DNS can\u2019t reach it.'
            : `The server may be running, but this network/DNS can\u2019t resolve or reach ${state.server.base || 'the configured server'}.`;
          throw new Error(`Can\u2019t reach the cloud server (${reason}). ${detail} Try another network/DNS (e.g. 1.1.1.1), or switch to \u201cIn-browser AI\u201d.`);
        }
      }
      if (elapsed > 165) {
        setServerStatus('offline', { reason: 'wake timeout' });
        throw new Error('The cloud server did not wake up in time. Please try again shortly, or switch to \u201cIn-browser AI\u201d.');
      }
      await sleep(2500);
    }
  }

  /* ============================================================================
     ENGINES & VOICE PICKER
     ========================================================================== */
  const LANG_FLAGS = {
    en: '🇺🇸', hi: '🇮🇳', es: '🇪🇸', fr: '🇫🇷', de: '🇩🇪', it: '🇮🇹', pt: '🇧🇷', ja: '🇯🇵', zh: '🇨🇳',
    ar: '🇸🇦', ru: '🇷🇺', ko: '🇰🇷', nl: '🇳🇱', tr: '🇹🇷', pl: '🇵🇱', id: '🇮🇩', vi: '🇻🇳', th: '🇹🇭', uk: '🇺🇦',
    sv: '🇸🇪', da: '🇩🇰', fi: '🇫🇮', nb: '🇳🇴', no: '🇳🇴', cs: '🇨🇿', el: '🇬🇷', he: '🇮🇱', ro: '🇷🇴', hu: '🇭🇺',
    sk: '🇸🇰', bg: '🇧🇬', hr: '🇭🇷', ca: '🇪🇸', bn: '🇧🇩', ta: '🇮🇳', te: '🇮🇳', mr: '🇮🇳', gu: '🇮🇳', kn: '🇮🇳',
    ml: '🇮🇳', pa: '🇮🇳', ur: '🇵🇰', fa: '🇮🇷', sw: '🇰🇪', ms: '🇲🇾', fil: '🇵🇭', tl: '🇵🇭',
  };
  function flagForLang(lang) {
    const tag = String(lang || '').replace('_', '-');
    const base = (tag.split('-')[0] || '').toLowerCase();
    const region = (tag.split('-')[1] || '').toUpperCase();
    if (base === 'en') return ({ GB: '🇬🇧', AU: '🇦🇺', IN: '🇮🇳', CA: '🇨🇦', NZ: '🇳🇿', ZA: '🇿🇦', IE: '🇮🇪' })[region] || '🇺🇸';
    if (base === 'pt') return region === 'PT' ? '🇵🇹' : '🇧🇷';
    if (base === 'es') return region === 'MX' ? '🇲🇽' : (region === 'AR' ? '🇦🇷' : '🇪🇸');
    if (base === 'fr') return region === 'CA' ? '🇨🇦' : '🇫🇷';
    if (base === 'zh') return region === 'TW' ? '🇹🇼' : '🇨🇳';
    return LANG_FLAGS[base] || '🌐';
  }
  let intlDisplayNames = null;
  function languageDisplayName(lang) {
    const tag = String(lang || '').replace('_', '-');
    try {
      if (!intlDisplayNames && typeof Intl !== 'undefined' && Intl.DisplayNames) {
        intlDisplayNames = new Intl.DisplayNames(['en'], { type: 'language' });
      }
      if (intlDisplayNames) {
        const n = intlDisplayNames.of(tag);
        if (n && n.toLowerCase() !== tag.toLowerCase()) return n.replace(/\b\w/g, (c) => c.toUpperCase());
      }
    } catch (e) { /* fall through */ }
    return tag || 'Unknown';
  }

  function refreshDeviceVoices() {
    if (!('speechSynthesis' in window)) { state.voices.device = []; return; }
    let raw = [];
    try { raw = speechSynthesis.getVoices() || []; } catch (e) { raw = []; }
    const seen = new Set();
    const list = [];
    raw.forEach((v) => {
      const id = v.voiceURI || (v.name + '|' + v.lang);
      if (!id || seen.has(id)) return;
      seen.add(id);
      const lang = v.lang || 'en-US';
      list.push({
        id, raw: v, name: v.name || 'System voice', language: lang, language_name: languageDisplayName(lang),
        flag: flagForLang(lang), gender: 'system', kind: 'device', top: false,
      });
    });
    list.sort((a, b) => a.language_name.localeCompare(b.language_name) || a.name.localeCompare(b.name));
    state.voices.device = list;
    if (state.engine === 'device') {
      ensureVoice();
      renderVoiceButton();
      if (!el.voicePop.hidden) renderVoicePopover();
      if (state.studioMode === 'project') renderProjectScenes();
    }
  }

  function pickDefaultDeviceVoice(list) {
    const score = (v) => {
      let s = 0;
      const n = v.name.toLowerCase();
      if (/natural|neural|online/.test(n)) s += 4;
      if (/google/.test(n)) s += 3;
      if (/^en/i.test(v.language)) s += 2;
      if (v.raw && v.raw.default) s += 1;
      if (v.raw && v.raw.localService === false) s += 1;
      return s;
    };
    return list.slice().sort((a, b) => score(b) - score(a))[0];
  }

  function getEngineVoices(engine) { return state.voices[engine] || []; }

  function currentVoice() {
    const list = getEngineVoices(state.engine);
    const id = state.voice[state.engine];
    return list.find((v) => v.id === id) || list[0] || null;
  }

  function defaultVoiceFor(engine, list) {
    if (!list || !list.length) return null;
    const preferred = engine === 'cloud'
      ? ['edge:en-US-AvaNeural', 'edge:en-US-AriaNeural', 'edge:en-US-AndrewNeural', 'edge:en-US-JennyNeural']
      : ['af_heart', 'af_bella'];
    for (let i = 0; i < preferred.length; i++) {
      const hit = list.find((v) => v.id === preferred[i]);
      if (hit) return hit;
    }
    return list[0];
  }

  function ensureVoice() {
    const engine = state.engine;
    const list = getEngineVoices(engine);
    const cur = state.voice[engine];
    if (cur && list.some((v) => v.id === cur)) return;
    if (!list.length) return;
    const pick = engine === 'device' ? pickDefaultDeviceVoice(list) : defaultVoiceFor(engine, list);
    if (!pick) return;
    state.voice[engine] = pick.id;
    store.set('vocalis.voice.' + engine, pick.id);
  }

  function selectEngine(engine, opts) {
    opts = opts || {};
    const user = opts.user !== false;
    if (['cloud', 'neural', 'device'].indexOf(engine) < 0) engine = 'neural';
    if (engine === 'cloud' && !isCloudReachable()) {
      if (user) {
        showToast(state.server.base ? 'Cloud server is unreachable — check its URL in the settings.' : 'No cloud server yet — add one to unlock remote voices.');
        openServerDialog();
      }
      return false;
    }
    if (engine === 'neural' && !window.WebAssembly) {
      if (user) showToast('This browser can’t run the in-browser AI engine (WebAssembly is missing). Try Device voices or the cloud server.');
      return false;
    }
    if (engine === 'device' && !('speechSynthesis' in window)) {
      if (user) showToast('This browser doesn’t support device speech synthesis. Try In-browser AI instead.');
      return false;
    }
    state.engine = engine;
    if (user) { state.userChoseEngine = true; store.set('vocalis.engine', engine); }
    if (engine === 'cloud' && state.server.base && !state.voices.cloud.length) loadCloudVoices();
    ensureVoice();
    renderVoiceButton();
    updateEngineUI();
    updateHint();
    updatePresetActive();
    if (state.studioMode === 'project') renderProjectScenes();
    if (!el.voicePop.hidden) renderVoicePopover();
    return true;
  }

  function updateEngineUI() {
    $$('.seg', el.engineButtons).forEach((btn) => {
      const on = btn.dataset.engine === state.engine;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const cloudOk = isCloudReachable();
    const cloudBtn = el.engineButtons.querySelector('[data-engine="cloud"]');
    if (cloudBtn) cloudBtn.classList.toggle('offline', !cloudOk);
    let badge = '';
    if (state.serverStatus === 'loading' || state.serverStatus === 'checking') badge = cloudOk ? 'waking' : '';
    if (state.serverStatus === 'offline' || state.serverStatus === 'unconfigured') badge = 'offline';
    el.cloudBadge.hidden = !badge;
    el.cloudBadge.textContent = badge;
    el.pitchControl.hidden = state.engine !== 'device';
  }

  const ENGINE_HINT = {
    cloud: () => `Runs on the Ulrion Voice cloud server — ${state.voices.cloud.length || '350+'} neural voices, no load on your device.`,
    neural: () => 'Runs entirely in your browser — the first generation downloads the ~90 MB model once.',
    device: () => 'Uses your device’s built-in voices — instant, private and works offline.',
  };
  function updateHint() {
    if (!el.hint) return;
    if (state.studioMode === 'project') {
      const tail = ` <span class="kbd-tip">· <kbd>${MOD_KEY}</kbd> + <kbd>Enter</kbd></span>`;
      if (state.engine === 'device') {
        el.hint.innerHTML = `Device voices can’t be recorded into a WAV — switch to Cloud server or In-browser AI to generate the project.${tail}`;
      } else {
        el.hint.innerHTML = `Scenes are generated one by one and stitched into a single WAV file.${tail}`;
      }
      return;
    }
    const fn = ENGINE_HINT[state.engine];
    el.hint.innerHTML = `${fn ? fn() : ''} <span class="kbd-tip">· <kbd>${MOD_KEY}</kbd> + <kbd>Enter</kbd></span>`;
  }

  function isFavVoice(id) { return !!(window.UlrionAuth && window.UlrionAuth.isFavourite && window.UlrionAuth.isFavourite(id)); }

  async function toggleFavVoice(id, btn) {
    if (!window.UlrionAuth || !window.UlrionAuth.isSignedIn()) { if (window.UlrionAuth) window.UlrionAuth.requireAuth(); return; }
    if (btn) btn.disabled = true;
    const res = await window.UlrionAuth.toggleFavourite(id);
    if (btn) btn.disabled = false;
    if (res && res.ok) {
      syncFavButtons();
      renderVoiceButton();
      showToast(res.favourite ? 'Saved to favourites.' : 'Removed from favourites.', 2200);
    }
  }

  function syncFavButtons() {
    $$('.fav-toggle').forEach((btn) => {
      const on = isFavVoice(btn.dataset.favId);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? 'Remove from favourites' : 'Save to favourites');
      btn.title = on ? 'Remove from favourites' : 'Save to favourites';
    });
    const p = document.getElementById('btn-fav-player');
    if (p) p.hidden = !!(Player.item && Player.item.projectTitle);
    if (p && Player.item && Player.item.voice && !Player.item.projectTitle) {
      const on = isFavVoice(Player.item.voice.id);
      p.classList.toggle('active', on);
      p.setAttribute('aria-pressed', on ? 'true' : 'false');
      const lbl = document.getElementById('fav-player-label');
      if (lbl) lbl.textContent = on ? 'Favourited' : 'Favourite';
    }
  }

  function renderVoiceButton() {
    const v = currentVoice();
    if (!v) {
      el.voiceAvatar.textContent = '--';
      el.voiceAvatar.style.setProperty('--h', '265');
      el.voiceAvatar.style.opacity = '0.55';
      el.voiceName.textContent = state.engine === 'device' ? 'System voices' : 'No voices yet';
      el.voiceSub.textContent = state.engine === 'device' ? 'No device voices detected' : (state.engine === 'cloud' ? 'Cloud server not connected' : 'Loading...');
      return;
    }
    el.voiceAvatar.style.opacity = '1';
    setAvatar(el.voiceAvatar, v.id, v.name);
    const fav = isFavVoice(v.id) ? ' ♥' : '';
    el.voiceName.textContent = v.name;
    el.voiceSub.textContent = v.kind === 'device'
      ? v.language_name + ' · System voice' + fav
      : v.kind === 'edge'
        ? v.language_name + ' · Edge Neural' + fav
        : v.language_name + ' · ' + (v.gender === 'female' ? 'Female' : 'Male') + fav;
    updatePresetActive();
  }

  function getRecentVoiceIds(engine) {
    const raw = store.get('vocalis.recentVoices.' + (engine || state.engine), []);
    return Array.isArray(raw) ? raw.filter(Boolean).slice(0, 8) : [];
  }
  function pushRecentVoice(engine, id) {
    if (!id) return;
    const key = 'vocalis.recentVoices.' + (engine || state.engine);
    const list = getRecentVoiceIds(engine).filter((x) => x !== id);
    list.unshift(id);
    store.set(key, list.slice(0, 8));
  }

  function renderVoicePopover() {
    stopVoicePreview();
    const list = getEngineVoices(state.engine);
    const selectedId = state.voice[state.engine];
    el.voicePop.replaceChildren();

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'voice-pop-empty';
      if (state.engine === 'device') {
        empty.innerHTML = '<b>No system voices found.</b><br>Your browser or operating system isn\'t exposing any speech voices. Try “In-browser AI” instead.';
      } else if (state.engine === 'cloud') {
        empty.textContent = 'Voices haven\'t loaded yet. Give it a second and open this list again.';
      } else {
        empty.textContent = 'No voices available.';
      }
      el.voicePop.append(empty);
      return;
    }

    // Build groups (favourites + recently used first when present)
    const recentIds = getRecentVoiceIds(state.engine);
    const recentList = recentIds.map((id) => list.find((v) => v.id === id)).filter(Boolean);
    const favList = list.filter((v) => isFavVoice(v.id));
    const groups = new Map();
    if (favList.length) groups.set('__fav__', { flag: '\u2665', name: 'Favourites', items: favList, fav: true });
    if (recentList.length) groups.set('__recent__', { flag: '\u21BA', name: 'Recently used', items: recentList, recent: true });
    list.forEach((v) => {
      const key = v.group || v.language;
      if (!groups.has(key)) groups.set(key, { flag: v.group_flag || v.flag, name: v.group_name || v.language_name, items: [] });
      groups.get(key).items.push(v);
    });

    const frag = document.createDocumentFragment();
    let filterInput = null;
    let langSelect = null;
    let noResults = null;
    let topToggle = null;
    if (list.length > 12) {
      const searchWrap = document.createElement('div');
      searchWrap.className = 'voice-search voice-search-row';

      filterInput = document.createElement('input');
      filterInput.type = 'search';
      filterInput.autocomplete = 'off';
      filterInput.spellcheck = false;
      filterInput.placeholder = 'Search ' + list.length + ' voices \u2014 name, accent, language\u2026';
      filterInput.setAttribute('aria-label', 'Search voices');
      filterInput.value = state.voiceQuery || '';

      langSelect = document.createElement('select');
      langSelect.className = 'voice-lang-filter';
      langSelect.setAttribute('aria-label', 'Filter by language');
      const optAll = document.createElement('option');
      optAll.value = 'all';
      optAll.textContent = 'All languages';
      langSelect.append(optAll);
      const seen = new Set();
      list.forEach((v) => {
        const code = (v.group || v.language || 'other').toLowerCase();
        if (seen.has(code)) return;
        seen.add(code);
        const o = document.createElement('option');
        o.value = code;
        o.textContent = (v.group_flag || v.flag || '') + ' ' + (v.group_name || v.language_name || code);
        langSelect.append(o);
      });
      langSelect.value = state.voiceLangFilter || 'all';
      if (langSelect.value !== 'all' && !seen.has(langSelect.value)) langSelect.value = 'all';

      topToggle = document.createElement('button');
      topToggle.type = 'button';
      topToggle.className = 'voice-top-filter' + (state.voiceTopOnly ? ' active' : '');
      topToggle.setAttribute('aria-pressed', state.voiceTopOnly ? 'true' : 'false');
      topToggle.textContent = '\u2605 Top picks';
      topToggle.title = 'Show only the most natural, top-rated voices';

      searchWrap.append(filterInput, langSelect, topToggle);
      el.voicePop.append(searchWrap);

      noResults = document.createElement('div');
      noResults.className = 'voice-empty-filter';
      noResults.hidden = true;
      noResults.textContent = 'No voices match that filter.';
      el.voicePop.append(noResults);
    }

    groups.forEach((group) => {
      const section = document.createElement('div');
      section.className = 'voice-group' + (group.fav ? ' fav-group' : '') + (group.recent ? ' recent-group' : '');

      const head = document.createElement('div');
      head.className = 'voice-group-title';
      const flagEl = document.createElement('span');
      flagEl.textContent = group.flag || '\u2022';
      const nameEl = document.createElement('span');
      nameEl.textContent = group.name;
      const countEl = document.createElement('span');
      countEl.textContent = group.items.length + ' voice' + (group.items.length === 1 ? '' : 's');
      countEl.style.cssText = 'margin-left:auto;letter-spacing:0;text-transform:none;font-weight:500;';
      head.append(flagEl, nameEl, countEl);
      section.append(head);

      const grid = document.createElement('div');
      grid.className = 'voice-grid';
      group.items.forEach((v) => {
        const selected = v.id === selectedId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'voice-item' + (selected ? ' selected' : '');
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
        btn.dataset.voiceId = v.id;
        btn.dataset.search = [v.name, v.language_name, v.group_name || '', v.provider || '', v.gender, v.top ? 'top natural popular' : '', isFavVoice(v.id) ? 'favourite favorite' : ''].join(' ').toLowerCase();
        btn.dataset.lang = ((v.group || v.language || 'other') + '').toLowerCase();
        btn.dataset.top = v.top ? '1' : '0';
        btn.title = v.name + ' \u2014 ' + v.language_name + (v.provider ? ' \u00b7 ' + v.provider : '');

        const av = document.createElement('span');
        av.className = 'voice-avatar';
        setAvatar(av, v.id, v.name);

        const meta = document.createElement('span');
        meta.className = 'vi-meta';
        const nm = document.createElement('span');
        nm.className = 'vi-name';
        const nmText = document.createElement('span');
        nmText.textContent = v.name;
        nm.append(nmText);
        if (v.top) {
          const star = document.createElement('span');
          star.className = 'vi-star';
          star.textContent = '\u2605 Top';
          nm.append(star);
        }
        const sub = document.createElement('span');
        sub.className = 'vi-sub';
        const genderText = v.gender === 'female' ? 'Female' : 'Male';
        sub.textContent = v.kind === 'device'
          ? 'System voice'
          : v.kind === 'edge' ? (genderText + ' \u00b7 Edge Neural') : genderText;
        meta.append(nm, sub);

        const actions = document.createElement('span');
        actions.className = 'vi-actions';
        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'vi-preview';
        previewBtn.setAttribute('aria-label', 'Preview voice');
        previewBtn.title = 'Preview voice';
        previewBtn.innerHTML = ICON_PLAY_SM;
        previewBtn.addEventListener('click', (e) => togglePreview(v, previewBtn, e));
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'fav-toggle' + (isFavVoice(v.id) ? ' active' : '');
        favBtn.dataset.favId = v.id;
        favBtn.setAttribute('aria-pressed', isFavVoice(v.id) ? 'true' : 'false');
        favBtn.setAttribute('aria-label', isFavVoice(v.id) ? 'Remove from favourites' : 'Save to favourites');
        favBtn.title = isFavVoice(v.id) ? 'Remove from favourites' : 'Save to favourites';
        favBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 21s-7-4.4-9.3-9A5.5 5.5 0 0 1 12 6.6 5.5 5.5 0 0 1 21.3 12c-2.3 4.6-9.3 9-9.3 9Z"/></svg>';
        favBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleFavVoice(v.id, favBtn); });
        const check = document.createElement('span');
        check.className = 'vi-check';
        check.innerHTML = ICON_CHECK;
        actions.append(previewBtn, favBtn, check);

        btn.append(av, meta, actions);
        btn.addEventListener('click', () => chooseVoice(v.id));
        grid.append(btn);
      });
      section.append(grid);
      frag.append(section);
    });
    el.voicePop.append(frag);

    const applyFilter = () => {
      if (filterInput) state.voiceQuery = filterInput.value;
      if (langSelect) state.voiceLangFilter = langSelect.value || 'all';
      const terms = (state.voiceQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const lang = (state.voiceLangFilter || 'all').toLowerCase();
      let shown = 0;
      $$('.voice-group', el.voicePop).forEach((section) => {
        let any = false;
        $$('.voice-item', section).forEach((item) => {
          const hay = item.dataset.search || '';
          const itemLang = (item.dataset.lang || '').toLowerCase();
          const match = (!terms.length || terms.every((t) => hay.indexOf(t) >= 0)) && (lang === 'all' || itemLang === lang)
            && (!state.voiceTopOnly || item.dataset.top === '1');
          item.hidden = !match;
          if (match) { any = true; shown++; }
        });
        section.hidden = !any;
      });
      if (noResults) noResults.hidden = shown > 0;
    };
    if (filterInput) filterInput.addEventListener('input', applyFilter);
    if (langSelect) langSelect.addEventListener('change', applyFilter);
    if (topToggle) topToggle.addEventListener('click', () => {
      state.voiceTopOnly = !state.voiceTopOnly;
      topToggle.classList.toggle('active', state.voiceTopOnly);
      topToggle.setAttribute('aria-pressed', state.voiceTopOnly ? 'true' : 'false');
      applyFilter();
    });
    applyFilter();
  }

  function toggleVoicePopover(force) {
    const open = typeof force === 'boolean' ? force : el.voicePop.hidden;
    if (open) {
      stopProjectPreview();
      if (state.engine === 'cloud' && !state.voices.cloud.length && state.server.base) loadCloudVoices();
      renderVoicePopover();
      el.voicePop.hidden = false;
      if (el.studioCard) el.studioCard.classList.add('voice-open');
      el.voiceBtn.setAttribute('aria-expanded', 'true');
      const sel = el.voicePop.querySelector('.voice-item.selected');
      if (sel) el.voicePop.scrollTop = Math.max(0, sel.offsetTop - 90);
    } else {
      state.voiceQuery = '';
      state.voiceTopOnly = false;
      stopVoicePreview();
      el.voicePop.hidden = true;
      if (el.studioCard) el.studioCard.classList.remove('voice-open');
      el.voiceBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function chooseVoice(id) {
    const engine = state.engine;
    state.voice[engine] = id;
    store.set('vocalis.voice.' + engine, id);
    pushRecentVoice(engine, id);
    renderVoiceButton();
    $$('.voice-item', el.voicePop).forEach((node) => {
      const on = node.dataset.voiceId === id;
      node.classList.toggle('selected', on);
      node.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    toggleVoicePopover(false);
    el.voiceBtn.focus();
  }

  /* ============================================================================
     TEXTAREA, COUNTER & SLIDERS
     ========================================================================== */
  function updateCounter() {
    const n = el.textarea.value.length;
    el.charCount.textContent = n.toLocaleString('en-US');
    el.counter.classList.toggle('warn', n > MAX_CHARS * 0.9);
    el.counter.classList.toggle('max', n >= MAX_CHARS);
  }
  function saveDraft() { store.set('vocalis.text', el.textarea.value); }

  function fmtSpeed(v) { return (Math.round(v * 100) / 100) + '×'; }
  function syncSpeedUI() {
    el.speed.value = String(state.speed);
    el.speedValue.textContent = fmtSpeed(state.speed);
    setRangeFill(el.speed, ((state.speed - 0.5) / 1.5) * 100);
  }
  function syncPitchUI() {
    el.pitch.value = String(state.pitch);
    el.pitchValue.textContent = state.pitch.toFixed(1);
    setRangeFill(el.pitch, (state.pitch / 2) * 100);
  }

  /* ============================================================================
     GENERATION — shared busy state, cloud engine, in-browser AI engine
     ========================================================================== */
  let lastBusyLabel = '';
  let lastBusyPct = -1;

  function setBusy(busy, label, pct) {
    if (busy) {
      state.busy = true;
      el.generate.disabled = true;
      el.generate.classList.add('is-busy');
      el.genIdle.hidden = true;
      el.genBusy.hidden = false;
      if (label != null && label !== lastBusyLabel) { el.genBusyText.textContent = label; lastBusyLabel = label; }
      if (pct != null) {
        const p = clamp(pct, 0, 100);
        if (p === 100 || Math.abs(p - lastBusyPct) >= 0.5) { el.generate.style.setProperty('--p', p + '%'); lastBusyPct = p; }
      }
      el.cancel.hidden = false;
      el.generate.setAttribute('aria-busy', 'true');
    } else {
      state.busy = false;
      el.generate.disabled = false;
      el.generate.classList.remove('is-busy');
      el.genIdle.hidden = false;
      el.genBusy.hidden = true;
      el.cancel.hidden = true;
      el.generate.style.setProperty('--p', '0%');
      el.generate.setAttribute('aria-busy', 'false');
      lastBusyLabel = '';
      lastBusyPct = -1;
    }
  }

  /* ---------------------------------------------------------------- Cloud engine */
  async function generateCloud(text, voice, speed, opts) {
    const signal = opts.signal;
    const onProgress = opts.onProgress;
    if (!state.server.base) {
      throw new Error('No cloud server is connected yet. Click the status pill in the top-right corner to add one, or switch to “In-browser AI”.');
    }
    let woke = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (signal.aborted) throw abortError();
      onProgress(woke ? 'Generating on the cloud server…' : 'Contacting the cloud server…', woke ? 24 : 8);

      let res;
      try {
        const headers = await authHeaders({ 'Content-Type': 'application/json', Accept: 'audio/wav' });
        res = await fetch(state.server.base + '/api/tts', {
          method: 'POST',
          signal,
          headers,
          body: JSON.stringify({ text, voice: voice.id, speed }),
        });
      } catch (err) {
        if ((err && err.name === 'AbortError') || signal.aborted) throw abortError();
        // Network error — the server may simply be asleep. Wait for it once, then retry.
        if (!woke) {
          if (state.serverStatus !== 'loading') setServerStatus('loading');
          await waitForServer(onProgress, signal);
          woke = true;
          continue;
        }
        setServerStatus('offline');
        throw new Error('Could not reach the cloud server. It may be offline — switch to “In-browser AI” and try again.');
      }

      if (res.ok) {
        const blob = await res.blob();
        if (!blob.size) throw new Error('The cloud server returned an empty audio file.');
        const dur = parseFloat(res.headers.get('X-Duration-Seconds') || '0') || null;
        if (state.serverStatus !== 'online') setServerStatus('online');
        return { blob, duration: dur };
      }

      let detail = '';
      try {
        const j = await res.json();
        if (j && typeof j.detail === 'string') detail = j.detail;
      } catch (e) { /* not JSON */ }

      if (res.status === 502 || res.status === 503 || res.status === 504) {
        setServerStatus('loading');
        if (attempt < 3) {
          await waitForServer(onProgress, signal);
          woke = true;
          continue;
        }
        throw new Error('The cloud server is still starting up. Please try again in a moment, or switch to “In-browser AI”.');
      }
      if (res.status === 401) {
        if (window.UlrionAuth && typeof window.UlrionAuth.openSignIn === 'function') {
          try { window.UlrionAuth.openSignIn('signin'); } catch (e) { /* ignore */ }
        }
        throw new Error(detail || 'Please sign in again to use the cloud server.');
      }
      if (res.status === 403) throw new Error(detail || 'This account is not allowed to use the cloud server.');
      if (res.status === 429) throw new Error(detail || 'Too many requests. Please wait a moment and try again.');
      if (res.status === 422) throw new Error(detail || 'The cloud server could not process that request.');
      throw new Error(detail ? `Cloud server error: ${detail}` : `The cloud server returned an error (HTTP ${res.status}).`);
    }
    throw new Error('The cloud server is not responding. Please try again shortly.');
  }

  /* ---------------------------------------------------------------- In-browser AI engine (kokoro-js) */
  let neuralTTS = null;
  let neuralLoadPromise = null;

  function emitNeural(label, pct) {
    const cb = state.neuralProgressCb;
    if (cb && state.busy) cb(label, pct);
  }

  async function getNeuralTTS(onProgress) {
    state.neuralProgressCb = onProgress;
    if (neuralTTS) return neuralTTS;
    if (!neuralLoadPromise) {
      neuralLoadPromise = (async () => {
        emitNeural('Loading the Kokoro AI engine…', 3);
        const lib = await import(NEURAL_CDN);
        emitNeural('Downloading the voice model (one-time)…', 6);
        const files = new Map();
        const tts = await lib.KokoroTTS.from_pretrained(NEURAL_MODEL, {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (p) => {
            if (!p) return;
            if (p.status === 'progress' && p.total) {
              files.set(p.file || 'model', { loaded: p.loaded || 0, total: p.total });
              let loaded = 0, total = 0;
              files.forEach((f) => { loaded += f.loaded; total += f.total; });
              // Keep small metadata files from flashing "100%" before the real
              // model download (tens of MB) has even begun.
              const denom = Math.max(total, 64 * 1024 * 1024);
              const frac = total ? Math.min(0.99, loaded / denom) : 0;
              emitNeural(`Downloading the voice model… ${Math.round(frac * 100)}%`, 6 + frac * 58);
            } else if (p.status === 'ready') {
              emitNeural('Preparing the voice model…', 66);
            }
          },
        });
        neuralTTS = tts;
        return tts;
      })().catch((err) => {
        neuralLoadPromise = null;
        throw err;
      });
    }
    return neuralLoadPromise;
  }

  /* Split long text into sentence-aligned pieces small enough for one Kokoro pass. */
  function splitForNeural(text, maxLen) {
    const normalized = String(text).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
    const raw = normalized.match(/[^.!?…\n]+[.!?…]*\s*|\n+/g) || [normalized];
    const sentences = raw.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const chunks = [];
    let cur = '';
    sentences.forEach((sentence) => {
      let s = sentence;
      while (s.length > maxLen) {
        let cut = s.lastIndexOf(', ', maxLen);
        if (cut < maxLen * 0.4) cut = s.lastIndexOf(' ', maxLen);
        if (cut < maxLen * 0.4) cut = maxLen;
        const head = s.slice(0, cut).trim();
        if (head) {
          if (cur) { chunks.push(cur); cur = ''; }
          chunks.push(head);
        }
        s = s.slice(cut).trim();
      }
      if (!s) return;
      if (cur && (cur + ' ' + s).length > maxLen) { chunks.push(cur); cur = s; }
      else cur = cur ? cur + ' ' + s : s;
    });
    if (cur) chunks.push(cur);
    return chunks;
  }

  function encodeWav(samples, sampleRate, gain) {
    gain = gain || 1;
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++, off += 2) {
      const s = Math.max(-1, Math.min(1, samples[i] * gain));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buffer], { type: 'audio/wav' });
  }

  async function generateNeural(text, voice, speed, opts) {
    const signal = opts.signal;
    const onProgress = opts.onProgress;
    if (!window.WebAssembly) throw new Error('Your browser does not support WebAssembly, which the in-browser engine needs. Try “Device voices” or connect a cloud server.');
    const report = (label, pct) => { if (!signal.aborted) onProgress(label, pct); };

    const tts = await getNeuralTTS(report);
    if (signal.aborted) throw abortError();

    const chunks = splitForNeural(text, NEURAL_CHUNK);
    if (!chunks.length) throw new Error('There was nothing to synthesize in that text.');

    const parts = [];
    let sampleRate = 24000;
    for (let i = 0; i < chunks.length; i++) {
      if (signal.aborted) throw abortError();
      report(`Synthesizing speech · part ${i + 1} of ${chunks.length}`, 68 + (i / chunks.length) * 27);
      const result = await tts.generate(chunks[i], { voice: voice.id, speed });
      if (signal.aborted) throw abortError();
      const data = result && result.audio;
      if (!data || !data.length) continue;
      sampleRate = result.sampling_rate || sampleRate;
      parts.push(data);
      report(`Synthesizing speech · part ${i + 1} of ${chunks.length}`, 68 + ((i + 1) / chunks.length) * 27);
    }
    if (!parts.length) throw new Error('The model did not produce any audio for that text. Try different wording.');

    report('Finishing the audio file…', 97);
    let totalLen = 0;
    parts.forEach((p) => { totalLen += p.length; });
    const merged = new Float32Array(totalLen);
    let offset = 0;
    parts.forEach((p) => { merged.set(p, offset); offset += p.length; });

    let peak = 0;
    for (let i = 0; i < merged.length; i++) { const a = Math.abs(merged[i]); if (a > peak) peak = a; }
    const gain = peak > 1e-4 ? 0.95 / peak : 1;
    const blob = encodeWav(merged, sampleRate, gain);
    return { blob, duration: merged.length / sampleRate };
  }

  function friendlyError(err, engine) {
    const msg = (err && err.message) ? err.message : String(err);
    if (/dynamically imported|importing a module|failed to fetch|networkerror|load failed|importing/i.test(msg) && engine === 'neural') {
      return 'Could not load the in-browser AI engine. Check your internet connection (the model is fetched once from Hugging Face), or switch to “Cloud server” / “Device voices”.';
    }
    if (/out of memory|allocation failed|array buffer/i.test(msg)) {
      return 'Your browser ran out of memory while running the AI model. Close some other tabs, or switch to “Cloud server” / “Device voices”.';
    }
    return msg.length > 420 ? msg.slice(0, 420) + '…' : msg;
  }

  /* ============================================================================
     CREATOR STUDIO — presets, multi-scene projects
     ========================================================================== */
  const PROJECT_DEFAULT_PAUSE = 0.8;
  const PAUSE_CHOICES = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
  const EXAMPLE_PROJECT = {
    title: 'YouTube short — Creator Studio demo',
    scenes: [
      {
        text: 'Stop scrolling — this is the one AI voice trick nobody told you about.',
        voices: { cloud: 'edge:en-US-AvaNeural', neural: 'af_heart' }, pause: 0.4,
      },
      {
        text: 'In the next thirty seconds, I\u2019ll show you how creators turn plain scripts into studio-quality voiceovers \u2014 without a microphone, and without spending a rupee.',
        voices: { cloud: 'edge:en-US-AndrewNeural', neural: 'am_michael' }, pause: 0.6,
      },
      {
        text: 'Write your script, pick a voice, and download your voiceover in seconds. Try Ulrion Voice free today.',
        voices: { cloud: 'edge:en-US-JennyNeural', neural: 'af_nicole' }, pause: 0.5,
      },
    ],
  };
  const SCENE_ICONS = {
    up: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5.4v13.2a.8.8 0 0 0 1.2.7l10.6-6.6a.8.8 0 0 0 0-1.4L9.2 4.7A.8.8 0 0 0 8 5.4Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  };

  const projectPreview = { token: 0, audio: null, url: '', ctrl: null, btn: null, sceneId: '', device: false, utter: null };

  function countWords(text) {
    const m = String(text || '').trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  /* ---------------------------------------------------------------- Creator presets */
  function renderPresets() {
    if (!el.presetRow) return;
    const frag = document.createDocumentFragment();
    CREATOR_PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip';
      btn.dataset.preset = p.id;
      btn.title = p.label + ' \u2014 ' + p.tone;
      const b = document.createElement('b');
      b.textContent = p.label;
      const s = document.createElement('small');
      s.textContent = p.tone;
      btn.append(b, s);
      btn.addEventListener('click', () => applyPreset(p.id));
      frag.append(btn);
    });
    el.presetRow.replaceChildren(frag);
    updatePresetActive();
  }

  function applyPreset(id) {
    const p = CREATOR_PRESETS.find((x) => x.id === id);
    if (!p) return;
    state.speed = p.speed;
    syncSpeedUI();
    store.set('vocalis.speed', String(state.speed));
    // Store the matching voice for both AI engines so switching engines keeps the style.
    state.voice.cloud = p.edge;
    state.voice.neural = p.kokoro;
    store.set('vocalis.voice.cloud', p.edge);
    store.set('vocalis.voice.neural', p.kokoro);
    if (state.engine === 'cloud' && state.server.base && !state.voices.cloud.length) loadCloudVoices();
    ensureVoice();
    renderVoiceButton();
    updatePresetActive();
    if (state.engine === 'device') {
      showToast('Preset saved for Cloud server & In-browser AI \u2014 device voices keep their own style. Pick a preset after switching engines.', 3600);
    } else {
      showToast('Preset applied: ' + p.label + ' \u00b7 ' + p.tone + '.', 2600);
    }
  }

  function updatePresetActive() {
    if (!el.presetRow) return;
    $$('.preset-chip', el.presetRow).forEach((chip) => {
      const p = CREATOR_PRESETS.find((x) => x.id === chip.dataset.preset);
      let on = false;
      if (p) {
        const sameSpeed = Math.abs(state.speed - p.speed) < 0.011;
        if (state.engine === 'cloud') on = sameSpeed && state.voice.cloud === p.edge;
        else if (state.engine === 'neural') on = sameSpeed && state.voice.neural === p.kokoro;
      }
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------------------------------------------------------------- Project state */
  function makeScene(seed) {
    seed = seed || {};
    const voices = Object.assign({ cloud: '', neural: '', device: '' }, seed.voices || {});
    if (!voices.cloud) voices.cloud = state.voice.cloud || '';
    if (!voices.neural) voices.neural = state.voice.neural || '';
    if (!voices.device) voices.device = state.voice.device || '';
    const pause = Number(seed.pause);
    return {
      id: typeof seed.id === 'string' && seed.id ? seed.id : uid(),
      text: typeof seed.text === 'string' ? seed.text.slice(0, MAX_CHARS) : '',
      voices,
      pause: isFinite(pause) ? clamp(pause, 0, 10) : PROJECT_DEFAULT_PAUSE,
    };
  }

  function loadProject() {
    project.title = '';
    project.scenes = [];
    const raw = store.get('vocalis.project', '');
    if (raw) {
      try {
        const data = JSON.parse(raw);
        if (data && typeof data === 'object') {
          project.title = typeof data.title === 'string' ? data.title.slice(0, 80) : '';
          if (Array.isArray(data.scenes)) {
            project.scenes = data.scenes.slice(0, PROJECT_SCENE_LIMIT).map((s) => makeScene(s || {}));
          }
        }
      } catch (e) { /* corrupted save — start fresh */ }
    }
    if (!project.scenes.length) project.scenes = [makeScene(), makeScene()];
    if (el.projectTitle) el.projectTitle.value = project.title;
  }

  function saveProject() {
    try {
      store.set('vocalis.project', JSON.stringify({
        title: project.title,
        scenes: project.scenes.map((s) => ({ id: s.id, text: s.text, voices: s.voices, pause: s.pause })),
      }));
    } catch (e) { /* ignore quota errors */ }
  }

  function findScene(id) {
    return project.scenes.find((s) => s.id === id) || null;
  }

  function updateProjectStats() {
    if (!el.projectStats) return;
    const n = project.scenes.length;
    let words = 0;
    project.scenes.forEach((s) => { words += countWords(s.text); });
    el.projectStats.textContent = n + (n === 1 ? ' scene' : ' scenes') + ' \u00b7 ' + words + (words === 1 ? ' word' : ' words');
  }

  function updateSceneWordCount(card, scene) {
    const node = card && card.querySelector('.scene-words');
    if (node) {
      const n = countWords(scene.text);
      node.textContent = n + (n === 1 ? ' word' : ' words');
    }
  }

  function resolveSceneVoice(scene, engine) {
    const list = getEngineVoices(engine) || [];
    let id = (scene.voices && scene.voices[engine]) || '';
    let v = list.find((x) => x.id === id) || null;
    if (!v && engine === state.engine) v = currentVoice();
    if (!v) v = engine === 'device' ? (list[0] || null) : defaultVoiceFor(engine, list);
    if (v) {
      if (!scene.voices) scene.voices = { cloud: '', neural: '', device: '' };
      scene.voices[engine] = v.id;
    }
    return v || null;
  }

  /* ---------------------------------------------------------------- Project UI */
  function setStudioMode(mode, opts) {
    opts = opts || {};
    const next = mode === 'project' ? 'project' : 'quick';
    state.studioMode = next;
    if (!opts.silent) store.set('vocalis.mode', next);
    if (el.modeTabs) {
      $$('.studio-tab', el.modeTabs).forEach((tab) => {
        const on = tab.dataset.mode === next;
        tab.classList.toggle('active', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    const isProject = next === 'project';
    if (el.quickEditor) el.quickEditor.hidden = isProject;
    if (el.creatorPresets) el.creatorPresets.hidden = isProject;
    if (el.projectPanel) el.projectPanel.hidden = !isProject;
    const voiceControl = el.voiceBtn ? el.voiceBtn.closest('.voice-control') : null;
    if (voiceControl) voiceControl.hidden = isProject;
    if (el.studioCard) {
      el.studioCard.dataset.studioMode = next;
      el.studioCard.classList.toggle('project-mode', isProject);
    }
    if (el.genIdleText) el.genIdleText.textContent = isProject ? 'Generate project' : 'Generate speech';
    if (isProject) {
      if (!project.scenes.length) project.scenes = [makeScene(), makeScene()];
      toggleVoicePopover(false);
      stopVoicePreview();
      renderProjectScenes();
    } else {
      stopProjectPreview();
    }
    updateHint();
    updatePresetActive();
  }

  function setScenePreviewBtn(btn, mode) {
    if (!btn) return;
    const loading = mode === 'loading';
    const playing = mode === 'playing';
    btn.classList.toggle('loading', loading);
    btn.classList.toggle('playing', playing);
    btn.disabled = loading;
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    const icon = loading ? '<span class="spinner" aria-hidden="true"></span>' : (playing ? SCENE_ICONS.pause : SCENE_ICONS.play);
    const label = loading ? 'Loading\u2026' : (playing ? 'Stop' : 'Preview');
    btn.innerHTML = icon + '<span>' + label + '</span>';
  }

  function buildSceneCard(scene, idx, list, engine) {
    const card = document.createElement('article');
    card.className = 'scene-card';
    card.dataset.id = scene.id;

    const head = document.createElement('div');
    head.className = 'scene-head';
    const num = document.createElement('span');
    num.className = 'scene-num';
    num.textContent = 'Scene ' + (idx + 1);
    const actions = document.createElement('div');
    actions.className = 'scene-actions';

    const iconBtn = (act, label, icon, disabled) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'icon-btn scene-icon';
      b.dataset.act = act;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.innerHTML = icon;
      b.disabled = !!disabled;
      return b;
    };
    actions.append(
      iconBtn('up', 'Move scene up', SCENE_ICONS.up, idx === 0),
      iconBtn('down', 'Move scene down', SCENE_ICONS.down, idx === project.scenes.length - 1)
    );

    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'scene-preview-btn';
    previewBtn.dataset.act = 'preview';
    previewBtn.title = 'Preview this scene';
    setScenePreviewBtn(previewBtn, 'idle');
    actions.append(previewBtn);

    actions.append(
      iconBtn('duplicate', 'Duplicate scene', SCENE_ICONS.copy, project.scenes.length >= PROJECT_SCENE_LIMIT),
      iconBtn('delete', 'Delete scene', SCENE_ICONS.trash, false)
    );
    head.append(num, actions);

    const ta = document.createElement('textarea');
    ta.className = 'scene-text';
    ta.rows = 3;
    ta.maxLength = MAX_CHARS;
    ta.spellcheck = true;
    ta.placeholder = 'Write scene ' + (idx + 1) + ' \u2014 what should the voice say?';
    ta.setAttribute('aria-label', 'Scene ' + (idx + 1) + ' script');
    ta.value = scene.text;

    const foot = document.createElement('div');
    foot.className = 'scene-foot';

    const voiceField = document.createElement('label');
    voiceField.className = 'scene-field scene-voice-field';
    const vLabel = document.createElement('span');
    vLabel.className = 'scene-field-label';
    vLabel.textContent = 'Voice';
    const sel = document.createElement('select');
    sel.className = 'scene-voice';
    sel.dataset.act = 'voice';
    sel.setAttribute('aria-label', 'Scene ' + (idx + 1) + ' voice');
    if (!list.length) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = engine === 'cloud' ? 'Cloud voices loading\u2026' : 'No voices available';
      sel.append(o);
      sel.disabled = true;
    } else {
      const groups = new Map();
      list.forEach((v) => {
        const key = v.group || v.language || 'other';
        if (!groups.has(key)) groups.set(key, { label: v.group_name || v.language_name || 'Other', items: [] });
        groups.get(key).items.push(v);
      });
      Array.from(groups.values())
        .sort((a, b) => a.label.localeCompare(b.label))
        .forEach((g) => {
          const og = document.createElement('optgroup');
          og.label = g.label;
          g.items.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((v) => {
            const o = document.createElement('option');
            o.value = v.id;
            const gtxt = v.gender === 'female' ? 'Female' : (v.gender === 'male' ? 'Male' : '');
            o.textContent = v.name + (gtxt ? ' \u00b7 ' + gtxt : '');
            og.append(o);
          });
          sel.append(og);
        });
      const resolved = resolveSceneVoice(scene, engine);
      sel.value = resolved ? resolved.id : '';
    }
    voiceField.append(vLabel, sel);

    const pauseField = document.createElement('label');
    pauseField.className = 'scene-field scene-pause-field';
    const pLabel = document.createElement('span');
    pLabel.className = 'scene-field-label';
    pLabel.textContent = 'Pause after';
    const pauseSel = document.createElement('select');
    pauseSel.className = 'scene-pause';
    pauseSel.dataset.act = 'pause';
    pauseSel.setAttribute('aria-label', 'Pause after scene ' + (idx + 1));
    const choices = PAUSE_CHOICES.slice();
    if (!choices.some((x) => Math.abs(x - scene.pause) < 0.001)) choices.push(scene.pause);
    choices.sort((a, b) => a - b).forEach((sec) => {
      const o = document.createElement('option');
      o.value = String(sec);
      o.textContent = sec === 0 ? 'No pause' : sec + 's';
      pauseSel.append(o);
    });
    pauseSel.value = String(scene.pause);
    pauseField.append(pLabel, pauseSel);

    const words = document.createElement('span');
    words.className = 'scene-words';
    const wc = countWords(scene.text);
    words.textContent = wc + (wc === 1 ? ' word' : ' words');

    foot.append(voiceField, pauseField, words);
    card.append(head, ta, foot);
    return card;
  }

  function renderProjectScenes() {
    if (!el.projectScenes) return;
    const engine = state.engine;
    const list = getEngineVoices(engine) || [];
    stopProjectPreview();
    if (el.projectTitle && document.activeElement !== el.projectTitle) el.projectTitle.value = project.title;
    const frag = document.createDocumentFragment();
    project.scenes.forEach((scene, idx) => frag.append(buildSceneCard(scene, idx, list, engine)));
    el.projectScenes.replaceChildren(frag);
    updateProjectStats();
  }

  function focusScene(id, selector) {
    if (!el.projectScenes) return;
    const card = el.projectScenes.querySelector('.scene-card[data-id="' + id + '"]');
    if (!card) return;
    const target = card.querySelector(selector || '.scene-text');
    if (target) {
      try { target.focus(); } catch (e) { /* ignore */ }
      try { card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    }
  }

  function addScene() {
    if (project.scenes.length >= PROJECT_SCENE_LIMIT) {
      showToast('Projects can have up to ' + PROJECT_SCENE_LIMIT + ' scenes.');
      return;
    }
    const last = project.scenes[project.scenes.length - 1];
    const scene = makeScene(last ? { voices: last.voices, pause: last.pause } : null);
    project.scenes.push(scene);
    saveProject();
    renderProjectScenes();
    focusScene(scene.id, '.scene-text');
  }

  function duplicateScene(idx) {
    if (project.scenes.length >= PROJECT_SCENE_LIMIT) {
      showToast('Projects can have up to ' + PROJECT_SCENE_LIMIT + ' scenes.');
      return;
    }
    const src = project.scenes[idx];
    if (!src) return;
    const copy = makeScene({ text: src.text, voices: src.voices, pause: src.pause });
    project.scenes.splice(idx + 1, 0, copy);
    saveProject();
    renderProjectScenes();
    focusScene(copy.id, '.scene-text');
  }

  function deleteScene(idx) {
    if (project.scenes.length <= 1) {
      const only = project.scenes[0];
      if (only) { only.text = ''; saveProject(); renderProjectScenes(); focusScene(only.id, '.scene-text'); }
      return;
    }
    project.scenes.splice(idx, 1);
    saveProject();
    renderProjectScenes();
    const neighbour = project.scenes[Math.min(idx, project.scenes.length - 1)];
    if (neighbour) focusScene(neighbour.id, '.scene-text');
  }

  function moveScene(idx, dir) {
    const to = idx + dir;
    if (to < 0 || to >= project.scenes.length) return;
    const arr = project.scenes;
    const tmp = arr[idx];
    arr[idx] = arr[to];
    arr[to] = tmp;
    saveProject();
    renderProjectScenes();
    const card = el.projectScenes && el.projectScenes.querySelectorAll('.scene-card')[to];
    const btn = card && card.querySelector('[data-act="' + (dir < 0 ? 'up' : 'down') + '"]');
    if (btn && !btn.disabled) btn.focus();
  }

  function loadExampleProject() {
    const hasText = project.scenes.some((s) => s.text.trim());
    if (hasText && !window.confirm('Replace your current project with the example project?')) return;
    project.title = EXAMPLE_PROJECT.title;
    project.scenes = EXAMPLE_PROJECT.scenes.map((s) => makeScene(s));
    if (el.projectTitle) el.projectTitle.value = project.title;
    saveProject();
    renderProjectScenes();
    showToast('Example project loaded \u2014 3 scenes, 3 voices.', 2600);
  }

  function clearProject() {
    const hasText = project.scenes.some((s) => s.text.trim()) || !!project.title.trim();
    if (hasText && !window.confirm('Clear this project? Your script and scenes will be removed.')) return;
    project.title = '';
    project.scenes = [makeScene(), makeScene()];
    if (el.projectTitle) el.projectTitle.value = '';
    saveProject();
    renderProjectScenes();
    showToast('Project cleared.');
  }

  /* ---------------------------------------------------------------- Scene previews */
  function stopProjectPreview() {
    projectPreview.token++;
    if (projectPreview.ctrl) { try { projectPreview.ctrl.abort(); } catch (e) { /* ignore */ } projectPreview.ctrl = null; }
    if (projectPreview.audio) {
      try { projectPreview.audio.pause(); projectPreview.audio.src = ''; } catch (e) { /* ignore */ }
      projectPreview.audio = null;
    }
    if (projectPreview.url) { try { URL.revokeObjectURL(projectPreview.url); } catch (e) { /* ignore */ } projectPreview.url = ''; }
    if (projectPreview.device) {
      projectPreview.device = false;
      try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    projectPreview.utter = null;
    if (projectPreview.btn) { setScenePreviewBtn(projectPreview.btn, 'idle'); projectPreview.btn = null; }
    projectPreview.sceneId = '';
  }

  function speakDeviceScene(text, scene, btn) {
    if (!('speechSynthesis' in window)) { showToast('Device speech is not available in this browser.'); return; }
    stopProjectPreview();
    stopVoicePreview();
    if (Player.mode === 'audio') audio.pause();
    updateTransportUI();
    const token = ++projectPreview.token;
    const voice = resolveSceneVoice(scene, 'device');
    projectPreview.sceneId = scene.id;
    projectPreview.btn = btn;
    projectPreview.device = true;
    setScenePreviewBtn(btn, 'playing');
    try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    const u = new SpeechSynthesisUtterance(text);
    if (voice && voice.raw) { try { u.voice = voice.raw; } catch (e) { /* ignore */ } }
    u.rate = clamp(state.speed, 0.5, 2);
    u.pitch = clamp(state.pitch, 0, 2);
    const done = () => { if (projectPreview.token === token) stopProjectPreview(); };
    u.onend = done;
    u.onerror = done;
    projectPreview.utter = u;
    try { speechSynthesis.speak(u); } catch (e) { stopProjectPreview(); showToast('Could not play device speech.'); }
  }

  async function toggleScenePreview(scene, btn) {
    if (projectPreview.sceneId === scene.id && projectPreview.btn && (projectPreview.audio || projectPreview.device)) {
      stopProjectPreview();
      return;
    }
    stopProjectPreview();
    stopVoicePreview();
    const text = scene.text.trim();
    if (!text) { showToast('Write something in this scene first.'); return; }
    const engine = state.engine;
    if (engine === 'device') { speakDeviceScene(text, scene, btn); return; }
    if (engine === 'cloud' && !state.server.base) {
      showAlert('No cloud server is connected yet. Switch to \u201cIn-browser AI\u201d or reconnect the server.');
      return;
    }
    const voice = resolveSceneVoice(scene, engine);
    if (!voice) {
      showToast(engine === 'cloud' ? 'Cloud voices haven\u2019t loaded yet \u2014 try again in a second.' : 'No voice available for this scene.');
      return;
    }
    hideAlert();
    if (Player.mode === 'audio') audio.pause();
    updateTransportUI();
    const token = ++projectPreview.token;
    projectPreview.sceneId = scene.id;
    projectPreview.btn = btn;
    const ctrl = new AbortController();
    projectPreview.ctrl = ctrl;
    setScenePreviewBtn(btn, 'loading');
    try {
      const result = engine === 'cloud'
        ? await generateCloud(text, voice, state.speed, { signal: ctrl.signal, onProgress: () => {} })
        : await generateNeural(text, voice, state.speed, { signal: ctrl.signal, onProgress: () => {} });
      if (token !== projectPreview.token) return;
      projectPreview.ctrl = null;
      if (!projectPreview.btn) projectPreview.btn = btn;
      const url = URL.createObjectURL(result.blob);
      projectPreview.url = url;
      const a = new Audio(url);
      projectPreview.audio = a;
      setScenePreviewBtn(btn, 'playing');
      const done = () => { if (projectPreview.token === token) stopProjectPreview(); };
      a.onended = done;
      a.onerror = done;
      a.play().catch(() => {
        if (token !== projectPreview.token) return;
        stopProjectPreview();
        showToast('Tap Preview again to hear this scene.');
      });
    } catch (err) {
      if (token !== projectPreview.token) return;
      stopProjectPreview();
      if (err && err.name === 'AbortError') return;
      showAlert(friendlyError(err, engine));
    }
  }

  function bindProjectScenes() {
    if (!el.projectScenes) return;
    el.projectScenes.addEventListener('input', (e) => {
      const ta = e.target && e.target.closest ? e.target.closest('.scene-text') : null;
      if (!ta) return;
      const card = ta.closest('.scene-card');
      const scene = card ? findScene(card.dataset.id) : null;
      if (!scene) return;
      scene.text = ta.value;
      saveProject();
      // Re-render only the counters while typing so the caret never jumps.
      const wc = countWords(scene.text);
      const words = card.querySelector('.scene-words');
      if (words) words.textContent = wc + (wc === 1 ? ' word' : ' words');
      updateProjectStats();
    });
    el.projectScenes.addEventListener('change', (e) => {
      const target = e.target;
      const card = target && target.closest ? target.closest('.scene-card') : null;
      const scene = card ? findScene(card.dataset.id) : null;
      if (!scene) return;
      if (target.classList.contains('scene-voice')) {
        if (!scene.voices) scene.voices = { cloud: '', neural: '', device: '' };
        scene.voices[state.engine] = target.value;
        saveProject();
      } else if (target.classList.contains('scene-pause')) {
        const v = parseFloat(target.value);
        scene.pause = isFinite(v) ? clamp(v, 0, 10) : PROJECT_DEFAULT_PAUSE;
        saveProject();
      }
    });
    el.projectScenes.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      const card = btn.closest('.scene-card');
      if (!card) return;
      const idx = project.scenes.findIndex((s) => s.id === card.dataset.id);
      if (idx < 0) return;
      const scene = project.scenes[idx];
      const act = btn.dataset.act;
      if (act === 'up') moveScene(idx, -1);
      else if (act === 'down') moveScene(idx, 1);
      else if (act === 'duplicate') duplicateScene(idx);
      else if (act === 'delete') deleteScene(idx);
      else if (act === 'preview') toggleScenePreview(scene, btn);
    });
  }

  /* ---------------------------------------------------------------- Project generation */
  function getDecodeCtx() {
    if (!projectDecodeCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return Promise.reject(new Error('This browser can\u2019t decode audio for project export. Try Chrome, Edge or Firefox.'));
      try { projectDecodeCtx = new Ctx(); }
      catch (e) { return Promise.reject(new Error('Audio processing is blocked in this browser. Try Chrome, Edge or Firefox.')); }
    }
    if (projectDecodeCtx.state === 'suspended' && typeof projectDecodeCtx.resume === 'function') {
      try { projectDecodeCtx.resume(); } catch (e) { /* ignore */ }
    }
    return Promise.resolve(projectDecodeCtx);
  }

  function decodeAudioBlob(ctx, blob) {
    return blob.arrayBuffer().then((data) => new Promise((resolve, reject) => {
      let settled = false;
      const ok = (buf) => { if (!settled) { settled = true; resolve(buf); } };
      const bad = (err) => { if (!settled) { settled = true; reject(err || new Error('Could not decode audio.')); } };
      try {
        const p = ctx.decodeAudioData(data, ok, bad);
        if (p && typeof p.then === 'function') p.then(ok, bad);
      } catch (e) { bad(e); }
    }));
  }

  function mixToMono(buf) {
    const channels = Math.max(1, buf.numberOfChannels || 1);
    const len = buf.length || 0;
    const out = new Float32Array(len);
    if (channels === 1) {
      try { buf.copyFromChannel(out, 0); } catch (e) { out.set(buf.getChannelData(0).subarray(0, len)); }
      return out;
    }
    for (let c = 0; c < channels; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < len; i++) out[i] += data[i];
    }
    for (let i = 0; i < len; i++) out[i] /= channels;
    return out;
  }

  function normalizeSamples(samples, target) {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    if (peak < 1e-4) return;
    const gain = (target || 0.9) / peak;
    if (Math.abs(gain - 1) < 0.01) return;
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  }

  async function runProjectGeneration() {
    hideAlert();
    if (window.UlrionAuth && !window.UlrionAuth.isSignedIn()) {
      showAlert('Sign in to generate a project, save favourites, and sync your history across devices.');
      window.UlrionAuth.openSignIn('signup');
      return;
    }
    const engine = state.engine;
    if (engine === 'device') {
      showAlert('Creator projects can\u2019t record device voices. Switch to \u201cCloud server\u201d or \u201cIn-browser AI\u201d to export a stitched WAV \u2014 or preview scenes one by one.');
      return;
    }
    if (engine === 'cloud' && !state.server.base) {
      showAlert('No cloud server is connected yet. Switch to \u201cIn-browser AI\u201d or reconnect the server.');
      return;
    }
    if (engine === 'neural' && !window.WebAssembly) {
      showAlert('This browser can\u2019t run the in-browser AI engine. Switch to \u201cCloud server\u201d instead.');
      return;
    }
    const scenes = project.scenes.filter((s) => s.text.trim());
    if (!scenes.length) {
      showAlert('Write at least one scene first \u2014 then press Generate project.');
      const first = el.projectScenes && el.projectScenes.querySelector('.scene-text');
      if (first) first.focus();
      return;
    }
    if (scenes.some((s) => s.text.trim().length > MAX_CHARS)) {
      showAlert('A scene is over the ' + MAX_CHARS.toLocaleString('en-US') + ' character limit. Shorten it and try again.');
      return;
    }
    if (engine === 'cloud' && !state.voices.cloud.length) {
      await loadCloudVoices();
      if (!state.voices.cloud.length) {
        showAlert('Cloud voices haven\u2019t loaded yet. Check your connection and try again, or switch to \u201cIn-browser AI\u201d.');
        return;
      }
    }
    const sceneVoices = scenes.map((s) => resolveSceneVoice(s, engine));
    if (sceneVoices.some((v) => !v)) {
      showAlert('No voice is available for one of the scenes. Pick a voice for each scene and try again.');
      return;
    }

    stopDeviceSpeech();
    stopVoicePreview();
    stopProjectPreview();
    if (Player.mode === 'audio') audio.pause();
    updateTransportUI();

    let ctx;
    try { ctx = await getDecodeCtx(); }
    catch (err) { showAlert(err && err.message ? err.message : 'Audio processing is not available in this browser.'); return; }

    const controller = new AbortController();
    state.abort = controller;
    const signal = controller.signal;
    setBusy(true, 'Preparing project\u2026', 1);

    try {
      const parts = [];
      const sampleRate = ctx.sampleRate || 48000;
      let totalSamples = 0;
      for (let i = 0; i < scenes.length; i++) {
        if (signal.aborted) throw abortError();
        const scene = scenes[i];
        const voice = sceneVoices[i];
        const text = scene.text.trim();
        const label = 'Scene ' + (i + 1) + ' of ' + scenes.length + ' \u00b7 ' + voice.name;
        const base = (i / scenes.length) * 92;
        const span = 92 / scenes.length;
        const onProgress = (subLabel, pct) => {
          if (signal.aborted) return;
          const sub = typeof pct === 'number' ? clamp(pct / 100, 0, 1) : 0;
          setBusy(true, label, Math.min(95, base + sub * span));
        };
        setBusy(true, label, base + 1);
        const result = engine === 'cloud'
          ? await generateCloud(text, voice, state.speed, { signal, onProgress })
          : await generateNeural(text, voice, state.speed, { signal, onProgress });
        if (signal.aborted) throw abortError();
        setBusy(true, 'Decoding scene ' + (i + 1) + ' of ' + scenes.length + '\u2026', Math.min(95, base + span * 0.94));
        let buffer;
        try { buffer = await decodeAudioBlob(ctx, result.blob); }
        catch (e) { throw new Error('Could not decode the audio for scene ' + (i + 1) + '. Try generating it again.'); }
        if (signal.aborted) throw abortError();
        const mono = mixToMono(buffer);
        normalizeSamples(mono, 0.9);
        parts.push(mono);
        totalSamples += mono.length;
        if (i < scenes.length - 1) {
          const pause = clamp(Number(scene.pause) || 0, 0, 10);
          if (pause > 0) {
            const silence = new Float32Array(Math.round(pause * sampleRate));
            parts.push(silence);
            totalSamples += silence.length;
          }
        }
      }
      if (signal.aborted) throw abortError();
      setBusy(true, 'Stitching scenes into one WAV file\u2026', 97);
      await sleep(0);
      const merged = new Float32Array(totalSamples);
      let offset = 0;
      parts.forEach((p) => { merged.set(p, offset); offset += p.length; });
      const blob = encodeWav(merged, sampleRate, 1);
      const duration = totalSamples / sampleRate;
      if (signal.aborted) throw abortError();

      const sceneCount = scenes.length;
      const title = (project.title || '').trim() || 'Untitled project';
      const item = {
        id: uid(),
        engine,
        voice: {
          id: 'project', name: title,
          language_name: sceneCount + (sceneCount === 1 ? ' scene' : ' scenes'),
          language: 'multi', flag: '', gender: 'multi', kind: 'project',
        },
        text: scenes.map((s) => s.text.trim()).join(' '),
        projectTitle: title,
        sceneCount,
        speed: state.speed,
        pitch: state.pitch,
        blob,
        url: '',
        duration,
        estimated: false,
        createdAt: Date.now(),
      };
      state.abort = null;
      setBusy(false);
      addToHistory(item);
      await loadIntoPlayer(item);
      playAudio();
      showToast('Project ready \u2014 ' + sceneCount + (sceneCount === 1 ? ' scene' : ' scenes') + ' stitched into WAV (' + fmtTime(duration) + ').', 3800);
    } catch (err) {
      if ((err && err.name === 'AbortError') || signal.aborted) return;
      showAlert(friendlyError(err, engine));
    } finally {
      if (state.abort === controller) { state.abort = null; setBusy(false); }
    }
  }

  function onGenerateProject() {
    if (state.busy) return;
    return runProjectGeneration();
  }

  /* ---------------------------------------------------------------- Generate / cancel */

  async function onGenerate() {
    if (state.busy) return;
    if (state.studioMode === 'project') return onGenerateProject();
    hideAlert();
    if (window.UlrionAuth && !window.UlrionAuth.isSignedIn()) {
      showAlert('Sign in to generate speech, save favourites, and sync your history across devices.');
      window.UlrionAuth.openSignIn('signup');
      return;
    }
    const text = el.textarea.value.trim();
    if (!text) {
      showAlert('Write or paste some text first — then press Generate speech.');
      el.textarea.focus();
      return;
    }
    if (text.length > MAX_CHARS) {
      showAlert(`That text is ${text.length.toLocaleString('en-US')} characters — the limit is ${MAX_CHARS.toLocaleString('en-US')} per generation.`);
      return;
    }

    const engine = state.engine;
    if (engine === 'device') { speakWithDevice(text); return; }

    const voice = currentVoice();
    if (!voice) {
      showAlert(engine === 'cloud' ? 'No cloud voices are loaded yet. Check the server connection from the status pill.' : 'No voice is selected.');
      return;
    }
    if (engine === 'cloud' && !state.server.base) {
      showAlert('No cloud server is connected yet. Click the status pill in the top-right corner to add one, or switch to “In-browser AI”.');
      return;
    }

    // Stop anything that is currently playing.
    stopVoicePreview();
    stopProjectPreview();
    stopDeviceSpeech();
    if (Player.mode === 'audio') audio.pause();
    updateTransportUI();

    const controller = new AbortController();
    state.abort = controller;
    const signal = controller.signal;
    setBusy(true, engine === 'cloud' ? 'Contacting the cloud server…' : 'Loading the Kokoro AI engine…', 3);

    const onProgress = (label, pct) => { if (!signal.aborted) setBusy(true, label, pct); };

    try {
      let result;
      if (engine === 'cloud') result = await generateCloud(text, voice, state.speed, { signal, onProgress });
      else result = await generateNeural(text, voice, state.speed, { signal, onProgress });
      if (signal.aborted) return;

      const item = {
        id: uid(), engine, voice: publicVoice(voice), text, speed: state.speed, pitch: state.pitch,
        blob: result.blob, url: '', duration: result.duration || 0, estimated: false, createdAt: Date.now(),
      };
      state.abort = null;
      setBusy(false);
      addToHistory(item);
      await loadIntoPlayer(item);
      playAudio();
    } catch (err) {
      if ((err && err.name === 'AbortError') || signal.aborted) return;
      showAlert(friendlyError(err, engine));
    } finally {
      if (state.abort === controller) { state.abort = null; setBusy(false); }
    }
  }

  function cancelGeneration() {
    if (state.abort) { try { state.abort.abort(); } catch (e) { /* ignore */ } state.abort = null; }
    setBusy(false);
    showToast('Generation cancelled.');
  }

  function publicVoice(v) {
    return { id: v.id, name: v.name, language_name: v.language_name, language: v.language, flag: v.flag, gender: v.gender, kind: v.kind, provider: v.provider };
  }

  /* ============================================================================
     PLAYER — audio element, waveform, device speech, history
     ========================================================================== */
  const Player = { mode: null, item: null, peaks: null, duration: 0, rafId: 0, hover: -1 };
  let deviceUtter = null;
  let deviceState = 'idle'; // idle | speaking | paused
  let deviceStartTs = 0, devicePausedAt = 0, devicePausedTotal = 0, deviceEst = 0;
  let keepAliveTimer = 0;
  let audioCtx = null;
  let waveW = 0, waveH = 0, waveDpr = 1;
  let seekDragging = false, waveDragging = false;
  const wctx = el.waveCanvas.getContext('2d');

  function deviceElapsed() {
    if (deviceState === 'idle' || !deviceStartTs) return 0;
    const now = performance.now();
    const paused = devicePausedTotal + (deviceState === 'paused' ? now - devicePausedAt : 0);
    return Math.max(0, (now - deviceStartTs - paused) / 1000);
  }

  function currentProgress() {
    if (Player.mode === 'audio') {
      const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Player.duration || 0);
      return d ? clamp((audio.currentTime || 0) / d, 0, 1) : 0;
    }
    if (Player.mode === 'device') {
      if (deviceState === 'idle') return 0;
      return clamp(deviceElapsed() / (deviceEst || 1), 0, 0.985);
    }
    return 0;
  }

  async function computePeaks(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    const arr = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arr.slice(0));
    const ch = decoded.getChannelData(0);
    const peaks = new Float32Array(PEAK_BUCKETS);
    const step = Math.max(1, Math.floor(ch.length / PEAK_BUCKETS));
    let maxPeak = 0;
    for (let b = 0; b < PEAK_BUCKETS; b++) {
      const start = b * step, end = Math.min(ch.length, start + step);
      let m = 0;
      for (let i = start; i < end; i += 2) { const v = Math.abs(ch[i]); if (v > m) m = v; }
      peaks[b] = m;
      if (m > maxPeak) maxPeak = m;
    }
    if (maxPeak > 0) for (let b = 0; b < PEAK_BUCKETS; b++) peaks[b] = Math.pow(peaks[b] / maxPeak, 0.72);
    return { peaks, duration: decoded.duration || (ch.length / decoded.sampleRate) };
  }

  function roundRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    wctx.beginPath();
    wctx.moveTo(x + r, y);
    wctx.arcTo(x + w, y, x + w, y + h, r);
    wctx.arcTo(x + w, y + h, x, y + h, r);
    wctx.arcTo(x, y + h, x, y, r);
    wctx.arcTo(x, y, x + w, y, r);
    wctx.closePath();
  }

  function waveGeometry() {
    const n = clamp(Math.floor(waveW / 6), 36, 150);
    const gap = n > 110 ? 2 : 3;
    const barW = Math.max(2, Math.min(5, (waveW - gap * (n - 1)) / n));
    const totalW = n * barW + (n - 1) * gap;
    return { n, barW, gap, totalW, offsetX: (waveW - totalW) / 2 };
  }

  function samplePeak(peaks, i, n) {
    const a = Math.floor((i / n) * peaks.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * peaks.length));
    let m = 0;
    for (let j = a; j < b && j < peaks.length; j++) if (peaks[j] > m) m = peaks[j];
    return m;
  }

  function resizeWave() {
    const rect = el.waveCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    waveDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    waveW = rect.width;
    waveH = rect.height;
    el.waveCanvas.width = Math.round(waveW * waveDpr);
    el.waveCanvas.height = Math.round(waveH * waveDpr);
    wctx.setTransform(waveDpr, 0, 0, waveDpr, 0, 0);
    drawWave(currentProgress());
  }

  function drawWave(progress) {
    if (!waveW || !waveH || !wctx) return;
    const p = clamp(Number(progress) || 0, 0, 1);
    const g = waveGeometry();
    const mid = waveH / 2;
    const maxH = waveH - 8;
    const isDevice = Player.mode === 'device';
    const t = performance.now() / 1000;
    wctx.clearRect(0, 0, waveW, waveH);

    const grad = wctx.createLinearGradient(g.offsetX, 0, g.offsetX + g.totalW, 0);
    grad.addColorStop(0, '#a78bfa');
    grad.addColorStop(0.5, '#f472b6');
    grad.addColorStop(1, '#fb7185');

    const activeDevice = isDevice && (deviceState === 'speaking' || deviceState === 'paused');
    for (let i = 0; i < g.n; i++) {
      let amp;
      if (isDevice) {
        if (activeDevice && deviceState === 'speaking') {
          const e = Math.sin(t * 3.1 + i * 0.55) * Math.sin(t * 1.7 + i * 0.21 + 1.3);
          const e2 = Math.sin(t * 5.3 + i * 0.9);
          amp = 0.2 + 0.62 * Math.abs(e * 0.68 + e2 * 0.32);
        } else if (activeDevice) {
          amp = 0.17 + 0.08 * Math.abs(Math.sin(i * 0.7));
        } else {
          amp = 0.06 + 0.05 * Math.abs(Math.sin(i * 0.9));
        }
      } else if (Player.peaks) {
        amp = samplePeak(Player.peaks, i, g.n);
      } else {
        amp = 0.06 + 0.04 * Math.abs(Math.sin(i * 0.6));
      }
      const h = Math.max(4, Math.min(maxH, amp * maxH));
      const x = g.offsetX + i * (g.barW + g.gap);
      const y = mid - h / 2;
      const played = (i + 0.5) / g.n <= p + 0.0001 && (!isDevice || activeDevice);
      const hovered = !isDevice && !!Player.peaks && i === Player.hover;
      if (played) {
        wctx.fillStyle = grad;
        wctx.shadowColor = 'rgba(236, 72, 153, 0.38)';
        wctx.shadowBlur = 7;
      } else {
        wctx.fillStyle = hovered ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.17)';
        wctx.shadowBlur = 0;
        wctx.shadowColor = 'transparent';
      }
      roundRectPath(x, y, g.barW, h, Math.min(g.barW / 2, 2.5));
      wctx.fill();
    }
    wctx.shadowBlur = 0;
    wctx.shadowColor = 'transparent';
  }

  function updateTimes(t, d) {
    const isDevice = Player.mode === 'device';
    el.timeCurrent.textContent = fmtTime(t);
    el.timeTotal.textContent = (isDevice ? '~' : '') + fmtTime(d);
  }
  function setSeek(ratio) {
    const r = clamp(ratio, 0, 1);
    el.seek.value = String(Math.round(r * 1000));
    setRangeFill(el.seek, r * 100);
  }

  function renderPlayerHeader() {
    const item = Player.item;
    if (!item) return;
    const v = item.voice || {};
    el.playerAvatar.style.opacity = '1';
    if (item.projectTitle) {
      setAvatar(el.playerAvatar, item.projectTitle, 'Project');
      el.playerVoice.textContent = item.projectTitle;
      const parts = [
        item.sceneCount ? item.sceneCount + (item.sceneCount === 1 ? ' scene' : ' scenes') : 'Multi-voice',
        fmtTime(Player.duration || item.duration || 0),
        'Creator project',
      ];
      el.playerMeta.textContent = parts.filter(Boolean).join(' · ');
    } else {
      setAvatar(el.playerAvatar, v.id || v.name, v.name);
      el.playerVoice.textContent = v.name || 'Voice';
      const parts = [v.language_name || 'Voice', fmtTime(Player.duration || item.duration || 0), ENGINE_LABEL[item.engine] || ''];
      if (item.engine === 'device') parts[1] = '~' + fmtTime(item.duration || Player.duration || 0);
      el.playerMeta.textContent = parts.filter(Boolean).join(' · ');
    }
    syncFavButtons();
  }

  function updateTransportUI() {
    const playing = (Player.mode === 'audio' && !audio.paused && !audio.ended) || (Player.mode === 'device' && deviceState === 'speaking');
    el.iconPlay.hidden = playing;
    el.iconPause.hidden = !playing;
    el.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    const canDownload = Player.mode === 'audio' && !!(Player.item && Player.item.blob);
    el.download.disabled = !canDownload;
    const dlFmt = Player.item && Player.item.blob && /mpeg|mp3/i.test(Player.item.blob.type || '') ? 'MP3' : 'WAV';
    if (el.downloadLabel) el.downloadLabel.textContent = dlFmt;
    el.download.title = canDownload ? `Download this generation as ${dlFmt === 'MP3' ? 'an' : 'a'} ${dlFmt} file` : 'Device voices can’t be downloaded — use Cloud server or In-browser AI';
    renderHistory();
  }

  function ensureTick() { if (!Player.rafId) Player.rafId = requestAnimationFrame(tick); }
  function tick() {
    Player.rafId = 0;
    if (Player.mode === 'audio' && !audio.paused) {
      const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Player.duration || 0);
      const t = audio.currentTime || 0;
      updateTimes(t, d);
      if (!seekDragging) setSeek(d ? t / d : 0);
      drawWave(d ? t / d : 0);
      Player.rafId = requestAnimationFrame(tick);
    } else if (Player.mode === 'device' && (deviceState === 'speaking' || deviceState === 'paused')) {
      const elapsed = deviceElapsed();
      const est = deviceEst || 1;
      const ratio = Math.min(0.985, elapsed / est);
      updateTimes(elapsed, est);
      setSeek(ratio);
      drawWave(ratio);
      Player.rafId = requestAnimationFrame(tick);
    }
  }

  async function loadIntoPlayer(item) {
    stopProjectPreview();
    stopDeviceSpeech();
    if (Player.mode === 'audio') audio.pause();
    hideAlert();
    Player.mode = 'audio';
    Player.item = item;
    Player.peaks = null;
    Player.hover = -1;
    Player.duration = item.duration || 0;
    if (!item.url) item.url = URL.createObjectURL(item.blob);
    audio.src = item.url;
    try { audio.load(); } catch (e) { /* ignore */ }

    el.playerCard.hidden = false;
    el.playerCard.classList.remove('device');
    el.waveWrap.classList.remove('device');
    el.seek.disabled = false;
    renderPlayerHeader();
    updateTimes(0, Player.duration);
    setSeek(0);
    resizeWave();
    updateTransportUI();
    drawWave(0);

    try {
      const res = await computePeaks(item.blob);
      if (Player.item !== item || !res) return;
      Player.peaks = res.peaks;
      if (res.duration) { Player.duration = res.duration; item.duration = res.duration; }
      renderPlayerHeader();
      drawWave(currentProgress());
      if (isFinite(audio.duration) && audio.duration > 0) {
        Player.duration = audio.duration;
        renderPlayerHeader();
        updateTimes(audio.currentTime || 0, Player.duration);
      }
    } catch (e) { /* waveform is decorative — playback still works */ }
  }

  function playAudio() {
    if (Player.mode !== 'audio' || !Player.item) return;
    let p;
    try { p = audio.play(); } catch (e) { return; }
    if (p && p.catch) {
      p.catch((err) => {
        if (err && err.name === 'NotAllowedError') showToast('Autoplay was blocked by your browser — press play to listen.');
        else if (err && err.name !== 'AbortError') showAlert('Playback failed. Try generating the speech again.');
      });
    }
  }

  function togglePlayback() {
    if (Player.mode === 'audio') {
      if (!Player.item) return;
      if (audio.paused) playAudio(); else audio.pause();
    } else if (Player.mode === 'device') {
      if (deviceState === 'speaking') {
        try { speechSynthesis.pause(); } catch (e) { /* ignore */ }
        devicePausedAt = performance.now();
        deviceState = 'paused';
        updateTransportUI();
      } else if (deviceState === 'paused') {
        try { speechSynthesis.resume(); } catch (e) { /* ignore */ }
        devicePausedTotal += performance.now() - devicePausedAt;
        devicePausedAt = 0;
        deviceState = 'speaking';
        updateTransportUI();
        ensureTick();
      } else if (Player.item) {
        startDeviceItem(Player.item);
      }
    } else if (Player.item) {
      if (Player.item.engine === 'device') startDeviceItem(Player.item);
      else loadIntoPlayer(Player.item).then(playAudio);
    }
  }

  /* ---------------------------------------------------------------- Device speech */
  function stopDeviceSpeech() {
    const wasActive = deviceState !== 'idle';
    deviceUtter = null;
    deviceState = 'idle';
    deviceStartTs = 0; devicePausedAt = 0; devicePausedTotal = 0;
    if ('speechSynthesis' in window && (wasActive || speechSynthesis.speaking || speechSynthesis.pending)) {
      try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
  }

  function ensureKeepAlive() {
    if (keepAliveTimer) return;
    const isChromium = /Chrome|Chromium|Edg\//.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent);
    if (!isChromium) return;
    keepAliveTimer = setInterval(() => {
      if (deviceState === 'idle') { clearInterval(keepAliveTimer); keepAliveTimer = 0; return; }
      // Chromium cuts off long utterances after ~15 s unless nudged periodically.
      if (deviceState === 'speaking' && speechSynthesis.speaking && !speechSynthesis.paused) {
        try { speechSynthesis.pause(); speechSynthesis.resume(); } catch (e) { /* ignore */ }
      }
    }, 9000);
  }

  function speakWithDevice(text) {
    if (!('speechSynthesis' in window)) { showAlert('Your browser doesn’t support device speech synthesis. Try “In-browser AI” instead.'); return; }
    const voice = currentVoice();
    if (!voice) { showAlert('No system voices are available on this device yet. Try “In-browser AI” instead.'); return; }
    hideAlert();
    const item = {
      id: uid(), engine: 'device', voice: publicVoice(voice), text, speed: state.speed, pitch: state.pitch,
      blob: null, url: '', duration: Math.max(1.5, text.length / (14.5 * state.speed)), estimated: true, createdAt: Date.now(),
    };
    addToHistory(item);
    startDeviceItem(item);
  }

  function startDeviceItem(item) {
    if (!('speechSynthesis' in window)) { showAlert('Your browser doesn’t support device speech synthesis.'); return; }
    let v = state.voices.device.find((x) => x.id === item.voice.id);
    if (!v && item.voice && item.voice.name) v = state.voices.device.find((x) => x.name === item.voice.name);
    if (!v) { showAlert('That system voice is no longer available. Pick another device voice and generate again.'); return; }
    hideAlert();

    if (Player.mode === 'audio') audio.pause();
    stopDeviceSpeech();

    const est = Math.max(1.5, item.text.length / (14.5 * (item.speed || 1)));
    Player.mode = 'device';
    Player.item = item;
    Player.peaks = null;
    Player.duration = est;
    Player.hover = -1;
    deviceEst = est; deviceStartTs = performance.now(); devicePausedAt = 0; devicePausedTotal = 0;

    el.playerCard.hidden = false;
    el.playerCard.classList.add('device');
    el.waveWrap.classList.add('device');
    el.seek.disabled = true;
    setSeek(0);
    renderPlayerHeader();
    updateTimes(0, est);
    resizeWave();

    const u = new SpeechSynthesisUtterance(item.text);
    u.voice = v.raw;
    u.lang = v.raw.lang || v.language || 'en-US';
    u.rate = clamp(item.speed || 1, 0.1, 10);
    u.pitch = clamp(item.pitch != null ? item.pitch : 1, 0, 2);
    u.volume = 1;
    deviceUtter = u;
    deviceState = 'speaking';
    u.onstart = () => { if (deviceUtter !== u) return; deviceState = 'speaking'; updateTransportUI(); ensureTick(); };
    u.onend = () => {
      if (deviceUtter !== u) return;
      deviceUtter = null; deviceState = 'idle'; deviceStartTs = 0;
      setSeek(0); updateTimes(0, est); updateTransportUI(); drawWave(0);
    };
    u.onerror = (ev) => {
      if (deviceUtter !== u) return;
      const code = ev && ev.error;
      deviceUtter = null; deviceState = 'idle'; deviceStartTs = 0;
      setSeek(0); updateTimes(0, est); updateTransportUI(); drawWave(0);
      if (code && code !== 'interrupted' && code !== 'canceled') showAlert(`Device speech failed (${code}). Try another device voice or the “In-browser AI” engine.`);
    };

    updateTransportUI();
    ensureTick();
    try { speechSynthesis.speak(u); }
    catch (e) {
      deviceUtter = null; deviceState = 'idle'; updateTransportUI();
      showAlert('Device speech could not start: ' + (e && e.message ? e.message : e));
      return;
    }
    ensureKeepAlive();
  }

  /* ---------------------------------------------------------------- History */
  function addToHistory(item) {
    state.history = state.history.filter((h) => h.id !== item.id);
    state.history.unshift(item);
    while (state.history.length > HISTORY_LIMIT) {
      const removed = state.history.pop();
      if (removed && removed.url && (!Player.item || Player.item.id !== removed.id)) URL.revokeObjectURL(removed.url);
    }
    renderHistory();
    // Sync metadata to the signed-in account (no audio blob).
    if (window.UlrionAuth && window.UlrionAuth.isSignedIn()) {
      window.UlrionAuth.saveHistoryItem(item).catch(() => {});
    }
  }

  async function clearHistory() {
    const ok = window.confirm('Clear your recent generations? This removes synced history from your account too.');
    if (!ok) return;
    state.history.forEach((h) => { if (h.url && (!Player.item || Player.item.id !== h.id)) URL.revokeObjectURL(h.url); });
    state.history = [];
    renderHistory();
    if (window.UlrionAuth && window.UlrionAuth.isSignedIn()) {
      try { await window.UlrionAuth.clearHistory(); showToast('History cleared.'); }
      catch (e) { showToast('History cleared locally, but cloud sync failed. Try again.'); }
    }
  }

  function downloadItem(item) {
    if (!item || !item.blob) { showToast('Device voices can’t be downloaded — switch to Cloud server or In-browser AI.'); return; }
    if (!item.url) item.url = URL.createObjectURL(item.blob);
    const d = new Date(item.createdAt || Date.now());
    const pad = (n) => String(n).padStart(2, '0');
    const slug = (item.projectTitle || item.text || 'speech').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 4).join('-') || 'speech';
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const isMp3 = /mpeg|mp3/i.test((item.blob && item.blob.type) || '');
    const ext = isMp3 ? 'mp3' : 'wav';
    const a = document.createElement('a');
    a.href = item.url;
    a.download = `${item.projectTitle ? 'ulrion-project' : 'ulrion'}-${slug}-${stamp}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(isMp3 ? 'Downloading MP3…' : 'Downloading WAV…');
  }

  function renderHistory() {
    if (!el.recentList) return;
    if (!state.history.length) { el.recent.hidden = true; el.recentList.replaceChildren(); return; }
    el.recent.hidden = false;
    const frag = document.createDocumentFragment();
    state.history.forEach((item) => {
      const isCurrent = !!(Player.item && Player.item.id === item.id);
      const li = document.createElement('li');
      li.className = 'recent-item' + (isCurrent ? ' active' : '');

      const av = document.createElement('span');
      av.className = 'voice-avatar';
      setAvatar(av, item.voice.id || item.voice.name, item.voice.name);

      const textWrap = document.createElement('div');
      textWrap.className = 'ri-text';
      const snippet = document.createElement('div');
      snippet.className = 'ri-snippet';
      snippet.textContent = item.text.replace(/\s+/g, ' ').trim();
      const meta = document.createElement('div');
      meta.className = 'ri-meta';
      const durText = (item.engine === 'device' ? '~' : '') + fmtTime(item.duration || 0);
      const synced = (!item.blob && item.remote) ? ' · synced' : '';
      if (item.projectTitle) {
        meta.textContent = item.projectTitle + ' \u00b7 ' + (item.sceneCount || 1) + ((item.sceneCount || 1) === 1 ? ' scene' : ' scenes') + ' \u00b7 Creator project \u00b7 ' + durText + synced;
      } else {
        meta.textContent = ((item.voice && item.voice.name) || 'Voice') + ' \u00b7 ' + (ENGINE_LABEL[item.engine] || item.engine) + ' \u00b7 ' + durText + synced;
      }
      textWrap.append(snippet, meta);

      const actions = document.createElement('div');
      actions.className = 'ri-actions';
      const isPlaying = isCurrent && ((Player.mode === 'audio' && !audio.paused) || (Player.mode === 'device' && deviceState === 'speaking'));
      const canPlay = !!(item.blob || item.engine === 'device');
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'icon-btn ri-play' + (isPlaying ? ' is-playing' : '');
      play.setAttribute('aria-label', isPlaying ? 'Pause' : (canPlay ? 'Play: ' + ((item.voice && item.voice.name) || 'voice') : 'Restore settings'));
      play.innerHTML = isPlaying ? ICON_PAUSE_SM : ICON_PLAY_SM;
      play.addEventListener('click', () => activateItem(item));
      actions.append(play);
      if (item.blob) {
        const dl = document.createElement('button');
        dl.type = 'button';
        dl.className = 'icon-btn ri-dl';
        dl.setAttribute('aria-label', 'Download audio');
        dl.title = 'Download audio';
        dl.innerHTML = ICON_DOWNLOAD_SM;
        dl.addEventListener('click', () => downloadItem(item));
        actions.append(dl);
      }

      li.append(av, textWrap, actions);
      frag.append(li);
    });
    el.recentList.replaceChildren(frag);
  }

  async function activateItem(item) {
    const isCurrent = !!(Player.item && Player.item.id === item.id);
    if (isCurrent && item.blob) { togglePlayback(); return; }
    stopVoicePreview();
    stopProjectPreview();
    hideAlert();

    // Remote history (synced from another device) has no local audio blob.
    if (!item.blob && item.engine !== 'device') {
      // Restore settings into the studio so the user can regenerate.
      if (item.text) { el.textarea.value = item.text; updateCounter(); saveDraft(); }
      if (item.engine && (item.engine === 'cloud' || item.engine === 'neural' || item.engine === 'device')) {
        selectEngine(item.engine, { user: true });
      }
      if (item.voice && item.voice.id) {
        const eng = item.engine || state.engine;
        state.voice[eng] = item.voice.id;
        store.set('vocalis.voice.' + eng, item.voice.id);
        ensureVoice();
        renderVoiceButton();
      }
      if (typeof item.speed === 'number') { state.speed = clamp(item.speed, 0.5, 2); syncSpeedUI(); store.set('vocalis.speed', String(state.speed)); }
      if (typeof item.pitch === 'number') { state.pitch = clamp(item.pitch, 0, 2); syncPitchUI(); store.set('vocalis.pitch', String(state.pitch)); }
      showToast('Settings restored from synced history — press Generate to recreate the audio on this device.');
      window.scrollTo({ top: document.getElementById('studio')?.offsetTop - 80 || 0, behavior: 'smooth' });
      return;
    }

    if (item.engine === 'device') { startDeviceItem(item); return; }
    await loadIntoPlayer(item);
    playAudio();
  }

  /* ============================================================================
     SERVER SETTINGS DIALOG
     ========================================================================== */
  let pendingServer = null;

  function setServerResult(msg, cls) {
    if (!msg) { el.serverResult.hidden = true; el.serverResult.textContent = ''; el.serverResult.className = 'server-result'; return; }
    el.serverResult.hidden = false;
    el.serverResult.textContent = msg;
    el.serverResult.className = 'server-result ' + (cls || 'info');
  }
  function setServerTesting(testing) {
    el.btnServerSave.disabled = testing;
    el.btnServerSave.classList.toggle('is-busy', testing);
    const idle = $('.gen-idle', el.btnServerSave), busy = $('.gen-busy', el.btnServerSave);
    if (idle) idle.hidden = testing;
    if (busy) busy.hidden = !testing;
  }

  function updateServerDialogMode(builtIn) {
    if (el.serverBuiltinNote) el.serverBuiltinNote.hidden = !builtIn;
    if (el.btnServerCustom) el.btnServerCustom.hidden = !builtIn;
    if (el.serverCustomFields) el.serverCustomFields.hidden = !!builtIn;
    if (el.btnServerClear) {
      el.btnServerClear.hidden = !!builtIn;
      el.btnServerClear.textContent = CONFIG.apiBase ? 'Use built-in server' : 'Remove server';
    }
    if (el.btnServerSave) el.btnServerSave.hidden = !!builtIn;
    if (el.btnServerClose) el.btnServerClose.textContent = builtIn ? 'Close' : 'Cancel';
  }

  function openServerDialog() {
    const builtIn = isBuiltInServer();
    el.serverUrl.value = builtIn ? '' : (state.server.base || '');
    el.serverKey.value = builtIn ? '' : (state.server.key || '');
    updateServerDialogMode(builtIn);
    pendingServer = null;
    setServerTesting(false);
    const idle = $('.gen-idle', el.btnServerSave);
    if (idle) idle.textContent = 'Test & save';
    const map = builtIn ? {
      online: ['Connected to the built-in cloud server — ready when you’re signed in.', 'ok'],
      loading: ['The cloud server is starting up right now.', 'info'],
      checking: ['Checking the cloud server…', 'info'],
      offline: ['The cloud server isn’t responding right now.', 'err'],
      unreachable: ['Can’t reach the cloud server from this network right now.', 'err'],
    } : {
      online: ['Connected — the cloud engine is ready to use.', 'ok'],
      loading: ['Server reached — it’s waking up right now.', 'info'],
      checking: ['Checking the server…', 'info'],
      offline: ['The saved server isn’t responding right now.', 'err'],
      unreachable: ['Can’t reach the saved server from this network right now.', 'err'],
    };
    if (state.server.base) {
      const m = map[state.serverStatus];
      if (m) setServerResult(m[0], m[1]);
    } else {
      setServerResult('No cloud server is connected yet. Paste the URL of your own Ulrion Voice backend below.', 'info');
    }
    if (typeof el.dialog.showModal === 'function') { if (!el.dialog.open) el.dialog.showModal(); }
    else el.dialog.setAttribute('open', '');
    if (!builtIn) {
      setTimeout(() => { try { el.serverUrl.focus(); el.serverUrl.select(); } catch (e) { /* ignore */ } }, 60);
    }
  }

  function startCustomServerEntry() {
    updateServerDialogMode(false);
    el.serverUrl.value = '';
    el.serverKey.value = '';
    setServerResult('Enter your self-hosted Ulrion Voice backend URL below.', 'info');
    setTimeout(() => { try { el.serverUrl.focus(); } catch (e) { /* ignore */ } }, 40);
  }

  function closeServerDialog() {
    try { if (el.dialog.open) el.dialog.close(); else el.dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
  }

  function normalizeServerUrl(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(s);
      s = (local ? 'http://' : 'https://') + s;
    }
    let u;
    try { u = new URL(s); } catch (e) { throw new Error('invalid'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('invalid');
    return u.origin + u.pathname.replace(/\/+$/, '');
  }

  function applyServer(base, key) {
    resetPolling();
    state.server = { base: base || '', key: key || '' };
    state.voices.cloud = [];
    state.serverInfo = null;
    const isDefault = base === normalizeLoose(CONFIG.apiBase) && (key || '') === String(CONFIG.apiKey || '').trim();
    if (isDefault) store.remove('vocalis.server');
    else store.set('vocalis.server', JSON.stringify({ base: base || '', key: key || '' }));
  }

  async function onServerSubmit(e) {
    if (e) e.preventDefault();
    let base;
    try { base = normalizeServerUrl(el.serverUrl.value); }
    catch (err) { pendingServer = null; setServerResult('That doesn’t look like a valid URL. Example: https://your-space.hf.space', 'err'); return; }
    const key = el.serverKey.value.trim();
    if (!base) {
      setServerResult('Enter your server URL first — or click “Remove server” to use the in-browser engines only.', 'err');
      return;
    }
    if (window.location.protocol === 'https:' && base.indexOf('http://') === 0 && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base)) {
      setServerResult('This site is served over HTTPS, so the cloud server must also use https://.', 'err');
      return;
    }

    // Second press on the same URL → trust the user and keep trying in the background.
    if (pendingServer && pendingServer.base === base && pendingServer.key === key) {
      pendingServer = null;
      applyServer(base, key);
      setServerStatus('offline');
      startWakePolling(5000, 180000);
      closeServerDialog();
      showToast('Server saved. We’ll keep checking until it wakes up.');
      return;
    }

    setServerTesting(true);
    setServerResult('Contacting the server…', 'info');
    const previous = state.server;
    state.server = { base, key }; // temporary, for the probe
    let h = await fetchHealth(9000);
    if (h.status === 'unreachable') { await sleep(1200); h = await fetchHealth(9000); }
    state.server = previous;
    setServerTesting(false);

    if (h.status === 'online') {
      pendingServer = null;
      applyServer(base, key);
      state.userChoseEngine = false;
      onServerOnline(h.data);
      selectEngine('cloud', { user: false });
      store.set('vocalis.engine', 'cloud');
      updateHint();
      closeServerDialog();
      showToast(`Cloud server connected — ${(h.data && h.data.voice_count) || 'voices'} voices ready!`);
    } else if (h.status === 'loading') {
      pendingServer = null;
      applyServer(base, key);
      setServerStatus('loading', h.data);
      selectEngine('cloud', { user: false });
      store.set('vocalis.engine', 'cloud');
      startWakePolling(3500, 180000);
      closeServerDialog();
      showToast('Server found! It’s waking up — your first generation will wait for it.');
    } else if (h.status === 'offline') {
      pendingServer = null;
      setServerResult(h.error === 'auth'
        ? 'The server is online but rejected the API key. Double-check the key and try again.'
        : `The server answered with an error (HTTP ${h.http || '?'}). Make sure the URL points to an Ulrion Voice backend.`, 'err');
    } else {
      pendingServer = { base, key };
      const idle = $('.gen-idle', el.btnServerSave);
      if (idle) idle.textContent = 'Save anyway';
      const reason = h.error === 'timeout' ? 'timed out' : 'network/DNS error';
      setServerResult(`Couldn\u2019t reach that server (${reason}). The server may be running, but this network/DNS may be blocking the URL. Check the URL, try another DNS (1.1.1.1), or press \u201cSave anyway\u201d to keep trying in the background.`, 'err');
    }
  }

  function onServerRemove() {
    resetPolling();
    store.remove('vocalis.server');
    state.server = { base: normalizeLoose(CONFIG.apiBase), key: String(CONFIG.apiKey || '').trim() };
    state.voices.cloud = [];
    state.serverInfo = null;
    pendingServer = null;
    closeServerDialog();
    if (state.server.base) {
      setServerStatus('checking');
      fetchHealth(6500).then((h) => {
        if (h.status === 'online') onServerOnline(h.data);
        else if (h.status === 'loading') { setServerStatus('loading', h.data); startWakePolling(3500, 160000); }
        else setServerStatus('offline');
      });
    } else {
      setServerStatus('unconfigured');
      if (state.engine === 'cloud') selectEngine('neural', { user: false });
      updateHint();
    }
    showToast('Cloud server disconnected.');
  }

  /* ============================================================================
     EVENT WIRING
     ========================================================================== */
  function bindPlayerEvents() {
    audio.addEventListener('play', () => { updateTransportUI(); ensureTick(); });
    audio.addEventListener('pause', () => { updateTransportUI(); });
    audio.addEventListener('ended', () => { updateTransportUI(); drawWave(1); });
    audio.addEventListener('timeupdate', () => {
      if (Player.mode !== 'audio') return;
      const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Player.duration || 0);
      const t = audio.currentTime || 0;
      if (audio.paused) {
        updateTimes(t, d);
        if (!seekDragging) setSeek(d ? t / d : 0);
        drawWave(d ? t / d : 0);
      }
    });
    audio.addEventListener('loadedmetadata', () => {
      if (Player.mode === 'audio' && isFinite(audio.duration) && audio.duration > 0) {
        if (Math.abs((Player.duration || 0) - audio.duration) > 0.05) {
          Player.duration = audio.duration;
          renderPlayerHeader();
        }
        updateTimes(audio.currentTime || 0, Player.duration);
      }
    });
    audio.addEventListener('error', () => {
      if (Player.mode === 'audio' && Player.item && audio.getAttribute('src')) showAlert('This audio could not be played. Try generating it again.');
    });

    el.playBtn.addEventListener('click', togglePlayback);
    el.download.addEventListener('click', () => { if (Player.item) downloadItem(Player.item); });
    el.clearRecent.addEventListener('click', clearHistory);

    el.seek.addEventListener('pointerdown', () => { seekDragging = true; });
    window.addEventListener('pointerup', () => { seekDragging = false; });
    el.seek.addEventListener('input', () => {
      if (Player.mode !== 'audio') return;
      const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Player.duration || 0);
      if (!d) return;
      const ratio = Number(el.seek.value) / 1000;
      audio.currentTime = ratio * d;
      setRangeFill(el.seek, ratio * 100);
      updateTimes(ratio * d, d);
      if (audio.paused) drawWave(ratio);
    });

    const ratioFromEvent = (e) => {
      const rect = el.waveCanvas.getBoundingClientRect();
      return { ratio: clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1), x: e.clientX - rect.left };
    };
    const waveSeekTo = (ratio) => {
      const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Player.duration || 0);
      if (!d) return;
      audio.currentTime = clamp(ratio, 0, 0.999) * d;
      setSeek(ratio);
      updateTimes(audio.currentTime || 0, d);
      if (audio.paused) drawWave(ratio);
    };
    el.waveCanvas.addEventListener('pointerdown', (e) => {
      if (Player.mode !== 'audio' || !Player.item) return;
      waveDragging = true;
      try { el.waveCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      waveSeekTo(ratioFromEvent(e).ratio);
    });
    el.waveCanvas.addEventListener('pointermove', (e) => {
      if (Player.mode !== 'audio') return;
      if (waveDragging) { waveSeekTo(ratioFromEvent(e).ratio); return; }
      if (!Player.peaks) return;
      const g = waveGeometry();
      const pos = ratioFromEvent(e);
      const idx = Math.floor(((pos.x - g.offsetX) / g.totalW) * g.n);
      const hover = (idx >= 0 && idx < g.n) ? idx : -1;
      if (hover !== Player.hover) {
        Player.hover = hover;
        if (audio.paused) drawWave(currentProgress());
      }
    });
    const endWaveDrag = (e) => {
      if (!waveDragging) return;
      waveDragging = false;
      try { el.waveCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    el.waveCanvas.addEventListener('pointerup', endWaveDrag);
    el.waveCanvas.addEventListener('pointercancel', endWaveDrag);
    el.waveCanvas.addEventListener('pointerleave', () => {
      if (!waveDragging && Player.hover !== -1) {
        Player.hover = -1;
        if (Player.mode === 'audio' && audio.paused) drawWave(currentProgress());
      }
    });
  }

  function bindAccountSync() {
    const favBtn = document.getElementById('btn-fav-player');
    if (favBtn) favBtn.addEventListener('click', async () => {
      if (Player.item && Player.item.projectTitle) return;
      const v = Player.item && Player.item.voice;
      if (!v || !v.id) { showToast('Generate or select a voice first.'); return; }
      await toggleFavVoice(v.id, favBtn);
    });

    window.addEventListener('ulrion:favourites-sync', () => {
      syncFavButtons();
      // Re-render popover if open so hearts reflect.
      if (el.voicePop && !el.voicePop.hidden) renderVoicePopover();
    });
    window.addEventListener('ulrion:history-sync', (e) => {
      const remote = (e && e.detail && Array.isArray(e.detail.items)) ? e.detail.items : [];
      mergeRemoteHistory(remote);
    });
    window.addEventListener('ulrion:auth-changed', (e) => {
      const signedIn = !!(e && e.detail && e.detail.signedIn);
      syncFavButtons();
      if (!signedIn) {
        // Clear local in-memory history view; Firestore will resync on next sign-in.
        // Keep nothing sensitive around.
        state.history = [];
        state.voices.cloud = [];
        renderHistory();
      } else if (state.server.base && state.serverStatus === 'online' && !state.voices.cloud.length) {
        loadCloudVoices();
      }
      updateHistorySyncBadge(signedIn);
    });
  }

  function updateHistorySyncBadge(signedIn) {
    const b = document.getElementById('history-sync-badge');
    if (!b) return;
    b.hidden = !signedIn;
    b.textContent = signedIn ? 'Synced across devices' : '';
  }

  function mergeRemoteHistory(remoteItems) {
    // Keep local blobs for items we already have this session; overlay remote metadata.
    const localById = new Map();
    (state.history || []).forEach((it) => { if (it && it.id) localById.set(it.id, it); });
    const merged = [];
    const seen = new Set();
    (remoteItems || []).forEach((r) => {
      if (!r || !r.id) return;
      const local = localById.get(r.id);
      if (local && local.blob) {
        merged.push(Object.assign({}, r, {
          blob: local.blob, url: local.url || '', remote: true,
          projectTitle: r.projectTitle || local.projectTitle || '',
          sceneCount: r.sceneCount || local.sceneCount || 0,
        }));
      } else {
        merged.push(Object.assign({}, r, { blob: null, url: '', remote: true }));
      }
      seen.add(r.id);
    });
    // Keep any local-only items (not yet synced / no auth) at front.
    (state.history || []).forEach((it) => {
      if (!it || !it.id || seen.has(it.id)) return;
      if (it.blob) merged.unshift(it);
    });
    state.history = merged.slice(0, HISTORY_LIMIT);
    renderHistory();
  }

  function bindEvents() {
    bindAccountSync();
    bindProjectScenes();
    if (el.modeTabs) {
      $$('.studio-tab', el.modeTabs).forEach((tab) => {
        tab.addEventListener('click', () => {
          const mode = tab.dataset.mode === 'project' ? 'project' : 'quick';
          if (state.studioMode !== mode) setStudioMode(mode);
        });
      });
    }
    if (el.projectTitle) {
      el.projectTitle.addEventListener('input', () => {
        project.title = el.projectTitle.value.slice(0, 80);
        saveProject();
      });
    }
    if (el.btnAddScene) el.btnAddScene.addEventListener('click', addScene);
    if (el.btnProjectExample) el.btnProjectExample.addEventListener('click', loadExampleProject);
    if (el.btnProjectClear) el.btnProjectClear.addEventListener('click', clearProject);

    el.textarea.addEventListener('input', () => { updateCounter(); saveDraft(); });

    el.btnSample.addEventListener('click', () => {
      el.textarea.value = SAMPLE_TEXTS[state.sampleIdx % SAMPLE_TEXTS.length];
      state.sampleIdx += 1;
      updateCounter();
      saveDraft();
      el.textarea.focus();
    });
    el.btnClear.addEventListener('click', () => {
      el.textarea.value = '';
      updateCounter();
      saveDraft();
      el.textarea.focus();
    });

    $$('.seg', el.engineButtons).forEach((btn) => {
      btn.addEventListener('click', () => selectEngine(btn.dataset.engine, { user: true }));
    });

    el.voiceBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleVoicePopover(); });
    document.addEventListener('pointerdown', (e) => {
      if (el.voicePop.hidden) return;
      if (el.voicePop.contains(e.target) || el.voiceBtn.contains(e.target)) return;
      toggleVoicePopover(false);
    });

    el.speed.addEventListener('input', () => {
      state.speed = Math.round(parseFloat(el.speed.value) * 100) / 100;
      syncSpeedUI();
      store.set('vocalis.speed', String(state.speed));
      updatePresetActive();
    });
    el.pitch.addEventListener('input', () => {
      state.pitch = Math.round(parseFloat(el.pitch.value) * 10) / 10;
      syncPitchUI();
      store.set('vocalis.pitch', String(state.pitch));
    });

    el.generate.addEventListener('click', onGenerate);
    el.cancel.addEventListener('click', cancelGeneration);

    el.statusPill.addEventListener('click', openServerDialog);
    el.serverForm.addEventListener('submit', onServerSubmit);
    el.btnServerX.addEventListener('click', closeServerDialog);
    el.btnServerClose.addEventListener('click', closeServerDialog);
    el.btnServerClear.addEventListener('click', onServerRemove);
    if (el.btnServerCustom) el.btnServerCustom.addEventListener('click', startCustomServerEntry);
    el.dialog.addEventListener('click', (e) => { if (e.target === el.dialog) closeServerDialog(); });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.voicePop.hidden) {
        toggleVoicePopover(false);
        el.voiceBtn.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (el.dialog.open) return;
        e.preventDefault();
        if (!state.busy) onGenerate();
      }
    });

    bindPlayerEvents();
  }

  /* ============================================================================
     BOOT
     ========================================================================== */
  async function boot() {
    // Restore draft (first-time visitors get a ready-to-play sample text).
    el.textarea.value = store.get('vocalis.text', '');
    if (!el.textarea.value && !store.get('vocalis.visited', '')) {
      el.textarea.value = SAMPLE_TEXTS[0];
      store.set('vocalis.visited', '1');
      store.set('vocalis.text', el.textarea.value);
    }
    updateCounter();
    syncSpeedUI();
    syncPitchUI();
    loadProject();

    refreshDeviceVoices();
    if ('speechSynthesis' in window) {
      if (typeof speechSynthesis.addEventListener === 'function') speechSynthesis.addEventListener('voiceschanged', refreshDeviceVoices);
      else speechSynthesis.onvoiceschanged = refreshDeviceVoices;
    }

    if (window.ResizeObserver) new ResizeObserver(() => resizeWave()).observe(el.waveCanvas);
    else window.addEventListener('resize', resizeWave);

    bindEvents();

    // Initial engine: respects the last explicit choice; the cloud engine is
    // only activated after the server has been verified as reachable.
    const pref = store.get('vocalis.engine', '');
    let initial = (pref === 'device' || pref === 'neural') ? pref : 'neural';
    if (initial === 'device' && !('speechSynthesis' in window)) initial = 'neural';
    state.engine = initial;
    ensureVoice();
    renderVoiceButton();
    updateHint();
    updateEngineUI();
    updateTransportUI();
    renderPresets();
    setStudioMode(store.get('vocalis.mode', 'quick'), { silent: true });

    if (!state.server.base) {
      setServerStatus('unconfigured');
      updateHint();
      return;
    }

    setServerStatus('checking');
    const h = await fetchHealth(6500);
    if (h.status === 'online') {
      onServerOnline(h.data);
    } else if (h.status === 'loading') {
      setServerStatus('loading', h.data);
      startWakePolling(3500, 180000);
    } else if (h.status === 'unreachable') {
      setServerStatus('unreachable', { reason: h.error === 'timeout' ? 'timeout' : 'DNS/network' });
      startWakePolling(8000, 150000);
      showToast('Can’t reach the cloud server from this network. The server may be up, but your DNS/network is blocking it. Try switching DNS to 1.1.1.1 / 8.8.8.8.', 7000);
    } else {
      setServerStatus('offline', { reason: h.error === 'auth' ? 'API key rejected' : (h.http ? 'HTTP ' + h.http : '') });
    }
    updateHint();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Fallback if the auth module didn't load (ad blocker / connection issue).
  setTimeout(() => {
    if (!window.UlrionAuth) {
      const note = document.querySelector('.auth-gate-note');
      if (note) note.textContent = 'Sign-in could not load. Check your connection or ad blocker, then refresh the page.';
      const gate = document.getElementById('auth-gate');
      if (gate) gate.hidden = false;
    }
  }, 7000);

})();
