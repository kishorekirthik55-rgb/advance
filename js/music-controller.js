/**
 * Megs Birthday Website — Continuous Background Music Controller
 *
 * Uses the existing root audio file (`./music.mp3`) as a single persistent
 * background soundtrack across index.html and kavithai.html.
 *
 * Features:
 *  - Single audio instance per page (strict duplicate guard)
 *  - Comfortable target volume (0.35) with smooth fade-in / fade-out
 *  - Respects browser autoplay policies (single attempt; unobtrusive PLAY MUSIC
 *    state & one-time gesture resume if blocked; never loops blocked attempts)
 *  - Preserves playback position and ON/OFF preference across pages & reloads
 *    via sessionStorage
 *  - Graceful error handling if audio fails to load
 */

(function () {
  'use strict';

  // Prevent duplicate music controller / audio instances on the same page
  if (window.__MEGS_MUSIC_CONTROLLER__) return;

  const AUDIO_SRC = './music.mp3';
  const TARGET_VOLUME = 0.35;
  const STORAGE_KEYS = {
    pref: 'megs_bg_music_pref', // 'on' | 'off'
    time: 'megs_bg_music_time', // float seconds
    savedAt: 'megs_bg_music_saved_at',
  };

  const toggleBtn = document.getElementById('sound-toggle');
  const labelEl = toggleBtn ? toggleBtn.querySelector('.sound-label') : null;

  // Safe sessionStorage helpers
  function readStorage(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (_err) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.sessionStorage.setItem(key, String(value));
    } catch (_err) {
      // Ignore storage quota / privacy mode errors
    }
  }

  // Create single Audio element for this page
  const audio = new Audio();
  audio.src = AUDIO_SRC;
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;

  let savedPref = readStorage(STORAGE_KEYS.pref); // 'on' | 'off' | null
  const rawSavedTime = parseFloat(readStorage(STORAGE_KEYS.time) || '0');
  let pendingSeekTime = Number.isFinite(rawSavedTime) && rawSavedTime > 0 ? rawSavedTime : 0;

  let isPlaying = false;
  let isTransitioning = false;
  let awaitingGesture = false;
  let hasLoadError = false;
  let fadeRafId = null;
  let fadeToken = 0;
  let lastSaveMs = 0;

  /* ------------------------------------------------------------------------
     1. Smooth Volume Transitions
     ------------------------------------------------------------------------ */
  function cancelFade() {
    fadeToken += 1;
    if (fadeRafId !== null) {
      window.cancelAnimationFrame(fadeRafId);
      fadeRafId = null;
    }
  }

  function fadeVolume(toVolume, durationMs, onComplete) {
    cancelFade();
    const myToken = fadeToken;
    const startVol = audio.volume;
    const clampedTarget = Math.min(1, Math.max(0, toVolume));

    if (durationMs <= 0 || Math.abs(clampedTarget - startVol) < 0.002) {
      audio.volume = clampedTarget;
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const startTime = performance.now();

    function step(now) {
      if (myToken !== fadeToken) return;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Smooth ease-out cubic curve
      const eased = 1 - Math.pow(1 - progress, 3);
      audio.volume = Math.min(1, Math.max(0, startVol + (clampedTarget - startVol) * eased));

      if (progress < 1) {
        fadeRafId = window.requestAnimationFrame(step);
      } else {
        fadeRafId = null;
        audio.volume = clampedTarget;
        if (typeof onComplete === 'function') onComplete();
      }
    }

    fadeRafId = window.requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------------
     2. Playback Position Persistence (Cross-Page Continuity)
     ------------------------------------------------------------------------ */
  function applyPendingSeek() {
    if (pendingSeekTime <= 0) return;
    if (audio.readyState < 1) return;

    try {
      const duration = audio.duration;
      const safeTime =
        Number.isFinite(duration) && duration > 0
          ? pendingSeekTime % duration
          : pendingSeekTime;
      if (Math.abs(audio.currentTime - safeTime) > 0.25) {
        audio.currentTime = safeTime;
      }
      pendingSeekTime = 0;
    } catch (_err) {
      // Seek will be retried once metadata/canplay is available
    }
  }

  function savePlaybackState(explicitPref) {
    if (explicitPref === 'on' || explicitPref === 'off') {
      savedPref = explicitPref;
      writeStorage(STORAGE_KEYS.pref, explicitPref);
    }

    // Preserve the most accurate playback position (never overwrite with 0 before pending seek completes)
    const timeToSave =
      pendingSeekTime > 0 && audio.currentTime < 0.1
        ? pendingSeekTime
        : audio.currentTime;

    if (Number.isFinite(timeToSave) && timeToSave >= 0) {
      writeStorage(STORAGE_KEYS.time, timeToSave.toFixed(3));
      writeStorage(STORAGE_KEYS.savedAt, Date.now());
    }
  }

  /* ------------------------------------------------------------------------
     3. Button UI Synchronization & State Transition Animation
     ------------------------------------------------------------------------ */
  function syncButtonUI(animatePulse) {
    if (!toggleBtn) return;

    toggleBtn.classList.toggle('is-playing', isPlaying);
    toggleBtn.classList.toggle('is-awaiting-gesture', !isPlaying && awaitingGesture && !hasLoadError);
    toggleBtn.classList.toggle('is-error', hasLoadError);
    toggleBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');

    if (labelEl) {
      if (hasLoadError) {
        labelEl.textContent = 'SOUND OFF';
      } else if (isPlaying) {
        labelEl.textContent = 'SOUND ON';
      } else if (awaitingGesture) {
        labelEl.textContent = 'PLAY MUSIC';
      } else {
        labelEl.textContent = 'SOUND OFF';
      }
    }

    toggleBtn.setAttribute(
      'aria-label',
      isPlaying ? 'Pause background music' : 'Play background music'
    );

    if (animatePulse) {
      toggleBtn.classList.remove('state-switched');
      void toggleBtn.offsetWidth;
      toggleBtn.classList.add('state-switched');
    }
  }

  /* ------------------------------------------------------------------------
     4. One-Time User Interaction Listeners (Autoplay Restriction Fallback)
     ------------------------------------------------------------------------ */
  function detachGestureListeners() {
    window.removeEventListener('pointerdown', onFirstUserInteraction, true);
    window.removeEventListener('touchstart', onFirstUserInteraction, true);
    window.removeEventListener('keydown', onFirstUserInteraction, true);
  }

  function attachGestureListeners() {
    detachGestureListeners();
    window.addEventListener('pointerdown', onFirstUserInteraction, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstUserInteraction, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstUserInteraction, { capture: true, passive: true });
  }

  function onFirstUserInteraction(event) {
    if (!awaitingGesture || isPlaying || savedPref === 'off') {
      detachGestureListeners();
      return;
    }

    // If the user clicked the sound toggle itself, let its dedicated click handler run cleanly
    if (toggleBtn && event.target && toggleBtn.contains(event.target)) {
      detachGestureListeners();
      return;
    }

    detachGestureListeners();
    awaitingGesture = false;
    startPlayback({ isContinuing: pendingSeekTime > 0, fromUserGesture: true });
  }

  /* ------------------------------------------------------------------------
     5. Core Play / Pause / Toggle Controls
     ------------------------------------------------------------------------ */
  function startPlayback({ isContinuing = false, fromUserGesture = false } = {}) {
    if (hasLoadError) return Promise.resolve(false);

    applyPendingSeek();
    cancelFade();

    // Start gently near silence for smooth cinematic fade-in
    audio.volume = isContinuing ? Math.min(audio.volume, 0.06) : 0;

    let playPromise;
    try {
      playPromise = audio.play();
    } catch (_err) {
      playPromise = Promise.reject(_err);
    }

    return Promise.resolve(playPromise)
      .then(() => {
        isPlaying = true;
        isTransitioning = false;
        awaitingGesture = false;
        detachGestureListeners();
        applyPendingSeek();
        savePlaybackState('on');

        const fadeDuration = isContinuing ? 420 : 950;
        fadeVolume(TARGET_VOLUME, fadeDuration);
        syncButtonUI(fromUserGesture);
        return true;
      })
      .catch((err) => {
        isPlaying = false;
        isTransitioning = false;

        // Browser autoplay blocked: enter unobtrusive PLAY MUSIC state and wait for 1 user gesture
        if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          awaitingGesture = true;
          attachGestureListeners();
          syncButtonUI(false);
        } else {
          syncButtonUI(false);
        }
        return false;
      });
  }

  function pausePlayback({ fromUserClick = true } = {}) {
    detachGestureListeners();
    awaitingGesture = false;

    if (!isPlaying && audio.paused) {
      savePlaybackState('off');
      syncButtonUI(fromUserClick);
      return;
    }

    isPlaying = false;
    isTransitioning = true;
    savePlaybackState('off');
    syncButtonUI(fromUserClick);

    // Smooth fade-out before pausing so audio never cuts harshly
    fadeVolume(0, 320, () => {
      if (!isPlaying) {
        audio.pause();
        savePlaybackState('off');
      }
      isTransitioning = false;
    });
  }

  function togglePlayback() {
    if (isPlaying) {
      pausePlayback({ fromUserClick: true });
    } else {
      awaitingGesture = false;
      detachGestureListeners();
      startPlayback({ isContinuing: audio.currentTime > 0 || pendingSeekTime > 0, fromUserGesture: true });
    }
  }

  /* ------------------------------------------------------------------------
     6. Audio Lifecycle Events & Navigation Sync
     ------------------------------------------------------------------------ */
  audio.addEventListener('loadedmetadata', () => {
    hasLoadError = false;
    applyPendingSeek();
  });

  audio.addEventListener('canplay', () => {
    applyPendingSeek();
  });

  audio.addEventListener('timeupdate', () => {
    const now = performance.now();
    if (isPlaying && now - lastSaveMs >= 300) {
      lastSaveMs = now;
      savePlaybackState();
    }
  });

  audio.addEventListener('error', () => {
    hasLoadError = true;
    isPlaying = false;
    awaitingGesture = false;
    detachGestureListeners();
    syncButtonUI(false);
  });

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      togglePlayback();
    });
  }

  // Persist exact playback position right before navigating between index.html and kavithai.html
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (href.endsWith('index.html') || href.endsWith('kavithai.html')) {
        savePlaybackState(isPlaying ? 'on' : savedPref || 'off');
      }
    },
    true
  );

  window.addEventListener('pagehide', () => {
    cancelFade();
    savePlaybackState();
  });

  window.addEventListener('beforeunload', () => {
    cancelFade();
    savePlaybackState();
  });

  /* ------------------------------------------------------------------------
     7. Initial Startup Behavior
     ------------------------------------------------------------------------ */
  function init() {
    syncButtonUI(false);

    // If the visitor explicitly switched sound OFF earlier, honor that preference cleanly
    if (savedPref === 'off') {
      awaitingGesture = false;
      syncButtonUI(false);
      return;
    }

    // Attempt autoplay once when permitted (e.g., returning/navigating between pages
    // or browser allows autoplay); if blocked, gracefully show unobtrusive PLAY MUSIC control
    startPlayback({ isContinuing: pendingSeekTime > 0, fromUserGesture: false });
  }

  const api = {
    play: () => startPlayback({ isContinuing: audio.currentTime > 0 || pendingSeekTime > 0, fromUserGesture: true }),
    pause: () => pausePlayback({ fromUserClick: true }),
    toggle: togglePlayback,
    getState: () => ({
      src: AUDIO_SRC,
      playing: isPlaying,
      paused: audio.paused,
      pref: savedPref,
      awaitingGesture,
      hasLoadError,
      currentTime: Number(audio.currentTime.toFixed(3)),
      pendingSeekTime: Number(pendingSeekTime.toFixed(3)),
      duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : null,
      volume: Number(audio.volume.toFixed(3)),
      targetVolume: TARGET_VOLUME,
      loop: audio.loop,
      readyState: audio.readyState,
    }),
  };

  window.__MEGS_MUSIC_CONTROLLER__ = api;
  window.MegsMusicController = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
