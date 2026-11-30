/**
 * Optional Celestial Ambient Sound Engine (Web Audio API)
 * Starts muted by default; never autoplays unexpectedly.
 * Generates a delicate, dreamy harp/celesta & warm ethereal pad soundscape.
 */

(function () {
  'use strict';

  const toggleBtn = document.getElementById('sound-toggle');
  if (!toggleBtn) return;

  const labelEl = toggleBtn.querySelector('.sound-label');
  let audioCtx = null;
  let masterGain = null;
  let isPlaying = false;
  let noteTimer = null;
  let padOscs = [];

  // Dreamy D-major / Lydian pentatonic celestial frequencies (Hz)
  const CELESTA_NOTES = [
    293.66, // D4
    329.63, // E4
    369.99, // F#4
    440.00, // A4
    493.88, // B4
    587.33, // D5
    659.25, // E5
    739.99, // F#5
    880.00, // A5
  ];

  // Warm lush ambient chord drone (D3, A3, F#4)
  const PAD_FREQS = [146.83, 220.0, 369.99];

  function createAudioGraph() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;

    audioCtx = new AudioContextClass();

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);

    // Gentle low-pass filter for warm cinematic tone
    const masterFilter = audioCtx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(2400, audioCtx.currentTime);
    masterFilter.Q.setValueAtTime(0.6, audioCtx.currentTime);

    // Subtle stereo delay tail for dreamy atmosphere
    const delay = audioCtx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.42, audioCtx.currentTime);

    const feedback = audioCtx.createGain();
    feedback.gain.setValueAtTime(0.32, audioCtx.currentTime);

    const delayFilter = audioCtx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(1400, audioCtx.currentTime);

    masterFilter.connect(masterGain);
    masterFilter.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(masterGain);

    masterGain.connect(audioCtx.destination);

    // Soft sustained celestial pad
    PAD_FREQS.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.detune.setValueAtTime((idx - 1) * 4, audioCtx.currentTime);
      gain.gain.setValueAtTime(idx === 0 ? 0.045 : 0.018, audioCtx.currentTime);

      osc.connect(gain);
      gain.connect(masterFilter);
      osc.start();
      padOscs.push({ osc, gain });
    });

    createAudioGraph._filter = masterFilter;
    return true;
  }

  let stepIdx = 0;
  const MELODY_PATTERN = [0, 3, 5, 4, 2, 6, 5, 3, 1, 4, 7, 5, 3, 2, 0, 4];

  function scheduleCelestaChime() {
    if (!isPlaying || !audioCtx || !createAudioGraph._filter) return;

    const now = audioCtx.currentTime;
    const noteIndex = MELODY_PATTERN[stepIdx % MELODY_PATTERN.length];
    const freq = CELESTA_NOTES[noteIndex];
    stepIdx += 1;

    const osc = audioCtx.createOscillator();
    const overtone = audioCtx.createOscillator();
    const env = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = audioCtx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.085, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(createAudioGraph._filter);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 3.3);
    overtone.stop(now + 3.3);

    const nextIntervalMs = 1550 + Math.random() * 950;
    noteTimer = window.setTimeout(scheduleCelestaChime, nextIntervalMs);
  }

  function startSound() {
    if (!audioCtx) {
      if (!createAudioGraph()) return;
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    isPlaying = true;
    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0.45, now, 0.4);

    toggleBtn.setAttribute('aria-pressed', 'true');
    toggleBtn.classList.add('is-playing');
    if (labelEl) labelEl.textContent = 'Sound On';

    if (noteTimer) window.clearTimeout(noteTimer);
    scheduleCelestaChime();
  }

  function stopSound() {
    isPlaying = false;
    if (noteTimer) {
      window.clearTimeout(noteTimer);
      noteTimer = null;
    }
    if (audioCtx && masterGain) {
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    }
    toggleBtn.setAttribute('aria-pressed', 'false');
    toggleBtn.classList.remove('is-playing');
    if (labelEl) labelEl.textContent = 'Sound Off';
  }

  toggleBtn.addEventListener('click', () => {
    if (isPlaying) {
      stopSound();
    } else {
      startSound();
    }
  });

  window.addEventListener('beforeunload', () => {
    stopSound();
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  });
})();
