/* ============================================================================
   Ulrion Voice — optional accounts (Firebase Authentication)
   Google sign-in + email/password, loaded as an ES module.
   The studio works fully without signing in; accounts are optional.
   ========================================================================== */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

(function () {
  'use strict';

  const cfg = (window.ULRION_CONFIG || window.VOCALIS_CONFIG || {}).firebase;
  if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) return;

  let auth;
  try {
    const app = initializeApp(cfg);
    auth = getAuth(app);
  } catch (e) {
    console.warn('Ulrion Voice: Firebase Authentication could not start.', e);
    return;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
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
  };
  if (!el.area || !el.dialog || !el.form) return;

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const MODE_COPY = {
    signin: {
      title: 'Sign in to Ulrion Voice',
      subtitle: 'Welcome back — sign in to your free account.',
      submit: 'Sign in',
      busy: 'Signing in…',
      autocomplete: 'current-password',
      placeholder: 'Your password',
    },
    signup: {
      title: 'Create your account',
      subtitle: 'Join Ulrion Voice with email — it’s free and only takes a moment.',
      submit: 'Create account',
      busy: 'Creating account…',
      autocomplete: 'new-password',
      placeholder: 'At least 6 characters',
    },
  };

  let currentUser = null;
  let mode = 'signin';
  let busy = false;
  let toastTimer = 0;

  /* ------------------------------------------------------------------ UI helpers */
  function toast(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 4200);
  }

  function setMessage(text, kind) {
    if (!el.message) return;
    el.message.textContent = text || '';
    el.message.className = 'server-result' + (kind ? ' ' + kind : '');
    el.message.hidden = !text;
  }

  function setBusy(on, label) {
    busy = !!on;
    [el.submit, el.google, el.email, el.password, el.forgot, el.tabSignin, el.tabSignup].forEach((node) => {
      if (node) node.disabled = busy;
    });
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

  function needsVerification(user) {
    return !!user && !!user.email && !user.emailVerified && !isGoogleUser(user);
  }

  function authErrorText(err, context) {
    const code = (err && err.code) || '';
    switch (code) {
      case 'auth/invalid-email':
        return 'That email address doesn’t look right. Check it and try again.';
      case 'auth/missing-email':
        return 'Enter your email address first.';
      case 'auth/missing-password':
        return 'Enter your password.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return context === 'signup'
          ? 'That email can’t be used right now. Please try another one.'
          : 'Email or password is incorrect. Check both and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Switch to Sign in, or reset your password.';
      case 'auth/weak-password':
        return 'Your password needs at least 6 characters.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a few minutes and try again.';
      case 'auth/network-request-failed':
        return 'Network error — check your connection and try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled.';
      case 'auth/operation-not-allowed':
        return 'That sign-in method isn’t enabled for this Firebase project yet.';
      case 'auth/unauthorized-domain':
        return 'This website’s domain isn’t authorized in Firebase Authentication settings.';
      case 'auth/account-exists-with-different-credential':
        return 'An account already exists for this email with a different sign-in method. Sign in with email and password instead.';
      case 'auth/popup-blocked':
        return 'Your browser blocked the Google popup. Allow popups for this site and try again.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Google sign-in was cancelled.';
      case 'auth/operation-not-supported-in-this-environment':
      case 'auth/web-storage-unsupported':
        return 'Your browser blocked the sign-in popup. Try again, or allow third-party storage for this site.';
      case 'auth/credential-already-in-use':
        return 'That sign-in is already linked to another account.';
      default: {
        const raw = err && err.message ? String(err.message) : '';
        if (!raw) return 'Something went wrong. Please try again.';
        return raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\s*\.?$/i, '').replace(/\.$/, '') + '.';
      }
    }
  }

  /* ------------------------------------------------------------------ Account UI */
  function setMenu(open) {
    el.menu.hidden = !open;
    el.userBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderUser(user) {
    currentUser = user || null;
    const signedIn = !!user;
    el.area.dataset.authState = signedIn ? 'signed-in' : 'signed-out';
    el.signin.hidden = signedIn;
    el.user.hidden = !signedIn;
    if (!signedIn) {
      setMenu(false);
      return;
    }
    const name = user.displayName || firstName(user);
    setAvatar(el.avatar, user);
    setAvatar(el.menuAvatar, user);
    el.userLabel.textContent = firstName(user);
    el.menuName.textContent = name;
    el.menuEmail.textContent = user.email || '';
    el.menuProvider.textContent = isGoogleUser(user) ? 'Google account' : 'Email account';
    el.userBtn.title = user.email || 'Account';
    el.verifyRow.hidden = !needsVerification(user);
    if (el.dialog.open) el.dialog.close();
  }

  async function openMenu() {
    setMenu(true);
    const u = auth.currentUser;
    if (!u) return;
    try { await u.reload(); } catch (e) { /* offline — keep cached profile */ }
    const fresh = auth.currentUser;
    if (fresh) {
      setAvatar(el.avatar, fresh);
      setAvatar(el.menuAvatar, fresh);
      el.menuName.textContent = fresh.displayName || firstName(fresh);
      el.menuEmail.textContent = fresh.email || '';
      el.verifyRow.hidden = !needsVerification(fresh);
    }
  }

  el.signin.addEventListener('click', () => openDialog('signin'));
  el.userBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (el.menu.hidden) openMenu();
    else setMenu(false);
  });
  document.addEventListener('click', (ev) => {
    if (el.menu.hidden) return;
    if (el.menu.contains(ev.target) || el.userBtn.contains(ev.target)) return;
    setMenu(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !el.menu.hidden) {
      setMenu(false);
      el.userBtn.focus();
    }
  });

  /* ------------------------------------------------------------------ Dialog */
  function setMode(next) {
    mode = next === 'signup' ? 'signup' : 'signin';
    const c = MODE_COPY[mode];
    el.title.textContent = c.title;
    el.subtitle.textContent = c.subtitle;
    el.submitLabel.textContent = c.submit;
    el.password.autocomplete = c.autocomplete;
    el.password.placeholder = c.placeholder;
    el.passwordHint.hidden = mode !== 'signup';
    el.forgotRow.hidden = mode !== 'signin';
    el.tabSignin.classList.toggle('active', mode === 'signin');
    el.tabSignup.classList.toggle('active', mode === 'signup');
    el.tabSignin.setAttribute('aria-selected', mode === 'signin' ? 'true' : 'false');
    el.tabSignup.setAttribute('aria-selected', mode === 'signup' ? 'true' : 'false');
    el.password.value = '';
    setMessage('', '');
  }

  function openDialog(startMode) {
    if (el.dialog.open) return;
    setMode(startMode || 'signin');
    setBusy(false);
    el.password.type = 'password';
    el.pwToggle.textContent = 'Show';
    el.pwToggle.setAttribute('aria-pressed', 'false');
    el.pwToggle.setAttribute('aria-label', 'Show password');
    el.email.value = (currentUser && currentUser.email) || '';
    el.dialog.showModal();
    setTimeout(() => {
      if (!el.dialog.open) return;
      (el.email.value ? el.password : el.email).focus();
    }, 30);
  }

  function closeDialog() {
    if (el.dialog.open) el.dialog.close();
  }

  el.tabSignin.addEventListener('click', () => { if (!busy) setMode('signin'); });
  el.tabSignup.addEventListener('click', () => { if (!busy) setMode('signup'); });
  el.tabs.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    if (busy) return;
    const next = mode === 'signin' ? 'signup' : 'signin';
    setMode(next);
    (next === 'signin' ? el.tabSignin : el.tabSignup).focus();
  });

  el.btnX.addEventListener('click', closeDialog);
  el.btnClose.addEventListener('click', closeDialog);
  el.dialog.addEventListener('click', (ev) => { if (ev.target === el.dialog) closeDialog(); });
  el.dialog.addEventListener('close', () => {
    el.password.value = '';
    setBusy(false);
    setMessage('', '');
  });

  el.pwToggle.addEventListener('click', () => {
    const show = el.password.type === 'password';
    el.password.type = show ? 'text' : 'password';
    el.pwToggle.textContent = show ? 'Hide' : 'Show';
    el.pwToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    el.pwToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    el.password.focus({ preventScroll: true });
  });

  [el.email, el.password].forEach((input) => {
    input.addEventListener('input', () => {
      if (el.message && !el.message.hidden && el.message.classList.contains('err')) setMessage('', '');
    });
  });

  /* ------------------------------------------------------------------ Actions */
  el.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const email = el.email.value.trim();
    const password = el.password.value;

    if (!email) { setMessage('Enter your email address.', 'err'); el.email.focus(); return; }
    if (!EMAIL_RE.test(email)) { setMessage(authErrorText({ code: 'auth/invalid-email' }), 'err'); el.email.focus(); return; }
    if (!password) { setMessage('Enter your password.', 'err'); el.password.focus(); return; }
    if (mode === 'signup' && password.length < 6) {
      setMessage(authErrorText({ code: 'auth/weak-password' }), 'err');
      el.password.focus();
      return;
    }

    setMessage('', '');
    setBusy(true, MODE_COPY[mode].busy);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        // Send the verification email in the background; never block account creation on it.
        sendEmailVerification(cred.user).catch(() => {});
        setBusy(false);
        closeDialog();
        toast(`Account created — welcome, ${firstName(cred.user)}! We sent a verification link to ${email}.`, 6000);
      } else {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        setBusy(false);
        closeDialog();
        toast(`Welcome back, ${firstName(cred.user)}!`, 3600);
      }
    } catch (err) {
      setBusy(false);
      setMessage(authErrorText(err, mode), 'err');
    }
  });

  el.google.addEventListener('click', async () => {
    if (busy) return;
    setMessage('', '');
    setBusy(true, 'Opening Google…');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      setBusy(false);
      closeDialog();
      toast(`Welcome, ${firstName(cred.user)}!`, 3600);
    } catch (err) {
      const code = (err && err.code) || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setBusy(false);
        setMessage('Google sign-in was cancelled.', 'info');
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          setMessage('Opening Google sign-in…', 'info');
          await signInWithRedirect(auth, provider);
          return;
        } catch (err2) {
          setBusy(false);
          setMessage(authErrorText(err2), 'err');
          return;
        }
      }
      setBusy(false);
      setMessage(authErrorText(err), 'err');
    }
  });

  el.forgot.addEventListener('click', async () => {
    if (busy) return;
    const email = el.email.value.trim();
    if (!email) {
      setMessage('Enter your email above, then click “Forgot password?” again.', 'info');
      el.email.focus();
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setMessage(authErrorText({ code: 'auth/invalid-email' }), 'err');
      el.email.focus();
      return;
    }
    setMessage('', '');
    setBusy(true, 'Sending link…');
    const generic = `If an account exists for ${email}, a password reset link is on its way. Check your inbox and spam folder.`;
    try {
      await sendPasswordResetEmail(auth, email);
      setBusy(false);
      setMessage(generic, 'ok');
    } catch (err) {
      const code = (err && err.code) || '';
      setBusy(false);
      if (code === 'auth/user-not-found') setMessage(generic, 'ok');
      else setMessage(authErrorText(err), 'err');
    }
  });

  el.resend.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user || el.resend.disabled) return;
    const original = el.resend.textContent;
    el.resend.disabled = true;
    el.resend.textContent = 'Sending…';
    try {
      await sendEmailVerification(user);
      toast(`Verification email sent to ${user.email}.`);
    } catch (err) {
      toast(authErrorText(err), 5200);
    } finally {
      el.resend.disabled = false;
      el.resend.textContent = original;
    }
  });

  el.signout.addEventListener('click', async () => {
    setMenu(false);
    try {
      await signOut(auth);
      toast('Signed out. See you soon!', 3200);
    } catch (err) {
      toast(authErrorText(err), 4200);
    }
  });

  /* ------------------------------------------------------------------ Session */
  // Register the popup/redirect handlers before calling getRedirectResult.
  getRedirectResult(auth)
    .then((result) => {
      if (result && result.user) toast(`Welcome, ${firstName(result.user)}!`, 3600);
    })
    .catch((err) => {
      const code = (err && err.code) || '';
      if (!code || code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      console.warn('Ulrion Voice auth redirect:', code);
      toast(authErrorText(err), 5200);
    });

  let authResolved = false;
  const stateTimer = setTimeout(() => {
    // If Firebase is slow or unreachable, still let the visitor try to sign in.
    if (!authResolved) {
      el.area.dataset.authState = 'signed-out';
      el.signin.hidden = false;
    }
  }, 4000);

  onAuthStateChanged(auth, (user) => {
    authResolved = true;
    clearTimeout(stateTimer);
    renderUser(user);
  });
})();
