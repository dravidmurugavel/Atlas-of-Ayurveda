const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function runLoadingSequence({ screenEl, titleEl, compassEl, skipBtn, requireExplicitDismiss = false, readyPromise = null }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      screenEl.classList.add('closing');
      const cleanup = () => { screenEl.remove(); resolve(); };
      if (reduceMotion || typeof gsap === 'undefined') {
        screenEl.style.opacity = '0';
        setTimeout(cleanup, 150);
      } else {
        gsap.to(screenEl, { opacity: 0, duration: 0.5, ease: 'power2.out', onComplete: cleanup });
      }
    };

    // For the auto-advancing case (no accuracy note to read), wait for the
    // map to actually have markers rendered before dismissing, capped at
    // 3s so a slow connection doesn't hold the screen indefinitely. This
    // avoids the loading screen fading away before there's anything to see.
    const autoAdvance = () => {
      if (requireExplicitDismiss) return;
      if (readyPromise) {
        Promise.race([
          readyPromise,
          new Promise((r) => setTimeout(r, 3000)),
        ]).then(finish);
      } else {
        setTimeout(finish, 500);
      }
    };

    skipBtn.addEventListener('click', finish);

    if (reduceMotion || typeof gsap === 'undefined') {
      autoAdvance();
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        // Only auto-advance past the purely decorative intro when there's
        // nothing the person needs to actually read first (e.g. a returning
        // visitor who already dismissed the accuracy note). First-time
        // visitors must click through themselves, auto-dismissing here
        // would close the accuracy note before anyone could read it.
        autoAdvance();
      },
    });
    tl.from(compassEl, { opacity: 0, rotate: -35, duration: 0.9, ease: 'power2.out' })
      .from(titleEl.querySelector('.eyebrow'), { opacity: 0, y: 8, duration: 0.5 }, '-=0.3')
      .from(titleEl.querySelector('h1'), { opacity: 0, y: 14, duration: 0.6, ease: 'power2.out' }, '-=0.25');

    // Safety timeout in case something stalls, much longer when the person
    // needs time to actually read the accuracy note, short otherwise.
    setTimeout(finish, requireExplicitDismiss ? 120000 : 4500);
  });
}

export function animateThemeSwitch(applyFn) {
  document.body.classList.add('theme-transition');
  applyFn();
  setTimeout(() => document.body.classList.remove('theme-transition'), 650);
}

export function pulseMarkerWave(el) {
  if (reduceMotion || typeof gsap === 'undefined') return;
  gsap.from(el, { opacity: 0, y: 6, duration: 0.4, ease: 'power2.out', stagger: 0.02 });
}
