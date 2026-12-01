// Opening Scroll-Triggered Hook ("The Quiet Surge")
// Pure vanilla JS + CSS position: sticky + requestAnimationFrame.
// Choreography:
//   1) Below hero before Card 1 emerges -> pure dark #13262F canvas (no road, no cars)
//   2) Card 1 ("Picture a road crash.") emerges from bottom -> empty two-lane road fades in
//   3) Card 2 ("You're probably imagining two cars...") starts emerging from bottom ->
//      2 cars appear at opposite ends and automatically drive toward each other (~1.4s smooth 60fps)
//      with NO further scrolling needed, collide cleanly at center, and stay crashed with a
//      gentle continuous red/blue emergency glow for the rest of the intro (Cards 3 & 4).
//   4) Scrolling back up above Card 2 resets the cars cleanly so the crash replays next time.

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const invLerp = (a, b, v) => (b === a ? 0 : clamp((v - a) / (b - a), 0, 1));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = t => 0.45 * t * t + 0.55 * t * t * t; // Smooth accelerating drive into impact
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

const DRIVE_MS = 1400; // ~1.4s smooth drive-in from opposite ends to collision

function initIntroHook() {
  const section = document.getElementById('intro-hook');
  if (!section) return;

  const spotlight = document.getElementById('hook-spotlight');
  const roadGroup = document.getElementById('hook-road-group');
  const carsLayer = document.getElementById('hook-cars-layer');
  const carLeft = document.getElementById('car-left');
  const carRight = document.getElementById('car-right');
  const headlightLeft = document.getElementById('headlight-left');
  const headlightRight = document.getElementById('headlight-right');

  const impactFx = document.getElementById('impact-fx');
  const ringOuter = document.getElementById('impact-ring-outer');
  const ringInner = document.getElementById('impact-ring-inner');
  const impactCore = document.getElementById('impact-core');
  const impactTicks = document.getElementById('impact-ticks');

  const flashGlow = document.getElementById('flash-glow');
  const flashRed = document.getElementById('flash-red');
  const flashBlue = document.getElementById('flash-blue');

  const progressBar = document.getElementById('hook-progress-bar');
  const skipBtn = document.getElementById('hook-skip-btn');

  const steps = Array.from(section.querySelectorAll('.hook-step'));
  const card1 = document.getElementById('hook-card-0');
  const card2 = document.getElementById('hook-card-1');

  if (!roadGroup || !carsLayer || !carLeft || !carRight || !card1 || !card2) return;

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  let crashActive = false;
  let crashStartMs = 0;
  let animRafId = null;
  let scrollRafId = null;

  function resetCarsVisual() {
    carsLayer.setAttribute('opacity', '0');
    carLeft.setAttribute('transform', 'translate(96.00, 160.00) rotate(0.00) scale(1.000, 1)');
    carRight.setAttribute('transform', 'translate(864.00, 160.00) rotate(0.00) scale(1.000, 1)');
    if (headlightLeft) headlightLeft.setAttribute('opacity', '0.45');
    if (headlightRight) headlightRight.setAttribute('opacity', '0.45');
    if (impactFx) impactFx.setAttribute('opacity', '0');
    if (ringOuter) {
      ringOuter.setAttribute('transform', 'scale(0.200)');
      ringOuter.setAttribute('opacity', '0');
    }
    if (ringInner) {
      ringInner.setAttribute('transform', 'scale(0.180)');
      ringInner.setAttribute('opacity', '0');
    }
    if (impactCore) impactCore.setAttribute('opacity', '0');
    if (impactTicks) {
      impactTicks.setAttribute('transform', 'scale(0.360)');
      impactTicks.setAttribute('opacity', '0');
    }
    if (flashGlow) flashGlow.setAttribute('opacity', '0');
  }

  function renderCrashAtElapsed(elapsedMs) {
    // 1. Cars fade smoothly in right as they start rolling from both ends (0 -> 260ms)
    const carsOpacity = easeOutCubic(invLerp(0, 260, elapsedMs));
    carsLayer.setAttribute('opacity', carsOpacity.toFixed(3));

    // 2. Smooth 1.4s self-driven approach from both ends to exact center contact
    const driveRaw = invLerp(0, DRIVE_MS, elapsedMs);
    const driveT = easeInOut(driveRaw);

    // 3. Impact compression & tilt right at DRIVE_MS (1400 -> 1560ms), then stays crashed
    const postMs = Math.max(0, elapsedMs - DRIVE_MS);
    const crushT = easeOutCubic(invLerp(0, 160, postMs));

    const leftX = lerp(96, 416, driveT) + lerp(0, 5, crushT);
    const rightX = lerp(864, 544, driveT) - lerp(0, 5, crushT);
    const leftY = 160 - lerp(0, 3.5, crushT);
    const rightY = 160 + lerp(0, 3.5, crushT);
    const leftRot = -lerp(0, 5.2, crushT);
    const rightRot = lerp(0, 5.2, crushT);
    const compressX = lerp(1, 0.935, crushT);

    carLeft.setAttribute(
      'transform',
      `translate(${leftX.toFixed(2)}, ${leftY.toFixed(2)}) rotate(${leftRot.toFixed(2)}) scale(${compressX.toFixed(3)}, 1)`
    );
    carRight.setAttribute(
      'transform',
      `translate(${rightX.toFixed(2)}, ${rightY.toFixed(2)}) rotate(${rightRot.toFixed(2)}) scale(${compressX.toFixed(3)}, 1)`
    );

    // Headlights brighten as distance shrinks, then dim sharply on collision
    const hlBrighten = lerp(0.45, 0.96, driveRaw);
    const hlPostDim = lerp(1, 0.14, invLerp(0, 240, postMs));
    const hlOpacity = (hlBrighten * hlPostDim).toFixed(3);
    if (headlightLeft) headlightLeft.setAttribute('opacity', hlOpacity);
    if (headlightRight) headlightRight.setAttribute('opacity', hlOpacity);

    // 4. Crisp impact shockwave rings + minimal shatter ticks
    if (impactFx) {
      impactFx.setAttribute('opacity', postMs > 0 ? '1' : '0');
    }
    if (ringOuter) {
      const ringT = invLerp(0, 650, postMs);
      const ringIn = invLerp(0, 60, postMs);
      const ringOut = 1 - easeOutCubic(invLerp(120, 650, postMs));
      ringOuter.setAttribute('transform', `scale(${lerp(0.2, 1.5, easeOutCubic(ringT)).toFixed(3)})`);
      ringOuter.setAttribute('opacity', (ringIn * ringOut * 0.92).toFixed(3));
    }
    if (ringInner) {
      const innerT = invLerp(0, 540, postMs);
      const innerIn = invLerp(0, 55, postMs);
      const innerOut = 1 - easeOutCubic(invLerp(100, 540, postMs));
      ringInner.setAttribute('transform', `scale(${lerp(0.18, 1.24, easeOutCubic(innerT)).toFixed(3)})`);
      ringInner.setAttribute('opacity', (innerIn * innerOut * 0.88).toFixed(3));
    }
    if (impactCore) {
      const coreOp = invLerp(0, 45, postMs) * (1 - invLerp(65, 220, postMs));
      impactCore.setAttribute('opacity', (coreOp * 0.92).toFixed(3));
    }
    if (impactTicks) {
      const ticksIn = invLerp(0, 90, postMs);
      const ticksScale = lerp(0.36, 1.24, easeOutCubic(invLerp(0, 320, postMs)));
      const ticksSettle = lerp(0.95, 0.65, invLerp(350, 900, postMs));
      impactTicks.setAttribute('transform', `scale(${ticksScale.toFixed(3)})`);
      impactTicks.setAttribute('opacity', (ticksIn * ticksSettle).toFixed(3));
    }

    // 5. Continuous gentle alternating red/blue emergency glow while crashed
    if (flashGlow && flashRed && flashBlue) {
      const glowIn = invLerp(0, 180, postMs);
      const glowSettle = lerp(0.88, 0.68, invLerp(500, 1400, postMs));
      const glowMaster = glowIn * glowSettle;
      flashGlow.setAttribute('opacity', glowMaster.toFixed(3));

      if (glowMaster > 0.005) {
        const wave = Math.sin((postMs / 1000) * Math.PI * 1.45);
        const redPulse = 0.35 + 0.65 * (0.5 + 0.5 * wave);
        const bluePulse = 0.35 + 0.65 * (0.5 - 0.5 * wave);
        flashRed.setAttribute('opacity', redPulse.toFixed(3));
        flashBlue.setAttribute('opacity', bluePulse.toFixed(3));
      }
    }
  }

  function isHookInViewport() {
    const r = section.getBoundingClientRect();
    return r.bottom > -80 && r.top < window.innerHeight + 80;
  }

  function stopAnimLoop() {
    if (animRafId !== null) {
      window.cancelAnimationFrame(animRafId);
      animRafId = null;
    }
  }

  function animTick(now) {
    if (!crashActive || !isHookInViewport()) {
      animRafId = null;
      return;
    }
    const elapsed = Math.max(0, now - crashStartMs);
    renderCrashAtElapsed(elapsed);
    animRafId = window.requestAnimationFrame(animTick);
  }

  function ensureAnimLoop() {
    if (crashActive && animRafId === null && isHookInViewport()) {
      animRafId = window.requestAnimationFrame(animTick);
    }
  }

  function updateActiveCard(vh) {
    const focusY = vh * 0.56;
    let bestIdx = -1;
    let bestDist = Infinity;

    steps.forEach((stepEl, i) => {
      const card = stepEl.querySelector('.hook-card') || stepEl;
      const r = card.getBoundingClientRect();
      if (r.top > vh * 0.98 || r.bottom < 0) return;
      const center = (r.top + r.bottom) / 2;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    steps.forEach((stepEl, i) => {
      stepEl.classList.toggle('is-active', i === bestIdx);
    });
  }

  function syncScrollState() {
    const vh = Math.max(1, window.innerHeight);
    const secRect = section.getBoundingClientRect();
    const scrollable = Math.max(1, section.offsetHeight - vh);
    const p = clamp(-secRect.top / scrollable, 0, 1);

    if (progressBar) {
      progressBar.style.transform = `scaleX(${p.toFixed(4)})`;
    }

    const c1Rect = card1.getBoundingClientRect();
    const c2Rect = card2.getBoundingClientRect();
    const c1TopPct = c1Rect.top / vh;
    const c2TopPct = c2Rect.top / vh;

    // 1. Road fades in smoothly as Card 1 ("Picture a road crash.") emerges from bottom
    const roadOpacity = easeOutCubic(invLerp(0.98, 0.7, c1TopPct));
    roadGroup.setAttribute('opacity', roadOpacity.toFixed(3));
    if (spotlight) {
      spotlight.setAttribute('opacity', (roadOpacity * 0.9).toFixed(3));
    }

    // 2. Trigger automatic 1.4s car drive-in & collision the moment Card 2 starts emerging from bottom
    if (!crashActive && c2TopPct <= 0.96) {
      crashActive = true;
      // If user jumped directly past Card 2 (e.g. direct scroll to Card 3/4), show settled crash immediately
      if (c2Rect.bottom < 0) {
        crashStartMs = performance.now() - (DRIVE_MS + 900);
      } else {
        crashStartMs = performance.now();
      }
      renderCrashAtElapsed(performance.now() - crashStartMs);
      ensureAnimLoop();
    } else if (crashActive && c2TopPct > 1.02) {
      // User scrolled cleanly back above Card 2 -> reset so crash replays smoothly next time
      crashActive = false;
      stopAnimLoop();
      resetCarsVisual();
    } else if (crashActive) {
      // Resume or pause gentle emergency pulse depending on whether hook is on screen
      if (isHookInViewport()) {
        ensureAnimLoop();
      } else {
        stopAnimLoop();
      }
    }

    updateActiveCard(vh);
  }

  function scheduleScrollSync() {
    if (scrollRafId !== null) return;
    scrollRafId = window.requestAnimationFrame(() => {
      scrollRafId = null;
      syncScrollState();
    });
  }

  window.addEventListener('scroll', scheduleScrollSync, { passive: true });
  window.addEventListener('resize', scheduleScrollSync, { passive: true });

  // Smooth Skip Intro button
  if (skipBtn) {
    skipBtn.addEventListener('click', event => {
      const target = document.getElementById('act-1');
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({
        behavior: reducedMotionMq.matches ? 'auto' : 'smooth',
        block: 'start'
      });
    });
  }

  // Initial state
  resetCarsVisual();
  syncScrollState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initIntroHook);
} else {
  initIntroHook();
}
