// Section 1 — The Outlier: Road-user hospitalisation trends (2011–2021).
// Preserves strict CSV validation from read-data.js, adds % Growth default mode,
// dual-handle year range slider, and sortable OWID-style table view.

import { loadRoadUserTrend } from './read-data.js';
import {
  BREAKS,
  COLORS,
  ROAD_USERS,
  ROAD_USER_COLORS,
  YEAR_RANGE,
  fmtInt,
  fmtSignedNumber
} from './share-constants.js';

const chartRoot = d3.select('#chart-act1-trend');
const tableRoot = d3.select('#s1-table');
const legendRoot = d3.select('#s1-legend');
const statusEl = d3.select('#s1-status');
const subtitleEl = d3.select('#s1-subtitle');
const rangeReadout = d3.select('#s1-range-readout');
const rangeFill = d3.select('#s1-range-fill');
const startInput = d3.select('#s1-year-start');
const endInput = d3.select('#s1-year-end');
const tooltip = d3.select('#tooltip');

let mode = 'pct';      // 'pct' (% Growth, default) | 'raw' (Raw counts)
let view = 'chart';    // 'chart' | 'table'
let startYear = YEAR_RANGE.start;
let endYear = YEAR_RANGE.end;
let sortState = { key: 'pctGrowth', dir: 'desc' };
let groupedData = [];

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function showTooltip(event, roadUser, row, baseCount) {
  const pct = baseCount > 0 ? ((row.hospitalisations - baseCount) / baseCount) * 100 : null;
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(roadUser);
  tooltip.append('div').text(`${row.year}: ${fmtInt(row.hospitalisations)} hospitalisations`);
  tooltip.append('div').text(`Change since ${startYear}: ${fmtSignedNumber(pct, 1)}`);
  tooltip.append('div').attr('class', 'tip-muted').text('Recorded traffic hospitalisation counts');

  const left = Math.max(8, Math.min(window.innerWidth - 295, (event?.clientX ?? 120) + 14));
  const top = Math.max(8, Math.min(window.innerHeight - 108, (event?.clientY ?? 120) - 56));
  tooltip.style('left', `${left}px`).style('top', `${top}px`);
}

function updateSliderChrome() {
  const min = YEAR_RANGE.start;
  const max = YEAR_RANGE.end;
  const span = max - min;
  const leftPct = ((startYear - min) / span) * 100;
  const rightPct = ((endYear - min) / span) * 100;

  startInput.property('value', startYear);
  endInput.property('value', endYear);
  rangeFill.style('left', `${leftPct}%`).style('width', `${rightPct - leftPct}%`);
  rangeReadout.text(`${startYear} – ${endYear}`);
}

function updateSubtitle() {
  if (view === 'table') {
    subtitleEl.text(`Recorded traffic hospitalisations comparing ${startYear} and ${endYear} · Click any column to sort`);
  } else if (mode === 'pct') {
    subtitleEl.text(`Percentage growth relative to ${startYear} (${startYear} = 0%) · Recorded traffic hospitalisation counts`);
  } else {
    subtitleEl.text(`Recorded traffic hospitalisation counts · ${startYear}–${endYear}`);
  }
}

function renderLegend() {
  legendRoot.selectAll('*').remove();
  for (const name of ROAD_USERS) {
    const item = legendRoot.append('span').attr('class', 'legend-item');
    item.append('span')
      .attr('class', 'legend-swatch')
      .style('background-color', ROAD_USER_COLORS[name])
      .style('height', name === 'Pedal cyclist' ? '4.5px' : '3px');
    item.append('span')
      .style('font-weight', name === 'Pedal cyclist' ? '700' : '500')
      .style('color', name === 'Pedal cyclist' ? COLORS.text : COLORS.muted)
      .text(name);
  }
}

function resolveLabelCollisions(items, minGap, minY, maxY) {
  const sorted = items.slice().sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].y - sorted[i - 1].y < minGap) {
      sorted[i].y = sorted[i - 1].y + minGap;
    }
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].y > maxY) sorted[i].y = maxY;
    if (i > 0 && sorted[i].y - sorted[i - 1].y < minGap) {
      sorted[i - 1].y = sorted[i].y - minGap;
    }
  }
  for (const item of sorted) {
    item.y = Math.max(minY, Math.min(maxY, item.y));
  }
  return sorted;
}

function drawChart() {
  chartRoot.selectAll('*').remove();
  hideTooltip();

  const W = 720;
  const H = 430;
  const margin = { top: 34, right: 158, bottom: 52, left: 66 };
  const plotW = W - margin.left - margin.right;
  const plotH = H - margin.top - margin.bottom;

  const filtered = groupedData.map(group => {
    const slice = group.filter(d => d.year >= startYear && d.year <= endYear);
    const base = slice[0]?.hospitalisations ?? null;
    return {
      roadUser: group[0].roadUser,
      base,
      rows: slice.map(d => ({
        ...d,
        pctGrowth: base > 0 ? ((d.hospitalisations - base) / base) * 100 : 0
      }))
    };
  });

  const svg = chartRoot.append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'img')
    .attr('aria-label', mode === 'pct'
      ? `Line chart showing percentage growth in recorded traffic hospitalisations from ${startYear} to ${endYear} across four road-user groups, highlighting pedal cyclists`
      : `Line chart showing recorded traffic hospitalisation counts from ${startYear} to ${endYear} across four road-user groups, highlighting pedal cyclists`);

  svg.append('title').text(`Road-user traffic hospitalisations (${startYear}–${endYear})`);

  const plot = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  const x = d3.scaleLinear().domain([startYear, endYear]).range([0, plotW]);

  let y;
  if (mode === 'pct') {
    const allPct = filtered.flatMap(g => g.rows.map(d => d.pctGrowth));
    const minP = Math.min(0, d3.min(allPct) ?? 0);
    const maxP = Math.max(0, d3.max(allPct) ?? 0);
    const yMin = Math.floor((minP - 5) / 10) * 10;
    const yMax = Math.ceil((maxP + 6) / 10) * 10;
    y = d3.scaleLinear().domain([yMin, yMax]).range([plotH, 0]).nice();
  } else {
    const allCounts = filtered.flatMap(g => g.rows.map(d => d.hospitalisations));
    const peak = d3.max(allCounts) ?? 1;
    y = d3.scaleLinear().domain([0, Math.ceil(peak / 5000) * 5000]).range([plotH, 0]).nice();
  }

  // Soft 2020 pandemic band if 2020 is inside selected range
  if (startYear <= 2020 && endYear >= 2020) {
    const halfStep = (endYear > startYear ? plotW / (endYear - startYear) : 28) * 0.42;
    const x2020 = x(2020);
    const bandX = Math.max(0, x2020 - halfStep);
    const bandW = Math.min(plotW, x2020 + halfStep) - bandX;
    plot.append('rect')
      .attr('x', bandX)
      .attr('y', 0)
      .attr('width', Math.max(6, bandW))
      .attr('height', plotH)
      .attr('fill', COLORS.pandemicBand)
      .attr('opacity', 0.65);

    plot.append('text')
      .attr('x', Math.min(plotW - 4, bandX + bandW / 2))
      .attr('y', -10)
      .attr('text-anchor', 'middle')
      .style('font-size', '10.5px')
      .style('font-weight', '600')
      .style('fill', '#B45309')
      .text('2020 lockdown');
  }

  // Horizontal grid
  plot.append('g')
    .attr('class', 'grid')
    .call(d3.axisLeft(y).ticks(6).tickSize(-plotW).tickFormat(''))
    .call(g => g.select('.domain').remove());

  // Crisp 0% reference line in % Growth mode
  if (mode === 'pct') {
    plot.append('line')
      .attr('x1', 0).attr('x2', plotW)
      .attr('y1', y(0)).attr('y2', y(0))
      .attr('stroke', '#94A3B8')
      .attr('stroke-width', 1.4);
  }

  // Axes
  const tickCount = Math.min(endYear - startYear + 1, 11);
  plot.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${plotH})`)
    .call(d3.axisBottom(x).ticks(tickCount).tickFormat(d3.format('d')));

  plot.append('g')
    .attr('class', 'axis')
    .call(d3.axisLeft(y).ticks(6).tickFormat(d => {
      if (mode === 'pct') return d > 0 ? `+${d}%` : `${d}%`;
      return d === 0 ? '0' : d3.format('~s')(d);
    }));

  plot.append('text')
    .attr('class', 'axis-label')
    .attr('x', -plotH / 2)
    .attr('y', -50)
    .attr('transform', 'rotate(-90)')
    .attr('text-anchor', 'middle')
    .text(mode === 'pct' ? `Change since ${startYear} (%)` : 'Recorded hospitalisations (count)');

  plot.append('text')
    .attr('class', 'axis-label')
    .attr('x', plotW / 2)
    .attr('y', plotH + 42)
    .attr('text-anchor', 'middle')
    .text('Year');

  // Series break markers (Vic 2012 & NSW 2017) whenever inside selected range
  for (const brk of BREAKS) {
    if (brk.year < startYear || brk.year > endYear) continue;
    const xx = x(brk.year);
    plot.append('line')
      .attr('x1', xx).attr('x2', xx)
      .attr('y1', 0).attr('y2', plotH)
      .attr('stroke', COLORS.breakAmber)
      .attr('stroke-width', 1.35)
      .attr('stroke-dasharray', '5 4')
      .attr('opacity', 0.82);

    plot.append('text')
      .attr('class', 'break-label')
      .attr('x', xx + 5)
      .attr('y', brk.year === 2012 ? 14 : 30)
      .text(brk.label);
  }

  const lineGen = d3.line()
    .defined(d => Number.isFinite(d.hospitalisations))
    .x(d => x(d.year))
    .y(d => y(mode === 'pct' ? d.pctGrowth : d.hospitalisations));

  // Draw comparison lines first; Pedal cyclist on top
  const ordered = filtered.slice().sort((a, b) => Number(a.roadUser === 'Pedal cyclist') - Number(b.roadUser === 'Pedal cyclist'));
  const endLabels = [];

  for (const series of ordered) {
    const isMain = series.roadUser === 'Pedal cyclist';
    const color = ROAD_USER_COLORS[series.roadUser];

    plot.append('path')
      .datum(series.rows)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', isMain ? 3.8 : 2.3)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .attr('opacity', isMain ? 1 : 0.82)
      .attr('d', lineGen);

    for (const row of series.rows) {
      const val = mode === 'pct' ? row.pctGrowth : row.hospitalisations;
      plot.append('circle')
        .attr('cx', x(row.year))
        .attr('cy', y(val))
        .attr('r', isMain ? 4.5 : 3)
        .attr('fill', color)
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', isMain ? 1.5 : 1)
        .attr('tabindex', 0)
        .attr('role', 'img')
        .attr('aria-label', `${series.roadUser}, ${row.year}: ${fmtInt(row.hospitalisations)} hospitalisations, ${fmtSignedNumber(row.pctGrowth, 1)} since ${startYear}`)
        .on('mouseenter mousemove', event => showTooltip(event, series.roadUser, row, series.base))
        .on('focus', event => {
          const rect = event.currentTarget.getBoundingClientRect();
          showTooltip({ clientX: rect.right, clientY: rect.top }, series.roadUser, row, series.base);
        })
        .on('mouseleave blur', hideTooltip);
    }

    const last = series.rows[series.rows.length - 1];
    if (last) {
      const lastVal = mode === 'pct' ? last.pctGrowth : last.hospitalisations;
      const suffix = mode === 'pct' ? ` ${fmtSignedNumber(last.pctGrowth, 1)}` : ` (${fmtInt(last.hospitalisations)})`;
      endLabels.push({
        name: series.roadUser,
        text: `${series.roadUser}${suffix}`,
        y: y(lastVal) + 4,
        color,
        isMain
      });
    }
  }

  const placedLabels = resolveLabelCollisions(endLabels, 16, 12, plotH - 4);
  for (const lbl of placedLabels) {
    plot.append('text')
      .attr('class', 'end-label')
      .attr('x', plotW + 10)
      .attr('y', lbl.y)
      .attr('fill', lbl.color)
      .style('font-weight', lbl.isMain ? '700' : '600')
      .text(lbl.text);
  }
}

function drawTable() {
  tableRoot.selectAll('*').remove();

  const rows = groupedData.map(group => {
    const byYear = new Map(group.map(d => [d.year, d.hospitalisations]));
    const vStart = byYear.get(startYear) ?? null;
    const vEnd = byYear.get(endYear) ?? null;
    const pctGrowth = vStart > 0 && vEnd != null ? ((vEnd - vStart) / vStart) * 100 : null;
    return {
      roadUser: group[0].roadUser,
      vStart,
      vEnd,
      pctGrowth,
      isPrimary: group[0].roadUser === 'Pedal cyclist'
    };
  });

  const sorted = rows.slice().sort((a, b) => {
    const dir = sortState.dir === 'asc' ? 1 : -1;
    if (sortState.key === 'roadUser') return a.roadUser.localeCompare(b.roadUser) * dir;
    return ((a[sortState.key] ?? -Infinity) - (b[sortState.key] ?? -Infinity)) * dir;
  });

  const columns = [
    { key: 'roadUser', label: 'Road user', numeric: false },
    { key: 'vStart', label: String(startYear), numeric: true },
    { key: 'vEnd', label: String(endYear), numeric: true },
    { key: 'pctGrowth', label: '% Growth', numeric: true }
  ];

  const table = tableRoot.append('table').attr('class', 'owid-table');
  table.append('caption').text(`Recorded traffic hospitalisations by road user (${startYear} vs. ${endYear})`);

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
    const tr = tbody.append('tr').attr('class', row.isPrimary ? 'row-highlight' : null);
    tr.append('td').text(row.roadUser);
    tr.append('td').attr('class', 'num-col').text(fmtInt(row.vStart));
    tr.append('td').attr('class', 'num-col').text(fmtInt(row.vEnd));
    tr.append('td')
      .attr('class', `num-col ${row.pctGrowth != null && row.pctGrowth >= 0 ? 'pct-pos' : 'pct-neg'}`)
      .text(fmtSignedNumber(row.pctGrowth, 1));
  });
}

function render() {
  d3.select('#s1-mode-pct').attr('aria-pressed', String(mode === 'pct'));
  d3.select('#s1-mode-raw').attr('aria-pressed', String(mode === 'raw'));
  d3.select('#s1-view-chart').attr('aria-pressed', String(view === 'chart'));
  d3.select('#s1-view-table').attr('aria-pressed', String(view === 'table'));

  updateSliderChrome();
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
    if (!window.d3) throw new Error('D3.js could not load. Check your internet connection or host D3 locally.');
    const rows = await loadRoadUserTrend();
    groupedData = ROAD_USERS.map(name => rows.filter(r => r.roadUser === name).sort((a, b) => a.year - b.year));

    for (const g of groupedData) {
      if (g.length !== 11 || g.some((d, i) => d.year !== YEAR_RANGE.start + i || d.hospitalisations == null)) {
        throw new Error(`Incomplete annual series for ${g[0]?.roadUser ?? 'a road-user group'}.`);
      }
    }

    renderLegend();
    statusEl.text('');
    render();

    d3.select('#s1-mode-pct').on('click', () => { mode = 'pct'; view = 'chart'; render(); });
    d3.select('#s1-mode-raw').on('click', () => { mode = 'raw'; view = 'chart'; render(); });
    d3.select('#s1-view-chart').on('click', () => { view = 'chart'; render(); });
    d3.select('#s1-view-table').on('click', () => { view = 'table'; render(); });

    startInput.on('input', event => {
      const next = Number(event.target.value);
      startYear = Math.min(next, endYear - 1);
      render();
    });

    endInput.on('input', event => {
      const next = Number(event.target.value);
      endYear = Math.max(next, startYear + 1);
      render();
    });
  } catch (error) {
    console.error('Section 1 load/draw error:', error);
    statusEl.text(`Chart could not load: ${error.message}. Serve the project via Live Server and verify ../data/exports/road_user_trend.csv.`).style('color', '#B91C1C');
  }
}

init();
