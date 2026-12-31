/* ============================================================================
   Ulrion Voice — accounts, auth gate, synced history & favourites
   Firebase Auth + Firestore (modular SDK). The studio requires a free account.
   ========================================================================== */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, getRedirectResult,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  sendPasswordResetEmail, sendEmailVerification,
  updateProfile, updatePassword, deleteUser,
  reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore, doc, setDoc, deleteDoc, getDocs, collection, query, orderBy, limit,
  onSnapshot, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

(function () {
  'use strict';

  const cfg = (window.ULRION_CONFIG || window.VOCALIS_CONFIG || {}).firebase;
  if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) return;

  let app, auth, db;
  try {
    app = initializeApp(cfg);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (e) {
    console.warn('Ulrion Voice: Firebase could not start.', e);
    return;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const el = {
    area: $('#auth-area'),
    signin: $('#auth-signin-btn'),
    user: $('#auth-user'),
    userBtn: $('#auth-user-btn'),
    avatar: $('#auth-avatar'),
    userLabel: $('#auth-user-label'),
    menu: $('#auth-menu'),
    menuAvatar: $('#auth-menu-avatar'),
    menuName: $('#auth-menu-name'),
    menuEmail: $('#auth-menu-email'),
    menuProvider: $('#auth-menu-provider'),
    verifyRow: $('#auth-verify-row'),
    resend: $('#auth-resend'),
    signout: $('#auth-signout-btn'),
    manageBtn: $('#auth-manage-btn'),

    gate: $('#auth-gate'),
    gateSignin: $('#gate-signin-btn'),
    gateSignup: $('#gate-signup-btn'),
    gateGoogle: $('#gate-google-btn'),
    studio: $('#studio'),

    dialog: $('#auth-dialog'),
    form: $('#auth-form'),
    title: $('#auth-title'),
    subtitle: $('#auth-subtitle'),
    tabs: $('.auth-tabs', $('#auth-dialog') || document),
    tabSignin: $('#auth-tab-signin'),
    tabSignup: $('#auth-tab-signup'),
    google: $('#btn-google'),
    email: $('#auth-email'),
    password: $('#auth-password'),
    pwToggle: $('#auth-pw-toggle'),
    passwordHint: $('#auth-password-hint'),
    forgotRow: $('#btn-forgot') ? $('#btn-forgot').closest('.auth-row') : null,
    forgot: $('#btn-forgot'),
    message: $('#auth-message'),
    submit: $('#btn-auth-submit'),
    submitLabel: $('#auth-submit-label'),
    submitBusy: $('#auth-submit-busy'),
    busyText: $('#auth-busy-text'),
    btnX: $('#btn-auth-x'),
    btnClose: $('#btn-auth-close'),
    toast: $('#toast'),

    accountDialog: $('#account-dialog'),
    accountForm: $('#account-form'),
    accountX: $('#btn-account-x'),
    accountClose: $('#btn-account-close'),
    accountAvatar: $('#account-avatar'),
    accountName: $('#account-name-display'),
    accountEmail: $('#account-email-display'),
    accountProvider: $('#account-provider-display'),
    accountVerifyRow: $('#account-verify-row'),
    accountResend: $('#account-resend'),
    accountNameInput: $('#account-name-input'),
    accountSaveName: $('#btn-account-save-name'),
    accountNameMsg: $('#account-name-msg'),
    accountPwSection: $('#account-password-section'),
    accountPwCurrent: $('#account-current-password'),
    accountPwNew: $('#account-new-password'),
    accountPwSave: $('#btn-account-save-pw'),
    accountPwMsg: $('#account-pw-msg'),
    accountGoogleNote: $('#account-google-note'),
    accountDelete: $('#btn-account-delete'),
    accountDeleteMsg: $('#account-delete-msg'),
    accountSignout: $('#btn-account-signout'),
  };
  if (!el.area || !el.dialog || !el.form) return;

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const HISTORY_LIMIT = 40;
  const MODE_COPY = {
    signin: { title: 'Sign in to Ulrion Voice', subtitle: 'Sign in to use the studio, sync history, and save favourites across devices.', submit: 'Sign in', busy: 'Signing in…', autocomplete: 'current-password', placeholder: 'Your password' },
    signup: { title: 'Create your free account', subtitle: 'Create a free account to use the studio, sync history, and save favourites.', submit: 'Create account', busy: 'Creating account…', autocomplete: 'new-password', placeholder: 'At least 6 characters' },
  };

  let currentUser = null;
  let mode = 'signin';
  let busy = false;
  let toastTimer = 0;
  let unsubHistory = null;
  let unsubFavs = null;
  let favIds = new Set();
  let historyItems = [];
  let syncReady = false;

  /* ------------------------------------------------------------------ helpers */
  function toast(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 4200);
  }
  function esc(s) { return String(s == null ? '' : s); }
  function setMessage(node, text, kind) {
    if (!node) return;
    node.textContent = text || '';
    node.className = 'server-result' + (kind ? ' ' + kind : '');
    node.hidden = !text;
  }
  function setBusy(on, label) {
    busy = !!on;
    [el.submit, el.google, el.email, el.password, el.forgot, el.tabSignin, el.tabSignup].forEach((node) => { if (node) node.disabled = busy; });
    if (el.submit) el.submit.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (el.submitLabel) el.submitLabel.hidden = busy;
    if (el.submitBusy) el.submitBusy.hidden = !busy;
    if (el.busyText && label) el.busyText.textContent = label;
  }
  function firstName(user) {
    const full = String((user && user.displayName) || '').trim();
    if (full) return full.split(/\s+/)[0];
    const email = String((user && user.email) || '');
    return email.split('@')[0] || 'there';
  }
  function initialsOf(user) {
    const src = String((user && (user.displayName || user.email)) || 'U').trim();
    const parts = src.split(/[\s._-]+/).filter(Boolean);
    const a = (parts[0] || 'U').charAt(0);
    const b = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }
  function setAvatar(host, user) {
    if (!host) return;
    host.textContent = '';
    const fallback = initialsOf(user);
    if (user && user.photoURL) {
      const img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.src = user.photoURL;
      img.addEventListener('error', () => { host.textContent = fallback; }, { once: true });
      host.appendChild(img);
    } else {
      host.textContent = fallback;
    }
  }
  function isGoogleUser(user) {
    return !!user && Array.isArray(user.providerData) && user.providerData.some((p) => p.providerId === 'google.com');
  }
  function isPasswordUser(user) {
    return !!user && Array.isArray(user.providerData) && user.providerData.some((p) => p.providerId === 'password');
  }
  function needsVerification(user) {
    return !!user && !!user.email && !user.emailVerified && isPasswordUser(user) && !isGoogleUser(user);
  }
  function authErrorText(err, context) {
    const code = (err && err.code) || '';
    switch (code) {
      case 'auth/invalid-email': return 'That email address doesn’t look right. Check it and try again.';
      case 'auth/missing-email': return 'Enter your email address first.';
      case 'auth/missing-password': return 'Enter your password.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found': return context === 'signup' ? 'That email can’t be used right now. Please try another one.' : 'Email or password is incorrect. Check both and try again.';
      case 'auth/email-already-in-use': return 'An account with this email already exists. Switch to Sign in, or reset your password.';
      case 'auth/weak-password': return 'Your password needs at least 6 characters.';
      case 'auth/too-many-requests': return 'Too many attempts. Please wait a few minutes and try again.';
      case 'auth/network-request-failed': return 'Network error — check your connection and try again.';
      case 'auth/user-disabled': return 'This account has been disabled.';
      case 'auth/operation-not-allowed': return 'That sign-in method isn’t enabled for this Firebase project yet.';
      case 'auth/unauthorized-domain': return 'This website’s domain isn’t authorized in Firebase Authentication settings.';
      case 'auth/account-exists-with-different-credential': return 'An account already exists for this email with a different sign-in method. Try the other sign-in option.';
      case 'auth/popup-blocked': return 'Your browser blocked the Google popup. Allow popups for this site and try again.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request': return 'Google sign-in was cancelled.';
      case 'auth/operation-not-supported-in-this-environment':
      case 'auth/web-storage-unsupported': return 'Sign-in couldn’t open a popup in this browser. Try again, or allow third-party storage/cookies for this site.';
      case 'auth/requires-recent-login': return 'For security, sign in again and then retry this action.';
      case 'auth/credential-already-in-use': return 'That sign-in is already linked to another account.';
      default: {
        const raw = err && err.message ? String(err.message) : '';
        if (!raw) return 'Something went wrong. Please try again.';
        return raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\s*\.?$/i, '').replace(/\.$/, '') + '.';
      }
    }
  }

  /* ------------------------------------------------------------------ Gate */
  function applyGate(signedIn) {
    document.body.classList.toggle('auth-locked', !signedIn);
    document.body.classList.toggle('auth-ready', true);
    if (el.gate) el.gate.hidden = signedIn;
    if (el.studio) el.studio.hidden = !signedIn;
    const recent = document.getElementById('recent');
    if (recent && !signedIn) { /* studio hidden */ }
  }

  function setMenu(open) {
    if (!el.menu) return;
    el.menu.hidden = !open;
    el.userBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderUser(user) {
    currentUser = user || null;
    const signedIn = !!user;
    el.area.dataset.authState = signedIn ? 'signed-in' : 'signed-out';
    if (el.signin) el.signin.hidden = signedIn;
    if (el.user) el.user.hidden = !signedIn;
    applyGate(signedIn);
    if (!signedIn) {
      setMenu(false);
      stopSync();
      emitAuth();
      return;
    }
    const name = user.displayName || firstName(user);
    setAvatar(el.avatar, user);
    setAvatar(el.menuAvatar, user);
    if (el.userLabel) el.userLabel.textContent = firstName(user);
    if (el.menuName) el.menuName.textContent = name;
    if (el.menuEmail) el.menuEmail.textContent = user.email || '';
    if (el.menuProvider) el.menuProvider.textContent = isGoogleUser(user) ? 'Google account' : 'Email account';
    if (el.userBtn) el.userBtn.title = user.email || 'Account';
    if (el.verifyRow) el.verifyRow.hidden = !needsVerification(user);
    if (el.dialog && el.dialog.open) el.dialog.close();
    startSync(user);
    emitAuth();
  }

  function emitAuth() {
    const detail = { user: currentUser, signedIn: !!currentUser, uid: currentUser ? currentUser.uid : null };
    window.dispatchEvent(new CustomEvent('ulrion:auth-changed', { detail }));
    if (window.UlrionAuth && typeof window.UlrionAuth._emit === 'function') window.UlrionAuth._emit();
  }

  /* ------------------------------------------------------------------ Sync (Firestore) */
  function stopSync() {
    if (unsubHistory) { try { unsubHistory(); } catch (e) {} unsubHistory = null; }
    if (unsubFavs) { try { unsubFavs(); } catch (e) {} unsubFavs = null; }
    favIds = new Set();
    historyItems = [];
    syncReady = false;
    window.dispatchEvent(new CustomEvent('ulrion:favourites-sync', { detail: { ids: [], set: favIds } }));
    window.dispatchEvent(new CustomEvent('ulrion:history-sync', { detail: { items: [] } }));
  }

  function startSync(user) {
    stopSync();
    if (!user || !db) return;
    syncReady = true;
    try {
      const favRef = collection(db, 'users', user.uid, 'favourites');
      unsubFavs = onSnapshot(favRef, (snap) => {
        favIds = new Set();
        snap.forEach((d) => favIds.add(d.id));
        window.dispatchEvent(new CustomEvent('ulrion:favourites-sync', { detail: { ids: Array.from(favIds), set: new Set(favIds) } }));
      }, (err) => {
        console.warn('Ulrion Voice favourites sync:', err && err.code || err);
        if (err && err.code === 'permission-denied') toast('Could not sync favourites (permission denied).', 5000);
      });
    } catch (e) { console.warn('Ulrion Voice favourites sync init:', e); }

    try {
      const histRef = query(collection(db, 'users', user.uid, 'history'), orderBy('createdAt', 'desc'), limit(HISTORY_LIMIT));
      unsubHistory = onSnapshot(histRef, (snap) => {
        historyItems = [];
        snap.forEach((d) => {
          const v = d.data() || {};
          historyItems.push({
            id: d.id,
            text: v.text || '',
            voice: v.voice || null,
            engine: v.engine || 'cloud',
            speed: typeof v.speed === 'number' ? v.speed : 1,
            pitch: typeof v.pitch === 'number' ? v.pitch : 1,
            duration: typeof v.duration === 'number' ? v.duration : 0,
            createdAt: v.createdAt && v.createdAt.toMillis ? v.createdAt.toMillis() : (v.createdAtMs || Date.now()),
            projectTitle: v.projectTitle || '',
            sceneCount: typeof v.sceneCount === 'number' ? v.sceneCount : 0,
            remote: true,
            blob: null,
            url: '',
          });
        });
        window.dispatchEvent(new CustomEvent('ulrion:history-sync', { detail: { items: historyItems.slice() } }));
      }, (err) => {
        console.warn('Ulrion Voice history sync:', err && err.code || err);
        if (err && err.code === 'permission-denied') toast('Could not sync history (permission denied).', 5000);
      });
    } catch (e) { console.warn('Ulrion Voice history sync init:', e); }
  }

  async function saveHistoryItem(item) {
    if (!currentUser || !db || !item || !item.id) return;
    try {
      const ref = doc(db, 'users', currentUser.uid, 'history', String(item.id));
      await setDoc(ref, {
        text: String(item.text || '').slice(0, 8000),
        voice: item.voice || null,
        engine: item.engine || 'cloud',
        speed: typeof item.speed === 'number' ? item.speed : 1,
        pitch: typeof item.pitch === 'number' ? item.pitch : 1,
        duration: typeof item.duration === 'number' ? item.duration : 0,
        projectTitle: item.projectTitle ? String(item.projectTitle).slice(0, 120) : '',
        sceneCount: typeof item.sceneCount === 'number' ? item.sceneCount : 0,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      }, { merge: true });
    } catch (e) { console.warn('Ulrion Voice: could not save history item.', e); }
  }

  async function deleteHistoryItem(id) {
    if (!currentUser || !db || !id) return;
    try { await deleteDoc(doc(db, 'users', currentUser.uid, 'history', String(id))); }
    catch (e) { console.warn('Ulrion Voice: could not delete history item.', e); }
  }

  async function clearHistoryRemote() {
    if (!currentUser || !db) return;
    const snap = await getDocs(collection(db, 'users', currentUser.uid, 'history'));
    const docs = [];
    snap.forEach((d) => docs.push(d));
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  async function toggleFavourite(voiceId) {
    if (!currentUser || !db || !voiceId) return { ok: false, reason: 'signed-out' };
    const id = String(voiceId);
    const ref = doc(db, 'users', currentUser.uid, 'favourites', id);
    const wasFav = favIds.has(id);
    try {
      if (wasFav) await deleteDoc(ref);
      else await setDoc(ref, { voiceId: id, createdAt: serverTimestamp(), createdAtMs: Date.now() });
      return { ok: true, favourite: !wasFav };
    } catch (e) {
      console.warn('Ulrion Voice: could not update favourite.', e);
      toast('Could not save favourite. Check your connection and try again.', 4200);
      return { ok: false, error: e };
    }
  }

  /* ------------------------------------------------------------------ Auth dialog */
  function setMode(next) {
    mode = next === 'signup' ? 'signup' : 'signin';
    const c = MODE_COPY[mode];
    el.title.textContent = c.title;
    el.subtitle.textContent = c.subtitle;
    el.submitLabel.textContent = c.submit;
    el.password.autocomplete = c.autocomplete;
    el.password.placeholder = c.placeholder;
    el.passwordHint.hidden = mode !== 'signup';
    if (el.forgotRow) el.forgotRow.hidden = mode !== 'signin';
    el.tabSignin.classList.toggle('active', mode === 'signin');
    el.tabSignup.classList.toggle('active', mode === 'signup');
    el.tabSignin.setAttribute('aria-selected', mode === 'signin' ? 'true' : 'false');
    el.tabSignup.setAttribute('aria-selected', mode === 'signup' ? 'true' : 'false');
    el.password.value = '';
    setMessage(el.message, '', '');
  }

  function openDialog(startMode) {
    if (el.dialog.open) return;
    setMode(startMode || 'signin');
    setBusy(false);
    el.password.type = 'password';
    if (el.pwToggle) { el.pwToggle.textContent = 'Show'; el.pwToggle.setAttribute('aria-pressed', 'false'); el.pwToggle.setAttribute('aria-label', 'Show password'); }
    el.email.value = (currentUser && currentUser.email) || '';
    el.dialog.showModal();
    setTimeout(() => { if (!el.dialog.open) return; (el.email.value ? el.password : el.email).focus(); }, 30);
  }
  function closeDialog() { if (el.dialog.open) el.dialog.close(); }

  function openAccountDialog() {
    if (!el.accountDialog || !currentUser) return;
    const u = currentUser;
    if (el.accountAvatar) setAvatar(el.accountAvatar, u);
    if (el.accountName) el.accountName.textContent = u.displayName || firstName(u);
    if (el.accountEmail) el.accountEmail.textContent = u.email || '';
    if (el.accountProvider) el.accountProvider.textContent = isGoogleUser(u) ? 'Google account' : 'Email account';
    if (el.accountNameInput) el.accountNameInput.value = u.displayName || '';
    if (el.accountVerifyRow) el.accountVerifyRow.hidden = !needsVerification(u);
    const pwUser = isPasswordUser(u);
    if (el.accountPwSection) el.accountPwSection.hidden = !pwUser;
    if (el.accountGoogleNote) el.accountGoogleNote.hidden = pwUser;
    setMessage(el.accountNameMsg, '', '');
    setMessage(el.accountPwMsg, '', '');
    setMessage(el.accountDeleteMsg, '', '');
    if (el.accountPwCurrent) el.accountPwCurrent.value = '';
    if (el.accountPwNew) el.accountPwNew.value = '';
    el.accountDialog.showModal();
  }
  function closeAccountDialog() { if (el.accountDialog && el.accountDialog.open) el.accountDialog.close(); }

  function wireDialog() {
    if (el.signin) el.signin.addEventListener('click', () => openDialog('signin'));
    if (el.gateSignin) el.gateSignin.addEventListener('click', () => openDialog('signin'));
    if (el.gateSignup) el.gateSignup.addEventListener('click', () => openDialog('signup'));
    if (el.userBtn) el.userBtn.addEventListener('click', (ev) => { ev.stopPropagation(); if (el.menu.hidden) openMenu(); else setMenu(false); });
    document.addEventListener('click', (ev) => {
      if (!el.menu || el.menu.hidden) return;
      if (el.menu.contains(ev.target) || (el.userBtn && el.userBtn.contains(ev.target))) return;
      setMenu(false);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && el.menu && !el.menu.hidden) { setMenu(false); if (el.userBtn) el.userBtn.focus(); }
    });

    if (el.tabSignin) el.tabSignin.addEventListener('click', () => { if (!busy) setMode('signin'); });
    if (el.tabSignup) el.tabSignup.addEventListener('click', () => { if (!busy) setMode('signup'); });
    if (el.tabs) el.tabs.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault(); if (busy) return;
      const next = mode === 'signin' ? 'signup' : 'signin'; setMode(next); (next === 'signin' ? el.tabSignin : el.tabSignup).focus();
    });

    if (el.btnX) el.btnX.addEventListener('click', closeDialog);
    if (el.btnClose) el.btnClose.addEventListener('click', closeDialog);
    if (el.dialog) el.dialog.addEventListener('click', (ev) => { if (ev.target === el.dialog) closeDialog(); });
    if (el.dialog) el.dialog.addEventListener('close', () => { el.password.value = ''; setBusy(false); setMessage(el.message, '', ''); });

    if (el.pwToggle) el.pwToggle.addEventListener('click', () => {
      const show = el.password.type === 'password';
      el.password.type = show ? 'text' : 'password';
      el.pwToggle.textContent = show ? 'Hide' : 'Show';
      el.pwToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
      el.pwToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      el.password.focus({ preventScroll: true });
    });
    [el.email, el.password].forEach((input) => { if (input) input.addEventListener('input', () => { if (el.message && !el.message.hidden && el.message.classList.contains('err')) setMessage(el.message, '', ''); }); });

    if (el.manageBtn) el.manageBtn.addEventListener('click', () => { setMenu(false); openAccountDialog(); });
    if (el.accountX) el.accountX.addEventListener('click', closeAccountDialog);
    if (el.accountClose) el.accountClose.addEventListener('click', closeAccountDialog);
    if (el.accountDialog) el.accountDialog.addEventListener('click', (ev) => { if (ev.target === el.accountDialog) closeAccountDialog(); });
  }

  async function openMenu() {
    setMenu(true);
    const u = auth.currentUser;
    if (!u) return;
    try { await u.reload(); } catch (e) { /* offline */ }
    const fresh = auth.currentUser;
    if (fresh) {
      setAvatar(el.avatar, fresh);
      setAvatar(el.menuAvatar, fresh);
      if (el.menuName) el.menuName.textContent = fresh.displayName || firstName(fresh);
      if (el.menuEmail) el.menuEmail.textContent = fresh.email || '';
      if (el.verifyRow) el.verifyRow.hidden = !needsVerification(fresh);
      if (el.userLabel) el.userLabel.textContent = firstName(fresh);
    }
  }

  async function doGoogleSignIn() {
    if (busy) return;
    setMessage(el.message, '', '');
    setBusy(true, 'Opening Google…');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      setBusy(false); closeDialog();
      toast('Welcome, ' + firstName(cred.user) + '!', 3600);
    } catch (err) {
      const code = (err && err.code) || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setBusy(false); setMessage(el.message, 'Google sign-in was cancelled.', 'info'); return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try { setMessage(el.message, 'Opening Google sign-in…', 'info'); await signInWithRedirect(auth, provider); return; }
        catch (err2) { setBusy(false); setMessage(el.message, authErrorText(err2), 'err'); return; }
      }
      setBusy(false); setMessage(el.message, authErrorText(err), 'err');
    }
  }

  function wireActions() {
    if (el.form) el.form.addEventListener('submit', async (ev) => {
      ev.preventDefault(); if (busy) return;
      const email = el.email.value.trim();
      const password = el.password.value;
      if (!email) { setMessage(el.message, 'Enter your email address.', 'err'); el.email.focus(); return; }
      if (!EMAIL_RE.test(email)) { setMessage(el.message, authErrorText({ code: 'auth/invalid-email' }), 'err'); el.email.focus(); return; }
      if (!password) { setMessage(el.message, 'Enter your password.', 'err'); el.password.focus(); return; }
      if (mode === 'signup' && password.length < 6) { setMessage(el.message, authErrorText({ code: 'auth/weak-password' }), 'err'); el.password.focus(); return; }
      setMessage(el.message, '', '');
      setBusy(true, MODE_COPY[mode].busy);
      try {
        if (mode === 'signup') {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          sendEmailVerification(cred.user).catch(() => {});
          setBusy(false); closeDialog();
          toast('Account created — welcome, ' + firstName(cred.user) + '! We sent a verification link to ' + email + '.', 7000);
        } else {
          const cred = await signInWithEmailAndPassword(auth, email, password);
          setBusy(false); closeDialog();
          toast('Welcome back, ' + firstName(cred.user) + '!', 3600);
        }
      } catch (err) { setBusy(false); setMessage(el.message, authErrorText(err, mode), 'err'); }
    });

    if (el.google) el.google.addEventListener('click', doGoogleSignIn);
    if (el.gateGoogle) el.gateGoogle.addEventListener('click', () => { openDialog('signin'); setTimeout(() => { if (el.google && !busy) el.google.click(); }, 80); });

    if (el.forgot) el.forgot.addEventListener('click', async () => {
      if (busy) return;
      const email = el.email.value.trim();
      if (!email) { setMessage(el.message, 'Enter your email above, then click “Forgot password?” again.', 'info'); el.email.focus(); return; }
      if (!EMAIL_RE.test(email)) { setMessage(el.message, authErrorText({ code: 'auth/invalid-email' }), 'err'); el.email.focus(); return; }
      setMessage(el.message, '', ''); setBusy(true, 'Sending link…');
      const generic = 'If an account exists for ' + email + ', a password reset link is on its way. Check your inbox and spam folder.';
      try { await sendPasswordResetEmail(auth, email); setBusy(false); setMessage(el.message, generic, 'ok'); }
      catch (err) { const code = (err && err.code) || ''; setBusy(false); if (code === 'auth/user-not-found') setMessage(el.message, generic, 'ok'); else setMessage(el.message, authErrorText(err), 'err'); }
    });

    async function doResend(btn) {
      const user = auth.currentUser; if (!user || !btn || btn.disabled) return;
      const original = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…';
      try { await sendEmailVerification(user); toast('Verification email sent to ' + user.email + '.'); }
      catch (err) { toast(authErrorText(err), 5200); }
      finally { btn.disabled = false; btn.textContent = original; }
    }
    if (el.resend) el.resend.addEventListener('click', () => doResend(el.resend));
    if (el.accountResend) el.accountResend.addEventListener('click', () => doResend(el.accountResend));

    async function doSignOut() {
      setMenu(false); closeAccountDialog();
      try { await signOut(auth); toast('Signed out.', 2600); }
      catch (err) { toast(authErrorText(err), 4200); }
    }
    if (el.signout) el.signout.addEventListener('click', doSignOut);
    if (el.accountSignout) el.accountSignout.addEventListener('click', doSignOut);

    // Account: save display name
    if (el.accountSaveName) el.accountSaveName.addEventListener('click', async () => {
      const u = auth.currentUser; if (!u) return;
      const name = (el.accountNameInput ? el.accountNameInput.value : '').trim().slice(0, 60);
      setMessage(el.accountNameMsg, '', '');
      el.accountSaveName.disabled = true;
      try {
        await updateProfile(u, { displayName: name || null });
        await u.reload();
        renderUser(auth.currentUser);
        if (el.accountName) el.accountName.textContent = auth.currentUser.displayName || firstName(auth.currentUser);
        setMessage(el.accountNameMsg, 'Name saved.', 'ok');
      } catch (err) { setMessage(el.accountNameMsg, authErrorText(err), 'err'); }
      finally { el.accountSaveName.disabled = false; }
    });

    // Account: change password (email/password users)
    if (el.accountPwSave) el.accountPwSave.addEventListener('click', async () => {
      const u = auth.currentUser; if (!u || !u.email) return;
      const currentPw = el.accountPwCurrent ? el.accountPwCurrent.value : '';
      const nextPw = el.accountPwNew ? el.accountPwNew.value : '';
      setMessage(el.accountPwMsg, '', '');
      if (!currentPw) { setMessage(el.accountPwMsg, 'Enter your current password first.', 'err'); return; }
      if (!nextPw || nextPw.length < 6) { setMessage(el.accountPwMsg, 'New password must be at least 6 characters.', 'err'); return; }
      el.accountPwSave.disabled = true;
      try {
        const cred = EmailAuthProvider.credential(u.email, currentPw);
        await reauthenticateWithCredential(u, cred);
        await updatePassword(u, nextPw);
        if (el.accountPwCurrent) el.accountPwCurrent.value = '';
        if (el.accountPwNew) el.accountPwNew.value = '';
        setMessage(el.accountPwMsg, 'Password updated.', 'ok');
        toast('Password updated.', 3200);
      } catch (err) { setMessage(el.accountPwMsg, authErrorText(err), 'err'); }
      finally { el.accountPwSave.disabled = false; }
    });

    // Account: delete account
    if (el.accountDelete) el.accountDelete.addEventListener('click', async () => {
      const u = auth.currentUser; if (!u) return;
      setMessage(el.accountDeleteMsg, '', '');
      const ok = window.confirm('Delete your Ulrion Voice account? This removes your account and synced history/favourites. This cannot be undone.');
      if (!ok) return;
      el.accountDelete.disabled = true;
      try {
        // Best-effort: clear synced data before deleting auth user.
        try { await clearHistoryRemote(); } catch (e) { /* continue */ }
        try {
          const favSnap = await getDocs(collection(db, 'users', u.uid, 'favourites'));
          const docs = []; favSnap.forEach((d) => docs.push(d));
          for (let i = 0; i < docs.length; i += 400) { const b = writeBatch(db); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
        } catch (e) { /* continue */ }

        try {
          await deleteUser(u);
        } catch (err) {
          if (err && err.code === 'auth/requires-recent-login') {
            // Reauth then retry once.
            if (isPasswordUser(u) && u.email) {
              const pw = window.prompt('For security, enter your current password to delete your account:');
              if (!pw) { setMessage(el.accountDeleteMsg, 'Account deletion cancelled.', 'info'); el.accountDelete.disabled = false; return; }
              const cred = EmailAuthProvider.credential(u.email, pw);
              await reauthenticateWithCredential(u, cred);
              await deleteUser(auth.currentUser);
            } else if (isGoogleUser(u)) {
              const provider = new GoogleAuthProvider();
              await reauthenticateWithPopup(u, provider);
              await deleteUser(auth.currentUser);
            } else {
              throw err;
            }
          } else {
            throw err;
          }
        }
        closeAccountDialog();
        toast('Your account was deleted.', 4200);
      } catch (err) {
        console.warn('Delete account failed', err);
        setMessage(el.accountDeleteMsg, authErrorText(err), 'err');
      } finally {
        el.accountDelete.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------ Public API */
  window.UlrionAuth = {
    getUser() { return auth.currentUser; },
    isSignedIn() { return !!auth.currentUser; },
    getUid() { return auth.currentUser ? auth.currentUser.uid : null; },
    async getIdToken(force) {
      if (!auth.currentUser) return null;
      try { return await auth.currentUser.getIdToken(!!force); }
      catch (e) { return null; }
    },
    openSignIn(mode) { openDialog(mode || 'signin'); },
    openAccount() { if (auth.currentUser) openAccountDialog(); else openDialog('signin'); },
    requireAuth() {
      if (auth.currentUser) return true;
      toast('Sign in to use Ulrion Voice — it’s free.', 4200);
      openDialog('signup');
      return false;
    },
    async signOut() { return signOut(auth); },
    isFavourite(voiceId) { return favIds.has(String(voiceId || '')); },
    getFavouriteIds() { return Array.from(favIds); },
    toggleFavourite(voiceId) { return toggleFavourite(voiceId); },
    saveHistoryItem(item) { return saveHistoryItem(item); },
    deleteHistoryItem(id) { return deleteHistoryItem(id); },
    clearHistory() { return clearHistoryRemote(); },
    getHistory() { return historyItems.slice(); },
    _emit() { /* placeholder for subscribers */ },
  };

  /* ------------------------------------------------------------------ Init */
  wireDialog();
  wireActions();

  // Gate default: until Firebase resolves, keep studio visible? No — requirement says sign-in required.
  // Show gate after a brief moment if still unknown; avoid flash for already-signed-in users by keeping gate hidden and studio visible until resolved.
  // We'll start "locked" visually only once we know signed out.
  applyGate(false); // default locked (safe). If user is already signed in, onAuthStateChanged will unlock quickly.
  if (el.gate) { el.gate.hidden = false; }
  if (el.studio) { el.studio.hidden = true; }
  if (el.signin) el.signin.hidden = false;

  getRedirectResult(auth)
    .then((result) => { if (result && result.user) toast('Welcome, ' + firstName(cred.user) + '!', 3600); })
    .catch((err) => {
      const code = (err && err.code) || '';
      if (!code || code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      console.warn('Ulrion Voice auth redirect:', code);
      toast(authErrorText(err), 5200);
    });

  let authResolved = false;
  const stateTimer = setTimeout(() => {
    if (!authResolved) { el.area.dataset.authState = 'signed-out'; if (el.signin) el.signin.hidden = false; if (hasGate) applyGate(false); }
  }, 5000);

  onAuthStateChanged(auth, (user) => {
    authResolved = true;
    clearTimeout(stateTimer);
    renderUser(user);
  });
})();
