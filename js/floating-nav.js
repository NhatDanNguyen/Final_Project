// Floating top-right scroll navigation tab (index.html)
// Appears once the top site header scrolls out of view, automatically tracks
// the active chapter/section, and opens a compact jump-to-section menu.

function initFloatingNav() {
  const nav = document.getElementById('floating-nav');
  const trigger = document.getElementById('floating-nav-trigger');
  const currentEl = document.getElementById('floating-nav-current');
  const menu = document.getElementById('floating-nav-menu');
  const header = document.querySelector('.site-header');

  if (!nav || !trigger || !currentEl || !menu) return;

  const links = Array.from(menu.querySelectorAll('.floating-nav-link'));
  const targets = links
    .map(link => {
      const id = link.getAttribute('data-target');
      const el = id ? document.getElementById(id) : null;
      return {
        id,
        el,
        link,
        label: link.getAttribute('data-label') || link.textContent.trim()
      };
    })
    .filter(item => item.el);

  if (!targets.length) return;

  let isOpen = false;
  let activeId = targets[0].id;
  let rafId = null;

  function setOpen(nextOpen, restoreFocus = false) {
    if (isOpen === nextOpen) return;
    isOpen = nextOpen;
    trigger.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      menu.removeAttribute('hidden');
    } else {
      menu.setAttribute('hidden', '');
      if (restoreFocus) trigger.focus();
    }
  }

  function setActive(item) {
    if (!item) return;
    activeId = item.id;
    currentEl.textContent = item.label;
    links.forEach(link => {
      const isMatch = link === item.link;
      link.classList.toggle('is-active', isMatch);
      if (isMatch) {
        link.setAttribute('aria-current', 'location');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function computeState() {
    rafId = null;

    // Show once the top header scrolls above the viewport
    const shouldShow = header
      ? header.getBoundingClientRect().bottom <= 0
      : window.scrollY > 80;

    nav.classList.toggle('is-visible', shouldShow);
    nav.setAttribute('aria-hidden', String(!shouldShow));
    if (!shouldShow && isOpen) {
      setOpen(false);
    }

    // Determine active section based on viewport probe line
    const scrollY = window.scrollY;
    const probeY = scrollY + Math.min(window.innerHeight * 0.28, 240);
    const atBottom = scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24;

    let current = targets[0];
    if (atBottom) {
      current = targets[targets.length - 1];
    } else {
      for (const item of targets) {
        const top = item.el.getBoundingClientRect().top + scrollY;
        if (top <= probeY) {
          current = item;
        } else {
          break;
        }
      }
    }

    if (current.id !== activeId) {
      setActive(current);
    }
  }

  function scheduleUpdate() {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(computeState);
  }

  // Trigger toggle
  trigger.addEventListener('click', () => {
    setOpen(!isOpen);
  });

  // Keyboard navigation on trigger & inside dropdown
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) setOpen(true);
      const activeIdx = Math.max(0, targets.findIndex(t => t.id === activeId));
      targets[activeIdx].link.focus();
    }
  });

  menu.addEventListener('keydown', event => {
    const idx = links.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false, true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      links[(idx + 1) % links.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      links[(idx - 1 + links.length) % links.length].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      links[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      links[links.length - 1].focus();
    }
  });

  // Smooth jump on link click & close menu
  targets.forEach(item => {
    item.link.addEventListener('click', event => {
      event.preventDefault();
      setOpen(false);
      setActive(item);
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      item.el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', `#${item.id}`);
      }
    });
  });

  // Close when clicking outside or pressing Escape globally
  document.addEventListener('click', event => {
    if (isOpen && !nav.contains(event.target)) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', event => {
    if (isOpen && event.key === 'Escape') {
      setOpen(false, true);
    }
  });

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });

  // Initial sync
  setActive(targets[0]);
  computeState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFloatingNav, { once: true });
} else {
  initFloatingNav();
}
