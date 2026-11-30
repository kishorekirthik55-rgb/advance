/**
 * Homepage Cinematic Animations, GSAP Entrance Choreography,
 * Kavithai Golden Hover Particle Burst & Smooth Page Transitions.
 */

(function () {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------------
     1. Smooth Page Entry & Exit Transition to kavithai.html
     ------------------------------------------------------------------------ */
  window.addEventListener('DOMContentLoaded', () => {
    requestAnimationFrame(() => {
      document.body.classList.remove('page-entering');
    });

    const kavithaiBtn = document.getElementById('kavithai-btn');
    if (kavithaiBtn) {
      kavithaiBtn.addEventListener('click', (e) => {
        if (prefersReducedMotion || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        const targetHref = kavithaiBtn.getAttribute('href');
        document.body.classList.add('page-leaving');
        window.setTimeout(() => {
          window.location.href = targetHref;
        }, 420);
      });

      // Spawn delicate golden particles around the Kavithai button on hover
      if (!prefersReducedMotion) {
        let hoverTimer = null;

        function spawnGoldSparkle() {
          const spark = document.createElement('span');
          spark.className = 'btn-gold-particle';
          const angle = Math.random() * Math.PI * 2;
          const startX = 50 + (Math.random() - 0.5) * 70;
          const startY = 50 + (Math.random() - 0.5) * 60;
          const driftX = Math.cos(angle) * (24 + Math.random() * 28);
          const driftY = Math.sin(angle) * (18 + Math.random() * 24) - 14;
          const size = 3 + Math.random() * 4;

          spark.style.left = `${startX}%`;
          spark.style.top = `${startY}%`;
          spark.style.width = `${size}px`;
          spark.style.height = `${size}px`;
          spark.style.setProperty('--tx', `${driftX.toFixed(1)}px`);
          spark.style.setProperty('--ty', `${driftY.toFixed(1)}px`);

          kavithaiBtn.appendChild(spark);
          window.setTimeout(() => {
            spark.remove();
          }, 950);
        }

        kavithaiBtn.addEventListener('mouseenter', () => {
          for (let i = 0; i < 6; i++) {
            window.setTimeout(spawnGoldSparkle, i * 45);
          }
          if (!hoverTimer) {
            hoverTimer = window.setInterval(spawnGoldSparkle, 150);
          }
        });

        kavithaiBtn.addEventListener('mouseleave', () => {
          if (hoverTimer) {
            window.clearInterval(hoverTimer);
            hoverTimer = null;
          }
        });
      }
    }
  });

  /* ------------------------------------------------------------------------
     2. GSAP Cinematic Entrance & Gentle Floating Aura
     ------------------------------------------------------------------------ */
  window.addEventListener('load', () => {
    if (prefersReducedMotion || typeof window.gsap === 'undefined') return;

    const gsap = window.gsap;

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.from('.title-prefix', {
      y: -18,
      opacity: 0,
      duration: 0.9,
      clearProps: 'transform,opacity',
    })
      .from(
        '.title-name',
        {
          y: 20,
          opacity: 0,
          scale: 0.96,
          duration: 1.05,
          clearProps: 'transform,opacity',
        },
        '-=0.58'
      )
      .from(
        '.character-stage',
        {
          y: 26,
          opacity: 0,
          scale: 0.96,
          duration: 1.15,
          clearProps: 'transform,opacity',
        },
        '-=0.72'
      )
      .from(
        '.kavithai-btn',
        {
          x: -18,
          opacity: 0,
          duration: 0.85,
          clearProps: 'transform,opacity',
        },
        '-=0.65'
      )
      .from(
        '.countdown-section > *',
        {
          y: 18,
          opacity: 0,
          duration: 0.8,
          stagger: 0.1,
          clearProps: 'transform,opacity',
        },
        '-=0.65'
      );

    // Subtle floating & gentle breathing motion on the character wrapper
    // (Note: Canvas eye-tracking sits inside the exact same rig so it stays 100% locked
    //  pixel-for-pixel to her face without ever distorting or faking eye movement.)
    gsap.to('.character-float', {
      y: -7,
      scaleY: 1.008,
      scaleX: 1.003,
      duration: 3.6,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });

    // Ambient celestial halo breathing behind Megs
    gsap.to('.character-halo', {
      scale: 1.06,
      opacity: 0.92,
      duration: 4.4,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });
  });
})();
