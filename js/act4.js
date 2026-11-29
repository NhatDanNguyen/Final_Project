// Section 4 — A Different Picture:
// State-by-state equal-area tile-grid maps & bars with:
//   - State A: Default 2011–2021 cumulative total (single map / sorted bars)
//   - State B: Custom year-range dual-map comparison (side-by-side maps / paired bars)
//   - State C: Animated year-by-year timelapse (800ms step, 450ms D3 transitions)
//   - Interactive OWID-style 4-bin colour-group legend (hover + click-to-lock + Escape)
//   - Sortable OWID-style table view with D3 SVG mini sparklines synced to the year range
//
// Strictly uses State & Territory workbook exports (recorded hospitalisation counts,
// hospital demand — never per-capita rates or crash risk).

import { loadStateTotals, loadStateTrends, buildSection4Summary } from './read-data.js';
import {
  COLORS,
  YEAR_RANGE,
  fmtInt,
  fmtSignedNumber
} from './share-constants.js';

// Fixed 4-bin sequential teal scales (WCAG AA contrast preserved on tile labels)
const SCALES = {
  cumulative: {
    title: '2011–2021 cumulative counts',
    bins: [
      { id: 0, label: '0 – 2,500',       min: 0,     max: 2500,     fill: '#D7ECE6', text: '#122026', barStroke: '#94BEB5' },
      { id: 1, label: '2,500 – 10,000',  min: 2500,  max: 10000,    fill: '#8ECAC0', text: '#122026', barStroke: '#5FA69A' },
      { id: 2, label: '10,000 – 18,000', min: 10000, max: 18000,    fill: '#37968B', text: '#FFFFFF', barStroke: '#28746B' },
      { id: 3, label: '18,000+',         min: 18000, max: Infinity, fill: '#0F766E', text: '#FFFFFF', barStroke: '#0A554F' }
    ]
  },
  annual: {
    title: 'Annual hospitalisation counts',
    bins: [
      { id: 0, label: '0 – 250',      min: 0,    max: 250,      fill: '#D7ECE6', text: '#122026', barStroke: '#94BEB5' },
      { id: 1, label: '250 – 750',    min: 250,  max: 750,      fill: '#8ECAC0', text: '#122026', barStroke: '#5FA69A' },
      { id: 2, label: '750 – 1,500',  min: 750,  max: 1500,     fill: '#37968B', text: '#FFFFFF', barStroke: '#28746B' },
      { id: 3, label: '1,500+',       min: 1500, max: Infinity, fill: '#0F766E', text: '#FFFFFF', barStroke: '#0A554F' }
    ]
  }
};

const TIMELAPSE_STEP_MS = 800;
const TRANSITION_MS = 450;

// DOM references
const chartWrap = d3.select('#s4-chart-wrap');
const bodyGrid = d3.select('#s4-body-grid');
const chartRoot = d3.select('#chart-act4-state-map');
const guideEl = d3.select('#s4-reading-guide');
const guideLegendHost = d3.select('#s4-guide-legend');
const sharedLegendHost = d3.select('#s4-shared-legend');
const focusReadout = d3.select('#s4-focus-readout');
const tableWrap = d3.select('#s4-table-wrap');
const tableRoot = d3.select('#s4-table');
const tableWindowEl = d3.select('#s4-table-window');
const modeGroup = d3.select('#s4-mode-group');
const resetBtn = d3.select('#s4-reset-btn');
const playBtn = d3.select('#s4-play-btn');
const playIcon = playBtn.select('.s4-play-icon');
const playheadEl = d3.select('#s4-playhead');
const statusEl = d3.select('#s4-status');
const subtitleEl = d3.select('#s4-subtitle');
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
let view = 'chart';           // 'chart' | 'table'
let mode = 'tiles';           // 'tiles' | 'bars'
let startYear = YEAR_RANGE.start;
let endYear = YEAR_RANGE.end;
let isCumulative = true;      // State A default: 2011–2021 cumulative total
let isPlaying = false;
let timelapseYear = null;     // Active single year in State C (playing or paused)
let timelapseTimer = null;
let playStart = YEAR_RANGE.start;
let playEnd = YEAR_RANGE.end;

let hoveredBin = null;        // 0..3 or null
let lockedBin = null;         // 0..3 or null
let lastScaleType = 'cumulative';
let hoveredState = null;      // State code for cross-map hover highlight
let selectedState = 'Vic';    // State code shown in Reading Guide focus readout
let tableSort = 'highest';    // 'highest' | 'lowest' | 'alpha'

// Track current rendered chart layout so timelapse can transition in place
let renderedLayoutKey = null;

// --- Data & scale helpers ---

function rowFor(stateObj, year) {
  return stateObj.series.find(r => r.year === year) ?? null;
}

function countFor(stateObj, year) {
  return rowFor(stateObj, year)?.hospitalisations ?? null;
}

function displayValue(value) {
  return value == null || !Number.isFinite(value) ? 'Not reported' : fmtInt(value);
}

function formatSignedDiff(diff) {
  if (diff == null || !Number.isFinite(diff)) return '—';
  if (diff === 0) return '0';
  return `${diff > 0 ? '+' : '−'}${fmtInt(Math.abs(diff))}`;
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

function getBin(value, scaleType) {
  if (value == null || !Number.isFinite(value)) return null;
  const bins = SCALES[scaleType].bins;
  for (const bin of bins) {
    if (value >= bin.min && value < bin.max) return bin;
  }
  return bins[bins.length - 1];
}

function getActiveBin() {
  return hoveredBin !== null ? hoveredBin : lockedBin;
}

// --- Tooltip ---

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function positionTooltip(event) {
  const clientX = event?.clientX ?? 120;
  const clientY = event?.clientY ?? 160;
  const tipNode = tooltip.node();
  const tipW = tipNode ? Math.max(tipNode.offsetWidth, 240) : 280;
  const tipH = tipNode ? Math.max(tipNode.offsetHeight, 96) : 120;
  const mx = Math.max(8, Math.min(window.innerWidth - tipW - 12, clientX + 14));
  const my = Math.max(8, Math.min(window.innerHeight - tipH - 12, clientY - 48));
  tooltip.style('left', `${mx}px`).style('top', `${my}px`);
}

function showStateTooltip(event, stateObj, context) {
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`${stateObj.stateName} (${stateObj.state})`);

  if (context.kind === 'cumulative') {
    const v2011 = countFor(stateObj, YEAR_RANGE.start);
    const v2021 = countFor(stateObj, YEAR_RANGE.end);
    const pct = computePctGrowth(v2011, v2021);
    tooltip.append('div').text(`2011–2021 total: ${displayValue(stateObj.totalHospitalisations)} hospitalisations`);
    tooltip.append('div').text(`2011 → 2021 annual: ${displayValue(v2011)} → ${displayValue(v2021)} (${formatPctText(pct)})`);
  } else if (context.kind === 'dual') {
    const vS = countFor(stateObj, startYear);
    const vE = countFor(stateObj, endYear);
    const diff = vS != null && vE != null ? vE - vS : null;
    const pct = computePctGrowth(vS, vE);
    tooltip.append('div').text(`${startYear}: ${displayValue(vS)} hospitalisations`);
    tooltip.append('div').text(`${endYear}: ${displayValue(vE)} hospitalisations`);
    tooltip.append('div').text(`Change: ${formatSignedDiff(diff)} (${formatPctText(pct)})`);
  } else {
    const yr = context.year;
    const v = countFor(stateObj, yr);
    tooltip.append('div').text(`${yr}: ${displayValue(v)} hospitalisations`);
    tooltip.append('div').text(`2011–2021 cumulative: ${displayValue(stateObj.totalHospitalisations)}`);
  }

  tooltip.append('div')
    .attr('class', 'tip-muted')
    .text('Recorded hospitalisation counts (hospital demand, not crash risk)');

  positionTooltip(event);
}

function showSparklineTooltip(event, stateObj) {
  const slice = stateObj.series.filter(r => r.year >= startYear && r.year <= endYear && r.hospitalisations != null);
  const vS = countFor(stateObj, startYear);
  const vE = countFor(stateObj, endYear);
  const pct = startYear === endYear ? 0 : computePctGrowth(vS, vE);
  const peak = slice.reduce((best, r) => (best == null || r.hospitalisations > best.hospitalisations ? r : best), null);

  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`${stateObj.stateName} (${stateObj.state})`);
  if (startYear === endYear) {
    tooltip.append('div').text(`${startYear}: ${displayValue(vS)} hospitalisations`);
  } else {
    tooltip.append('div').text(`${startYear} → ${endYear}: ${displayValue(vS)} → ${displayValue(vE)} (${formatPctText(pct)})`);
    if (peak) {
      tooltip.append('div').text(`Highest in window: ${fmtInt(peak.hospitalisations)} (${peak.year})`);
    }
  }
  tooltip.append('div')
    .attr('class', 'tip-muted')
    .text('Recorded hospitalisation counts (hospital demand, not crash risk)');

  positionTooltip(event);
}

// --- Chrome updates (header subtitle, reset pill, slider, playhead, focus readout) ---

function updateSubtitle() {
  const state = getChartState();
  if (view === 'table') {
    if (startYear === endYear) {
      subtitleEl.text(`Recorded pedal-cyclist hospitalisations · ${startYear} (counts, not risk)`);
    } else {
      subtitleEl.text(`Recorded pedal-cyclist hospitalisations · ${startYear} vs. ${endYear} (counts, not risk)`);
    }
    return;
  }

  if (state === 'cumulative') {
    subtitleEl.text('Recorded pedal-cyclist hospitalisations · 2011–2021 total (counts, not risk)');
  } else if (state === 'dual') {
    subtitleEl.text(`Recorded pedal-cyclist hospitalisations · ${startYear} vs. ${endYear} (counts, not risk)`);
  } else if (state === 'single') {
    subtitleEl.text(`Recorded pedal-cyclist hospitalisations · ${startYear} (counts, not risk)`);
  } else {
    subtitleEl.text(`Recorded pedal-cyclist hospitalisations · ${timelapseYear} (counts, not risk)`);
  }
}

function updateResetButton() {
  const awayFromDefault = !isCumulative || isPlaying || timelapseYear !== null || startYear !== YEAR_RANGE.start || endYear !== YEAR_RANGE.end;
  resetBtn.attr('hidden', awayFromDefault ? null : true);
}

function updateSliderChrome() {
  const min = YEAR_RANGE.start;
  const max = YEAR_RANGE.end;
  const span = max - min;
  const leftPct = ((startYear - min) / span) * 100;
  const rightPct = ((endYear - min) / span) * 100;

  startInput.property('value', startYear);
  endInput.property('value', endYear);

  // Prevent thumb deadlock if both handles overlap at the far right (2021)
  startInput.style('z-index', startYear === endYear && startYear === max ? 4 : 2);
  endInput.style('z-index', 3);

  rangeFill.style('left', `${leftPct}%`).style('width', `${Math.max(0, rightPct - leftPct)}%`);
  startLabelEl.text(String(startYear));
  endLabelEl.text(String(endYear));

  // Play / Pause button state
  playBtn
    .attr('aria-pressed', String(isPlaying))
    .attr('aria-label', isPlaying ? 'Pause timelapse' : `Play ${YEAR_RANGE.start} to ${YEAR_RANGE.end} timelapse`)
    .classed('is-playing', isPlaying);
  playIcon.text(isPlaying ? '⏸' : '▶');

  // Active playhead indicator along the track during timelapse (playing or paused)
  const showPlayhead = view === 'chart' && timelapseYear !== null;
  if (showPlayhead) {
    const pct = ((timelapseYear - min) / span) * 100;
    playheadEl
      .attr('hidden', null)
      .classed('is-playing', isPlaying)
      .style('left', `${pct}%`);
  } else {
    playheadEl.attr('hidden', true).classed('is-playing', false);
  }

  // Readout badge beside slider header
  const state = getChartState();
  if (view === 'table') {
    sliderLabelEl.text('Table year range (drag handles to compare any two years)');
    rangeReadout
      .classed('is-live', false)
      .text(startYear === endYear ? `Showing ${startYear}` : `Comparing ${startYear} → ${endYear}`);
  } else if (state === 'timelapse') {
    sliderLabelEl.text(isPlaying ? 'Timelapse playing (drag handles to compare two years)' : 'Timelapse paused (click ▶ to resume or Reset for total)');
    rangeReadout
      .classed('is-live', isPlaying)
      .text(`${isPlaying ? 'Playing' : 'Paused'}: ${timelapseYear}`);
  } else if (state === 'cumulative') {
    sliderLabelEl.text('Timeline & timelapse (drag handles to compare two years)');
    rangeReadout.classed('is-live', false).text('2011–2021 cumulative total');
  } else if (state === 'single') {
    sliderLabelEl.text('Single-year snapshot (spread handles to compare two years)');
    rangeReadout.classed('is-live', false).text(`Single year: ${startYear}`);
  } else {
    sliderLabelEl.text('Comparing two years side by side');
    rangeReadout.classed('is-live', false).text(`${startYear} vs. ${endYear}`);
  }
}

function updateFocusReadout() {
  const chosen = summary.byState.find(s => s.state === selectedState) ?? summary.byState[0];
  const state = getChartState();

  if (state === 'cumulative') {
    const v2011 = countFor(chosen, YEAR_RANGE.start);
    const v2021 = countFor(chosen, YEAR_RANGE.end);
    const pct = computePctGrowth(v2011, v2021);
    focusReadout.html(
      `<strong>${chosen.stateName} (${chosen.state})</strong><br>` +
      `2011–2021 total: <strong>${displayValue(chosen.totalHospitalisations)}</strong> counts · ` +
      `2011→2021: <strong>${formatPctText(pct)}</strong>`
    );
  } else {
    const yr = state === 'timelapse' ? timelapseYear : startYear;
    const v = countFor(chosen, yr);
    focusReadout.html(
      `<strong>${chosen.stateName} (${chosen.state})</strong><br>` +
      `${yr}: <strong>${displayValue(v)}</strong> hospitalisations · ` +
      `11-yr total: <strong>${displayValue(chosen.totalHospitalisations)}</strong>`
    );
  }
}

// --- Interactive 4-bin OWID-style Colour Legend ---

function renderLegend(container, scaleType, compact = false) {
  const spec = SCALES[scaleType];
  container.selectAll('*').remove();

  const wrap = container.append('div')
    .attr('class', `s4-legend${compact ? ' is-compact' : ''}`);

  const head = wrap.append('div').attr('class', 's4-legend-head');
  head.append('span')
    .attr('class', 's4-legend-title')
    .text(`${spec.title} (click to filter)`);

  const clearBtn = head.append('button')
    .attr('type', 'button')
    .attr('class', 's4-legend-clear')
    .attr('id', compact ? 's4-guide-legend-clear' : 's4-shared-legend-clear')
    .attr('hidden', lockedBin === null ? true : null)
    .text('Show all')
    .on('click', () => {
      lockedBin = null;
      hoveredBin = null;
      syncLegendStates();
      applyVisualHighlight();
    });

  const bar = wrap.append('div')
    .attr('class', 's4-legend-bins')
    .attr('role', 'group')
    .attr('aria-label', `${spec.title} colour groups`);

  spec.bins.forEach(bin => {
    const btn = bar.append('button')
      .attr('type', 'button')
      .attr('class', 's4-legend-bin')
      .attr('data-bin', bin.id)
      .attr('aria-pressed', String(lockedBin === bin.id))
      .attr('title', `Filter states with ${bin.label} recorded hospitalisations`)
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

    btn.append('span')
      .attr('class', 's4-bin-swatch')
      .style('background-color', bin.fill);

    btn.append('span')
      .attr('class', 's4-bin-label num')
      .text(bin.label);
  });

  const poles = wrap.append('div').attr('class', 's4-legend-poles').attr('aria-hidden', 'true');
  poles.append('span').text('← Lower counts');
  poles.append('span').text('Higher counts →');

  void clearBtn;
  syncLegendStates();
}

function syncLegendStates() {
  const active = getActiveBin();
  d3.selectAll('.s4-legend-bin').each(function () {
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

// Apply colour-group filter & cross-map hover highlights directly onto existing SVG elements
function applyVisualHighlight() {
  const activeBin = getActiveBin();

  // Tile grids (Single Map & Dual Map)
  chartRoot.selectAll('g.tile').each(function (d) {
    const g = d3.select(this);
    const binId = Number(g.attr('data-bin'));
    const matchesBin = activeBin === null || binId === activeBin;
    const isBinMatchHighlight = activeBin !== null && binId === activeBin;
    const isPeerHover = hoveredState !== null && d.state === hoveredState;
    const isSelectedSingle = getChartState() !== 'dual' && d.state === selectedState && activeBin === null;

    g.classed('is-dimmed', !matchesBin)
      .classed('is-bin-match', isBinMatchHighlight)
      .classed('is-peer-hover', isPeerHover)
      .style('opacity', matchesBin ? 1 : 0.2);

    const rect = g.select('rect.tile-bg');
    if (isPeerHover || isBinMatchHighlight) {
      rect.attr('stroke', '#122026').attr('stroke-width', 2.8);
    } else if (isSelectedSingle) {
      rect.attr('stroke', COLORS.headerDark).attr('stroke-width', 2.4);
    } else {
      const defaultStroke = g.attr('data-default-stroke') || '#B9D1C9';
      rect.attr('stroke', defaultStroke).attr('stroke-width', 1.2);
    }
  });

  // Single-series Bars (State A cumulative & State B single / State C timelapse)
  chartRoot.selectAll('g.s4-bar-row').each(function () {
    const row = d3.select(this);
    const binId = Number(row.attr('data-bin'));
    const matchesBin = activeBin === null || binId === activeBin;
    const isBinHighlight = activeBin !== null && binId === activeBin;

    row.style('opacity', matchesBin ? 1 : 0.2);
    const rect = row.select('rect.state-bar');
    const baseStroke = rect.attr('data-base-stroke') || 'none';
    rect
      .attr('stroke', isBinHighlight ? '#122026' : baseStroke)
      .attr('stroke-width', isBinHighlight ? 2.2 : (baseStroke === 'none' ? 0 : 1));
  });

  // Paired Bars (State B dual comparison)
  chartRoot.selectAll('g.s4-paired-row').each(function () {
    const row = d3.select(this);
    const startBin = Number(row.attr('data-start-bin'));
    const endBin = Number(row.attr('data-end-bin'));
    const matchStart = activeBin === null || startBin === activeBin;
    const matchEnd = activeBin === null || endBin === activeBin;
    const matchEither = matchStart || matchEnd;

    row.select('text.state-label').style('opacity', matchEither ? 1 : 0.28);

    row.select('rect.bar-start')
      .style('opacity', matchStart ? 1 : 0.2)
      .attr('stroke', activeBin !== null && matchStart ? '#122026' : 'none')
      .attr('stroke-width', activeBin !== null && matchStart ? 2 : 0);
    row.select('text.val-start').style('opacity', matchStart ? 1 : 0.2);

    row.select('rect.bar-end')
      .style('opacity', matchEnd ? 1 : 0.2)
      .attr('stroke', activeBin !== null && matchEnd ? '#122026' : 'none')
      .attr('stroke-width', activeBin !== null && matchEnd ? 2 : 0);
    row.select('text.val-end').style('opacity', matchEnd ? 1 : 0.2);
  });
}

// --- Tile Grid Builders ---

function populateTileGridSvg(svg, { scaleType, getValue, context, animate = false }) {
  const tileW = 148;
  const tileH = 104;
  const gap = 12;
  const pad = 12;
  const W = pad * 2 + tileW * 4 + gap * 3;
  const H = pad * 2 + tileH * 4 + gap * 3;

  svg
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'group');

  const groups = svg.selectAll('g.tile')
    .data(summary.byState, d => d.state)
    .join(
      enter => {
        const g = enter.append('g')
          .attr('class', 'tile')
          .attr('tabindex', 0)
          .attr('role', 'button')
          .attr('transform', d => `translate(${pad + d.gridCol * (tileW + gap)},${pad + d.gridRow * (tileH + gap)})`);

        g.append('rect')
          .attr('class', 'tile-bg')
          .attr('width', tileW)
          .attr('height', tileH)
          .attr('rx', 10);

        g.append('text')
          .attr('class', 'tile-code')
          .attr('x', 13)
          .attr('y', 25);

        g.append('text')
          .attr('class', 'tile-value num')
          .attr('x', 13)
          .attr('y', 62);

        g.append('text')
          .attr('class', 'tile-sub')
          .attr('x', 13)
          .attr('y', 86);

        return g;
      }
    );

  const dur = animate ? TRANSITION_MS : 0;

  groups.each(function (d) {
    const g = d3.select(this);
    const val = getValue(d);
    const bin = getBin(val, scaleType);
    const fill = bin ? bin.fill : '#EEF3F1';
    const textFill = bin ? bin.text : COLORS.text;
    const subFill = bin && bin.text === '#FFFFFF' ? 'rgba(255,255,255,0.9)' : '#354952';
    const defaultStroke = bin ? bin.barStroke : '#C7D9D2';

    const prevValAttr = g.attr('data-value');
    const prevVal = prevValAttr != null ? Number(prevValAttr) : val;

    g.attr('data-bin', bin ? bin.id : -1)
      .attr('data-value', val ?? '')
      .attr('data-default-stroke', defaultStroke)
      .attr('aria-label', () => {
        if (context.kind === 'cumulative') {
          return `${d.stateName}: ${displayValue(val)} cumulative hospitalisations (2011 to 2021).`;
        }
        if (context.kind === 'dual') {
          return `${d.stateName}: ${displayValue(val)} hospitalisations in ${context.mapYear}.`;
        }
        return `${d.stateName}: ${displayValue(val)} hospitalisations in ${context.year}.`;
      });

    const rect = g.select('rect.tile-bg');
    const codeText = g.select('text.tile-code').text(d.state.toUpperCase());
    const valText = g.select('text.tile-value');
    const subText = g.select('text.tile-sub').text(d.state === 'ACT' ? 'Aust. Capital Terr.' : d.stateName);

    if (dur > 0) {
      rect.transition().duration(dur).attr('fill', fill);
      codeText.transition().duration(dur).attr('fill', subFill);
      subText.transition().duration(dur).attr('fill', subFill);
      valText.transition().duration(dur)
        .attr('fill', textFill)
        .tween('text', function () {
          if (val == null || prevVal == null || !Number.isFinite(prevVal)) {
            return () => { this.textContent = displayValue(val); };
          }
          const interp = d3.interpolateNumber(prevVal, val);
          return t => { this.textContent = fmtInt(Math.round(interp(t))); };
        });
    } else {
      rect.interrupt().attr('fill', fill);
      codeText.interrupt().attr('fill', subFill);
      subText.interrupt().attr('fill', subFill);
      valText.interrupt().attr('fill', textFill).text(displayValue(val));
    }
  });

  // Interactions (hover tooltip, peer-map highlight, click/keyboard select)
  groups
    .on('mouseenter mousemove', (event, d) => {
      if (hoveredState !== d.state) {
        hoveredState = d.state;
        applyVisualHighlight();
      }
      showStateTooltip(event, d, context);
    })
    .on('mouseleave', () => {
      hoveredState = null;
      hideTooltip();
      applyVisualHighlight();
    })
    .on('focus', (event, d) => {
      hoveredState = d.state;
      applyVisualHighlight();
      const rect = event.currentTarget.getBoundingClientRect();
      showStateTooltip({ clientX: rect.left + rect.width / 2, clientY: rect.top + 16 }, d, context);
    })
    .on('blur', () => {
      hoveredState = null;
      hideTooltip();
      applyVisualHighlight();
    })
    .on('click', (event, d) => {
      selectedState = d.state;
      if (getChartState() !== 'dual') updateFocusReadout();
      applyVisualHighlight();
      showStateTooltip(event, d, context);
    })
    .on('keydown', (event, d) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectedState = d.state;
        if (getChartState() !== 'dual') updateFocusReadout();
        applyVisualHighlight();
      }
    });
}

// State A (cumulative), State B single-year edge case, State C (timelapse) — Single Map
function drawSingleTileMap(animate = false) {
  const chartState = getChartState();
  const scaleType = getScaleType();
  const activeYear = chartState === 'timelapse' ? timelapseYear : startYear;
  const isTimelapse = chartState === 'timelapse';
  const isSingleAnnual = chartState === 'single';

  const context = chartState === 'cumulative'
    ? { kind: 'cumulative' }
    : { kind: 'single', year: activeYear };

  const getValue = chartState === 'cumulative'
    ? d => d.totalHospitalisations
    : d => countFor(d, activeYear);

  const canReuse = renderedLayoutKey === 'single-tiles' && !chartRoot.select('svg.s4-single-map').empty();

  if (!canReuse) {
    chartRoot.selectAll('*').remove();
    const well = chartRoot.append('div').attr('class', 's4-map-well s4-single-well');
    const head = well.append('div').attr('class', 's4-map-well-head');
    head.append('span').attr('class', 's4-map-caption').attr('id', 's4-single-caption');
    head.append('span').attr('class', 's4-year-badge num').attr('id', 's4-year-badge');

    well.append('svg')
      .attr('class', 's4-single-map')
      .append('title');

    renderedLayoutKey = 'single-tiles';
  }

  const captionEl = chartRoot.select('#s4-single-caption');
  const badgeEl = chartRoot.select('#s4-year-badge');

  if (chartState === 'cumulative') {
    captionEl.text('Cumulative recorded counts');
    badgeEl.classed('is-timelapse', false).text('2011–2021 Total');
  } else if (isTimelapse) {
    captionEl.text(isPlaying ? 'Timelapse · annual counts' : 'Paused · annual counts');
    badgeEl.classed('is-timelapse', true).text(String(activeYear));
  } else if (isSingleAnnual) {
    captionEl.text('Selected year · annual counts');
    badgeEl.classed('is-timelapse', true).text(String(activeYear));
  }

  const svg = chartRoot.select('svg.s4-single-map');
  const ariaLabel = chartState === 'cumulative'
    ? 'Equal-area tile grid of Australian pedal-cyclist hospitalisation totals, 2011 to 2021'
    : `Equal-area tile grid of Australian pedal-cyclist hospitalisation counts in ${activeYear}`;
  svg.attr('aria-label', ariaLabel);
  svg.select('title').text(ariaLabel);

  populateTileGridSvg(svg, { scaleType, getValue, context, animate: animate && canReuse });
  applyVisualHighlight();
}

// State B — Side-by-Side Dual Maps on One Canvas
function drawDualTileMaps() {
  chartRoot.selectAll('*').remove();
  renderedLayoutKey = 'dual-tiles';

  const grid = chartRoot.append('div').attr('class', 's4-dual-map-grid');

  [
    { year: startYear, role: 'start' },
    { year: endYear, role: 'end' }
  ].forEach(panel => {
    const well = grid.append('div').attr('class', 's4-map-well s4-dual-well');
    well.append('h4')
      .attr('class', 's4-dual-year-heading num')
      .text(String(panel.year));

    const svg = well.append('svg')
      .attr('class', `s4-dual-map s4-dual-map--${panel.role}`)
      .attr('aria-label', `Equal-area tile grid of Australian pedal-cyclist hospitalisation counts in ${panel.year}`);

    svg.append('title').text(`Pedal-cyclist hospitalisation counts by state in ${panel.year}`);

    populateTileGridSvg(svg, {
      scaleType: 'annual',
      getValue: d => countFor(d, panel.year),
      context: { kind: 'dual', mapYear: panel.year },
      animate: false
    });
  });

  applyVisualHighlight();
}

// --- Bar Chart Builders ---

// State A (cumulative), State B single-year edge case, State C (timelapse) — Single Sorted Horizontal Bars
function drawSingleBars(animate = false) {
  const chartState = getChartState();
  const scaleType = getScaleType();
  const activeYear = chartState === 'timelapse' ? timelapseYear : startYear;
  const isCumulativeMode = chartState === 'cumulative';

  const getValue = isCumulativeMode
    ? d => d.totalHospitalisations
    : d => countFor(d, activeYear);

  const context = isCumulativeMode
    ? { kind: 'cumulative' }
    : { kind: 'single', year: activeYear };

  const rows = summary.byState.slice().sort((a, b) => (getValue(b) ?? -1) - (getValue(a) ?? -1));

  const W = 800;
  const H = 360;
  const m = { top: 16, right: 86, bottom: 50, left: 196 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  // Fixed zero-based domain per scale so bar lengths remain comparable across timelapse frames
  const domainMax = isCumulativeMode ? 25000 : 3000;
  const x = d3.scaleLinear().domain([0, domainMax]).range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.state)).range([0, plotH]).padding(0.28);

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

    svg.append('title');
    const g = svg.append('g').attr('class', 's4-bars-plot').attr('transform', `translate(${m.left},${m.top})`);
    g.append('g').attr('class', 'grid');
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${plotH})`);
    g.append('text')
      .attr('class', 'axis-label')
      .attr('x', plotW / 2)
      .attr('y', plotH + 42)
      .attr('text-anchor', 'middle');
    g.append('g').attr('class', 's4-bars-rows');

    renderedLayoutKey = 'single-bars';
  }

  chartRoot.select('#s4-bars-caption').text(
    isCumulativeMode
      ? 'Sorted 2011–2021 cumulative counts'
      : (chartState === 'timelapse' ? (isPlaying ? 'Timelapse · sorted annual counts' : 'Paused · sorted annual counts') : 'Sorted annual counts')
  );
  chartRoot.select('#s4-bars-badge')
    .classed('is-timelapse', !isCumulativeMode)
    .text(isCumulativeMode ? '2011–2021 Total' : String(activeYear));

  const svg = chartRoot.select('svg.s4-single-bars');
  const ariaLabel = isCumulativeMode
    ? 'Sorted horizontal bar chart of cumulative pedal-cyclist hospitalisations by state, 2011 to 2021'
    : `Sorted horizontal bar chart of pedal-cyclist hospitalisations by state in ${activeYear}`;
  svg.attr('aria-label', ariaLabel);
  svg.select('title').text(ariaLabel);

  const g = svg.select('g.s4-bars-plot');
  g.select('g.grid')
    .call(d3.axisBottom(x).ticks(5).tickSize(plotH).tickFormat(''))
    .call(a => a.select('.domain').remove());

  g.select('g.axis')
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(',.0f')));

  g.select('text.axis-label')
    .text(isCumulativeMode
      ? 'Recorded pedal-cyclist hospitalisations (2011–2021 cumulative counts)'
      : `Recorded pedal-cyclist hospitalisations (${activeYear} counts)`);

  const rowGroups = g.select('g.s4-bars-rows')
    .selectAll('g.s4-bar-row')
    .data(rows, d => d.state)
    .join(
      enter => {
        const rg = enter.append('g')
          .attr('class', 's4-bar-row')
          .attr('tabindex', 0)
          .attr('role', 'button')
          .attr('transform', d => `translate(0,${y(d.state)})`);

        rg.append('text')
          .attr('class', 'state-label')
          .attr('x', -14)
          .attr('y', y.bandwidth() / 2 + 4.5)
          .attr('text-anchor', 'end')
          .text(d => d.stateName);

        rg.append('rect')
          .attr('class', 'state-bar')
          .attr('x', 0)
          .attr('y', 0)
          .attr('height', y.bandwidth())
          .attr('rx', 4)
          .attr('width', 0);

        rg.append('text')
          .attr('class', 'bar-value num')
          .attr('y', y.bandwidth() / 2 + 4.5);

        return rg;
      }
    );

  rowGroups.each(function (d) {
    const rg = d3.select(this);
    const val = getValue(d) ?? 0;
    const bin = getBin(val, scaleType);
    const fill = bin ? bin.fill : COLORS.cyclist;
    const baseStroke = bin && bin.id <= 1 ? bin.barStroke : 'none';
    const prevValAttr = rg.attr('data-value');
    const prevVal = prevValAttr != null ? Number(prevValAttr) : val;
    const targetW = Math.max(3, x(val));

    rg.attr('data-bin', bin ? bin.id : -1)
      .attr('data-value', val)
      .attr('aria-label', `${d.stateName}: ${displayValue(val)} hospitalisations.`);

    const rect = rg.select('rect.state-bar')
      .attr('data-base-stroke', baseStroke);
    const label = rg.select('text.bar-value');

    if (dur > 0) {
      rg.transition().duration(dur).attr('transform', `translate(0,${y(d.state)})`);
      rect.transition().duration(dur)
        .attr('width', targetW)
        .attr('fill', fill);
      label.transition().duration(dur)
        .attr('x', targetW + 10)
        .tween('text', function () {
          const interp = d3.interpolateNumber(prevVal, val);
          return t => { this.textContent = fmtInt(Math.round(interp(t))); };
        });
    } else {
      rg.interrupt().attr('transform', `translate(0,${y(d.state)})`);
      rect.interrupt().attr('width', targetW).attr('fill', fill);
      label.interrupt().attr('x', targetW + 10).text(displayValue(val));
    }
  });

  rowGroups
    .on('mouseenter mousemove', (event, d) => showStateTooltip(event, d, context))
    .on('mouseleave blur', hideTooltip)
    .on('focus', (event, d) => {
      const r = event.currentTarget.getBoundingClientRect();
      showStateTooltip({ clientX: r.left + Math.min(r.width / 2, 200), clientY: r.top + 14 }, d, context);
    });

  applyVisualHighlight();
}

// State B — Zero-based Paired Horizontal Bars ([startYear] slate #94A3B8 vs [endYear] teal #0F766E)
function drawPairedBars() {
  chartRoot.selectAll('*').remove();
  renderedLayoutKey = 'dual-bars';

  const rows = summary.byState.slice().sort((a, b) => (countFor(b, endYear) ?? -1) - (countFor(a, endYear) ?? -1));

  const well = chartRoot.append('div').attr('class', 's4-map-well s4-bars-well');
  const head = well.append('div').attr('class', 's4-map-well-head');
  const keyWrap = head.append('div').attr('class', 's4-paired-key');
  keyWrap.append('span').attr('class', 's4-paired-key-item')
    .html(`<span class="s4-key-box" style="background:#94A3B8;"></span>${startYear}`);
  keyWrap.append('span').attr('class', 's4-paired-key-item')
    .html(`<span class="s4-key-box" style="background:#0F766E;"></span>${endYear}`);
  head.append('span').attr('class', 's4-map-caption').text(`Sorted by ${endYear} counts (descending)`);

  const W = 800;
  const H = 416;
  const m = { top: 14, right: 86, bottom: 50, left: 196 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;

  const svg = well.append('svg')
    .attr('class', 's4-paired-bars')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'group')
    .attr('aria-label', `Paired horizontal bar chart comparing pedal-cyclist hospitalisations in ${startYear} and ${endYear} by state`);

  svg.append('title').text(`State pedal-cyclist hospitalisations: ${startYear} vs. ${endYear}`);

  const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);
  const maxVal = d3.max(rows, d => Math.max(countFor(d, startYear) ?? 0, countFor(d, endYear) ?? 0)) ?? 1;
  const x = d3.scaleLinear().domain([0, Math.max(500, Math.ceil(maxVal / 500) * 500)]).nice().range([0, plotW]);
  const y = d3.scaleBand().domain(rows.map(d => d.state)).range([0, plotH]).padding(0.22);
  const subH = Math.max(10, (y.bandwidth() - 4) / 2);

  g.append('g')
    .attr('class', 'grid')
    .call(d3.axisBottom(x).ticks(6).tickSize(plotH).tickFormat(''))
    .call(a => a.select('.domain').remove());

  g.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${plotH})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format(',.0f')));

  g.append('text')
    .attr('class', 'axis-label')
    .attr('x', plotW / 2)
    .attr('y', plotH + 42)
    .attr('text-anchor', 'middle')
    .text(`Recorded pedal-cyclist hospitalisations (${startYear} vs. ${endYear} counts)`);

  const rowGroups = g.selectAll('g.s4-paired-row')
    .data(rows, d => d.state)
    .join('g')
    .attr('class', 's4-paired-row')
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('transform', d => `translate(0,${y(d.state)})`);

  rowGroups.each(function (d) {
    const rg = d3.select(this);
    const vS = countFor(d, startYear) ?? 0;
    const vE = countFor(d, endYear) ?? 0;
    const bS = getBin(vS, 'annual');
    const bE = getBin(vE, 'annual');

    rg.attr('data-start-bin', bS ? bS.id : -1)
      .attr('data-end-bin', bE ? bE.id : -1)
      .attr('aria-label', `${d.stateName}: ${displayValue(vS)} in ${startYear}, ${displayValue(vE)} in ${endYear}.`);

    rg.append('text')
      .attr('class', 'state-label')
      .attr('x', -14)
      .attr('y', y.bandwidth() / 2 + 4.5)
      .attr('text-anchor', 'end')
      .text(d.stateName);

    // Start year bar (#94A3B8)
    rg.append('rect')
      .attr('class', 'bar-start')
      .attr('x', 0)
      .attr('y', 0)
      .attr('height', subH)
      .attr('width', Math.max(2, x(vS)))
      .attr('rx', 3)
      .attr('fill', '#94A3B8');

    rg.append('text')
      .attr('class', 'bar-value bar-value--muted val-start num')
      .attr('x', x(vS) + 8)
      .attr('y', subH / 2 + 4)
      .text(displayValue(vS));

    // End year bar (#0F766E)
    rg.append('rect')
      .attr('class', 'bar-end')
      .attr('x', 0)
      .attr('y', subH + 4)
      .attr('height', subH)
      .attr('width', Math.max(2, x(vE)))
      .attr('rx', 3)
      .attr('fill', '#0F766E');

    rg.append('text')
      .attr('class', 'bar-value val-end num')
      .attr('x', x(vE) + 8)
      .attr('y', subH + 4 + subH / 2 + 4)
      .text(displayValue(vE));
  });

  rowGroups
    .on('mouseenter mousemove', (event, d) => showStateTooltip(event, d, { kind: 'dual' }))
    .on('mouseleave blur', hideTooltip)
    .on('focus', (event, d) => {
      const r = event.currentTarget.getBoundingClientRect();
      showStateTooltip({ clientX: r.left + Math.min(r.width / 2, 200), clientY: r.top + 14 }, d, { kind: 'dual' });
    });

  applyVisualHighlight();
}

// --- Section 4 OWID-Style Table View with D3 SVG Sparklines ---

function drawTable() {
  tableRoot.selectAll('*').remove();

  // Sync sort pill pressed states & window readout
  d3.selectAll('.s4-sort-pill').each(function () {
    const btn = d3.select(this);
    btn.attr('aria-pressed', String(btn.attr('data-sort') === tableSort));
  });
  tableWindowEl.text(
    startYear === endYear
      ? `Single-year counts (${startYear})`
      : `Showing ${startYear} and ${endYear} counts · Trend across ${startYear}–${endYear}`
  );

  const rows = summary.byState.map(s => {
    const vStart = countFor(s, startYear);
    const vEnd = countFor(s, endYear);
    const pctGrowth = startYear === endYear ? 0 : computePctGrowth(vStart, vEnd);
    return {
      stateObj: s,
      state: s.state,
      stateName: s.stateName,
      vStart,
      vEnd,
      pctGrowth,
      slice: s.series.filter(r => r.year >= startYear && r.year <= endYear)
    };
  });

  const sorted = rows.slice().sort((a, b) => {
    if (tableSort === 'alpha') return a.stateName.localeCompare(b.stateName);
    if (tableSort === 'lowest') return (a.vEnd ?? Infinity) - (b.vEnd ?? Infinity);
    return (b.vEnd ?? -Infinity) - (a.vEnd ?? -Infinity); // 'highest' default
  });

  const table = tableRoot.append('table').attr('class', 'owid-table s4-owid-table');
  table.append('caption')
    .text(
      startYear === endYear
        ? `Recorded pedal-cyclist hospitalisation counts by state and territory in ${startYear} (hospital demand, not crash risk)`
        : `Recorded pedal-cyclist hospitalisation counts by state and territory, ${startYear} vs. ${endYear} (hospital demand, not crash risk)`
    );

  const theadTr = table.append('thead').append('tr');
  theadTr.append('th')
    .attr('scope', 'col')
    .attr('aria-sort', tableSort === 'alpha' ? 'ascending' : 'none')
    .text('State / Territory');
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text(String(startYear));
  theadTr.append('th')
    .attr('scope', 'col')
    .attr('class', 'num-col')
    .attr('aria-sort', tableSort === 'highest' ? 'descending' : (tableSort === 'lowest' ? 'ascending' : 'none'))
    .text(String(endYear));
  theadTr.append('th').attr('scope', 'col').attr('class', 'num-col').text('% Growth');
  theadTr.append('th').attr('scope', 'col').attr('class', 's4-spark-col').text('Trend');

  const tbody = table.append('tbody');
  sorted.forEach(row => {
    const tr = tbody.append('tr');

    // Col 1: State / Territory + muted abbreviation badge
    const tdName = tr.append('td').attr('class', 's4-state-cell');
    tdName.append('span').attr('class', 's4-state-full').text(row.stateName);
    tdName.append('span').attr('class', 's4-abbr-badge').text(row.state);

    // Col 2 & 3: startYear & endYear counts
    tr.append('td').attr('class', 'num-col num').text(displayValue(row.vStart));
    tr.append('td').attr('class', 'num-col num s4-end-val').text(displayValue(row.vEnd));

    // Col 4: % Growth
    const pctClass = row.pctGrowth == null || Math.abs(row.pctGrowth) < 0.05
      ? 'pct-flat'
      : (row.pctGrowth > 0 ? 'pct-pos' : 'pct-neg');
    tr.append('td')
      .attr('class', `num-col num ${pctClass}`)
      .text(formatPctText(row.pctGrowth));

    // Col 5: D3 SVG mini sparkline (110 × 28)
    const tdSpark = tr.append('td').attr('class', 's4-spark-col');
    const sparkW = 110;
    const sparkH = 28;
    const padX = 6;
    const padY = 5;

    const svg = tdSpark.append('svg')
      .attr('class', 's4-sparkline')
      .attr('width', sparkW)
      .attr('height', sparkH)
      .attr('viewBox', `0 0 ${sparkW} ${sparkH}`)
      .attr('tabindex', 0)
      .attr('role', 'img')
      .attr('aria-label', `${row.stateName} trend from ${startYear} (${displayValue(row.vStart)}) to ${endYear} (${displayValue(row.vEnd)}), ${formatPctText(row.pctGrowth)}`);

    const valid = row.slice.filter(r => r.hospitalisations != null);
    if (valid.length === 1) {
      svg.append('line')
        .attr('x1', padX).attr('x2', sparkW - padX)
        .attr('y1', sparkH / 2).attr('y2', sparkH / 2)
        .attr('stroke', '#D8E3DE')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '2 2');
      svg.append('circle')
        .attr('cx', sparkW / 2)
        .attr('cy', sparkH / 2)
        .attr('r', 3.4)
        .attr('fill', '#0F766E');
    } else if (valid.length > 1) {
      const sx = d3.scaleLinear().domain([startYear, endYear]).range([padX, sparkW - padX]);
      const ext = d3.extent(valid, r => r.hospitalisations);
      const sy = d3.scaleLinear()
        .domain(ext[0] === ext[1] ? [ext[0] - 1, ext[1] + 1] : ext)
        .range([sparkH - padY, padY]);

      const lineGen = d3.line()
        .x(r => sx(r.year))
        .y(r => sy(r.hospitalisations));

      svg.append('path')
        .datum(valid)
        .attr('fill', 'none')
        .attr('stroke', '#0F766E')
        .attr('stroke-width', 1.8)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .attr('d', lineGen);

      const first = valid[0];
      const last = valid[valid.length - 1];

      svg.append('circle')
        .attr('cx', sx(first.year))
        .attr('cy', sy(first.hospitalisations))
        .attr('r', 2.4)
        .attr('fill', '#647982');

      svg.append('circle')
        .attr('cx', sx(last.year))
        .attr('cy', sy(last.hospitalisations))
        .attr('r', 3)
        .attr('fill', '#0F766E');
    }

    svg
      .on('mouseenter mousemove', event => showSparklineTooltip(event, row.stateObj))
      .on('mouseleave blur', hideTooltip)
      .on('focus', event => {
        const r = event.currentTarget.getBoundingClientRect();
        showSparklineTooltip({ clientX: r.left, clientY: r.top }, row.stateObj);
      });
  });
}

// --- Timelapse Controller ---

function stopTimelapse(clearActiveYear = false) {
  if (timelapseTimer !== null) {
    clearInterval(timelapseTimer);
    timelapseTimer = null;
  }
  isPlaying = false;
  if (clearActiveYear) {
    timelapseYear = null;
  }
}

function startTimelapse() {
  if (!summary) return;
  if (isPlaying) {
    stopTimelapse(false);
    render(false);
    return;
  }

  // If clicked while on Table tab, switch smoothly to Chart view first
  if (view === 'table') {
    view = 'chart';
  }

  // Determine playback span
  if (isCumulative || startYear === endYear) {
    playStart = YEAR_RANGE.start;
    playEnd = YEAR_RANGE.end;
  } else {
    playStart = startYear;
    playEnd = endYear;
  }

  // Start at playStart if coming from default/dual view or already at/past final year
  const startingFresh = timelapseYear === null || timelapseYear < playStart || timelapseYear >= playEnd;
  if (startingFresh) {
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
      // Render final frame smoothly, then stop cleanly at playEnd
      render(true);
      stopTimelapse(false);
      updateSliderChrome();
      updateSubtitle();
      updateResetButton();
      // Update caption from "Playing" to "Paused / Complete" without breaking transition
      if (mode === 'tiles') {
        chartRoot.select('#s4-single-caption').text(`Timelapse complete · ${playEnd} counts`);
      } else {
        chartRoot.select('#s4-bars-caption').text(`Timelapse complete · ${playEnd} counts`);
      }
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
  renderedLayoutKey = null;
  render(false);
}

// --- Master Render Orchestrator ---

function render(animate = false) {
  if (!summary) return;

  const chartState = getChartState();
  const scaleType = getScaleType();

  // Clear locked colour bin whenever switching between cumulative & annual scales
  if (scaleType !== lastScaleType) {
    lockedBin = null;
    hoveredBin = null;
    lastScaleType = scaleType;
  }

  // Top toolbar button pressed states & visibility
  d3.select('#s4-mode-tiles').attr('aria-pressed', String(mode === 'tiles'));
  d3.select('#s4-mode-bars').attr('aria-pressed', String(mode === 'bars'));
  d3.select('#s4-view-chart').attr('aria-pressed', String(view === 'chart'));
  d3.select('#s4-view-table').attr('aria-pressed', String(view === 'table'));
  modeGroup.attr('hidden', view === 'chart' ? null : true);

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

  const isTiles = mode === 'tiles';
  const isDualTiles = isTiles && chartState === 'dual';
  const showSideGuide = isTiles && !isDualTiles;

  bodyGrid.classed('is-full-canvas', !showSideGuide);
  guideEl.attr('hidden', showSideGuide ? null : true);
  sharedLegendHost.attr('hidden', showSideGuide ? true : null);

  // Render legend in whichever host is visible (unless seamlessly animating same scale)
  const needsLegendRedraw = !animate || (showSideGuide ? guideLegendHost.select('.s4-legend').empty() : sharedLegendHost.select('.s4-legend').empty());
  if (needsLegendRedraw) {
    if (showSideGuide) {
      sharedLegendHost.selectAll('*').remove();
      renderLegend(guideLegendHost, scaleType, true);
    } else {
      guideLegendHost.selectAll('*').remove();
      renderLegend(sharedLegendHost, scaleType, false);
    }
  } else {
    syncLegendStates();
  }

  if (isTiles) {
    if (chartState === 'dual') {
      drawDualTileMaps();
    } else {
      drawSingleTileMap(animate);
      updateFocusReadout();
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
    const [totals, trends] = await Promise.all([loadStateTotals(), loadStateTrends()]);
    summary = buildSection4Summary(totals, trends);

    if (summary.byState.length !== 8 || summary.byState.some(s => s.series.length !== 11)) {
      throw new Error('Expected 8 jurisdictions and 11 annual rows per jurisdiction.');
    }
    for (const state of summary.byState) {
      if (state.series.some((r, i) => r.year !== YEAR_RANGE.start + i)) {
        throw new Error(`Unexpected year series for ${state.state}.`);
      }
    }

    statusEl.text('');
    render(false);

    // Chart type toggle (Tiles | Bars)
    d3.select('#s4-mode-tiles').on('click', () => {
      if (mode === 'tiles' && view === 'chart') return;
      mode = 'tiles';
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

    // Display view toggle (Chart | Table)
    d3.select('#s4-view-chart').on('click', () => {
      if (view === 'chart') return;
      view = 'chart';
      renderedLayoutKey = null;
      render(false);
    });

    d3.select('#s4-view-table').on('click', () => {
      if (view === 'table') return;
      // Switching to Table cleanly cancels any active playback timer
      stopTimelapse(false);
      view = 'table';
      render(false);
    });

    // Conditional Reset to 2011–2021 Total
    resetBtn.on('click', resetToCumulative);

    // Timelapse Play / Pause
    playBtn.on('click', startTimelapse);

    // Dual-handle year range slider (allows startYear === endYear for single-year view)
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

    // Table sort pill buttons
    d3.selectAll('.s4-sort-pill').on('click', function () {
      const nextSort = d3.select(this).attr('data-sort');
      if (!nextSort || nextSort === tableSort) return;
      tableSort = nextSort;
      if (view === 'table') drawTable();
    });

    // Escape key clears any locked colour-group legend filter
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && lockedBin !== null) {
        lockedBin = null;
        hoveredBin = null;
        syncLegendStates();
        applyVisualHighlight();
      }
    });
  } catch (error) {
    console.error('Section 4 load/draw error:', error);
    statusEl
      .text(`Chart could not load: ${error.message}. Serve the project via a local web server and check ../data/exports/ CSVs.`)
      .style('color', '#B91C1C');
  }
}

init();
