// Lightweight vanilla IntersectionObserver scrollytelling engine ("Martini Glass").
// Keeps .scrolly-graphic vertically centered via CSS while narrative .step cards drive
// guided beats (0, 1, 2). Interactivity unlocks ONLY once the last narrative card has
// completely scrolled off the top of the screen, leaving the centered chart unobstructed.

const STACKED_QUERY = '(max-width: 960px)';

export function initScrolly(sectionSelector, onStepChange) {
  const section = typeof sectionSelector === 'string'
    ? document.querySelector(sectionSelector)
    : sectionSelector;
  if (!section) return null;

  const graphic = section.querySelector('.scrolly-graphic');
  const allSteps = Array.from(section.querySelectorAll('.step[data-step]'));
  const guidedSteps = allSteps.filter(el => el.dataset.step !== 'explore');
  const lastGuidedStep = guidedSteps[guidedSteps.length - 1] ?? null;
  const lastGuidedCard = lastGuidedStep?.querySelector('.step-card') ?? lastGuidedStep;

  if (!graphic || !guidedSteps.length) return null;

  const stackedMq = window.matchMedia(STACKED_QUERY);
  let activeStep = null;

  function setStep(stepId, force = false) {
    const isStacked = stackedMq.matches;
    const effectiveStep = isStacked ? 'explore' : stepId;
    if (!force && effectiveStep === activeStep) return;

    activeStep = effectiveStep;
    const isGuided = !isStacked && effectiveStep !== 'explore';

    graphic.classList.toggle('is-guided', isGuided);
    graphic.dataset.activeStep = effectiveStep;

    graphic.querySelectorAll('.chart-controls button, .chart-controls input, .range-slider-block input, .range-slider-block button, .s4-owid-seg')
      .forEach(el => {
        if (isGuided) {
          el.setAttribute('tabindex', '-1');
        } else {
          el.removeAttribute('tabindex');
        }
      });

    allSteps.forEach(stepEl => {
      const isCurrent = !isStacked && stepEl.dataset.step === effectiveStep;
      stepEl.classList.toggle('is-active', isCurrent);
    });

    if (typeof onStepChange === 'function') {
      onStepChange(effectiveStep, { isGuided, isStacked });
    }
  }

  // Evaluate exact viewport position so:
  // 1) Each guided card activates cleanly around the vertical midline.
  // 2) 'explore' unlocks ONLY once the last narrative card is completely off-screen (bottom <= 0).
  function syncToViewport() {
    if (stackedMq.matches) {
      setStep('explore');
      return;
    }

    const secRect = section.getBoundingClientRect();
    const midY = window.innerHeight * 0.5;

    // Before entering section -> lock cleanly to beat 0.
    if (secRect.top > midY) {
      setStep(guidedSteps[0].dataset.step);
      return;
    }

    // Unlock free exploration ONLY after the last narrative card has scrolled completely above the viewport.
    if (lastGuidedCard && lastGuidedCard.getBoundingClientRect().bottom <= 0) {
      setStep('explore');
      return;
    }

    // Otherwise select the guided card closest to the viewport midpoint.
    let bestStep = guidedSteps[0].dataset.step;
    let bestDist = Infinity;
    for (const stepEl of guidedSteps) {
      const card = stepEl.querySelector('.step-card') ?? stepEl;
      const r = card.getBoundingClientRect();
      const center = (r.top + r.bottom) / 2;
      const dist = Math.abs(center - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestStep = stepEl.dataset.step;
      }
    }
    setStep(bestStep);
  }

  // IntersectionObserver wakes sync on step transitions without polling.
  const observer = new IntersectionObserver(
    () => {
      if (!stackedMq.matches) syncToViewport();
    },
    {
      root: null,
      rootMargin: '-45% 0px -45% 0px',
      threshold: 0
    }
  );
  allSteps.forEach(stepEl => observer.observe(stepEl));

  // Observe when the last narrative card fully exits the top of the viewport.
  const exitObserver = lastGuidedCard
    ? new IntersectionObserver(
        () => {
          if (!stackedMq.matches) syncToViewport();
        },
        { root: null, threshold: 0 }
      )
    : null;
  if (exitObserver && lastGuidedCard) exitObserver.observe(lastGuidedCard);

  // Throttled scroll listener guarantees exact frame-accurate handoff in both directions.
  let rafId = null;
  const onScroll = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      syncToViewport();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  const onMediaChange = () => setStep(stackedMq.matches ? 'explore' : (activeStep || guidedSteps[0].dataset.step), true);
  if (stackedMq.addEventListener) {
    stackedMq.addEventListener('change', onMediaChange);
  } else {
    stackedMq.addListener(onMediaChange);
  }

  syncToViewport();

  return {
    setStep,
    syncToViewport,
    destroy() {
      observer.disconnect();
      if (exitObserver) exitObserver.disconnect();
      window.removeEventListener('scroll', onScroll);
    }
  };
}
