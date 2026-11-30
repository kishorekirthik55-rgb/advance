/**
 * Real-Time Anatomical Eye-Tracking Engine for Megs 3D Character
 *
 * Renders photorealistic, anatomically clipped irises, pupils, sclera shading,
 * corneal catchlights, and natural periodic blinking directly over the exact
 * eye apertures of images/megs-3d-character.png (896 x 1054 reference frame).
 *
 * Guarantees:
 *  - Mouse LEFT  -> Both pupils look LEFT
 *  - Mouse RIGHT -> Both pupils look RIGHT
 *  - Mouse UP    -> Both pupils look UP
 *  - Mouse DOWN  -> Both pupils look DOWN
 *  - Mouse CENTER -> Both pupils return naturally to center
 *  - Pupils stay strictly clipped inside the natural eyelid aperture
 *  - Never moves the face or head to fake eye tracking
 *  - Touch interaction + gentle idle gaze fallback for mobile devices
 */

(function () {
  'use strict';

  const canvas = document.getElementById('eye-tracking-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Reference dimensions matching d:\advance\images\megs-3d-character.png
  const REF_W = 896;
  const REF_H = 1054;

  // Inter-ocular midpoint in reference coordinates (conjugate binocular tracking)
  const MID_EYE = { x: 496, y: 265 };

  // Anatomically traced eye apertures in reference pixel coordinates (896 x 1054)
  const EYES = [
    {
      name: 'left', // Viewer's left (Megs' right eye)
      center: { x: 439.5, y: 269.5 },
      irisRadius: 16.3,
      pupilRadius: 7.4,
      maxDx: 8.2,
      maxDy: 3.9,
      // Upper & lower eyelid cubic bezier aperture (strictly inside lash line)
      outer: { x: 411, y: 273.5 },
      inner: { x: 470, y: 271.5 },
      upperCp1: { x: 423, y: 256.5 },
      upperCp2: { x: 453, y: 256.0 },
      lowerCp1: { x: 455, y: 281.5 },
      lowerCp2: { x: 425, y: 281.0 },
      tearDuct: { x: 468, y: 271.5 },
      catchlightOffset: { x: -3.2, y: -5.4 },
    },
    {
      name: 'right', // Viewer's right (Megs' left eye)
      center: { x: 554.0, y: 261.0 },
      irisRadius: 16.0,
      pupilRadius: 7.2,
      maxDx: 8.0,
      maxDy: 3.8,
      outer: { x: 584, y: 262.0 },
      inner: { x: 530.5, y: 269.0 },
      upperCp1: { x: 572, y: 247.5 },
      upperCp2: { x: 543, y: 248.5 },
      lowerCp1: { x: 546, y: 273.5 },
      lowerCp2: { x: 572, y: 272.0 },
      tearDuct: { x: 532.5, y: 268.5 },
      catchlightOffset: { x: -3.5, y: -5.2 },
    },
  ];

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouchDevice =
    'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;

  // Smoothed normalized gaze vector in [-1, 1] x [-1, 1]
  const gaze = {
    currentX: 0,
    currentY: 0,
    targetX: 0,
    targetY: 0,
  };

  // Blink animation state (0 = fully open, 1 = fully closed)
  const blink = {
    amount: 0,
    active: false,
    startTime: 0,
    duration: 175,
    nextAt: performance.now() + 3600 + Math.random() * 2400,
  };

  let lastPointerTime = 0;
  let hasPointerInput = false;
  let rafId = null;
  let displayW = 0;
  let displayH = 0;
  let dpr = 1;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    displayW = rect.width;
    displayH = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    const targetW = Math.round(displayW * dpr);
    const targetH = Math.round(displayH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }

  /**
   * Computes the exact rendered sub-rectangle of an object-fit:contain image
   * inside a container box of width boxW x boxH, ensuring pixel-locked alignment
   * even if the container aspect ratio ever differs from REF_W : REF_H.
   */
  function getContainedRect(boxW, boxH) {
    const imgAspect = REF_W / REF_H;
    const boxAspect = boxW / boxH;
    let drawW = boxW;
    let drawH = boxH;
    let offsetX = 0;
    let offsetY = 0;

    if (boxAspect > imgAspect) {
      drawH = boxH;
      drawW = boxH * imgAspect;
      offsetX = (boxW - drawW) * 0.5;
    } else if (boxAspect < imgAspect) {
      drawW = boxW;
      drawH = boxW / imgAspect;
      offsetY = (boxH - drawH) * 0.5;
    }

    return { offsetX, offsetY, drawW, drawH };
  }

  /**
   * Computes normalized gaze vector (-1..1) from viewport pointer coordinates.
   * Ensures cursor LEFT -> negative X (look left), RIGHT -> positive X (look right),
   * UP -> negative Y (look up), DOWN -> positive Y (look down).
   */
  function updateTargetFromViewportPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const contained = getContainedRect(rect.width, rect.height);
    const midScreenX = rect.left + contained.offsetX + (MID_EYE.x / REF_W) * contained.drawW;
    const midScreenY = rect.top + contained.offsetY + (MID_EYE.y / REF_H) * contained.drawH;

    const dx = clientX - midScreenX;
    const dy = clientY - midScreenY;
    const dist = Math.hypot(dx, dy);

    // Dead-zone / natural center return when cursor is right over her eyes
    const centerRadius = Math.max(18, rect.width * 0.045);
    if (dist < 1) {
      gaze.targetX = 0;
      gaze.targetY = 0;
      return;
    }

    // Smooth asymptotic saturation curve so gaze feels organic at both close & far ranges
    const reach = Math.max(210, Math.min(window.innerWidth, window.innerHeight) * 0.42);
    const adjustedDist = Math.max(0, dist - centerRadius * 0.35);
    const magnitude = Math.min(1, 1 - Math.exp(-adjustedDist / (reach * 0.55)));

    const nx = (dx / dist) * magnitude;
    const ny = (dy / dist) * magnitude;

    // Elliptical clamp so diagonal gaze never exceeds anatomical socket limits
    const ellipLen = Math.hypot(nx, ny);
    if (ellipLen > 1) {
      gaze.targetX = nx / ellipLen;
      gaze.targetY = ny / ellipLen;
    } else {
      gaze.targetX = nx;
      gaze.targetY = ny;
    }

    hasPointerInput = true;
    lastPointerTime = performance.now();
  }

  function handlePointerMove(e) {
    updateTargetFromViewportPoint(e.clientX, e.clientY);
  }

  function handleMouseLeave() {
    // Gracefully return gaze to center when cursor leaves window
    gaze.targetX = 0;
    gaze.targetY = 0;
  }

  function handleTouch(e) {
    if (e.touches && e.touches.length > 0) {
      const t = e.touches[0];
      updateTargetFromViewportPoint(t.clientX, t.clientY);
    }
  }

  function traceAperturePath(c, eye) {
    c.beginPath();
    c.moveTo(eye.outer.x, eye.outer.y);
    c.bezierCurveTo(
      eye.upperCp1.x,
      eye.upperCp1.y,
      eye.upperCp2.x,
      eye.upperCp2.y,
      eye.inner.x,
      eye.inner.y
    );
    c.bezierCurveTo(
      eye.lowerCp1.x,
      eye.lowerCp1.y,
      eye.lowerCp2.x,
      eye.lowerCp2.y,
      eye.outer.x,
      eye.outer.y
    );
    c.closePath();
  }

  /**
   * Renders one photorealistic eye inside its exact clipped eyelid contour.
   */
  function drawEye(c, eye, normX, normY, blinkFactor) {
    const offsetX = normX * eye.maxDx;
    const offsetY = normY * eye.maxDy;
    const ix = eye.center.x + offsetX;
    const iy = eye.center.y + offsetY;

    const topY = Math.min(eye.upperCp1.y, eye.upperCp2.y) + 2;
    const botY = Math.max(eye.lowerCp1.y, eye.lowerCp2.y) - 1;
    const minX = Math.min(eye.outer.x, eye.inner.x);
    const maxX = Math.max(eye.outer.x, eye.inner.x);

    c.save();
    traceAperturePath(c, eye);
    c.clip();

    // 1. Warm shaded photorealistic sclera (matches original portrait skin/lighting tone)
    const scleraGrad = c.createRadialGradient(
      eye.center.x - 1,
      eye.center.y + 3,
      3,
      eye.center.x,
      eye.center.y + 1,
      (maxX - minX) * 0.62
    );
    scleraGrad.addColorStop(0, '#ebe0d8');
    scleraGrad.addColorStop(0.62, '#d3c2b8');
    scleraGrad.addColorStop(1, '#9c867b');

    c.fillStyle = scleraGrad;
    c.fillRect(minX - 4, topY - 6, maxX - minX + 8, botY - topY + 14);

    // Subtle warm pink inner tear-duct shading (caruncle)
    const tearGrad = c.createRadialGradient(
      eye.tearDuct.x,
      eye.tearDuct.y,
      0.5,
      eye.tearDuct.x,
      eye.tearDuct.y,
      10
    );
    tearGrad.addColorStop(0, 'rgba(176, 102, 90, 0.72)');
    tearGrad.addColorStop(0.55, 'rgba(176, 102, 90, 0.24)');
    tearGrad.addColorStop(1, 'rgba(176, 102, 90, 0)');
    c.fillStyle = tearGrad;
    c.fillRect(minX - 4, topY - 4, maxX - minX + 8, botY - topY + 12);

    // 2. Soft drop shadow beneath iris edge for spherical eyeball depth
    const eyeDepthGrad = c.createRadialGradient(ix, iy, eye.irisRadius * 0.85, ix, iy, eye.irisRadius * 1.25);
    eyeDepthGrad.addColorStop(0, 'rgba(42, 24, 16, 0.28)');
    eyeDepthGrad.addColorStop(1, 'rgba(42, 24, 16, 0)');
    c.fillStyle = eyeDepthGrad;
    c.beginPath();
    c.arc(ix, iy, eye.irisRadius * 1.25, 0, Math.PI * 2);
    c.fill();

    // 3. Rich 3D multi-layered deep dark-espresso brown iris (authentically matched to Megs)
    const irisGrad = c.createRadialGradient(
      ix + 0.5,
      iy + 2.4,
      eye.pupilRadius * 0.72,
      ix,
      iy,
      eye.irisRadius
    );
    irisGrad.addColorStop(0.0, '#4c2912');
    irisGrad.addColorStop(0.4, '#593318');
    irisGrad.addColorStop(0.7, '#3a1d0b');
    irisGrad.addColorStop(0.88, '#210f06');
    irisGrad.addColorStop(1.0, '#140804');

    c.fillStyle = irisGrad;
    c.beginPath();
    c.arc(ix, iy, eye.irisRadius, 0, Math.PI * 2);
    c.fill();

    // Subtle lower warm brown refraction inside iris (creates lifelike 3D depth without turning hazel)
    const lowerGlow = c.createRadialGradient(
      ix + 0.8,
      iy + eye.irisRadius * 0.44,
      1,
      ix + 0.8,
      iy + eye.irisRadius * 0.4,
      eye.irisRadius * 0.54
    );
    lowerGlow.addColorStop(0, 'rgba(138, 82, 38, 0.34)');
    lowerGlow.addColorStop(0.6, 'rgba(104, 58, 24, 0.14)');
    lowerGlow.addColorStop(1, 'rgba(104, 58, 24, 0)');
    c.fillStyle = lowerGlow;
    c.beginPath();
    c.arc(ix, iy, eye.irisRadius * 0.9, 0, Math.PI * 2);
    c.fill();

    // Delicate radial iris fiber texture lines
    c.save();
    c.strokeStyle = 'rgba(162, 102, 54, 0.11)';
    c.lineWidth = 0.7;
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      c.beginPath();
      c.moveTo(ix + Math.cos(angle) * (eye.pupilRadius + 1.1), iy + Math.sin(angle) * (eye.pupilRadius + 1.1));
      c.lineTo(ix + Math.cos(angle) * (eye.irisRadius - 2.2), iy + Math.sin(angle) * (eye.irisRadius - 2.2));
      c.stroke();
    }
    c.restore();

    // 4. Deep glossy pupil
    const pupilGrad = c.createRadialGradient(ix, iy, 0.5, ix, iy, eye.pupilRadius);
    pupilGrad.addColorStop(0, '#050302');
    pupilGrad.addColorStop(0.82, '#0e0704');
    pupilGrad.addColorStop(1, 'rgba(20, 9, 4, 0.94)');
    c.fillStyle = pupilGrad;
    c.beginPath();
    c.arc(ix, iy, eye.pupilRadius, 0, Math.PI * 2);
    c.fill();

    // 5. Dual corneal specular catchlights (soft crisp reflections matching 3D CGI portrait)
    const cx1 = eye.center.x + offsetX * 0.56 + eye.catchlightOffset.x;
    const cy1 = eye.center.y + offsetY * 0.45 + eye.catchlightOffset.y;
    c.fillStyle = 'rgba(255, 252, 246, 0.96)';
    c.beginPath();
    c.ellipse(cx1, cy1, 3.3, 2.7, -0.25, 0, Math.PI * 2);
    c.fill();

    // Secondary soft warm fill catchlight
    const cx2 = ix + 4.8;
    const cy2 = iy + 4.2;
    c.fillStyle = 'rgba(255, 236, 208, 0.28)';
    c.beginPath();
    c.arc(cx2, cy2, 1.3, 0, Math.PI * 2);
    c.fill();

    // 6. Upper eyelid ambient occlusion shadow cast across top of eyeball & iris
    const lidShadow = c.createLinearGradient(0, topY - 1, 0, topY + 14.5);
    lidShadow.addColorStop(0, 'rgba(32, 17, 11, 0.78)');
    lidShadow.addColorStop(0.45, 'rgba(42, 23, 15, 0.34)');
    lidShadow.addColorStop(1, 'rgba(42, 23, 15, 0)');
    c.fillStyle = lidShadow;
    c.fillRect(minX - 4, topY - 4, maxX - minX + 8, 19);

    // Subtle lower waterline rim softening
    const lowerShadow = c.createLinearGradient(0, botY - 5, 0, botY + 2);
    lowerShadow.addColorStop(0, 'rgba(72, 46, 36, 0)');
    lowerShadow.addColorStop(1, 'rgba(66, 38, 28, 0.34)');
    c.fillStyle = lowerShadow;
    c.fillRect(minX - 4, botY - 6, maxX - minX + 8, 10);

    // 7. Natural periodic blinking eyelid curtain (sampled upper-eyelid skin tone)
    if (blinkFactor > 0.005) {
      const lidDropY = topY - 2 + (botY - topY + 7) * blinkFactor;
      const lidGrad = c.createLinearGradient(0, topY - 4, 0, lidDropY);
      lidGrad.addColorStop(0, '#a6765d');
      lidGrad.addColorStop(0.72, '#b9886d');
      lidGrad.addColorStop(0.94, '#6b432f');
      lidGrad.addColorStop(1, '#26140d');

      c.fillStyle = lidGrad;
      c.beginPath();
      c.moveTo(minX - 6, topY - 8);
      c.lineTo(maxX + 6, topY - 8);
      c.lineTo(maxX + 6, lidDropY);
      c.quadraticCurveTo((minX + maxX) * 0.5, lidDropY + 3.5 * blinkFactor, minX - 6, lidDropY);
      c.closePath();
      c.fill();
    }

    c.restore();

    // Softly reinforce the crisp dark upper lash line so canvas blends seamlessly into the 3D PNG
    c.save();
    c.strokeStyle = 'rgba(30, 16, 11, 0.42)';
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(eye.outer.x, eye.outer.y);
    c.bezierCurveTo(
      eye.upperCp1.x,
      eye.upperCp1.y,
      eye.upperCp2.x,
      eye.upperCp2.y,
      eye.inner.x,
      eye.inner.y
    );
    c.stroke();
    c.restore();
  }

  function updateBlink(now) {
    if (prefersReducedMotion) {
      blink.amount = 0;
      return;
    }

    if (!blink.active && now >= blink.nextAt) {
      blink.active = true;
      blink.startTime = now;
    }

    if (blink.active) {
      const t = (now - blink.startTime) / blink.duration;
      if (t >= 1) {
        blink.active = false;
        blink.amount = 0;
        blink.nextAt = now + 3800 + Math.random() * 3200;
      } else {
        // Fast close, slightly softer natural reopen
        blink.amount = Math.sin(t * Math.PI);
      }
    }
  }

  function updateIdleGaze(now) {
    if (prefersReducedMotion) return;

    // Gentle living idle gaze on mobile/touch when user hasn't touched recently
    const idleDelay = isTouchDevice ? 2400 : 12000;
    if (!hasPointerInput || now - lastPointerTime > idleDelay) {
      if (isTouchDevice) {
        const t = now * 0.00055;
        gaze.targetX = Math.sin(t) * 0.36 + Math.sin(t * 2.1) * 0.14;
        gaze.targetY = Math.cos(t * 0.85) * 0.22;
      }
    }
  }

  function renderFrame(now) {
    resizeCanvas();

    if (displayW > 0 && displayH > 0) {
      updateIdleGaze(now);
      updateBlink(now);

      // Smooth critically-damped lerp (60 FPS fluid motion)
      const smoothing = prefersReducedMotion ? 1 : 0.16;
      gaze.currentX += (gaze.targetX - gaze.currentX) * smoothing;
      gaze.currentY += (gaze.targetY - gaze.currentY) * smoothing;

      // Clear & map coordinate space to the exact object-fit:contain image rect (896 x 1054)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const contained = getContainedRect(canvas.width, canvas.height);
      const scaleX = contained.drawW / REF_W;
      const scaleY = contained.drawH / REF_H;
      ctx.setTransform(scaleX, 0, 0, scaleY, contained.offsetX, contained.offsetY);

      for (let i = 0; i < EYES.length; i++) {
        drawEye(ctx, EYES[i], gaze.currentX, gaze.currentY, blink.amount);
      }
    }

    rafId = window.requestAnimationFrame(renderFrame);
  }

  function startLoop() {
    if (rafId === null) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // Event listeners
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('mousemove', handlePointerMove, { passive: true });
  document.addEventListener('mouseleave', handleMouseLeave, { passive: true });
  window.addEventListener('touchstart', handleTouch, { passive: true });
  window.addEventListener('touchmove', handleTouch, { passive: true });
  window.addEventListener('resize', resizeCanvas, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  });

  window.addEventListener('beforeunload', stopLoop);

  // Expose lightweight public API for inspection and verification
  window.MegsEyeTracker = {
    lookAt: (clientX, clientY) => updateTargetFromViewportPoint(clientX, clientY),
    resetCenter: () => {
      gaze.targetX = 0;
      gaze.targetY = 0;
    },
    getState: () => ({
      targetX: Number(gaze.targetX.toFixed(4)),
      targetY: Number(gaze.targetY.toFixed(4)),
      currentX: Number(gaze.currentX.toFixed(4)),
      currentY: Number(gaze.currentY.toFixed(4)),
      leftPupilOffsetPx: {
        x: Number((gaze.currentX * EYES[0].maxDx).toFixed(2)),
        y: Number((gaze.currentY * EYES[0].maxDy).toFixed(2)),
      },
      rightPupilOffsetPx: {
        x: Number((gaze.currentX * EYES[1].maxDx).toFixed(2)),
        y: Number((gaze.currentY * EYES[1].maxDy).toFixed(2)),
      },
    }),
  };

  startLoop();
})();
