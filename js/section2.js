// Section 2 — The Myth of the Car Collision: Pedal-cyclist hospitalisations by counterparty (2011–2021).
import { loadCounterparty, buildSection2Summary } from './read-data.js';
import { initScrolly } from './scrolly.js';
import { COLORS, fmtInt, fmtPct } from './share-constants.js';

const TRANSITION_MS = 450;

const chartRoot = d3.select('#chart-act2-counterparty');
const tableRoot = d3.select('#s2-table');
const legendRoot = d3.select('#s2-legend');
const statusEl = d3.select('#s2-status');
const subtitleEl = d3.select('#s2-subtitle');
const tooltip = d3.select('#tooltip');

let mode = 'counts';   // 'counts' (default) | 'shares'
let view = 'chart';    // 'chart' | 'table'
let sortState = { key: 'hospitalisations', dir: 'desc' };
let summary = null;
let currentStep = 'explore';

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function showTooltip(event, row, total) {
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(row.counterparty);
  tooltip.append('div').text(`${fmtInt(row.hospitalisations)} hospitalisations`);
  tooltip.append('div').text(`${fmtPct(row.hospitalisations / total, 1)} of all cyclist records (2011–2021)`);
  if (row.isUnspecified) {
    tooltip.append('div').attr('class', 'tip-muted').text('Hatched bar: uncoded records may include motor-vehicle or solo crashes.');
  }

  const left = Math.max(8, Math.min(window.innerWidth - 300, (event?.clientX ?? 120) + 14));
  const top = Math.max(8, Math.min(window.innerHeight - 110, (event?.clientY ?? 120) - 56));
  tooltip.style('left', `${left}px`).style('top', `${top}px`);
}

function barFill(row) {
  if (row.isNonCollision) return COLORS.cyclist;
  if (row.isCarCollision) return COLORS.carOccupant;
  if (row.isUnspecified) return 'url(#s2-unspecified-hatch)';
  return COLORS.pedestrian;
}

function barRole(row) {
  if (row.isNonCollision) return 'nonCollision';
  if (row.isCarCollision) return 'carCollision';
  if (row.isUnspecified) return 'unspecified';
  return 'other';
}

function updateSubtitle() {
  if (view === 'table') {
    subtitleEl.text('Recorded pedal-cyclist hospitalisations by counterparty · 2011–2021 combined (n = 75,362)');
  } else if (mode === 'counts') {
    subtitleEl.text('Recorded pedal-cyclist hospitalisation counts by counterparty · 2011–2021 combined (n = 75,362)');
  } else {
    subtitleEl.text('Share of all recorded pedal-cyclist hospitalisations (%) · 2011–2021 combined (n = 75,362)');
  }
}

function drawChart() {
  chartRoot.selectAll('*').remove();
  hideTooltip();

  const rows = summary.rows;
  const W = 860;
  const H = 395;
  const margin = { top: 10, right: 90, bottom: 44, left: 268 };
  const plotW = W - margin.left - margin.right;
  const plotH = H - margin.top - margin.bottom;

  const svg = chartRoot.append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'img')
    .attr('aria-label', mode === 'counts'
      ? 'Sorted horizontal bar chart comparing ten recorded counterparty categories by pedal-cyclist hospitalisation count (2011–2021)'
      : 'Sorted horizontal bar chart comparing ten recorded counterparty categories by percentage share of pedal-cyclist hospitalisations (2011–2021)');

  const defs = svg.append('defs');
  const hatch = defs.append('pattern')
    .attr('id', 's2-unspecified-hatch')
    .attr('patternUnits', 'userSpaceOnUse')
    .attr('width', 8)
    .attr('height', 8)
    .attr('patternTransform', 'rotate(45)');
  hatch.append('rect').attr('width', 8).attr('height', 8).attr('fill', COLORS.unspecifiedBase);
  hatch.append('rect').attr('width', 2.8).attr('height', 8).attr('fill', COLORS.unspecifiedStripe);

  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  const maxVal = d3.max(rows, d => mode === 'counts' ? d.hospitalisations : d.share * 100);
  const xMax = mode === 'counts' ? Math.ceil(maxVal / 5000) * 5000 : Math.ceil(maxVal / 5) * 5;
  const x = d3.scaleLinear().domain([0, xMax]).range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.counterparty)).range([0, plotH]).padding(0.24);

  g.append('g')
    .attr('class', 'grid')
    .call(d3.axisBottom(x).ticks(5).tickSize(plotH).tickFormat(''))
    .call(a => a.select('.domain').remove());

  g.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${plotH})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(mode === 'counts' ? d3.format('~s') : d => `${d}%`));

  g.append('text')
    .attr('class', 'axis-label')
    .attr('x', plotW / 2)
    .attr('y', plotH + 38)
    .attr('text-anchor', 'middle')
    .text(mode === 'counts' ? 'Recorded hospitalisations (count)' : 'Share of all cyclist hospitalisations (%)');

  const rowGroups = g.selectAll('g.s2-bar-row')
    .data(rows)
    .join('g')
    .attr('class', 's2-bar-row')
    .attr('data-role', d => barRole(d));

  rowGroups.append('text')
    .attr('class', 'category-label')
    .attr('x', -12)
    .attr('y', d => y(d.counterparty) + y.bandwidth() / 2 + 4)
    .attr('text-anchor', 'end')
    .style('font-weight', d => (d.isNonCollision || d.isCarCollision || d.isUnspecified) ? '600' : '500')
    .text(d => d.counterparty);

  rowGroups.append('rect')
    .attr('x', 0)
    .attr('y', d => y(d.counterparty))
    .attr('height', y.bandwidth())
    .attr('width', d => Math.max(2, x(mode === 'counts' ? d.hospitalisations : d.share * 100)))
    .attr('rx', 3)
    .attr('fill', d => barFill(d))
    .attr('stroke', d => d.isUnspecified ? COLORS.unspecifiedStripe : 'none')
    .attr('stroke-width', d => d.isUnspecified ? 1.2 : 0)
    .attr('tabindex', 0)
    .attr('role', 'img')
    .attr('aria-label', d => `${d.counterparty}: ${fmtInt(d.hospitalisations)} hospitalisations (${fmtPct(d.share, 1)})`)
    .on('mouseenter mousemove', (event, d) => showTooltip(event, d, summary.total))
    .on('mouseleave blur', hideTooltip)
    .on('focus', (event, d) => {
      const rect = event.currentTarget.getBoundingClientRect();
      showTooltip({ clientX: Math.min(rect.right, window.innerWidth - 80), clientY: rect.top + 10 }, d, summary.total);
    });

  rowGroups.append('text')
    .attr('class', 'bar-end-label')
    .attr('x', d => x(mode === 'counts' ? d.hospitalisations : d.share * 100) + 8)
    .attr('y', d => y(d.counterparty) + y.bandwidth() / 2 + 4)
    .style('fill', d => d.isNonCollision ? COLORS.cyclistDark : COLORS.text)
    .text(d => mode === 'counts'
      ? `${fmtInt(d.hospitalisations)} (${fmtPct(d.share, 1)})`
      : fmtPct(d.share, 1));

  applyStepVisuals(currentStep, false);
}

function applyStepVisuals(stepId, animate = true) {
  const dur = animate ? TRANSITION_MS : 0;
  const t = () => d3.transition().duration(dur).ease(d3.easeCubicOut);

  const rowOpacity = role => {
    if (stepId === '0') return role === 'nonCollision' ? 1 : 0.22;
    if (stepId === '1') return (role === 'nonCollision' || role === 'carCollision') ? 1 : 0.22;
    if (stepId === '2') return role === 'unspecified' ? 1 : 0.22;
    return 1;
  };

  chartRoot.selectAll('g.s2-bar-row').each(function () {
    const g = d3.select(this);
    const role = g.attr('data-role');
    g.transition(t()).style('opacity', rowOpacity(role));
  });

  legendRoot.selectAll('.legend-item').each(function () {
    const el = d3.select(this);
    const role = el.attr('data-role');
    if (role) el.transition(t()).style('opacity', rowOpacity(role));
  });
}

function applyStep(stepId) {
  currentStep = stepId;
  if (!summary) return;

  if (stepId === '0' || stepId === '1' || stepId === '2') {
    if (view !== 'chart' || mode !== 'counts') {
      view = 'chart';
      mode = 'counts';
      render();
    } else {
      applyStepVisuals(stepId, true);
    }
    return;
  }

  if (view === 'chart') {
    applyStepVisuals('explore', true);
  }
}

function drawTable() {
  tableRoot.selectAll('*').remove();

  const sorted = summary.rows.slice().sort((a, b) => {
    const dir = sortState.dir === 'asc' ? 1 : -1;
    if (sortState.key === 'counterparty') return a.counterparty.localeCompare(b.counterparty) * dir;
    return ((a[sortState.key] ?? -Infinity) - (b[sortState.key] ?? -Infinity)) * dir;
  });

  const columns = [
    { key: 'counterparty', label: 'Counterparty', numeric: false },
    { key: 'hospitalisations', label: 'Hospitalisations (2011–2021)', numeric: true },
    { key: 'share', label: 'Share (%)', numeric: true }
  ];

  const table = tableRoot.append('table').attr('class', 'owid-table');
  table.append('caption').text('Pedal-cyclist traffic hospitalisations by recorded counterparty (2011–2021 combined)');

  const theadTr = table.append('thead').append('tr');
  columns.forEach(col => {
    const isActive = sortState.key === col.key;
    const th = theadTr.append('th')
      .attr('scope', 'col')
      .attr('class', col.numeric ? 'num-col' : null)
      .attr('aria-sort', isActive ? (sortState.dir === 'asc' ? 'ascending' : 'descending') : 'none');

    const btn = th.append('button')
      .attr('type', 'button')
      .attr('class', 'sort-btn')
      .on('click', () => {
        if (sortState.key === col.key) {
          sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
        } else {
          sortState = { key: col.key, dir: col.numeric ? 'desc' : 'asc' };
        }
        drawTable();
      });

    btn.append('span').text(col.label);
    btn.append('span')
      .attr('class', 'sort-indicator')
      .attr('aria-hidden', 'true')
      .text(isActive ? (sortState.dir === 'asc' ? '↑' : '↓') : '↕');
  });

  const tbody = table.append('tbody');
  sorted.forEach(row => {
    const tr = tbody.append('tr').attr('class', row.isNonCollision ? 'row-highlight' : null);
    tr.append('td').text(row.counterparty);
    tr.append('td').attr('class', 'num-col').text(fmtInt(row.hospitalisations));
    tr.append('td').attr('class', 'num-col').text(fmtPct(row.share, 1));
  });

  const tfootTr = table.append('tfoot').append('tr');
  tfootTr.append('th').attr('scope', 'row').text('Total');
  tfootTr.append('td').attr('class', 'num-col').text(fmtInt(summary.total));
  tfootTr.append('td').attr('class', 'num-col').text('100.0%');
}

function render() {
  d3.select('#s2-mode-counts').attr('aria-pressed', String(view === 'chart' && mode === 'counts'));
  d3.select('#s2-mode-shares').attr('aria-pressed', String(view === 'chart' && mode === 'shares'));
  d3.select('#s2-view-table').attr('aria-pressed', String(view === 'table'));

  updateSubtitle();

  chartRoot.attr('hidden', view === 'chart' ? null : true);
  legendRoot.attr('hidden', view === 'chart' ? null : true);
  tableRoot.attr('hidden', view === 'table' ? null : true);

  if (view === 'chart') {
    drawChart();
  } else {
    hideTooltip();
    drawTable();
  }
}

async function init() {
  try {
    if (!window.d3) throw new Error('D3.js did not load. Check internet access or host D3 locally.');
    const rows = await loadCounterparty();
    summary = buildSection2Summary(rows);

    if (rows.length !== 10 || rows.some(d => d.hospitalisations == null || d.hospitalisations < 0)) {
      throw new Error('Expected ten complete counterparty rows; check pedal_cyclist_counterparty.csv.');
    }
    if (summary.total !== 75362) {
      throw new Error(`Expected total of 75,362; found ${fmtInt(summary.total)}.`);
    }

    statusEl.text('');
    render();

    d3.select('#s2-mode-counts').on('click', () => { mode = 'counts'; view = 'chart'; render(); });
    d3.select('#s2-mode-shares').on('click', () => { mode = 'shares'; view = 'chart'; render(); });
    d3.select('#s2-view-table').on('click', () => { view = 'table'; render(); });

    initScrolly('#act-2', stepId => applyStep(stepId));
  } catch (error) {
    console.error('Section 2 load/draw error:', error);
    statusEl.text(`Chart could not load: ${error.message}. Serve the project via a local web server and check ../data/exports/pedal_cyclist_counterparty.csv.`).style('color', '#B91C1C');
  }
}

init();
