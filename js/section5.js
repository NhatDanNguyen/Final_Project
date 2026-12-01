// Section 4 — Counts Lie, Context Matters:
// Geographic choropleth map of Australia (D3 geoMercator + local ABS GeoJSON + enlarged ACT inset),
// 5-step connected OWID-style colourbar legend, sorted/paired bars, timelapse, and table with sparklines.
// Paired below with an unjoined Austroads NCPS (2015–2019 avg) weekly cycling participation strip.

import {
  loadAustraliaGeoJson,
  loadStateTotals,
  loadStateTrends,
  loadStateRates,
  loadStateTotalRates,
  loadStateCyclingParticipation,
  buildSection4Summary
} from './read-data.js';
import { initScrolly } from './scrolly.js';
import {
  COLORS,
  YEAR_RANGE,
  fmtDec,
  fmtInt,
  fmtSignedNumber
} from './share-constants.js';

// 5-step sequential teal scales with OWID-style connected threshold ticks
const SCALES = {
  raw: {
    cumulative: {
      title: '2011–2021 counts',
      ticks: ['0', '2,000', '6,000', '12,000', '18,000', '25k+'],
      bins: [
        { id: 0, label: '0 – 2,000',      min: 0,     max: 2000,     fill: '#E6F4F1', text: '#122026', stroke: '#9ABBB3' },
        { id: 1, label: '2,000 – 6,000',  min: 2000,  max: 6000,     fill: '#B7DFD8', text: '#122026', stroke: '#74ABA1' },
        { id: 2, label: '6,000 – 12,000', min: 6000,  max: 12000,    fill: '#6CB9AE', text: '#122026', stroke: '#4A9389' },
        { id: 3, label: '12,000 – 18,000',min: 12000, max: 18000,    fill: '#2A8F84', text: '#FFFFFF', stroke: '#1E6E65' },
        { id: 4, label: '18,000+',        min: 18000, max: Infinity, fill: '#0C5E57', text: '#FFFFFF', stroke: '#08423D' }
      ]
    },
    annual: {
      title: 'Annual counts',
      ticks: ['0', '200', '600', '1,200', '1,800', '2,700+'],
      bins: [
        { id: 0, label: '0 – 200',       min: 0,    max: 200,      fill: '#E6F4F1', text: '#122026', stroke: '#9ABBB3' },
        { id: 1, label: '200 – 600',     min: 200,  max: 600,      fill: '#B7DFD8', text: '#122026', stroke: '#74ABA1' },
        { id: 2, label: '600 – 1,200',   min: 600,  max: 1200,     fill: '#6CB9AE', text: '#122026', stroke: '#4A9389' },
        { id: 3, label: '1,200 – 1,800', min: 1200, max: 1800,     fill: '#2A8F84', text: '#FFFFFF', stroke: '#1E6E65' },
        { id: 4, label: '1,800+',        min: 1800, max: Infinity, fill: '#0C5E57', text: '#FFFFFF', stroke: '#08423D' }
      ]
    }
  },
  rate: {
    cumulative: {
      title: '11-yr avg per 100k',
      ticks: ['0', '22', '26', '30', '40', '55+'],
      bins: [
        { id: 0, label: '< 22',    min: 0,  max: 22,       fill: '#E6F4F1', text: '#122026', stroke: '#9ABBB3' },
        { id: 1, label: '22 – 26', min: 22, max: 26,       fill: '#B7DFD8', text: '#122026', stroke: '#74ABA1' },
        { id: 2, label: '26 – 30', min: 26, max: 30,       fill: '#6CB9AE', text: '#122026', stroke: '#4A9389' },
        { id: 3, label: '30 – 40', min: 30, max: 40,       fill: '#2A8F84', text: '#FFFFFF', stroke: '#1E6E65' },
        { id: 4, label: '40+',     min: 40, max: Infinity, fill: '#0C5E57', text: '#FFFFFF', stroke: '#08423D' }
      ]
    },
    annual: {
      title: 'Annual rate per 100k',
      ticks: ['0', '22', '28', '35', '45', '75+'],
      bins: [
        { id: 0, label: '< 22',    min: 0,  max: 22,       fill: '#E6F4F1', text: '#122026', stroke: '#9ABBB3' },
        { id: 1, label: '22 – 28', min: 22, max: 28,       fill: '#B7DFD8', text: '#122026', stroke: '#74ABA1' },
        { id: 2, label: '28 – 35', min: 28, max: 35,       fill: '#6CB9AE', text: '#122026', stroke: '#4A9389' },
        { id: 3, label: '35 – 45', min: 35, max: 45,       fill: '#2A8F84', text: '#FFFFFF', stroke: '#1E6E65' },
        { id: 4, label: '45+',     min: 45, max: Infinity, fill: '#0C5E57', text: '#FFFFFF', stroke: '#08423D' }
      ]
    }
  }
};

// Tuned geographic label coordinates [lon, lat] so every mainland/Tasmania state label sits cleanly
const STATE_LABEL_COORDS = {
  WA:  [122.2, -25.6],
  NT:  [133.4, -19.5],
  SA:  [135.7, -30.1],
  Qld: [144.6, -22.6],
  NSW: [146.9, -32.2],
  Vic: [144.4, -36.9],
  Tas: [146.6, -42.1]
};

const TIMELAPSE_STEP_MS = 800;
const TRANSITION_MS = 450;

// DOM references
const chartWrap = d3.select('#s4-chart-wrap');
const chartRoot = d3.select('#chart-act4-state-map');
const sharedLegendHost = d3.select('#s4-shared-legend');
const tableWrap = d3.select('#s4-table-wrap');
const tableRoot = d3.select('#s4-table');
const tableWindowEl = d3.select('#s4-table-window');
const modeGroup = d3.select('#s4-mode-group');
const metricGroup = d3.select('#s4-metric-group');
const resetBtn = d3.select('#s4-reset-btn');
const playBtn = d3.select('#s4-play-btn');
const playIcon = playBtn.select('.s4-play-icon');
const playheadEl = d3.select('#s4-playhead');
const statusEl = d3.select('#s4-status');
const subtitleEl = d3.select('#s4-subtitle');
const downloadLink = d3.select('#s4-download-link');
const sliderLabelEl = d3.select('#s4-slider-label');
const rangeReadout = d3.select('#s4-range-readout');
const rangeFill = d3.select('#s4-range-fill');
const startInput = d3.select('#s4-year-start');
const endInput = d3.select('#s4-year-end');
const startLabelEl = d3.select('#s4-start-label');
const endLabelEl = d3.select('#s4-end-label');
const tooltip = d3.select('#tooltip');

// Application state
let summary = null;
let stateMapByCode = new Map();
let australiaGeo = null;
let actFeature = null;
let ausByState = new Map();

let metric = 'rate';          // 'rate' (Per 100k — default avg_annual_rate_per_100k) | 'raw' (Raw counts)
let view = 'chart';           // 'chart' | 'table'
let mode = 'map';             // 'map' | 'bars'
let startYear = YEAR_RANGE.start;
let endYear = YEAR_RANGE.end;
let isCumulative = true;      // Default: 1 single full-width map (2011–2021 avg rate / total); dragging slider compares 2 years side-by-side
let isPlaying = false;
let timelapseYear = null;
let timelapseTimer = null;
let playStart = YEAR_RANGE.start;
let playEnd = YEAR_RANGE.end;

let hoveredBin = null;
let lockedBin = null;
let lastScaleKey = 'rate|cumulative';
let hoveredState = null;
let selectedState = null;
let tableSort = 'highest';
let currentStep = 'explore';
let renderedLayoutKey = null;

// --- Data & scale helpers ---

function valueForYear(stateObj, year, activeMetric = metric) {
  if (activeMetric === 'rate') {
    return stateObj.rateByYear.get(year) ?? null;
  }
  return stateObj.byYear.get(year) ?? null;
}

function valueForCumulative(stateObj, activeMetric = metric) {
  return activeMetric === 'rate' ? stateObj.avgAnnualRatePer100k : stateObj.totalHospitalisations;
}

function formatMetricValue(value, activeMetric = metric) {
  if (value == null || !Number.isFinite(value)) return '—';
  return activeMetric === 'rate' ? fmtDec(value, 1) : fmtInt(value);
}

function formatMetricUnit(activeMetric = metric) {
  return activeMetric === 'rate' ? 'per 100k' : 'hospitalisations';
}

function formatSignedDiff(diff, activeMetric = metric) {
  if (diff == null || !Number.isFinite(diff)) return '—';
  if (Math.abs(diff) < 0.05) return '0';
  const sign = diff > 0 ? '+' : '−';
  return activeMetric === 'rate'
    ? `${sign}${fmtDec(Math.abs(diff), 1)}`
    : `${sign}${fmtInt(Math.abs(diff))}`;
}

function computePctGrowth(vStart, vEnd) {
  if (vStart == null || vEnd == null || vStart <= 0) return null;
  if (vStart === vEnd) return 0;
  return ((vEnd - vStart) / vStart) * 100;
}

function formatPctText(pct) {
  if (pct == null || !Number.isFinite(pct)) return '—';
  if (Math.abs(pct) < 0.05) return '0.0%';
  return fmtSignedNumber(pct, 1);
}

function getChartState() {
  if (isPlaying || timelapseYear !== null) return 'timelapse';
  if (isCumulative) return 'cumulative';
  if (startYear === endYear) return 'single';
  return 'dual';
}

function getScaleType() {
  return getChartState() === 'cumulative' ? 'cumulative' : 'annual';
}

function getScaleSpec(scaleType = getScaleType(), activeMetric = metric) {
  return SCALES[activeMetric][scaleType];
}

function getBin(value, scaleType, activeMetric = metric) {
  if (value == null || !Number.isFinite(value)) return null;
  const bins = SCALES[activeMetric][scaleType].bins;
  for (const bin of bins) {
    if (value >= bin.min && value < bin.max) return bin;
  }
  return bins[bins.length - 1];
}

function getActiveBin() {
  return hoveredBin !== null ? hoveredBin : lockedBin;
}

// --- Tooltip (BITRE/ABS metric + separated unjoined Austroads context line) ---

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function positionTooltip(event) {
  const clientX = event?.clientX ?? 120;
  const clientY = event?.clientY ?? 160;
  const tipNode = tooltip.node();
  const tipW = tipNode ? Math.max(tipNode.offsetWidth, 260) : 290;
  const tipH = tipNode ? Math.max(tipNode.offsetHeight, 110) : 132;
  const mx = Math.max(8, Math.min(window.innerWidth - tipW - 12, clientX + 14));
  const my = Math.max(8, Math.min(window.innerHeight - tipH - 12, clientY - 52));
  tooltip.style('left', `${mx}px`).style('top', `${my}px`);
}

function appendAustroadsContextLine(stateCode) {
  const aus = ausByState.get(stateCode);
  if (!aus) return;
  tooltip.append('div')
    .attr('class', 'tip-context')
    .text(`Austroads 2015–2019 avg: ${fmtDec(aus.weeklyPct, 1)}% ride weekly`);
}

function showStateTooltip(event, stateObj, context) {
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`${stateObj.stateName} (${stateObj.state})`);

  const unit = formatMetricUnit();

  if (context.kind === 'cumulative') {
    const cumVal = valueForCumulative(stateObj);
    const vStart = valueForYear(stateObj, YEAR_RANGE.start);
    const vEnd = valueForYear(stateObj, YEAR_RANGE.end);
    const pct = computePctGrowth(vStart, vEnd);
    tooltip.append('div').text(
      metric === 'rate'
        ? `11-yr avg annual rate: ${formatMetricValue(cumVal)} per 100k`
        : `2011–2021 total: ${formatMetricValue(cumVal)} hospitalisations`
    );
    tooltip.append('div').text(`2011 → 2021: ${formatMetricValue(vStart)} → ${formatMetricValue(vEnd)} (${formatPctText(pct)})`);
  } else if (context.kind === 'dual') {
    const vS = valueForYear(stateObj, startYear);
    const vE = valueForYear(stateObj, endYear);
    const diff = vS != null && vE != null ? vE - vS : null;
    const pct = computePctGrowth(vS, vE);
    tooltip.append('div').text(`${startYear}: ${formatMetricValue(vS)} ${unit}`);
    tooltip.append('div').text(`${endYear}: ${formatMetricValue(vE)} ${unit}`);
    tooltip.append('div').text(`Change: ${formatSignedDiff(diff)} (${formatPctText(pct)})`);
  } else {
    const yr = context.year;
    const v = valueForYear(stateObj, yr);
    const cumVal = valueForCumulative(stateObj);
    tooltip.append('div').text(`${yr}: ${formatMetricValue(v)} ${unit}`);
    tooltip.append('div').text(
      metric === 'rate'
        ? `11-yr avg rate: ${formatMetricValue(cumVal)} per 100k`
        : `2011–2021 total: ${formatMetricValue(cumVal)} hospitalisations`
    );
  }

  tooltip.append('div')
    .attr('class', 'tip-muted')
    .text(metric === 'rate'
      ? 'BITRE hospitalisations per 100,000 residents (ABS ERP)'
      : 'Recorded hospitalisation counts (hospital demand, not risk)');

  appendAustroadsContextLine(stateObj.state);
  positionTooltip(event);
}

function showSparklineTooltip(event, stateObj) {
  const vS = valueForYear(stateObj, startYear);
  const vE = valueForYear(stateObj, endYear);
  const pct = startYear === endYear ? 0 : computePctGrowth(vS, vE);
  const unit = formatMetricUnit();

  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`${stateObj.stateName} (${stateObj.state})`);
  if (startYear === endYear) {
    tooltip.append('div').text(`${startYear}: ${formatMetricValue(vS)} ${unit}`);
  } else {
    tooltip.append('div').text(`${startYear} → ${endYear}: ${formatMetricValue(vS)} → ${formatMetricValue(vE)} (${formatPctText(pct)})`);
  }
  appendAustroadsContextLine(stateObj.state);
  positionTooltip(event);
}

// --- Chrome updates ---

function updateSubtitle() {
  const state = getChartState();
  const metricLead = metric === 'rate'
    ? 'Pedal-cyclist hospitalisations per 100,000 residents (BITRE + ABS ERP)'
    : 'Recorded pedal-cyclist hospitalisation counts (BITRE State workbook)';

  if (view === 'table') {
    subtitleEl.text(
      startYear === endYear
        ? `${metricLead} · ${startYear}`
        : `${metricLead} · ${startYear} vs. ${endYear}`
    );
    return;
  }

  if (state === 'cumulative') {
    subtitleEl.text(
      metric === 'rate'
        ? `${metricLead} · 2011–2021 average annual rate`
        : `${metricLead} · 2011–2021 cumulative total`
    );
  } else if (state === 'dual') {
    subtitleEl.text(`${metricLead} · ${startYear} vs. ${endYear}`);
  } else if (state === 'single') {
    subtitleEl.text(`${metricLead} · ${startYear}`);
  } else {
    subtitleEl.text(`${metricLead} · ${timelapseYear}`);
  }

  if (!downloadLink.empty()) {
    if (metric === 'rate') {
      downloadLink
        .attr('href', '../data/exports/state_hospitalisations_rate_pedal_cyclist.csv')
        .attr('download', 'state_hospitalisations_rate_pedal_cyclist.csv');
    } else {
      downloadLink
        .attr('href', '../data/exports/state_hospitalisations_trend_pedal_cyclist.csv')
        .attr('download', 'state_hospitalisations_trend_pedal_cyclist.csv');
    }
  }
}

function updateResetButton() {
  const awayFromCumulative = !isCumulative || isPlaying || timelapseYear !== null;
  resetBtn
    .text(metric === 'rate' ? 'Reset to 2011–2021 Avg' : 'Reset to 2011–2021 Total')
    .attr('hidden', awayFromCumulative ? null : true);
}

function updateSliderChrome() {
  const min = YEAR_RANGE.start;
  const max = YEAR_RANGE.end;
  const span = max - min;
  const leftPct = ((startYear - min) / span) * 100;
  const rightPct = ((endYear - min) / span) * 100;

  startInput.property('value', startYear);
  endInput.property('value', endYear);
  startInput.style('z-index', startYear === endYear && startYear === max ? 4 : 2);
  endInput.style('z-index', 3);

  rangeFill.style('left', `${leftPct}%`).style('width', `${Math.max(0, rightPct - leftPct)}%`);
  startLabelEl.text(String(startYear));
  endLabelEl.text(String(endYear));

  playBtn
    .attr('aria-pressed', String(isPlaying))
    .attr('aria-label', isPlaying ? 'Pause timelapse' : `Play ${YEAR_RANGE.start} to ${YEAR_RANGE.end} timelapse`)
    .classed('is-playing', isPlaying);
  playIcon.text(isPlaying ? '⏸' : '▶');

  const showPlayhead = view === 'chart' && timelapseYear !== null;
  if (showPlayhead) {
    const pct = ((timelapseYear - min) / span) * 100;
    playheadEl.attr('hidden', null).classed('is-playing', isPlaying).style('left', `${pct}%`);
  } else {
    playheadEl.attr('hidden', true).classed('is-playing', false);
  }

  const state = getChartState();
  if (view === 'table') {
    sliderLabelEl.text('Table year range (drag handles to compare any two years)');
    rangeReadout.classed('is-live', false).text(startYear === endYear ? `Showing ${startYear}` : `${startYear} → ${endYear}`);
  } else if (state === 'timelapse') {
    sliderLabelEl.text(isPlaying ? 'Timelapse playing' : 'Timelapse paused');
    rangeReadout.classed('is-live', isPlaying).text(`${isPlaying ? 'Playing' : 'Paused'}: ${timelapseYear}`);
  } else if (state === 'cumulative') {
    sliderLabelEl.text('Timeline & timelapse (drag handles to compare two years)');
    rangeReadout.classed('is-live', false).text(metric === 'rate' ? '2011–2021 avg annual rate' : '2011–2021 cumulative total');
  } else if (state === 'single') {
    sliderLabelEl.text('Single-year snapshot');
    rangeReadout.classed('is-live', false).text(`Year: ${startYear}`);
  } else {
    sliderLabelEl.text('Comparing two years side by side');
    rangeReadout.classed('is-live', false).text(`${startYear} vs. ${endYear}`);
  }
}

// --- 5-Step Connected OWID-Style Colourbar Legend ---

function renderLegend(container, scaleType, compact = false) {
  const spec = getScaleSpec(scaleType);
  container.selectAll('*').remove();

  const wrap = container.append('div')
    .attr('class', `s4-owid-legend${compact ? ' is-compact' : ''}`);

  const meta = wrap.append('div').attr('class', 's4-owid-meta');
  meta.append('span')
    .attr('class', 's4-owid-title')
    .text(spec.title);

  meta.append('button')
    .attr('type', 'button')
    .attr('class', 's4-legend-clear')
    .attr('hidden', lockedBin === null ? true : null)
    .text('Show all')
    .on('click', () => {
      lockedBin = null;
      hoveredBin = null;
      syncLegendStates();
      applyVisualHighlight();
    });

  const barCol = wrap.append('div').attr('class', 's4-owid-bar-wrap');

  // Connected top tick labels & vertical divider stems (6 boundary ticks for 5 segments)
  const ticksRow = barCol.append('div')
    .attr('class', 's4-owid-ticks')
    .attr('aria-hidden', 'true');

  spec.ticks.forEach((tickLabel, idx) => {
    const posPct = (idx / spec.bins.length) * 100;
    const tick = ticksRow.append('span')
      .attr('class', `s4-owid-tick${idx === 0 ? ' is-first' : ''}${idx === spec.bins.length ? ' is-last' : ''}`)
      .style('left', `${posPct}%`);
    tick.append('span').attr('class', 's4-owid-tick-label num').text(tickLabel);
    tick.append('span').attr('class', 's4-owid-tick-mark');
  });

  // 5 seamless connected clickable colour segments
  const bar = barCol.append('div')
    .attr('class', 's4-owid-bar')
    .attr('role', 'group')
    .attr('aria-label', `${spec.title} colour scale (click any segment to filter)`);

  spec.bins.forEach(bin => {
    bar.append('button')
      .attr('type', 'button')
      .attr('class', 's4-owid-seg')
      .attr('data-bin', bin.id)
      .attr('aria-pressed', String(lockedBin === bin.id))
      .attr('aria-label', `Filter states with ${bin.label} ${spec.title}`)
      .style('background-color', bin.fill)
      .on('mouseenter focus', () => {
        hoveredBin = bin.id;
        syncLegendStates();
        applyVisualHighlight();
      })
      .on('mouseleave blur', () => {
        if (hoveredBin === bin.id) hoveredBin = null;
        syncLegendStates();
        applyVisualHighlight();
      })
      .on('click', () => {
        lockedBin = lockedBin === bin.id ? null : bin.id;
        hoveredBin = null;
        syncLegendStates();
        applyVisualHighlight();
      });
  });

  syncLegendStates();
}

function syncLegendStates() {
  const active = getActiveBin();
  d3.selectAll('.s4-owid-seg').each(function () {
    const btn = d3.select(this);
    const id = Number(btn.attr('data-bin'));
    const isLocked = lockedBin === id;
    const isHovered = hoveredBin === id;
    btn
      .attr('aria-pressed', String(isLocked))
      .classed('is-locked', isLocked)
      .classed('is-active', active === id || isHovered)
      .classed('is-dimmed', active !== null && active !== id);
  });

  d3.selectAll('.s4-legend-clear').attr('hidden', lockedBin === null ? true : null);
}

// --- Highlight Orchestration (Scrolly Beats + Bin Filter + Bidirectional Hover) ---

function stepStateOpacity(stateCode) {
  if (currentStep === '0') {
    if (stateCode === 'ACT' || stateCode === 'NT') return 1;
    if (stateCode === 'NSW') return 0.35;
    return 0.22;
  }
  if (currentStep === '1') {
    return (stateCode === 'NSW' || stateCode === 'Vic') ? 1 : 0.22;
  }
  if (currentStep === '2') {
    if (stateCode === 'Vic') return 1;
    if (stateCode === 'ACT' || stateCode === 'NT') return 0.42;
    return 0.22;
  }
  return 1;
}

function applyVisualHighlight() {
  const activeBin = getActiveBin();
  const isGuided = currentStep !== 'explore';

  // Geographic map states + ACT inset groups
  chartRoot.selectAll('g.s4-geo-state').each(function () {
    const g = d3.select(this);
    const code = g.attr('data-state');
    const binId = Number(g.attr('data-bin'));
    const matchesBin = activeBin === null || binId === activeBin;
    const isBinMatchHighlight = activeBin !== null && binId === activeBin;
    const isPeerHover = hoveredState !== null && code === hoveredState;
    const isSelectedSingle = !isGuided && getChartState() !== 'dual' && code === selectedState && activeBin === null;

    let opacity = 1;
    if (hoveredState !== null) {
      opacity = isPeerHover ? 1 : 0.24;
    } else if (isGuided) {
      opacity = stepStateOpacity(code, 'map');
    } else if (!matchesBin) {
      opacity = 0.2;
    }

    const isGuidedFocus = isGuided && opacity === 1;
    g.classed('is-dimmed', opacity < 0.9)
      .classed('is-peer-hover', isPeerHover)
      .style('opacity', opacity);

    const shape = g.select('path.s4-state-path');
    if (isPeerHover || isBinMatchHighlight || isGuidedFocus) {
      shape.attr('stroke', '#122026').attr('stroke-width', code === 'ACT' ? 1.8 : 2.1);
    } else if (isSelectedSingle) {
      shape.attr('stroke', COLORS.headerDark).attr('stroke-width', 1.8);
    } else {
      shape.attr('stroke', '#FFFFFF').attr('stroke-width', code === 'ACT' ? 1.1 : 1.15);
    }

    // Highlight ACT inset frame when ACT is focused
    const insetBox = g.select('rect.s4-act-inset-box');
    if (!insetBox.empty()) {
      insetBox
        .attr('stroke', (isPeerHover || isBinMatchHighlight || isGuidedFocus) ? '#122026' : '#B7CBC3')
        .attr('stroke-width', (isPeerHover || isBinMatchHighlight || isGuidedFocus) ? 2.2 : 1.2);
    }
  });

  // Single-series Bars
  chartRoot.selectAll('g.s4-bar-row').each(function (d) {
    const row = d3.select(this);
    const binId = Number(row.attr('data-bin'));
    const matchesBin = activeBin === null || binId === activeBin;
    const isPeerHover = hoveredState !== null && d.state === hoveredState;
    let opacity = 1;
    if (hoveredState !== null) opacity = isPeerHover ? 1 : 0.26;
    else if (isGuided) opacity = stepStateOpacity(d.state, 'map');
    else if (!matchesBin) opacity = 0.2;

    row.style('opacity', opacity);
    const rect = row.select('rect.state-bar');
    const baseStroke = rect.attr('data-base-stroke') || 'none';
    const highlight = isPeerHover || (activeBin !== null && matchesBin);
    rect
      .attr('stroke', highlight ? '#122026' : baseStroke)
      .attr('stroke-width', highlight ? 2.2 : (baseStroke === 'none' ? 0 : 1));
  });

  // Paired Bars
  chartRoot.selectAll('g.s4-paired-row').each(function (d) {
    const row = d3.select(this);
    const isPeerHover = hoveredState !== null && d.state === hoveredState;
    const startBin = Number(row.attr('data-start-bin'));
    const endBin = Number(row.attr('data-end-bin'));
    const matchStart = activeBin === null || startBin === activeBin;
    const matchEnd = activeBin === null || endBin === activeBin;

    if (hoveredState !== null) {
      row.style('opacity', isPeerHover ? 1 : 0.26);
    } else if (isGuided) {
      row.style('opacity', stepStateOpacity(d.state, 'map'));
    } else {
      row.style('opacity', 1);
      row.select('text.state-label').style('opacity', (matchStart || matchEnd) ? 1 : 0.28);
      row.select('rect.bar-start').style('opacity', matchStart ? 1 : 0.2);
      row.select('text.val-start').style('opacity', matchStart ? 1 : 0.2);
      row.select('rect.bar-end').style('opacity', matchEnd ? 1 : 0.2);
      row.select('text.val-end').style('opacity', matchEnd ? 1 : 0.2);
    }
  });
}

// --- Geographic Australia Map Renderer (D3 geoMercator + Enlarged ACT Inset) ---

function populateAustraliaMapSvg(svg, { scaleType, getValue, context, animate = false }) {
  const W = 552;
  const H = 376;
  const insetW = 112;
  const insetH = 116;
  const insetX = W - insetW - 8;
  const insetY = 200;

  svg
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'group');

  const projection = d3.geoMercator().fitExtent([[8, 8], [W - insetW - 18, H - 8]], australiaGeo);
  const pathGen = d3.geoPath(projection);

  const actInsetProj = actFeature
    ? d3.geoMercator().fitExtent([[insetX + 26, insetY + 26], [insetX + insetW - 26, insetY + 76]], actFeature)
    : null;
  const actInsetPathGen = actInsetProj ? d3.geoPath(actInsetProj) : null;

  let mainLayer = svg.select('g.s4-map-layer');
  if (mainLayer.empty()) {
    mainLayer = svg.append('g').attr('class', 's4-map-layer');

    // Draw mainland + Tasmania state polygons (draw ACT last so its tiny dot sits above NSW)
    const orderedFeats = australiaGeo.features
      .slice()
      .sort((a, b) => Number(a.properties.state === 'ACT') - Number(b.properties.state === 'ACT'));

    const stateGs = mainLayer.selectAll('g.s4-geo-state--main')
      .data(orderedFeats, d => d.properties.state)
      .join('g')
      .attr('class', 's4-geo-state s4-geo-state--main')
      .attr('data-state', d => d.properties.state)
      .attr('tabindex', d => d.properties.state === 'ACT' ? -1 : 0)
      .attr('role', 'button');

    stateGs.append('path')
      .attr('class', 's4-state-path')
      .attr('d', pathGen)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.15)
      .attr('stroke-linejoin', 'round');

    // Direct state abbreviation + value labels on mainland + Tasmania
    stateGs.each(function (feat) {
      const code = feat.properties.state;
      if (code === 'ACT') return;
      const g = d3.select(this);
      const coord = STATE_LABEL_COORDS[code];
      const [lx, ly] = coord ? projection(coord) : pathGen.centroid(feat);

      const lblG = g.append('g')
        .attr('class', 's4-map-label-group')
        .attr('transform', `translate(${lx},${ly})`)
        .style('pointer-events', 'none');

      lblG.append('text')
        .attr('class', 's4-map-code')
        .attr('y', -5)
        .attr('text-anchor', 'middle')
        .text(code.toUpperCase());

      lblG.append('text')
        .attr('class', 's4-map-val num')
        .attr('y', 13)
        .attr('text-anchor', 'middle');
    });

    // Enlarged ACT Inset Callout in Tasman Sea off NSW/Vic coast
    if (actFeature && actInsetPathGen) {
      const [actLon, actLat] = d3.geoCentroid(actFeature);
      const [actCx, actCy] = projection([actLon, actLat]);

      const insetG = mainLayer.append('g')
        .datum(actFeature)
        .attr('class', 's4-geo-state s4-geo-state--act-inset')
        .attr('data-state', 'ACT')
        .attr('tabindex', 0)
        .attr('role', 'button');

      // Leader line from ACT's real location inside NSW to the inset card
      insetG.append('line')
        .attr('class', 's4-act-leader')
        .attr('x1', actCx)
        .attr('y1', actCy)
        .attr('x2', insetX)
        .attr('y2', insetY + 46)
        .attr('stroke', '#4B5E66')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '3 2');

      insetG.append('circle')
        .attr('cx', actCx)
        .attr('cy', actCy)
        .attr('r', 3.2)
        .attr('fill', '#122026')
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 1.2);

      insetG.append('rect')
        .attr('class', 's4-act-inset-box')
        .attr('x', insetX)
        .attr('y', insetY)
        .attr('width', insetW)
        .attr('height', insetH)
        .attr('rx', 8)
        .attr('fill', '#FFFFFF')
        .attr('stroke', '#B7CBC3')
        .attr('stroke-width', 1.2);

      insetG.append('text')
        .attr('class', 's4-act-inset-title')
        .attr('x', insetX + insetW / 2)
        .attr('y', insetY + 15)
        .attr('text-anchor', 'middle')
        .text('ACT (inset)');

      insetG.append('path')
        .attr('class', 's4-state-path')
        .attr('d', actInsetPathGen(actFeature))
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 1.2)
        .attr('stroke-linejoin', 'round');

      insetG.append('text')
        .attr('class', 's4-act-inset-val num')
        .attr('x', insetX + insetW / 2)
        .attr('y', insetY + insetH - 12)
        .attr('text-anchor', 'middle');
    }
  }

  const dur = animate ? TRANSITION_MS : 0;

  mainLayer.selectAll('g.s4-geo-state').each(function () {
    const g = d3.select(this);
    const code = g.attr('data-state');
    const stObj = stateMapByCode.get(code);
    if (!stObj) return;

    const val = getValue(stObj);
    const bin = getBin(val, scaleType);
    const fill = bin ? bin.fill : '#EEF3F1';
    const textFill = bin ? bin.text : COLORS.text;

    const prevAttr = g.attr('data-value');
    const prevVal = prevAttr != null && prevAttr !== '' ? Number(prevAttr) : val;

    g.attr('data-bin', bin ? bin.id : -1)
      .attr('data-value', val ?? '')
      .attr('aria-label', `${stObj.stateName}: ${formatMetricValue(val)} ${formatMetricUnit()}`);

    const pathEl = g.select('path.s4-state-path');
    const codeEl = g.select('text.s4-map-code');
    const valEl = g.select('text.s4-map-val');
    const actValEl = g.select('text.s4-act-inset-val');

    // For compact Vic & Tas labels on light/dark polygons, preserve crisp readability
    const labelColor = textFill;
    const haloColor = textFill === '#FFFFFF' ? 'rgba(12, 79, 74, 0.55)' : 'rgba(255, 255, 255, 0.78)';

    if (dur > 0) {
      pathEl.transition().duration(dur).ease(d3.easeCubicOut).attr('fill', fill);
      codeEl.transition().duration(dur).attr('fill', labelColor).style('stroke', haloColor);
      valEl.transition().duration(dur)
        .attr('fill', labelColor)
        .style('stroke', haloColor)
        .tween('text', function () {
          if (val == null || prevVal == null || !Number.isFinite(prevVal)) {
            return () => { this.textContent = formatMetricValue(val); };
          }
          const interp = d3.interpolateNumber(prevVal, val);
          return t => {
            const v = interp(t);
            this.textContent = metric === 'rate' ? fmtDec(v, 1) : fmtInt(Math.round(v));
          };
        });
      actValEl.transition().duration(dur)
        .tween('text', function () {
          if (val == null || prevVal == null || !Number.isFinite(prevVal)) {
            return () => { this.textContent = `${formatMetricValue(val)}${metric === 'rate' ? ' /100k' : ''}`; };
          }
          const interp = d3.interpolateNumber(prevVal, val);
          return t => {
            const v = interp(t);
            this.textContent = metric === 'rate' ? `${fmtDec(v, 1)} /100k` : fmtInt(Math.round(v));
          };
        });
    } else {
      pathEl.interrupt().attr('fill', fill);
      codeEl.interrupt().attr('fill', labelColor).style('stroke', haloColor);
      valEl.interrupt().attr('fill', labelColor).style('stroke', haloColor).text(formatMetricValue(val));
      actValEl.interrupt().text(metric === 'rate' ? `${formatMetricValue(val)} /100k` : formatMetricValue(val));
    }

    // Bind hover, focus, and click handlers
    g.on('mouseenter mousemove', event => {
      if (hoveredState !== code) {
        hoveredState = code;
        applyVisualHighlight();
      }
      showStateTooltip(event, stObj, context);
    })
      .on('mouseleave', () => {
        hoveredState = null;
        hideTooltip();
        applyVisualHighlight();
      })
      .on('focus', event => {
        hoveredState = code;
        applyVisualHighlight();
        const rect = event.currentTarget.getBoundingClientRect();
        showStateTooltip({ clientX: rect.left + rect.width / 2, clientY: rect.top + 16 }, stObj, context);
      })
      .on('blur', () => {
        hoveredState = null;
        hideTooltip();
        applyVisualHighlight();
      })
      .on('click', event => {
        selectedState = selectedState === code ? null : code;
        applyVisualHighlight();
        showStateTooltip(event, stObj, context);
      });
  });
}

function drawSingleMap(animate = false) {
  const chartState = getChartState();
  const scaleType = getScaleType();
  const activeYear = chartState === 'timelapse' ? timelapseYear : startYear;
  const isTimelapse = chartState === 'timelapse';

  const context = chartState === 'cumulative'
    ? { kind: 'cumulative' }
    : { kind: 'single', year: activeYear };

  const getValue = chartState === 'cumulative'
    ? d => valueForCumulative(d)
    : d => valueForYear(d, activeYear);

  const canReuse = renderedLayoutKey === 'single-map' && !chartRoot.select('svg.s4-single-map').empty();

  if (!canReuse) {
    chartRoot.selectAll('*').remove();
    const well = chartRoot.append('div').attr('class', 's4-map-well s4-single-well');
    const head = well.append('div').attr('class', 's4-map-well-head');
    head.append('span').attr('class', 's4-map-caption').attr('id', 's4-single-caption');
    head.append('span').attr('class', 's4-year-badge num').attr('id', 's4-year-badge');

    well.append('svg').attr('class', 's4-geo-map s4-single-map');
    renderedLayoutKey = 'single-map';
  }

  const captionEl = chartRoot.select('#s4-single-caption');
  const badgeEl = chartRoot.select('#s4-year-badge');
  const unitTag = metric === 'rate' ? 'per 100k residents' : 'counts';

  if (chartState === 'cumulative') {
    captionEl.text(metric === 'rate' ? '11-year average annual rate' : 'Cumulative recorded counts');
    badgeEl.classed('is-timelapse', false).text(metric === 'rate' ? '2011–2021 Avg' : '2011–2021 Total');
  } else if (isTimelapse) {
    captionEl.text(`${isPlaying ? 'Timelapse' : 'Paused'} · annual ${unitTag}`);
    badgeEl.classed('is-timelapse', true).text(String(activeYear));
  } else {
    captionEl.text(`Selected year · annual ${unitTag}`);
    badgeEl.classed('is-timelapse', true).text(String(activeYear));
  }

  const svg = chartRoot.select('svg.s4-single-map');
  svg.attr('aria-label', `Geographic map of Australian pedal-cyclist ${formatMetricUnit()}`);
  populateAustraliaMapSvg(svg, { scaleType, getValue, context, animate: animate && canReuse });
  applyVisualHighlight();
}

function drawDualMaps(animate = false) {
  const canReuse = renderedLayoutKey === 'dual-map'
    && !chartRoot.select('svg.s4-dual-map--start').empty()
    && !chartRoot.select('svg.s4-dual-map--end').empty();

  if (!canReuse) {
    chartRoot.selectAll('*').remove();
    renderedLayoutKey = 'dual-map';

    const grid = chartRoot.append('div').attr('class', 's4-dual-map-grid');
    ['start', 'end'].forEach(role => {
      const well = grid.append('div').attr('class', 's4-map-well s4-dual-well');
      well.append('h4').attr('class', `s4-dual-year-heading s4-dual-year-heading--${role} num`);
      well.append('svg').attr('class', `s4-geo-map s4-dual-map s4-dual-map--${role}`);
    });
  }

  [
    { year: startYear, role: 'start' },
    { year: endYear, role: 'end' }
  ].forEach(panel => {
    chartRoot.select(`.s4-dual-year-heading--${panel.role}`).text(String(panel.year));
    const svg = chartRoot.select(`svg.s4-dual-map--${panel.role}`);
    svg.attr('aria-label', `Geographic map of Australian pedal-cyclist ${formatMetricUnit()} in ${panel.year}`);

    populateAustraliaMapSvg(svg, {
      scaleType: 'annual',
      getValue: d => valueForYear(d, panel.year),
      context: { kind: 'dual', mapYear: panel.year },
      animate: animate && canReuse
    });
  });

  applyVisualHighlight();
}

// --- Bar Chart Builders ---

function drawSingleBars(animate = false) {
  const chartState = getChartState();
  const scaleType = getScaleType();
  const activeYear = chartState === 'timelapse' ? timelapseYear : startYear;
  const isCumulativeMode = chartState === 'cumulative';

  const getValue = isCumulativeMode
    ? d => valueForCumulative(d)
    : d => valueForYear(d, activeYear);

  const context = isCumulativeMode
    ? { kind: 'cumulative' }
    : { kind: 'single', year: activeYear };

  const rows = summary.byState.slice().sort((a, b) => (getValue(b) ?? -1) - (getValue(a) ?? -1));

  const W = 820;
  const H = 290;
  const m = { top: 10, right: 86, bottom: 42, left: 196 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const domainMax = metric === 'rate'
    ? (isCumulativeMode ? 60 : 80)
    : (isCumulativeMode ? 25000 : 3000);
  const x = d3.scaleLinear().domain([0, domainMax]).range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.state)).range([0, plotH]).padding(0.26);

  const canReuse = renderedLayoutKey === 'single-bars' && !chartRoot.select('svg.s4-single-bars').empty();
  const dur = animate && canReuse ? TRANSITION_MS : 0;

  if (!canReuse) {
    chartRoot.selectAll('*').remove();
    const well = chartRoot.append('div').attr('class', 's4-map-well s4-bars-well');
    const head = well.append('div').attr('class', 's4-map-well-head');
    head.append('span').attr('class', 's4-map-caption').attr('id', 's4-bars-caption');
    head.append('span').attr('class', 's4-year-badge num').attr('id', 's4-bars-badge');

    const svg = well.append('svg')
      .attr('class', 's4-single-bars')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'group');

    const g = svg.append('g').attr('class', 's4-bars-plot').attr('transform', `translate(${m.left},${m.top})`);
    g.append('g').attr('class', 'grid');
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${plotH})`);
    g.append('text').attr('class', 'axis-label').attr('x', plotW / 2).attr('y', plotH + 36).attr('text-anchor', 'middle');
    g.append('g').attr('class', 's4-bars-rows');
    renderedLayoutKey = 'single-bars';
  }

  chartRoot.select('#s4-bars-caption').text(
    isCumulativeMode
      ? (metric === 'rate' ? 'Sorted 11-year average rate (per 100k)' : 'Sorted 2011–2021 cumulative counts')
      : `Sorted annual ${metric === 'rate' ? 'per-100k rates' : 'counts'}`
  );
  chartRoot.select('#s4-bars-badge')
    .classed('is-timelapse', !isCumulativeMode)
    .text(isCumulativeMode ? (metric === 'rate' ? '2011–2021 Avg' : '2011–2021 Total') : String(activeYear));

  const g = chartRoot.select('svg.s4-single-bars g.s4-bars-plot');
  g.select('g.grid').call(d3.axisBottom(x).ticks(5).tickSize(plotH).tickFormat('')).call(a => a.select('.domain').remove());
  g.select('g.axis').call(d3.axisBottom(x).ticks(5).tickFormat(metric === 'rate' ? d3.format('.0f') : d3.format(',.0f')));
  g.select('text.axis-label').text(
    metric === 'rate'
      ? `Hospitalisations per 100,000 residents (${isCumulativeMode ? '2011–2021 average' : activeYear})`
      : `Recorded pedal-cyclist hospitalisations (${isCumulativeMode ? '2011–2021 total' : activeYear})`
  );

  const rowGroups = g.select('g.s4-bars-rows')
    .selectAll('g.s4-bar-row')
    .data(rows, d => d.state)
    .join(enter => {
      const rg = enter.append('g')
        .attr('class', 's4-bar-row')
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('transform', d => `translate(0,${y(d.state)})`);

      rg.append('text').attr('class', 'state-label').attr('x', -14).attr('y', y.bandwidth() / 2 + 4.5).attr('text-anchor', 'end').text(d => d.stateName);
      rg.append('rect').attr('class', 'state-bar').attr('x', 0).attr('y', 0).attr('height', y.bandwidth()).attr('rx', 4).attr('width', 0);
      rg.append('text').attr('class', 'bar-value num').attr('y', y.bandwidth() / 2 + 4.5);
      return rg;
    });

  rowGroups.each(function (d) {
    const rg = d3.select(this);
    const val = getValue(d) ?? 0;
    const bin = getBin(val, scaleType);
    const fill = bin ? bin.fill : COLORS.cyclist;
    const baseStroke = bin && bin.id <= 1 ? bin.stroke : 'none';
    const targetW = Math.max(3, x(val));

    rg.attr('data-bin', bin ? bin.id : -1).attr('data-value', val);
    const rect = rg.select('rect.state-bar').attr('data-base-stroke', baseStroke);
    const label = rg.select('text.bar-value');

    if (dur > 0) {
      rg.transition().duration(dur).attr('transform', `translate(0,${y(d.state)})`);
      rect.transition().duration(dur).attr('width', targetW).attr('fill', fill);
      label.transition().duration(dur).attr('x', targetW + 10).text(formatMetricValue(val));
    } else {
      rg.interrupt().attr('transform', `translate(0,${y(d.state)})`);
      rect.interrupt().attr('width', targetW).attr('fill', fill);
      label.interrupt().attr('x', targetW + 10).text(formatMetricValue(val));
    }
  });

  rowGroups
    .on('mouseenter mousemove', (event, d) => {
      if (hoveredState !== d.state) {
        hoveredState = d.state;
        applyVisualHighlight();
      }
      showStateTooltip(event, d, context);
    })
    .on('mouseleave blur', () => {
      hoveredState = null;
      hideTooltip();
      applyVisualHighlight();
    });

  applyVisualHighlight();
}

function drawPairedBars() {
  chartRoot.selectAll('*').remove();
  renderedLayoutKey = 'dual-bars';

  const rows = summary.byState.slice().sort((a, b) => (valueForYear(b, endYear) ?? -1) - (valueForYear(a, endYear) ?? -1));

  const well = chartRoot.append('div').attr('class', 's4-map-well s4-bars-well');
  const head = well.append('div').attr('class', 's4-map-well-head');
  const keyWrap = head.append('div').attr('class', 's4-paired-key');
  keyWrap.append('span').attr('class', 's4-paired-key-item').html(`<span class="s4-key-box" style="background:#94A3B8;"></span>${startYear}`);
  keyWrap.append('span').attr('class', 's4-paired-key-item').html(`<span class="s4-key-box" style="background:#0F766E;"></span>${endYear}`);
  head.append('span').attr('class', 's4-map-caption').text(`Sorted by ${endYear} (${metric === 'rate' ? 'per 100k' : 'counts'})`);

  const W = 820;
  const H = 310;
  const m = { top: 8, right: 86, bottom: 42, left: 196 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const svg = well.append('svg')
    .attr('class', 's4-paired-bars')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'group');

  const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);
  const maxVal = d3.max(rows, d => Math.max(valueForYear(d, startYear) ?? 0, valueForYear(d, endYear) ?? 0)) ?? 1;
  const xDomainMax = metric === 'rate'
    ? Math.max(20, Math.ceil(maxVal / 10) * 10)
    : Math.max(500, Math.ceil(maxVal / 500) * 500);
  const x = d3.scaleLinear().domain([0, xDomainMax]).nice().range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.state)).range([0, plotH]).padding(0.2);
  const subH = Math.max(9, (y.bandwidth() - 3) / 2);

  g.append('g').attr('class', 'grid').call(d3.axisBottom(x).ticks(6).tickSize(plotH).tickFormat('')).call(a => a.select('.domain').remove());
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${plotH})`).call(d3.axisBottom(x).ticks(6).tickFormat(metric === 'rate' ? d3.format('.0f') : d3.format(',.0f')));
  g.append('text')
    .attr('class', 'axis-label')
    .attr('x', plotW / 2)
    .attr('y', plotH + 36)
    .attr('text-anchor', 'middle')
    .text(metric === 'rate'
      ? `Hospitalisations per 100,000 residents (${startYear} vs. ${endYear})`
      : `Recorded pedal-cyclist hospitalisations (${startYear} vs. ${endYear})`);

  const rowGroups = g.selectAll('g.s4-paired-row')
    .data(rows, d => d.state)
    .join('g')
    .attr('class', 's4-paired-row')
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('transform', d => `translate(0,${y(d.state)})`);

  rowGroups.each(function (d) {
    const rg = d3.select(this);
    const vS = valueForYear(d, startYear) ?? 0;
    const vE = valueForYear(d, endYear) ?? 0;
    const bS = getBin(vS, 'annual');
    const bE = getBin(vE, 'annual');

    rg.attr('data-start-bin', bS ? bS.id : -1).attr('data-end-bin', bE ? bE.id : -1);
    rg.append('text').attr('class', 'state-label').attr('x', -14).attr('y', y.bandwidth() / 2 + 4).attr('text-anchor', 'end').text(d.stateName);

    rg.append('rect').attr('class', 'bar-start').attr('x', 0).attr('y', 0).attr('height', subH).attr('width', Math.max(2, x(vS))).attr('rx', 3).attr('fill', '#94A3B8');
    rg.append('text').attr('class', 'bar-value bar-value--muted val-start num').attr('x', x(vS) + 8).attr('y', subH / 2 + 3.5).text(formatMetricValue(vS));

    rg.append('rect').attr('class', 'bar-end').attr('x', 0).attr('y', subH + 3).attr('height', subH).attr('width', Math.max(2, x(vE))).attr('rx', 3).attr('fill', '#0F766E');
    rg.append('text').attr('class', 'bar-value val-end num').attr('x', x(vE) + 8).attr('y', subH + 3 + subH / 2 + 3.5).text(formatMetricValue(vE));
  });

  rowGroups
    .on('mouseenter mousemove', (event, d) => {
      if (hoveredState !== d.state) {
        hoveredState = d.state;
        applyVisualHighlight();
      }
      showStateTooltip(event, d, { kind: 'dual' });
    })
    .on('mouseleave blur', () => {
      hoveredState = null;
      hideTooltip();
      applyVisualHighlight();
    });

  applyVisualHighlight();
}

// --- Table View with D3 Sparklines ---

function drawTable() {
  tableRoot.selectAll('*').remove();

  d3.selectAll('.s4-sort-pill').each(function () {
    const btn = d3.select(this);
    btn.attr('aria-pressed', String(btn.attr('data-sort') === tableSort));
  });
  tableWindowEl.text(
    startYear === endYear
      ? `Single-year ${metric === 'rate' ? 'rates (per 100k)' : 'counts'} (${startYear})`
      : `Comparing ${startYear} → ${endYear} (${metric === 'rate' ? 'per 100k residents' : 'recorded counts'})`
  );

  const rows = summary.byState.map(s => {
    const vStart = valueForYear(s, startYear);
    const vEnd = valueForYear(s, endYear);
    const pctGrowth = startYear === endYear ? 0 : computePctGrowth(vStart, vEnd);
    const sourceSeries = metric === 'rate'
      ? s.rateSeries.map(r => ({ year: r.year, val: r.hospPer100k }))
      : s.series.map(r => ({ year: r.year, val: r.hospitalisations }));
    return {
      stateObj: s,
      state: s.state,
      stateName: s.stateName,
      vStart,
      vEnd,
      pctGrowth,
      weeklyPct: ausByState.get(s.state)?.weeklyPct ?? null,
      slice: sourceSeries.filter(r => r.year >= startYear && r.year <= endYear)
    };
  });

  const sorted = rows.slice().sort((a, b) => {
    if (tableSort === 'alpha') return a.stateName.localeCompare(b.stateName);
    if (tableSort === 'lowest') return (a.vEnd ?? Infinity) - (b.vEnd ?? Infinity);
    return (b.vEnd ?? -Infinity) - (a.vEnd ?? -Infinity);
  });

  const table = tableRoot.append('table').attr('class', 'owid-table s4-owid-table');
  table.append('caption').text(
    `Pedal-cyclist ${metric === 'rate' ? 'hospitalisations per 100,000 residents' : 'recorded hospitalisation counts'} by state, ${startYear} vs. ${endYear}`
  );

  const theadTr = table.append('thead').append('tr');
  theadTr.append('th').attr('scope', 'col').text('State / Territory');
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text(String(startYear));
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text(String(endYear));
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text('% Change');
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text('Weekly cycling*');
  theadTr.append('th').attr('scope', 'col').attr('class', 's4-spark-col').text('Trend');

  const tbody = table.append('tbody');
  sorted.forEach(row => {
    const tr = tbody.append('tr');
    const tdName = tr.append('td').attr('class', 's4-state-cell');
    tdName.append('span').attr('class', 's4-state-full').text(row.stateName);
    tdName.append('span').attr('class', 's4-abbr-badge').text(row.state);

    tr.append('td').attr('class', 'num-col num').text(formatMetricValue(row.vStart));
    tr.append('td').attr('class', 'num-col num s4-end-val').text(formatMetricValue(row.vEnd));

    const pctClass = row.pctGrowth == null || Math.abs(row.pctGrowth) < 0.05
      ? 'pct-flat'
      : (row.pctGrowth > 0 ? 'pct-pos' : 'pct-neg');
    tr.append('td').attr('class', `num-col num ${pctClass}`).text(formatPctText(row.pctGrowth));
    tr.append('td').attr('class', 'num-col num').text(row.weeklyPct != null ? `${fmtDec(row.weeklyPct, 1)}%` : '—');

    const tdSpark = tr.append('td').attr('class', 's4-spark-col');
    const sparkW = 104;
    const sparkH = 26;
    const padX = 5;
    const padY = 4;

    const svg = tdSpark.append('svg')
      .attr('class', 's4-sparkline')
      .attr('width', sparkW)
      .attr('height', sparkH)
      .attr('viewBox', `0 0 ${sparkW} ${sparkH}`)
      .attr('tabindex', 0)
      .attr('role', 'img');

    const valid = row.slice.filter(r => r.val != null);
    if (valid.length > 1) {
      const sx = d3.scaleLinear().domain([startYear, endYear]).range([padX, sparkW - padX]);
      const ext = d3.extent(valid, r => r.val);
      const sy = d3.scaleLinear().domain(ext[0] === ext[1] ? [ext[0] - 1, ext[1] + 1] : ext).range([sparkH - padY, padY]);
      svg.append('path')
        .datum(valid)
        .attr('fill', 'none')
        .attr('stroke', '#0F766E')
        .attr('stroke-width', 1.8)
        .attr('stroke-linecap', 'round')
        .attr('d', d3.line().x(r => sx(r.year)).y(r => sy(r.val)));
      svg.append('circle').attr('cx', sx(valid[0].year)).attr('cy', sy(valid[0].val)).attr('r', 2.2).attr('fill', '#647982');
      svg.append('circle').attr('cx', sx(valid[valid.length - 1].year)).attr('cy', sy(valid[valid.length - 1].val)).attr('r', 2.8).attr('fill', '#0F766E');
    }

    svg
      .on('mouseenter mousemove', event => showSparklineTooltip(event, row.stateObj))
      .on('mouseleave blur', hideTooltip);
  });
}

// --- Timelapse Controller ---

function stopTimelapse(clearActiveYear = false) {
  if (timelapseTimer !== null) {
    clearInterval(timelapseTimer);
    timelapseTimer = null;
  }
  isPlaying = false;
  if (clearActiveYear) timelapseYear = null;
}

function startTimelapse() {
  if (!summary) return;
  if (isPlaying) {
    stopTimelapse(false);
    render(false);
    return;
  }
  if (view === 'table') view = 'chart';

  if (isCumulative || startYear === endYear) {
    playStart = YEAR_RANGE.start;
    playEnd = YEAR_RANGE.end;
  } else {
    playStart = startYear;
    playEnd = endYear;
  }

  if (timelapseYear === null || timelapseYear < playStart || timelapseYear >= playEnd) {
    timelapseYear = playStart;
  }

  isPlaying = true;
  render(false);

  timelapseTimer = window.setInterval(() => {
    if (timelapseYear >= playEnd) {
      stopTimelapse(false);
      render(false);
      return;
    }
    timelapseYear += 1;
    if (timelapseYear >= playEnd) {
      render(true);
      stopTimelapse(false);
      updateSliderChrome();
      updateSubtitle();
      updateResetButton();
      return;
    }
    render(true);
  }, TIMELAPSE_STEP_MS);
}

function resetToCumulative() {
  stopTimelapse(true);
  startYear = YEAR_RANGE.start;
  endYear = YEAR_RANGE.end;
  isCumulative = true;
  hoveredState = null;
  selectedState = null;
  renderedLayoutKey = null;
  render(false);
}

// --- Scrollytelling Step Controller ---

function applyStep(stepId) {
  const prevStep = currentStep;
  currentStep = stepId;
  if (!summary) return;

  if (stepId === '0' || stepId === '1' || stepId === '2') {
    stopTimelapse(true);
    const targetMetric = stepId === '1' ? 'raw' : 'rate';
    const metricChanged = metric !== targetMetric;
    const layoutNeedsSwitch = view !== 'chart' || mode !== 'map' || !isCumulative;

    metric = targetMetric;
    view = 'chart';
    mode = 'map';
    isCumulative = true;
    startYear = YEAR_RANGE.start;
    endYear = YEAR_RANGE.end;
    hoveredState = null;

    if (layoutNeedsSwitch || metricChanged) {
      render(metricChanged && !layoutNeedsSwitch);
    } else {
      applyVisualHighlight();
    }
    return;
  }

  hoveredState = null;
  if (prevStep !== 'explore' && metric !== 'rate') {
    metric = 'rate';
    isCumulative = true;
    render(true);
    return;
  }
  applyVisualHighlight();
}

// --- Master Render Orchestrator ---

function render(animate = false) {
  if (!summary || !australiaGeo) return;

  const chartState = getChartState();
  const scaleType = getScaleType();
  const scaleKey = `${metric}|${scaleType}`;

  if (scaleKey !== lastScaleKey) {
    lockedBin = null;
    hoveredBin = null;
    lastScaleKey = scaleKey;
  }

  d3.select('#s4-metric-rate').attr('aria-pressed', String(metric === 'rate'));
  d3.select('#s4-metric-raw').attr('aria-pressed', String(metric === 'raw'));
  d3.select('#s4-mode-map').attr('aria-pressed', String(view === 'chart' && mode === 'map'));
  d3.select('#s4-mode-bars').attr('aria-pressed', String(view === 'chart' && mode === 'bars'));
  d3.select('#s4-view-table').attr('aria-pressed', String(view === 'table'));
  modeGroup.attr('hidden', null);
  metricGroup.attr('hidden', null);

  updateResetButton();
  updateSubtitle();
  updateSliderChrome();

  chartWrap.attr('hidden', view === 'chart' ? null : true);
  tableWrap.attr('hidden', view === 'table' ? null : true);

  if (view === 'table') {
    hideTooltip();
    renderedLayoutKey = null;
    drawTable();
    return;
  }

  // Always render the connected OWID colourbar cleanly beneath the full-width map/bars
  sharedLegendHost.attr('hidden', null);
  renderLegend(sharedLegendHost, scaleType, false);

  if (mode === 'map') {
    if (chartState === 'dual') {
      drawDualMaps(animate);
    } else {
      drawSingleMap(animate);
    }
  } else {
    if (chartState === 'dual') {
      drawPairedBars();
    } else {
      drawSingleBars(animate);
    }
  }
}

// --- Bootstrap & Event Wiring ---

async function init() {
  try {
    if (!window.d3) throw new Error('D3.js could not load. Check internet connection or host D3 locally.');
    const [geo, totals, trends, rates, totalRates, stateParticipation] = await Promise.all([
      loadAustraliaGeoJson(),
      loadStateTotals(),
      loadStateTrends(),
      loadStateRates(),
      loadStateTotalRates(),
      loadStateCyclingParticipation()
    ]);

    australiaGeo = geo;
    actFeature = geo.features.find(f => f.properties?.state === 'ACT') ?? null;

    summary = buildSection4Summary(totals, trends, rates, totalRates);
    stateMapByCode = new Map(summary.byState.map(s => [s.state, s]));
    ausByState = new Map(stateParticipation.map(r => [r.state, r]));

    if (summary.byState.length !== 8 || summary.byState.some(s => s.series.length !== 11 || s.rateSeries.length !== 11)) {
      throw new Error('Expected 8 jurisdictions and 11 annual count & rate rows per jurisdiction.');
    }

    statusEl.text('');
    render(false);

    d3.select('#s4-metric-rate').on('click', () => {
      if (metric === 'rate') return;
      metric = 'rate';
      render(true);
    });

    d3.select('#s4-metric-raw').on('click', () => {
      if (metric === 'raw') return;
      metric = 'raw';
      render(true);
    });

    d3.select('#s4-mode-map').on('click', () => {
      if (mode === 'map' && view === 'chart') return;
      mode = 'map';
      view = 'chart';
      renderedLayoutKey = null;
      render(false);
    });

    d3.select('#s4-mode-bars').on('click', () => {
      if (mode === 'bars' && view === 'chart') return;
      mode = 'bars';
      view = 'chart';
      renderedLayoutKey = null;
      render(false);
    });

    d3.select('#s4-view-table').on('click', () => {
      if (view === 'table') return;
      stopTimelapse(false);
      view = 'table';
      render(false);
    });

    resetBtn.on('click', resetToCumulative);
    playBtn.on('click', startTimelapse);

    startInput.on('input', event => {
      stopTimelapse(true);
      const next = Number(event.target.value);
      startYear = Math.min(next, endYear);
      isCumulative = false;
      render(false);
    });

    endInput.on('input', event => {
      stopTimelapse(true);
      const next = Number(event.target.value);
      endYear = Math.max(next, startYear);
      isCumulative = false;
      render(false);
    });

    d3.selectAll('.s4-sort-pill').on('click', function () {
      const nextSort = d3.select(this).attr('data-sort');
      if (!nextSort || nextSort === tableSort) return;
      tableSort = nextSort;
      if (view === 'table') drawTable();
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && lockedBin !== null) {
        lockedBin = null;
        hoveredBin = null;
        syncLegendStates();
        applyVisualHighlight();
      }
    });

    initScrolly('#act-5', stepId => applyStep(stepId));
  } catch (error) {
    console.error('Section 4 load/draw error:', error);
    statusEl
      .text(`Chart could not load: ${error.message}. Serve the project via a local web server and check ../data/ files.`)
      .style('color', '#B91C1C');
  }
}

init();
