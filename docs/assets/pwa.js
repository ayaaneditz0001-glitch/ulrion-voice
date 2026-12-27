/* Ulrion Voice — PWA registration + install button. */
(function () {
  'use strict';

  var standalone = false;
  try {
    standalone = window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches;
  } catch (e) {}

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function (err) {
        console.warn('Ulrion Voice: service worker registration failed.', err);
      });
    });
  }

  if (standalone) return;

  var deferredPrompt = null;
  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /android/i.test(ua);
  var isMobile = isIOS || isAndroid || /mobile/i.test(ua);

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'pwa-install-btn';
  btn.className = 'pwa-install-btn';
  btn.hidden = false;
  btn.title = 'Install Ulrion Voice on your device';
  btn.setAttribute('aria-label', 'Install Ulrion Voice app');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg><span>Install</span>';

  function placeButton() {
    var right = document.querySelector('.nav-right');
    if (right) {
      if (btn.parentNode !== right) {
        var before = right.querySelector('.theme-toggle') || right.firstChild;
        right.insertBefore(btn, before);
      }
    } else if (!btn.parentNode) {
      btn.style.position = 'fixed';
      btn.style.right = '16px';
      btn.style.bottom = '16px';
      btn.style.zIndex = '90';
      document.body.appendChild(btn);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', placeButton);
  } else {
    placeButton();
  }

  var hint = null;
  function showHint(html, label) {
    if (hint) {
      hint.querySelector('.pwa-hint-text').innerHTML = html;
      hint.setAttribute('aria-label', label);
      hint.hidden = false;
      return;
    }
    hint = document.createElement('div');
    hint.className = 'pwa-hint';
    hint.setAttribute('role', 'dialog');
    hint.setAttribute('aria-label', label);
    hint.innerHTML =
      '<b>Install Ulrion Voice</b>' +
      '<p class="pwa-hint-text">' + html + '</p>' +
      '<button type="button" class="btn-soft small">Got it</button>';
    hint.querySelector('button').addEventListener('click', function () { hint.hidden = true; });
    document.body.appendChild(hint);
  }

  function hintForDevice() {
    if (isIOS) {
      return '<p>Tap the <span class="pwa-hint-ic">Share</span> button in Safari, then choose <b>Add to Home Screen</b>. The app opens full-screen with its own icon.</p>';
    }
    if (isAndroid) {
      return '<p>Open your browser menu <b>⋮</b> and choose <b>Install app</b> or <b>Add to Home screen</b>. If you are in an in-app browser (Instagram, WhatsApp, etc.), open the link in Chrome first.</p>';
    }
    if (isMobile) {
      return '<p>Open this page in Chrome (Android) or Safari (iPhone/iPad), then use the browser menu to <b>Install app</b> or <b>Add to Home screen</b>.</p>';
    }
    return '<p>Look for the <b>install icon</b> in your browser address bar, or open the browser menu and choose <b>Install Ulrion Voice</b> / <b>Add to Home screen</b>. Works best in Chrome or Edge.</p>';
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    placeButton();
    btn.hidden = false;
  });

  btn.addEventListener('click', function () {
    if (deferredPrompt) {
      var promptEvent = deferredPrompt;
      deferredPrompt = null;
      promptEvent.prompt();
      promptEvent.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') btn.hidden = true;
      }).catch(function () {});
    } else {
      showHint(hintForDevice(), isIOS ? 'Install on iPhone or iPad' : 'Install Ulrion Voice');
    }
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    btn.hidden = true;
    if (hint) hint.hidden = true;
  });
})();
