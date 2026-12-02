// Interactive Pre-Ride Readiness Self-Check (#ride-checklist)
// Updates readiness counter, progress bar, and checked-row highlights without strikethrough,
// while allowing inline APA 7 citation links to jump cleanly to the reference list.

function initClosingChecklist() {
  const card = document.getElementById('ride-checklist');
  if (!card) return;

  const inputs = Array.from(card.querySelectorAll('.ride-check-input'));
  const countBadge = document.getElementById('ride-checklist-count');
  const hintEl = document.getElementById('ride-checklist-hint');
  const barFill = document.getElementById('ride-checklist-bar');

  if (!inputs.length) return;

  const HINTS = [
    'Tick the items your current riding setup already covers.',
    '1 covered — three quick upgrades could cut your solo-fall risk.',
    'Halfway there — two more habits worth adding before your next ride.',
    'Almost covered — one item left to double-check.',
    'All 4 covered — your setup addresses the key evidence-backed solo-fall risks.'
  ];

  function syncState() {
    let checkedCount = 0;
    inputs.forEach(input => {
      const row = input.closest('.ride-check-row');
      if (input.checked) checkedCount += 1;
      if (row) row.classList.toggle('is-checked', input.checked);
    });

    const total = inputs.length;
    const pct = (checkedCount / total) * 100;

    if (countBadge) {
      countBadge.textContent = `${checkedCount} / ${total} ready`;
      countBadge.classList.toggle('is-complete', checkedCount === total);
    }
    if (barFill) {
      barFill.style.width = `${pct}%`;
    }
    if (hintEl) {
      hintEl.textContent = HINTS[checkedCount] ?? HINTS[0];
    }
  }

  inputs.forEach(input => {
    input.addEventListener('change', syncState);
  });

  // Clicking an inline citation inside a checklist label should jump to the reference without toggling the checkbox
  card.querySelectorAll('.cite-link').forEach(link => {
    link.addEventListener('click', event => {
      event.stopPropagation();
    });
  });

  syncState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initClosingChecklist);
} else {
  initClosingChecklist();
}
