// Section 5 — Who Actually Rides? (Austroads NCPS State Cycling Participation):
// Dedicated full-size horizontal bar chart of unjoined Austroads NCPS (2015–2019 avg)
// weekly, monthly, and annual cycling participation across Australia's 8 jurisdictions.

import {
  loadStateCyclingParticipation,
  loadStateTotalRates
} from './read-data.js';
import { initScrolly } from './scrolly.js';
import { COLORS, fmtDec } from './share-constants.js';

const TRANSITION_MS = 450;

const METRIC_META = {
  weeklyPct: {
    label: 'Weekly',
    subtitle: 'Share of residents who rode a bicycle in the past week (%) · Austroads NCPS 2015–2019 biennial survey avg',
    axisLabel: 'Residents cycling weekly (%)'
  },
  monthlyPct: {
    label: 'Monthly',
    subtitle: 'Share of residents who rode a bicycle in the past month (%) · Austroads NCPS 2015–2019 biennial survey avg',
    axisLabel: 'Residents cycling monthly (%)'
  },
  annualPct: {
    label: 'Annual',
    subtitle: 'Share of residents who rode a bicycle in the past year (%) · Austroads NCPS 2015–2019 biennial survey avg',
    axisLabel: 'Residents cycling at least once a year (%)'
  }
};

const chartRoot = d3.select('#chart-act5-participation');
const tableRoot = d3.select('#s5-table');
const legendRoot = d3.select('#s5-legend');
const statusEl = d3.select('#s5-status');
const subtitleEl = d3.select('#s5-subtitle');
const tooltip = d3.select('#tooltip');

let metric = 'weeklyPct';  // 'weeklyPct' | 'monthlyPct' | 'annualPct'
let view = 'chart';        // 'chart' | 'table'
let sortState = { key: 'weeklyPct', dir: 'desc' };
let ausRows = [];
let rateByState = new Map();
let currentStep = 'explore';
let hasRenderedChart = false;

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function showTooltip(event, d) {
  const rate = rateByState.get(d.state);
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`${d.stateName} (${d.state}) · Austroads NCPS`);
  tooltip.append('div').text(`Weekly: ${fmtDec(d.weeklyPct, 1)}%`);
  tooltip.append('div').text(`Monthly: ${fmtDec(d.monthlyPct, 1)}% · Annual: ${fmtDec(d.annualPct, 1)}%`);
  if (rate) {
    tooltip.append('div')
      .attr('class', 'tip-context')
      .text(`BITRE/ABS 2011–2021 avg: ${fmtDec(rate.avgAnnualRatePer100k, 1)} hosp. per 100k`);
  }
  tooltip.append('div')
    .attr('class', 'tip-muted')
    .text('Unjoined survey context · 2015, 2017 & 2019 waves avg');

  const left = Math.max(8, Math.min(window.innerWidth - 310, (event?.clientX ?? 140) + 14));
  const top = Math.max(8, Math.min(window.innerHeight - 135, (event?.clientY ?? 140) - 56));
  tooltip.style('left', `${left}px`).style('top', `${top}px`);
}

function updateSubtitle() {
  if (view === 'table') {
    subtitleEl.text('Austroads NCPS 2015–2019 average cycling participation by state (%) · Click any column to sort');
  } else {
    subtitleEl.text(METRIC_META[metric].subtitle);
  }
}

function barFill(stateCode, stepId = currentStep) {
  if (stepId === '0') {
    return (stateCode === 'NT' || stateCode === 'ACT') ? COLORS.cyclist : '#8FAEA6';
  }
  if (stepId === '1') {
    if (stateCode === 'Vic') return COLORS.cyclist;
    if (stateCode === 'NT' || stateCode === 'ACT') return COLORS.carOccupant;
    return '#8FAEA6';
  }
  if (stateCode === 'NT' || stateCode === 'ACT') return COLORS.cyclist;
  if (stateCode === 'Vic') return COLORS.carOccupant;
  return '#8FAEA6';
}

function rowOpacity(stateCode, stepId = currentStep) {
  if (stepId === '0') return (stateCode === 'NT' || stateCode === 'ACT') ? 1 : 0.22;
  if (stepId === '1') {
    if (stateCode === 'Vic') return 1;
    if (stateCode === 'NT' || stateCode === 'ACT') return 0.42;
    return 0.22;
  }
  return 1;
}

function drawChart(animate = false) {
  const rows = ausRows.slice().sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1));

  const W = 860;
  const H = 360;
  const m = { top: 12, right: 78, bottom: 44, left: 204 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const maxVal = d3.max(rows, d => d[metric]) ?? 25;
  const xMax = Math.ceil((maxVal + 3) / 5) * 5;
  const x = d3.scaleLinear().domain([0, xMax]).range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.state)).range([0, plotH]).padding(0.28);

  const dur = animate && hasRenderedChart ? TRANSITION_MS : 0;
  const t = () => d3.transition().duration(dur).ease(d3.easeCubicOut);

  let svg = chartRoot.select('svg.s5-bar-svg');
  if (svg.empty()) {
    chartRoot.selectAll('*').remove();
    svg = chartRoot.append('svg')
      .attr('class', 's5-bar-svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img');

    const g = svg.append('g').attr('class', 's5-plot').attr('transform', `translate(${m.left},${m.top})`);
    g.append('g').attr('class', 'grid');
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${plotH})`);
    g.append('text')
      .attr('class', 'axis-label s5-x-label')
      .attr('x', plotW / 2)
      .attr('y', plotH + 38)
      .attr('text-anchor', 'middle');
    g.append('g').attr('class', 's5-rows');
    hasRenderedChart = true;
  }

  svg.attr('aria-label', `Horizontal bar chart of ${METRIC_META[metric].label.toLowerCase()} cycling participation across Australia's eight states and territories, Austroads NCPS 2015–2019 average`);

  const g = svg.select('g.s5-plot');
  g.select('g.grid')
    .transition(t())
    .call(d3.axisBottom(x).ticks(5).tickSize(plotH).tickFormat(''))
    .call(a => a.select('.domain').remove());

  g.select('g.axis')
    .transition(t())
    .call(d3.axisBottom(x).ticks(5).tickFormat(d => `${d}%`));

  g.select('text.s5-x-label').text(METRIC_META[metric].axisLabel);

  const rowGroups = g.select('g.s5-rows')
    .selectAll('g.s5-bar-row')
    .data(rows, d => d.state)
    .join(enter => {
      const rg = enter.append('g')
        .attr('class', 's5-bar-row')
        .attr('data-state', d => d.state)
        .attr('tabindex', 0)
        .attr('role', 'img')
        .style('cursor', 'pointer')
        .attr('transform', d => `translate(0,${y(d.state)})`);

      rg.append('text')
        .attr('class', 'state-label')
        .attr('x', -14)
        .attr('y', y.bandwidth() / 2 + 4.5)
        .attr('text-anchor', 'end')
        .text(d => `${d.stateName} (${d.state})`);

      rg.append('rect')
        .attr('class', 's5-bar-rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('height', y.bandwidth())
        .attr('rx', 4)
        .attr('width', 0);

      rg.append('text')
        .attr('class', 'bar-end-label s5-bar-val num')
        .attr('y', y.bandwidth() / 2 + 4.5);

      return rg;
    });

  rowGroups.each(function (d) {
    const rg = d3.select(this);
    const val = d[metric] ?? 0;
    const targetW = Math.max(3, x(val));
    const fill = barFill(d.state);
    const op = rowOpacity(d.state);

    rg.attr('aria-label', `${d.stateName}: ${fmtDec(val, 1)}% ${METRIC_META[metric].label.toLowerCase()} cycling participation`);

    const rect = rg.select('rect.s5-bar-rect');
    const lbl = rg.select('text.s5-bar-val');

    if (dur > 0) {
      rg.transition(t())
        .attr('transform', `translate(0,${y(d.state)})`)
        .style('opacity', op);
      rect.transition(t())
        .attr('width', targetW)
        .attr('fill', fill);
      lbl.transition(t())
        .attr('x', targetW + 10)
        .style('fill', fill === COLORS.cyclist ? COLORS.cyclistDark : COLORS.text)
        .text(`${fmtDec(val, 1)}%`);
    } else {
      rg.interrupt()
        .attr('transform', `translate(0,${y(d.state)})`)
        .style('opacity', op);
      rect.interrupt()
        .attr('width', targetW)
        .attr('fill', fill);
      lbl.interrupt()
        .attr('x', targetW + 10)
        .style('fill', fill === COLORS.cyclist ? COLORS.cyclistDark : COLORS.text)
        .text(`${fmtDec(val, 1)}%`);
    }
  });

  rowGroups
    .on('mouseenter mousemove', (event, d) => showTooltip(event, d))
    .on('focus', (event, d) => {
      const r = event.currentTarget.getBoundingClientRect();
      showTooltip({ clientX: Math.min(r.right, window.innerWidth - 90), clientY: r.top + 10 }, d);
    })
    .on('mouseleave blur', hideTooltip);
}

function applyStepVisuals(stepId, animate = true) {
  const dur = animate ? TRANSITION_MS : 0;
  const t = () => d3.transition().duration(dur).ease(d3.easeCubicOut);

  chartRoot.selectAll('g.s5-bar-row').each(function (d) {
    const rg = d3.select(this);
    const fill = barFill(d.state, stepId);
    const op = rowOpacity(d.state, stepId);
    rg.transition(t()).style('opacity', op);
    rg.select('rect.s5-bar-rect').transition(t()).attr('fill', fill);
    rg.select('text.s5-bar-val').transition(t())
      .style('fill', fill === COLORS.cyclist ? COLORS.cyclistDark : COLORS.text);
  });
}

function applyStep(stepId) {
  currentStep = stepId;
  if (!ausRows.length) return;

  if (stepId === '0' || stepId === '1') {
    if (view !== 'chart' || metric !== 'weeklyPct') {
      view = 'chart';
      metric = 'weeklyPct';
      render(true);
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

  const sorted = ausRows.slice().sort((a, b) => {
    const dir = sortState.dir === 'asc' ? 1 : -1;
    if (sortState.key === 'stateName') return a.stateName.localeCompare(b.stateName) * dir;
    return ((a[sortState.key] ?? -Infinity) - (b[sortState.key] ?? -Infinity)) * dir;
  });

  const columns = [
    { key: 'stateName', label: 'State / Territory', numeric: false },
    { key: 'weeklyPct', label: 'Weekly (%)', numeric: true },
    { key: 'monthlyPct', label: 'Monthly (%)', numeric: true },
    { key: 'annualPct', label: 'Annual (%)', numeric: true }
  ];

  const table = tableRoot.append('table').attr('class', 'owid-table');
  table.append('caption').text('Austroads NCPS 2015–2019 average cycling participation by state and territory (unjoined exposure context)');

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
    const tr = tbody.append('tr').attr('class', (row.state === 'NT' || row.state === 'ACT' || row.state === 'Vic') ? 'row-highlight' : null);
    tr.append('td').text(`${row.stateName} (${row.state})`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.weeklyPct, 1)}%`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.monthlyPct, 1)}%`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.annualPct, 1)}%`);
  });
}

function render(animate = false) {
  d3.select('#s5-mode-weekly').attr('aria-pressed', String(view === 'chart' && metric === 'weeklyPct'));
  d3.select('#s5-mode-monthly').attr('aria-pressed', String(view === 'chart' && metric === 'monthlyPct'));
  d3.select('#s5-mode-annual').attr('aria-pressed', String(view === 'chart' && metric === 'annualPct'));
  d3.select('#s5-view-table').attr('aria-pressed', String(view === 'table'));

  updateSubtitle();

  chartRoot.attr('hidden', view === 'chart' ? null : true);
  legendRoot.attr('hidden', view === 'chart' ? null : true);
  tableRoot.attr('hidden', view === 'table' ? null : true);

  if (view === 'chart') {
    drawChart(animate);
  } else {
    hideTooltip();
    hasRenderedChart = false;
    drawTable();
  }
}

async function init() {
  try {
    if (!window.d3) throw new Error('D3.js did not load.');
    const [participation, totalRates] = await Promise.all([
      loadStateCyclingParticipation(),
      loadStateTotalRates()
    ]);

    ausRows = participation;
    rateByState = new Map(totalRates.map(r => [r.state, r]));

    if (ausRows.length !== 8) {
      throw new Error('Expected 8 jurisdictions in state_cycling_participation.csv.');
    }

    statusEl.text('');
    render(false);

    d3.select('#s5-mode-weekly').on('click', () => { metric = 'weeklyPct'; view = 'chart'; render(true); });
    d3.select('#s5-mode-monthly').on('click', () => { metric = 'monthlyPct'; view = 'chart'; render(true); });
    d3.select('#s5-mode-annual').on('click', () => { metric = 'annualPct'; view = 'chart'; render(true); });
    d3.select('#s5-view-table').on('click', () => { view = 'table'; render(false); });

    initScrolly('#act-6', stepId => applyStep(stepId));
  } catch (error) {
    console.error('Section 5 load/draw error:', error);
    statusEl.text(`Chart could not load: ${error.message}. Check ../data/exports/state_cycling_participation.csv.`).style('color', '#B91C1C');
  }
}

init();
