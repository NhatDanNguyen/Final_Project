// Section 3 — The Ageing Rider Boom:
// 2-panel BITRE card (2011 vs. 2021 age growth + verified patient-weighted avg net bed days).

import {
  loadAgeComparison,
  loadAvgBedDaysByAge,
  buildSection3Summary
} from './read-data.js';
import { initScrolly } from './scrolly.js';
import {
  AGE_GROUPS_DESC,
  COLORS,
  OLDER_AGE_GROUPS,
  SENIOR_AGE_GROUPS,
  fmtDec,
  fmtInt,
  fmtSignedPct
} from './share-constants.js';

const TRANSITION_MS = 450;

const chartWrap = d3.select('#chart-act3-age-beddays');
const ageChartRoot = d3.select('#s3-age-chart');
const bedChartRoot = d3.select('#s3-bed-chart');
const tableRoot = d3.select('#s3-table');
const legendRoot = d3.select('#s3-legend');
const statusEl = d3.select('#s3-status');
const subtitleEl = d3.select('#s3-subtitle');
const leftTitleEl = d3.select('#s3-left-title');
const leftUnitEl = d3.select('#s3-left-unit');
const tooltip = d3.select('#tooltip');

let mode = 'counts';          // 'counts' (2011 vs. 2021 dumbbell) | 'growth' (% Change)
let view = 'chart';           // 'chart' | 'table'
let sortState = { key: 'ageOrder', dir: 'desc' };
let summary = null;
let orderedRows = [];
let currentStep = 'explore';
let hoveredAge = null;

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function showTooltip(event, title, lines) {
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(title);
  lines.forEach(line => {
    const isMuted = typeof line === 'object' && line.muted;
    const text = typeof line === 'object' ? line.text : line;
    tooltip.append('div')
      .attr('class', isMuted ? 'tip-muted' : null)
      .text(text);
  });
  const x = Math.max(8, Math.min(window.innerWidth - 310, (event?.clientX ?? 140) + 14));
  const y = Math.max(8, Math.min(window.innerHeight - 135, (event?.clientY ?? 140) - 54));
  tooltip.style('left', `${x}px`).style('top', `${y}px`);
}

function highlightAgeGroup(ageGroup) {
  hoveredAge = ageGroup;
  if (!ageGroup) {
    d3.selectAll('.s3-row-bg').attr('fill', 'transparent');
    applyStepVisuals(currentStep, false);
    return;
  }
  d3.selectAll('.s3-linked-row').style('opacity', function () {
    return this.dataset.age === ageGroup ? 1 : 0.28;
  });
  d3.selectAll('.s3-row-bg').attr('fill', function () {
    return this.dataset.age === ageGroup ? '#EDF7F4' : 'transparent';
  });
}

function describeAge(d) {
  return [
    `Age ${d.ageGroup}`,
    `2011: ${fmtInt(d.hosp2011)} hospitalisations`,
    `2021: ${fmtInt(d.hosp2021)} hospitalisations`,
    `Change: +${fmtInt(d.change)} (${fmtSignedPct(d.pctChange, 1)})`,
    `Average net bed days (2011–2021): ${fmtDec(d.avgBedDays, 2)} days`
  ];
}

function drawLeftPanel() {
  ageChartRoot.selectAll('*').remove();

  const W = 520;
  const H = 268;
  const m = { top: 8, right: 64, bottom: 40, left: 62 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const svg = ageChartRoot.append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'img')
    .attr('aria-label', mode === 'counts'
      ? 'Dumbbell chart comparing 2011 and 2021 pedal-cyclist hospitalisation counts across seven age groups ordered 75 plus down to 0 to 7'
      : 'Horizontal bar chart showing percentage growth in pedal-cyclist hospitalisations from 2011 to 2021 across seven age groups');

  const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);
  const y = d3.scaleBand().domain(orderedRows.map(d => d.ageGroup)).range([0, plotH]).padding(0.32);

  const maxVal = mode === 'counts'
    ? d3.max(orderedRows, d => Math.max(d.hosp2011, d.hosp2021))
    : d3.max(orderedRows, d => d.pctChange * 100);
  const xMax = mode === 'counts' ? Math.ceil(maxVal / 500) * 500 : Math.ceil(maxVal / 50) * 50;
  const x = d3.scaleLinear().domain([0, xMax]).range([0, plotW]);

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
    .attr('y', plotH + 34)
    .attr('text-anchor', 'middle')
    .text(mode === 'counts' ? 'Recorded hospitalisations' : 'Growth from 2011 to 2021 (%)');

  const rowGroups = g.selectAll('g.s3-linked-row')
    .data(orderedRows)
    .join('g')
    .attr('class', 's3-linked-row s3-left-row')
    .attr('data-age', d => d.ageGroup)
    .style('cursor', 'pointer');

  rowGroups.append('rect')
    .attr('class', 's3-row-bg')
    .attr('data-age', d => d.ageGroup)
    .attr('x', -m.left + 4)
    .attr('y', d => y(d.ageGroup) - 4)
    .attr('width', plotW + m.left + m.right - 8)
    .attr('height', y.bandwidth() + 8)
    .attr('rx', 6)
    .attr('fill', 'transparent');

  rowGroups.append('text')
    .attr('class', 'row-label')
    .attr('x', -10)
    .attr('y', d => y(d.ageGroup) + y.bandwidth() / 2 + 4)
    .attr('text-anchor', 'end')
    .style('font-weight', d => d.isOlder40Plus ? '700' : '500')
    .text(d => d.ageGroup);

  if (mode === 'counts') {
    rowGroups.append('line')
      .attr('x1', d => x(d.hosp2011))
      .attr('x2', d => x(d.hosp2021))
      .attr('y1', d => y(d.ageGroup) + y.bandwidth() / 2)
      .attr('y2', d => y(d.ageGroup) + y.bandwidth() / 2)
      .attr('stroke', COLORS.dumbbellStem)
      .attr('stroke-width', 5)
      .attr('stroke-linecap', 'round');

    rowGroups.append('circle')
      .attr('cx', d => x(d.hosp2011))
      .attr('cy', d => y(d.ageGroup) + y.bandwidth() / 2)
      .attr('r', 5.8)
      .attr('fill', COLORS.baseline2011)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.6);

    rowGroups.append('circle')
      .attr('cx', d => x(d.hosp2021))
      .attr('cy', d => y(d.ageGroup) + y.bandwidth() / 2)
      .attr('r', 6.8)
      .attr('fill', COLORS.cyclist)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.6);

    rowGroups.append('text')
      .attr('class', 'endpoint-label')
      .attr('x', d => x(Math.max(d.hosp2011, d.hosp2021)) + 10)
      .attr('y', d => y(d.ageGroup) + y.bandwidth() / 2 + 4)
      .style('fill', d => d.isOlder40Plus ? COLORS.cyclistDark : COLORS.text)
      .text(d => fmtInt(d.hosp2021));
  } else {
    rowGroups.append('rect')
      .attr('x', 0)
      .attr('y', d => y(d.ageGroup))
      .attr('width', d => Math.max(2, x(d.pctChange * 100)))
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('fill', d => d.isOlder40Plus ? COLORS.cyclist : COLORS.motorcyclist);

    rowGroups.append('text')
      .attr('class', 'endpoint-label')
      .attr('x', d => x(d.pctChange * 100) + 8)
      .attr('y', d => y(d.ageGroup) + y.bandwidth() / 2 + 4)
      .style('fill', d => d.isOlder40Plus ? COLORS.cyclistDark : COLORS.text)
      .text(d => fmtSignedPct(d.pctChange, 1));
  }

  rowGroups
    .attr('tabindex', 0)
    .attr('role', 'img')
    .attr('aria-label', d => describeAge(d).join('. '))
    .on('mouseenter mousemove', (event, d) => {
      highlightAgeGroup(d.ageGroup);
      const tip = describeAge(d);
      showTooltip(event, tip[0], tip.slice(1));
    })
    .on('focus', (event, d) => {
      highlightAgeGroup(d.ageGroup);
      const rect = event.currentTarget.getBoundingClientRect();
      const tip = describeAge(d);
      showTooltip({ clientX: rect.right - 20, clientY: rect.top + 10 }, tip[0], tip.slice(1));
    })
    .on('mouseleave blur', () => {
      highlightAgeGroup(null);
      hideTooltip();
    });
}

function drawRightPanel() {
  bedChartRoot.selectAll('*').remove();

  const W = 520;
  const H = 268;
  const m = { top: 8, right: 64, bottom: 40, left: 62 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const svg = bedChartRoot.append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'img')
    .attr('aria-label', 'Horizontal bar chart showing patient-weighted average net hospital bed days by cyclist age group ordered 75 plus down to 0 to 7');

  const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);
  const y = d3.scaleBand().domain(orderedRows.map(d => d.ageGroup)).range([0, plotH]).padding(0.32);
  const x = d3.scaleLinear().domain([0, 8]).range([0, plotW]);

  g.append('g')
    .attr('class', 'grid')
    .call(d3.axisBottom(x).ticks(5).tickSize(plotH).tickFormat(''))
    .call(a => a.select('.domain').remove());

  g.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${plotH})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d => `${d}d`));

  g.append('text')
    .attr('class', 'axis-label')
    .attr('x', plotW / 2)
    .attr('y', plotH + 34)
    .attr('text-anchor', 'middle')
    .text('Average net bed days per admission');

  const rowGroups = g.selectAll('g.s3-linked-row')
    .data(orderedRows)
    .join('g')
    .attr('class', 's3-linked-row s3-right-row')
    .attr('data-age', d => d.ageGroup)
    .style('cursor', 'pointer');

  rowGroups.append('rect')
    .attr('class', 's3-row-bg')
    .attr('data-age', d => d.ageGroup)
    .attr('x', -m.left + 4)
    .attr('y', d => y(d.ageGroup) - 4)
    .attr('width', plotW + m.left + m.right - 8)
    .attr('height', y.bandwidth() + 8)
    .attr('rx', 6)
    .attr('fill', 'transparent');

  rowGroups.append('text')
    .attr('class', 'row-label')
    .attr('x', -10)
    .attr('y', d => y(d.ageGroup) + y.bandwidth() / 2 + 4)
    .attr('text-anchor', 'end')
    .style('font-weight', d => SENIOR_AGE_GROUPS.has(d.ageGroup) ? '700' : '500')
    .text(d => d.ageGroup);

  rowGroups.append('rect')
    .attr('x', 0)
    .attr('y', d => y(d.ageGroup))
    .attr('width', d => x(d.avgBedDays))
    .attr('height', y.bandwidth())
    .attr('rx', 4)
    .attr('fill', d => SENIOR_AGE_GROUPS.has(d.ageGroup) ? COLORS.bedDaysSenior : COLORS.bedDays);

  rowGroups.append('text')
    .attr('class', 'endpoint-label')
    .attr('x', d => x(d.avgBedDays) + 8)
    .attr('y', d => y(d.ageGroup) + y.bandwidth() / 2 + 4)
    .style('fill', d => SENIOR_AGE_GROUPS.has(d.ageGroup) ? COLORS.bedDaysSenior : COLORS.text)
    .text(d => `${fmtDec(d.avgBedDays, 2)} d`);

  rowGroups
    .attr('tabindex', 0)
    .attr('role', 'img')
    .attr('aria-label', d => `Age ${d.ageGroup}: ${fmtDec(d.avgBedDays, 2)} average net bed days across ${fmtInt(d.totalHospitalisations)} hospitalisations`)
    .on('mouseenter mousemove', (event, d) => {
      highlightAgeGroup(d.ageGroup);
      showTooltip(event, `Age ${d.ageGroup}`, [
        `Average net bed days: ${fmtDec(d.avgBedDays, 2)} days`,
        `Net bed days (2011–2021): ${fmtInt(d.netBedDays)}`,
        `Total hospitalisations (2011–2021): ${fmtInt(d.totalHospitalisations)}`,
        `2011 → 2021: ${fmtInt(d.hosp2011)} → ${fmtInt(d.hosp2021)} (${fmtSignedPct(d.pctChange, 1)})`
      ]);
    })
    .on('focus', (event, d) => {
      highlightAgeGroup(d.ageGroup);
      const rect = event.currentTarget.getBoundingClientRect();
      showTooltip({ clientX: rect.right - 20, clientY: rect.top + 10 }, `Age ${d.ageGroup}`, [
        `Average net bed days: ${fmtDec(d.avgBedDays, 2)} days`,
        `Net bed days (2011–2021): ${fmtInt(d.netBedDays)}`,
        `Total hospitalisations (2011–2021): ${fmtInt(d.totalHospitalisations)}`
      ]);
    })
    .on('mouseleave blur', () => {
      highlightAgeGroup(null);
      hideTooltip();
    });
}

function applyStepVisuals(stepId, animate = true) {
  if (hoveredAge) return;
  const dur = animate ? TRANSITION_MS : 0;
  const t = () => d3.transition().duration(dur).ease(d3.easeCubicOut);

  // Left BITRE panel rows
  ageChartRoot.selectAll('g.s3-left-row').each(function () {
    const g = d3.select(this);
    const age = g.attr('data-age');
    let op = 1;
    if (stepId === '0') op = OLDER_AGE_GROUPS.has(age) ? 1 : 0.22;
    else if (stepId === '1') op = SENIOR_AGE_GROUPS.has(age) ? 1 : 0.22;
    else if (stepId === '2') op = 0.32;
    g.transition(t()).style('opacity', op);
  });

  // Right BITRE panel rows
  bedChartRoot.selectAll('g.s3-right-row').each(function () {
    const g = d3.select(this);
    const age = g.attr('data-age');
    let op = 1;
    if (stepId === '0' || stepId === '1') op = 0.35;
    else if (stepId === '2') op = SENIOR_AGE_GROUPS.has(age) ? 1 : 0.22;
    g.transition(t()).style('opacity', op);
  });
}

function applyStep(stepId) {
  currentStep = stepId;
  if (!summary) return;

  if (stepId === '0' || stepId === '1' || stepId === '2') {
    const targetMode = stepId === '1' ? 'growth' : 'counts';
    const needsReset = view !== 'chart' || mode !== targetMode;
    if (needsReset) {
      view = 'chart';
      mode = targetMode;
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

  const indexed = orderedRows.map(d => ({
    ...d,
    ageOrder: AGE_GROUPS_DESC.length - AGE_GROUPS_DESC.indexOf(d.ageGroup)
  }));

  const sorted = indexed.slice().sort((a, b) => {
    const dir = sortState.dir === 'asc' ? 1 : -1;
    return ((a[sortState.key] ?? -Infinity) - (b[sortState.key] ?? -Infinity)) * dir;
  });

  const columns = [
    { key: 'ageOrder', label: 'Age group', numeric: false },
    { key: 'hosp2011', label: '2011', numeric: true },
    { key: 'hosp2021', label: '2021', numeric: true },
    { key: 'pctChange', label: '% Growth', numeric: true },
    { key: 'avgBedDays', label: 'Avg. net bed days', numeric: true }
  ];

  const table = tableRoot.append('table').attr('class', 'owid-table');
  table.append('caption').text('Pedal-cyclist hospitalisations (2011 vs. 2021) and patient-weighted average net bed days (2011–2021) by age group');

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
          sortState = { key: col.key, dir: 'desc' };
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
    const tr = tbody.append('tr').attr('class', SENIOR_AGE_GROUPS.has(row.ageGroup) ? 'row-highlight' : null);
    tr.append('td').text(row.ageGroup);
    tr.append('td').attr('class', 'num-col').text(fmtInt(row.hosp2011));
    tr.append('td').attr('class', 'num-col').text(fmtInt(row.hosp2021));
    tr.append('td').attr('class', 'num-col pct-pos').text(fmtSignedPct(row.pctChange, 1));
    tr.append('td').attr('class', 'num-col').text(`${fmtDec(row.avgBedDays, 2)} days`);
  });

  const tfootTr = table.append('tfoot').append('tr');
  const totalPct = summary.totals.hosp2011 > 0
    ? (summary.totals.hosp2021 - summary.totals.hosp2011) / summary.totals.hosp2011
    : null;
  const overallAvgBds = summary.totals.totalHospitalisations > 0
    ? summary.totals.totalNetBedDays / summary.totals.totalHospitalisations
    : null;
  tfootTr.append('th').attr('scope', 'row').text('All ages');
  tfootTr.append('td').attr('class', 'num-col').text(fmtInt(summary.totals.hosp2011));
  tfootTr.append('td').attr('class', 'num-col').text(fmtInt(summary.totals.hosp2021));
  tfootTr.append('td').attr('class', 'num-col pct-pos').text(fmtSignedPct(totalPct, 1));
  tfootTr.append('td').attr('class', 'num-col').text(`${fmtDec(overallAvgBds, 2)} days`);
}

function render() {
  d3.select('#s3-mode-counts').attr('aria-pressed', String(view === 'chart' && mode === 'counts'));
  d3.select('#s3-mode-growth').attr('aria-pressed', String(view === 'chart' && mode === 'growth'));
  d3.select('#s3-view-table').attr('aria-pressed', String(view === 'table'));

  if (mode === 'counts') {
    leftTitleEl.text('Hospitalisation counts (2011 vs 2021)');
    leftUnitEl.text('Recorded admissions');
    subtitleEl.text('Pedal-cyclist hospitalisation counts (2011 vs 2021) paired with patient-weighted average net bed days (2011–2021)');
  } else {
    leftTitleEl.text('Percentage growth (2011 → 2021)');
    leftUnitEl.text('Relative change in counts');
    subtitleEl.text('Percentage change in pedal-cyclist hospitalisations (2011 to 2021) paired with average net bed days (2011–2021)');
  }

  chartWrap.attr('hidden', view === 'chart' ? null : true);
  legendRoot.attr('hidden', view === 'chart' ? null : true);
  tableRoot.attr('hidden', view === 'table' ? null : true);

  if (view === 'chart') {
    drawLeftPanel();
    drawRightPanel();
    applyStepVisuals(currentStep, false);
  } else {
    hideTooltip();
    drawTable();
  }
}

async function init() {
  try {
    if (!window.d3) throw new Error('D3.js has not loaded. Check internet access or host D3 locally.');
    const [comparison, bedDays] = await Promise.all([
      loadAgeComparison(),
      loadAvgBedDaysByAge()
    ]);

    if (comparison.length !== 14 || bedDays.length !== 7) {
      throw new Error('Expected 14 age-comparison rows and 7 bed-day rows.');
    }
    summary = buildSection3Summary(comparison, bedDays);
    const byAgeMap = new Map(summary.byAgeGroup.map(d => [d.ageGroup, d]));
    orderedRows = AGE_GROUPS_DESC.map(age => byAgeMap.get(age));

    if (summary.totals.hosp2011 !== 5391 || summary.totals.hosp2021 !== 8163 || summary.totals.totalHospitalisations !== 75362) {
      throw new Error('Age totals do not reconcile with source totals (5,391 / 8,163 / 75,362).');
    }

    statusEl.text('');
    render();

    d3.select('#s3-mode-counts').on('click', () => { mode = 'counts'; view = 'chart'; render(); });
    d3.select('#s3-mode-growth').on('click', () => { mode = 'growth'; view = 'chart'; render(); });
    d3.select('#s3-view-table').on('click', () => { view = 'table'; render(); });

    initScrolly('#act-3', stepId => applyStep(stepId));
  } catch (error) {
    console.error('Section 3 load/draw error:', error);
    statusEl.text(`Chart could not load: ${error.message}. Serve the project via a local web server and check ../data/exports/ CSVs.`).style('color', '#B91C1C');
  }
}

init();
