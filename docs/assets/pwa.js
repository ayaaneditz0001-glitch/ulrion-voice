/* Ulrion Voice — PWA registration + install button. */
(function () {
  'use strict';

  var standalone = false;
  try {
    standalone = window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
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
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'pwa-install-btn';
  btn.className = 'pwa-install-btn';
  btn.hidden = true;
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
  function showIosHint() {
    if (hint) { hint.hidden = false; return; }
    hint = document.createElement('div');
    hint.className = 'pwa-hint';
    hint.setAttribute('role', 'dialog');
    hint.setAttribute('aria-label', 'Install on iPhone or iPad');
    hint.innerHTML =
      '<b>Install Ulrion Voice</b>' +
      '<p>Tap the <span class="pwa-hint-ic">Share</span> button in Safari, then choose <b>Add to Home Screen</b>.</p>' +
      '<button type="button" class="btn-soft small">Got it</button>';
    hint.querySelector('button').addEventListener('click', function () { hint.hidden = true; });
    document.body.appendChild(hint);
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
    } else if (isIOS) {
      showIosHint();
    }
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    btn.hidden = true;
    if (hint) hint.hidden = true;
  });

  if (isIOS) btn.hidden = false;
})();
