/**
 * Live Birthday Countdown — Target: December 29 (Asia/Kolkata, UTC+05:30)
 * Automatically computes the next upcoming December 29, handles leap years
 * and year rollovers, and triggers a celebration state on December 29 itself.
 */

(function () {
  'use strict';

  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30
  const TARGET_MONTH = 11; // December (0-indexed)
  const TARGET_DAY = 29;

  const elements = {
    days: document.getElementById('cd-days'),
    hours: document.getElementById('cd-hours'),
    minutes: document.getElementById('cd-minutes'),
    seconds: document.getElementById('cd-seconds'),
    grid: document.getElementById('countdown-grid'),
    heading: document.getElementById('countdown-heading'),
    caption: document.getElementById('countdown-caption'),
    celebration: document.getElementById('birthday-celebration'),
  };

  if (!elements.days) return;

  const previousValues = {
    days: null,
    hours: null,
    minutes: null,
    seconds: null,
  };

  /**
   * Returns the current calendar date/time components in Asia/Kolkata (IST).
   */
  function getNowInIST(nowMs) {
    const shifted = new Date(nowMs + IST_OFFSET_MS);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth(),
      day: shifted.getUTCDate(),
      hours: shifted.getUTCHours(),
      minutes: shifted.getUTCMinutes(),
      seconds: shifted.getUTCSeconds(),
    };
  }

  /**
   * Converts a given IST date (year, month, day, 00:00:00 IST) to UTC epoch ms.
   */
  function istMidnightToUtcMs(year, month, day) {
    return Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  }

  /**
   * Computes remaining time until the next December 29 00:00:00 IST,
   * or signals celebration mode if it is currently December 29 in IST.
   */
  function computeCountdown() {
    const nowMs = Date.now();
    const istNow = getNowInIST(nowMs);

    // Check if today IS December 29 in Asia/Kolkata
    if (istNow.month === TARGET_MONTH && istNow.day === TARGET_DAY) {
      return {
        isBirthday: true,
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        targetYear: istNow.year,
      };
    }

    let targetYear = istNow.year;
    let targetMs = istMidnightToUtcMs(targetYear, TARGET_MONTH, TARGET_DAY);

    // If December 29 of the current year has already passed (Dec 30 or 31), roll to next year
    if (nowMs >= targetMs) {
      targetYear += 1;
      targetMs = istMidnightToUtcMs(targetYear, TARGET_MONTH, TARGET_DAY);
    }

    const diffMs = Math.max(0, targetMs - nowMs);
    const totalSeconds = Math.floor(diffMs / 1000);

    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return {
      isBirthday: false,
      days,
      hours,
      minutes,
      seconds,
      targetYear,
    };
  }

  function formatUnit(val) {
    return String(val).padStart(2, '0');
  }

  function updateValue(key, element, newValue) {
    const formatted = formatUnit(newValue);
    if (previousValues[key] === formatted) return;

    element.textContent = formatted;
    if (previousValues[key] !== null) {
      element.classList.remove('tick-pulse');
      // Force reflow for crisp CSS transition replay
      void element.offsetWidth;
      element.classList.add('tick-pulse');
    }
    previousValues[key] = formatted;
  }

  let timerId = null;

  function renderTick() {
    const state = computeCountdown();

    updateValue('days', elements.days, state.days);
    updateValue('hours', elements.hours, state.hours);
    updateValue('minutes', elements.minutes, state.minutes);
    updateValue('seconds', elements.seconds, state.seconds);

    if (state.isBirthday) {
      if (elements.celebration) {
        elements.celebration.hidden = false;
        elements.celebration.classList.add('is-active');
      }
      if (elements.heading) {
        elements.heading.textContent = 'THE MAGIC DAY HAS ARRIVED';
      }
      if (elements.caption) {
        elements.caption.textContent = 'WISHING YOU ENDLESS LIGHT, LOVE & WONDER ✨';
      }
    } else if (elements.celebration && !elements.celebration.hidden) {
      elements.celebration.hidden = true;
      elements.celebration.classList.remove('is-active');
    }
  }

  function start() {
    renderTick();
    // Align updates tightly to the second boundary
    const delay = 1000 - (Date.now() % 1000) + 15;
    timerId = window.setTimeout(function loop() {
      renderTick();
      timerId = window.setTimeout(loop, 1000);
    }, delay);
  }

  function stop() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop();
    } else {
      stop();
      start();
    }
  });

  window.addEventListener('beforeunload', stop);
  start();
})();
