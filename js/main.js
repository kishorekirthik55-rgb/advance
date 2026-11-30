/**
 * Three.js 3D Celestial Fantasy Environment for Megs Advance Birthday Experience
 * Multi-layered 3D starfield, floating champagne-gold magical dust, soft bokeh
 * depth particles, and damped 3D parallax camera motion with graceful 2D fallback.
 */

(function () {
  'use strict';

  const canvas = document.getElementById('celestial-canvas');
  if (!canvas) return;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.innerWidth <= 768;

  // Shared normalized pointer state for subtle 3D background parallax
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.targetY = -(e.clientY / window.innerHeight - 0.5) * 2;
    },
    { passive: true }
  );

  /**
   * Generates a soft radial glow texture on an offscreen canvas (zero external images needed).
   */
  function createGlowTexture(innerColor, midColor, outerColor, size = 64) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(0.65, outerColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return c;
  }

  /**
   * Generates a delicate 4-point celestial sparkle star sprite texture.
   */
  function createSparkleTexture(size = 96) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;

    // Soft halo
    const halo = ctx.createRadialGradient(half, half, 0, half, half, half);
    halo.addColorStop(0, 'rgba(255, 250, 232, 0.95)');
    halo.addColorStop(0.22, 'rgba(244, 217, 155, 0.55)');
    halo.addColorStop(0.55, 'rgba(184, 156, 247, 0.14)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // Fine 4-point star flare
    ctx.save();
    ctx.translate(half, half);
    for (let i = 0; i < 2; i++) {
      ctx.rotate((Math.PI / 2) * i);
      const flare = ctx.createLinearGradient(-half * 0.85, 0, half * 0.85, 0);
      flare.addColorStop(0, 'rgba(255, 245, 214, 0)');
      flare.addColorStop(0.42, 'rgba(255, 245, 214, 0.45)');
      flare.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
      flare.addColorStop(0.58, 'rgba(255, 245, 214, 0.45)');
      flare.addColorStop(1, 'rgba(255, 245, 214, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.ellipse(0, 0, half * 0.85, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return c;
  }

  /**
   * Primary Three.js Multi-Layer 3D Scene
   */
  function initThreeScene() {
    if (typeof window.THREE === 'undefined') return false;
    const THREE = window.THREE;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: !isMobile,
        powerPreference: 'high-performance',
      });
    } catch (_err) {
      return false;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    camera.position.set(0, 0, 28);

    const softTex = new THREE.CanvasTexture(
      createGlowTexture(
        'rgba(255, 255, 255, 1)',
        'rgba(244, 217, 155, 0.65)',
        'rgba(184, 156, 247, 0.16)',
        64
      )
    );
    const sparkleTex = new THREE.CanvasTexture(createSparkleTexture(96));
    const bokehTex = new THREE.CanvasTexture(
      createGlowTexture(
        'rgba(255, 242, 214, 0.42)',
        'rgba(242, 181, 200, 0.2)',
        'rgba(184, 156, 247, 0.05)',
        128
      )
    );

    const disposables = [softTex, sparkleTex, bokehTex];

    // Palette for celestial stars & stardust
    const palette = [
      new THREE.Color('#fff7e2'), // Pearl warm white
      new THREE.Color('#f4d99b'), // Champagne gold
      new THREE.Color('#d2c0fa'), // Soft lavender
      new THREE.Color('#f5c0d2'), // Subtle rose pink
      new THREE.Color('#ffffff'), // Pure star white
    ];

    /**
     * Helper to build a 3D depth particle layer
     */
    function buildParticleLayer({ count, spreadX, spreadY, minZ, maxZ, size, opacity, texture }) {
      const geometry = new THREE.BufferGeometry();
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const seeds = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * spreadX;
        positions[i * 3 + 1] = (Math.random() - 0.5) * spreadY;
        positions[i * 3 + 2] = minZ + Math.random() * (maxZ - minZ);

        const c = palette[Math.floor(Math.random() * palette.length)];
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
        seeds[i] = Math.random() * Math.PI * 2;
      }

      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const material = new THREE.PointsMaterial({
        size,
        map: texture,
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });

      disposables.push(geometry, material);
      const points = new THREE.Points(geometry, material);
      points.userData = { seeds, spreadY, minZ, maxZ };
      scene.add(points);
      return points;
    }

    // Layer 1: Deep celestial starfield (far background depth)
    const farStars = buildParticleLayer({
      count: isMobile ? 220 : 520,
      spreadX: 95,
      spreadY: 62,
      minZ: -45,
      maxZ: -12,
      size: isMobile ? 0.55 : 0.65,
      opacity: 0.78,
      texture: softTex,
    });

    // Layer 2: Mid-depth sparkling stars & floating golden magical dust
    const midDust = buildParticleLayer({
      count: isMobile ? 95 : 210,
      spreadX: 54,
      spreadY: 38,
      minZ: -10,
      maxZ: 8,
      size: isMobile ? 1.1 : 1.35,
      opacity: 0.85,
      texture: sparkleTex,
    });

    // Layer 3: Foreground soft depth-of-field bokeh light orbs
    const foreBokeh = buildParticleLayer({
      count: isMobile ? 16 : 34,
      spreadX: 38,
      spreadY: 26,
      minZ: 9,
      maxZ: 18,
      size: isMobile ? 3.2 : 4.2,
      opacity: 0.34,
      texture: bokehTex,
    });

    let rafId = null;
    const clock = new THREE.Clock();

    function onResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    window.addEventListener('resize', onResize, { passive: true });

    function animate() {
      const elapsed = clock.getElapsedTime();

      // Smooth damped 3D parallax camera motion
      if (!prefersReducedMotion) {
        pointer.x += (pointer.targetX - pointer.x) * 0.04;
        pointer.y += (pointer.targetY - pointer.y) * 0.04;

        camera.position.x = pointer.x * 1.9;
        camera.position.y = pointer.y * 1.15;
        camera.lookAt(0, 0, -4);

        // Gentle orbital starfield drift
        farStars.rotation.y = elapsed * 0.012;
        farStars.rotation.x = Math.sin(elapsed * 0.05) * 0.02;

        // Rising magical golden stardust
        const dustPos = midDust.geometry.attributes.position;
        const seeds = midDust.userData.seeds;
        const halfY = midDust.userData.spreadY * 0.5;
        for (let i = 0; i < dustPos.count; i++) {
          let y = dustPos.getY(i) + 0.0085;
          let x = dustPos.getX(i) + Math.sin(elapsed * 0.4 + seeds[i]) * 0.003;
          if (y > halfY) y = -halfY;
          dustPos.setXY(i, x, y);
        }
        dustPos.needsUpdate = true;

        // Subtle bokeh float & twinkle breathing
        foreBokeh.position.y = Math.sin(elapsed * 0.35) * 0.45;
        foreBokeh.position.x = Math.cos(elapsed * 0.25) * 0.4;
        midDust.material.opacity = 0.72 + Math.sin(elapsed * 1.4) * 0.14;
      }

      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(animate);
      }
    }

    function stop() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stop();
      } else if (!prefersReducedMotion && rafId === null) {
        clock.getDelta();
        rafId = window.requestAnimationFrame(animate);
      }
    });

    window.addEventListener('beforeunload', () => {
      stop();
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
      renderer.dispose();
    });

    animate();
    return true;
  }

  /**
   * Clean 2D Canvas Starfield Fallback (if WebGL is disabled or Three.js fails to load)
   */
  function initFallback2D() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let rafId = null;

    const count = isMobile ? 75 : 150;
    const stars = [];

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() * 2.0,
        vy: -(0.08 + Math.random() * 0.24),
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.025,
        gold: Math.random() > 0.35,
      });
    }

    function draw() {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!prefersReducedMotion) {
          s.y += s.vy;
          s.phase += s.speed;
          if (s.y < -6) {
            s.y = h + 6;
            s.x = Math.random() * w;
          }
        }
        const a = 0.22 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase));
        ctx.fillStyle = s.gold
          ? `rgba(244, 217, 155, ${a.toFixed(3)})`
          : `rgba(216, 204, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('beforeunload', () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    });
    draw();
  }

  window.addEventListener('DOMContentLoaded', () => {
    if (!initThreeScene()) {
      initFallback2D();
    }
  });
})();
