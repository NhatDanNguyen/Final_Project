// Section 4 — Who Rides by Age? (Unjoined Exposure Context)
// Dedicated sticky scrollytelling donut/pie chart of Austroads NCPS (2015–2019 biennial avg)
// share of Australian cyclists across 4 survey age bands (0–9, 10–24, 25–49, 50+).
// Strictly unjoined from BITRE's 7 age bands in Act 3.

import { loadAgeCyclingParticipation } from './read-data.js';
import { initScrolly } from './scrolly.js';
import { COLORS, fmtDec } from './share-constants.js';

const TRANSITION_MS = 480;

const METRIC_META = {
  weeklyPct: {
    label: 'Weekly',
    lower: 'weekly',
    subtitle: 'Share of Australian cyclists who rode in the past week (%) · Austroads NCPS 2015–2019 biennial survey avg'
  },
  monthlyPct: {
    label: 'Monthly',
    lower: 'monthly',
    subtitle: 'Share of Australian cyclists who rode in the past month (%) · Austroads NCPS 2015–2019 biennial survey avg'
  },
  annualPct: {
    label: 'Annual',
    lower: 'annual',
    subtitle: 'Share of Australian cyclists who rode in the past year (%) · Austroads NCPS 2015–2019 biennial survey avg'
  }
};

const BAND_SLICE_STYLE = {
  '0-9':   { fill: '#334E68', labelColor: '#243B53', desc: 'Youngest · largest' },
  '10-24': { fill: '#DCE8E4', labelColor: '#5B6E75', desc: 'Youth' },
  '25-49': { fill: '#C4D7D1', labelColor: '#5B6E75', desc: 'Adults' },
  '50+':   { fill: COLORS.cyclist, labelColor: COLORS.cyclistDark, desc: 'Oldest · smallest' }
};

const EXTREME_BANDS = new Set(['0-9', '50+']);

const chartRoot = d3.select('#chart-act4-age-donut');
const tableRoot = d3.select('#age-donut-table');
const legendRoot = d3.select('#age-donut-legend');
const statusEl = d3.select('#age-donut-status');
const subtitleEl = d3.select('#age-donut-subtitle');
const tooltip = d3.select('#tooltip');

let ausRows = [];
let metric = 'weeklyPct'; // 'weeklyPct' | 'monthlyPct' | 'annualPct'
let view = 'chart';       // 'chart' | 'table'
let sortState = { key: 'order', dir: 'asc' };
let currentStep = 'explore';
let hoveredBand = null;
let prevAngles = new Map();
let hasRenderedChart = false;

function hideTooltip() {
  tooltip.attr('hidden', true);
}

function showTooltip(event, d, side = 'right') {
  const displayBand = d.ageGroup.replace('-', '–');
  tooltip.attr('hidden', null).selectAll('*').remove();
  tooltip.append('strong').text(`Austroads NCPS · Ages ${displayBand}`);
  tooltip.append('div').text(`Weekly cyclists share: ${fmtDec(d.weeklyPct, 1)}%`);
  tooltip.append('div').text(`Monthly cyclists share: ${fmtDec(d.monthlyPct, 1)}%`);
  tooltip.append('div').text(`Annual cyclists share: ${fmtDec(d.annualPct, 1)}%`);
  tooltip.append('div')
    .attr('class', 'tip-muted')
    .text('Unjoined survey distribution (2015, 2017 & 2019 waves avg; 4 survey bands).');

  const tipNode = tooltip.node();
  const tipW = tipNode ? Math.max(tipNode.offsetWidth, 260) : 296;
  const tipH = tipNode ? Math.max(tipNode.offsetHeight, 120) : 136;
  const cx = event?.clientX ?? 160;
  const cy = event?.clientY ?? 160;
  const rawX = side === 'left' ? cx - tipW - 16 : cx + 16;
  const x = Math.max(8, Math.min(window.innerWidth - tipW - 8, rawX));
  const y = Math.max(8, Math.min(window.innerHeight - tipH - 8, cy - Math.round(tipH / 2)));
  tooltip.style('left', `${x}px`).style('top', `${y}px`);
}

function updateSubtitle() {
  subtitleEl.text(METRIC_META[metric].subtitle);
}

function sliceOpacity(ageGroup, stepId = currentStep) {
  if (hoveredBand) return ageGroup === hoveredBand ? 1 : 0.28;
  if (stepId === '0') return ageGroup === '0-9' ? 1 : 0.22;
  if (stepId === '1' || stepId === '2') return EXTREME_BANDS.has(ageGroup) ? 1 : 0.2;
  return 1;
}

function getCenterCopy(stepId = currentStep) {
  const cadence = METRIC_META[metric].lower;
  const youngest = ausRows.find(r => r.ageGroup === '0-9');
  const oldest = ausRows.find(r => r.ageGroup === '50+');

  if (hoveredBand) {
    const row = ausRows.find(r => r.ageGroup === hoveredBand);
    if (row) {
      return {
        kicker: `AGES ${row.ageGroup.replace('-', '–')}`,
        value: `${fmtDec(row[metric], 1)}%`,
        sub: `of ${cadence} cyclists`,
        color: row.ageGroup === '50+' ? COLORS.cyclistDark : (row.ageGroup === '0-9' ? '#243B53' : COLORS.text),
        compact: false
      };
    }
  }

  if (stepId === '0' && youngest) {
    return {
      kicker: 'AGES 0–9 · LARGEST',
      value: `${fmtDec(youngest[metric], 1)}%`,
      sub: `of ${cadence} cyclists`,
      color: '#243B53',
      compact: false
    };
  }

  if ((stepId === '1' || stepId === '2') && youngest && oldest) {
    const ratio = oldest[metric] > 0 ? youngest[metric] / oldest[metric] : null;
    return {
      kicker: '0–9 VS. 50+',
      value: `${fmtDec(youngest[metric], 1)}% vs ${fmtDec(oldest[metric], 1)}%`,
      sub: ratio ? `50+ share is ${fmtDec(ratio, 1)}× smaller` : `youngest vs. oldest (${cadence})`,
      color: COLORS.cyclistDark,
      compact: true
    };
  }

  return {
    kicker: 'AGES 50+',
    value: oldest ? `${fmtDec(oldest[metric], 1)}%` : '—',
    sub: youngest ? `vs. ${fmtDec(youngest[metric], 1)}% for ages 0–9` : `smallest ${cadence} slice`,
    color: COLORS.cyclistDark,
    compact: false
  };
}

function updateCenterReadout() {
  const svg = chartRoot.select('svg.age-donut-svg');
  if (svg.empty()) return;
  const copy = getCenterCopy(currentStep);
  svg.select('.donut-center-kicker').text(copy.kicker);
  svg.select('.donut-center-value')
    .text(copy.value)
    .style('fill', copy.color)
    .style('font-size', copy.compact ? '21px' : '38px');
  svg.select('.donut-center-sub').text(copy.sub);
}

function drawChart(animate = false) {
  if (!ausRows.length) return;

  const W = 860;
  const H = 360;
  const cx = W / 2 + 52;
  const cy = H / 2;
  const outerR = 136;
  const innerR = 82;
  const labelR = 158;

  const pie = d3.pie()
    .sort(null)
    .value(d => d[metric] ?? 0)
    .startAngle(-Math.PI * 0.12)
    .endAngle(Math.PI * 1.88);

  const arcs = pie(ausRows);
  const arcGen = d3.arc().innerRadius(innerR).outerRadius(outerR).cornerRadius(3);
  const outerArcGen = d3.arc().innerRadius(labelR).outerRadius(labelR);

  let svg = chartRoot.select('svg.age-donut-svg');
  if (svg.empty() || !hasRenderedChart) {
    chartRoot.selectAll('*').remove();
    svg = chartRoot.append('svg')
      .attr('class', 'age-donut-svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img');

    const rootG = svg.append('g').attr('class', 'donut-root').attr('transform', `translate(${cx},${cy})`);
    rootG.append('g').attr('class', 'donut-slices');
    rootG.append('g').attr('class', 'donut-callouts');

    const centerG = rootG.append('g').attr('class', 'donut-center').style('pointer-events', 'none');
    centerG.append('text').attr('class', 'donut-center-kicker').attr('y', -26).attr('text-anchor', 'middle');
    centerG.append('text').attr('class', 'donut-center-value num').attr('y', 12).attr('text-anchor', 'middle');
    centerG.append('text').attr('class', 'donut-center-sub').attr('y', 34).attr('text-anchor', 'middle');
    hasRenderedChart = true;
  }

  svg.attr(
    'aria-label',
    `Austroads NCPS 2015–2019 average share of ${METRIC_META[metric].lower} cyclists by survey age band: ` +
    ausRows.map(r => `${r.ageGroup} ${fmtDec(r[metric], 1)}%`).join(', ')
  );

  const rootG = svg.select('g.donut-root');
  const dur = animate ? TRANSITION_MS : 0;
  const t = () => d3.transition().duration(dur).ease(d3.easeCubicOut);

  // Slices
  const sliceGroups = rootG.select('g.donut-slices')
    .selectAll('g.donut-slice')
    .data(arcs, d => d.data.ageGroup)
    .join(enter => {
      const g = enter.append('g')
        .attr('class', 'donut-slice')
        .attr('data-band', d => d.data.ageGroup)
        .attr('tabindex', 0)
        .attr('role', 'img');

      g.append('path')
        .attr('class', 'donut-arc-path')
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 2.5);

      return g;
    });

  sliceGroups.each(function (d) {
    const g = d3.select(this);
    const band = d.data.ageGroup;
    const style = BAND_SLICE_STYLE[band] ?? { fill: '#CBD5E1', labelColor: COLORS.text, desc: '' };
    const prev = prevAngles.get(band) ?? { startAngle: d.startAngle, endAngle: d.endAngle };
    const op = sliceOpacity(band);
    const isHighlighted =
      hoveredBand === band ||
      (currentStep === '0' && band === '0-9') ||
      ((currentStep === '1' || currentStep === '2') && band === '50+');
    const hasAccentStroke = isHighlighted && EXTREME_BANDS.has(band);

    const mid = (d.startAngle + d.endAngle) / 2;
    const pull = isHighlighted ? 7 : 0;
    const tx = Math.sin(mid) * pull;
    const ty = -Math.cos(mid) * pull;

    g.attr('aria-label', `Ages ${band}: ${fmtDec(d.data[metric], 1)}% of ${METRIC_META[metric].lower} cyclists`);

    const path = g.select('path.donut-arc-path');
    if (dur > 0) {
      g.transition(t())
        .attr('transform', `translate(${tx.toFixed(2)},${ty.toFixed(2)})`)
        .style('opacity', op);
      path.transition(t())
        .attr('fill', style.fill)
        .attr('stroke', hasAccentStroke ? COLORS.headerDark : '#FFFFFF')
        .attr('stroke-width', hasAccentStroke ? 2.8 : 2.5)
        .attrTween('d', () => {
          const interp = d3.interpolate(prev, { startAngle: d.startAngle, endAngle: d.endAngle });
          return step => arcGen(interp(step));
        });
    } else {
      g.interrupt()
        .attr('transform', `translate(${tx.toFixed(2)},${ty.toFixed(2)})`)
        .style('opacity', op);
      path.interrupt()
        .attr('fill', style.fill)
        .attr('stroke', hasAccentStroke ? COLORS.headerDark : '#FFFFFF')
        .attr('stroke-width', hasAccentStroke ? 2.8 : 2.5)
        .attr('d', arcGen(d));
    }
    prevAngles.set(band, { startAngle: d.startAngle, endAngle: d.endAngle });
  });

  // Direct outside leader-line callouts (auto-deconflicted on left/right halves)
  const calloutData = arcs.map(d => {
    const mid = (d.startAngle + d.endAngle) / 2;
    const p1 = arcGen.centroid(d);
    const pEdge = [Math.sin(mid) * (outerR + 4), -Math.cos(mid) * (outerR + 4)];
    const pElbow = outerArcGen.centroid(d);
    const isRight = pElbow[0] >= 0;
    return {
      ...d,
      band: d.data.ageGroup,
      p1,
      pEdge,
      pElbow,
      isRight,
      labelX: isRight ? 182 : -182,
      labelY: pElbow[1]
    };
  });

  // Gentle vertical de-collision on each side so labels never crowd
  for (const side of [true, false]) {
    const sideItems = calloutData.filter(c => c.isRight === side).sort((a, b) => a.labelY - b.labelY);
    const minGap = 44;
    for (let i = 1; i < sideItems.length; i++) {
      if (sideItems[i].labelY - sideItems[i - 1].labelY < minGap) {
        sideItems[i].labelY = sideItems[i - 1].labelY + minGap;
      }
    }
    sideItems.forEach(item => {
      item.labelY = Math.max(-132, Math.min(132, item.labelY));
    });
  }

  const calloutGroups = rootG.select('g.donut-callouts')
    .selectAll('g.donut-callout')
    .data(calloutData, d => d.band)
    .join(enter => {
      const g = enter.append('g')
        .attr('class', 'donut-callout')
        .attr('data-band', d => d.band)
        .style('pointer-events', 'none');

      g.append('polyline')
        .attr('class', 'donut-leader')
        .attr('fill', 'none')
        .attr('stroke-width', 1.4);

      g.append('circle')
        .attr('class', 'donut-leader-dot')
        .attr('r', 3);

      g.append('text').attr('class', 'donut-callout-band');
      g.append('text').attr('class', 'donut-callout-pct num');
      g.append('text').attr('class', 'donut-callout-desc');
      return g;
    });

  calloutGroups.each(function (d) {
    const g = d3.select(this);
    const style = BAND_SLICE_STYLE[d.band] ?? { fill: '#CBD5E1', labelColor: COLORS.text, desc: '' };
    const anchor = d.isRight ? 'start' : 'end';
    const textX = d.isRight ? d.labelX + 8 : d.labelX - 8;
    const elbowX = d.isRight ? Math.max(d.pElbow[0], 158) : Math.min(d.pElbow[0], -158);
    const pts = `${d.pEdge[0].toFixed(1)},${d.pEdge[1].toFixed(1)} ${elbowX.toFixed(1)},${d.labelY.toFixed(1)} ${d.labelX.toFixed(1)},${d.labelY.toFixed(1)}`;
    const displayBand = `Ages ${d.band.replace('-', '–')}`;
    const pctText = `${fmtDec(d.data[metric], 1)}%`;
    const op = sliceOpacity(d.band);

    const lineColor = d.band === '50+' ? COLORS.cyclist : (d.band === '0-9' ? '#334E68' : '#94A3B8');

    g.transition(t()).style('opacity', op);
    g.select('polyline.donut-leader')
      .transition(t())
      .attr('stroke', lineColor)
      .attr('points', pts);
    g.select('circle.donut-leader-dot')
      .transition(t())
      .attr('fill', lineColor)
      .attr('cx', d.pEdge[0])
      .attr('cy', d.pEdge[1]);

    g.select('text.donut-callout-band')
      .attr('text-anchor', anchor)
      .transition(t())
      .attr('x', textX)
      .attr('y', d.labelY - 5)
      .style('fill', d.band === '50+' ? COLORS.cyclistDark : (d.band === '0-9' ? '#243B53' : COLORS.text))
      .text(displayBand);

    g.select('text.donut-callout-pct')
      .attr('text-anchor', anchor)
      .transition(t())
      .attr('x', textX)
      .attr('y', d.labelY + 13)
      .style('fill', d.band === '50+' ? COLORS.cyclist : style.labelColor)
      .text(`${pctText} · ${style.desc}`);

    g.select('text.donut-callout-desc').text('');
  });

  sliceGroups
    .on('mouseenter mousemove', (event, d) => {
      if (hoveredBand !== d.data.ageGroup) {
        hoveredBand = d.data.ageGroup;
        applyVisualState(false);
      }
      const side = outerArcGen.centroid(d)[0] < 0 ? 'left' : 'right';
      showTooltip(event, d.data, side);
    })
    .on('focus', (event, d) => {
      hoveredBand = d.data.ageGroup;
      applyVisualState(false);
      const r = event.currentTarget.getBoundingClientRect();
      const side = outerArcGen.centroid(d)[0] < 0 ? 'left' : 'right';
      const anchorX = side === 'left' ? r.left : Math.min(r.right, window.innerWidth - 110);
      showTooltip({ clientX: anchorX, clientY: r.top + r.height / 2 }, d.data, side);
    })
    .on('mouseleave blur', () => {
      hoveredBand = null;
      hideTooltip();
      applyVisualState(false);
    });

  updateCenterReadout();
}

function applyVisualState(animate = true) {
  if (view !== 'chart') return;
  drawChart(animate);
}

function applyStep(stepId) {
  currentStep = stepId;
  if (!ausRows.length) return;

  if (stepId === '0' || stepId === '1' || stepId === '2') {
    hoveredBand = null;
    if (view !== 'chart' || metric !== 'weeklyPct') {
      view = 'chart';
      metric = 'weeklyPct';
      render(true);
    } else {
      applyVisualState(true);
    }
    return;
  }

  if (view === 'chart') {
    applyVisualState(true);
  }
}

function drawTable() {
  tableRoot.selectAll('*').remove();

  const indexed = ausRows.map((r, i) => ({ ...r, order: i }));
  const sorted = indexed.slice().sort((a, b) => {
    const dir = sortState.dir === 'asc' ? 1 : -1;
    return ((a[sortState.key] ?? -Infinity) - (b[sortState.key] ?? -Infinity)) * dir;
  });

  const columns = [
    { key: 'order', label: 'Survey age band', numeric: false },
    { key: 'weeklyPct', label: 'Weekly (%)', numeric: true },
    { key: 'monthlyPct', label: 'Monthly (%)', numeric: true },
    { key: 'annualPct', label: 'Annual (%)', numeric: true }
  ];

  const table = tableRoot.append('table').attr('class', 'owid-table');
  table.append('caption').text('Share of Australian cyclists by survey age band — Austroads NCPS 2015–2019 biennial average (unjoined context)');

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
    const tr = tbody.append('tr').attr('class', row.ageGroup === '50+' ? 'row-highlight' : null);
    tr.append('td').text(`Ages ${row.ageGroup.replace('-', '–')}`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.weeklyPct, 1)}%`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.monthlyPct, 1)}%`);
    tr.append('td').attr('class', 'num-col num').text(`${fmtDec(row.annualPct, 1)}%`);
  });

  const tfootTr = table.append('tfoot').append('tr');
  tfootTr.append('th').attr('scope', 'row').text('All survey bands');
  tfootTr.append('td').attr('class', 'num-col num').text('100.0%');
  tfootTr.append('td').attr('class', 'num-col num').text('100.0%');
  tfootTr.append('td').attr('class', 'num-col num').text('100.0%');
}

function render(animate = false) {
  d3.select('#age-donut-weekly').attr('aria-pressed', String(view === 'chart' && metric === 'weeklyPct'));
  d3.select('#age-donut-monthly').attr('aria-pressed', String(view === 'chart' && metric === 'monthlyPct'));
  d3.select('#age-donut-annual').attr('aria-pressed', String(view === 'chart' && metric === 'annualPct'));
  d3.select('#age-donut-table-btn').attr('aria-pressed', String(view === 'table'));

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
    ausRows = await loadAgeCyclingParticipation();
    if (ausRows.length !== 4) {
      throw new Error('Expected 4 survey age bands in age_group_cycling_participation.csv.');
    }

    statusEl.text('');
    render(false);

    d3.select('#age-donut-weekly').on('click', () => { metric = 'weeklyPct'; view = 'chart'; render(true); });
    d3.select('#age-donut-monthly').on('click', () => { metric = 'monthlyPct'; view = 'chart'; render(true); });
    d3.select('#age-donut-annual').on('click', () => { metric = 'annualPct'; view = 'chart'; render(true); });
    d3.select('#age-donut-table-btn').on('click', () => { view = 'table'; render(false); });

    initScrolly('#act-4', stepId => applyStep(stepId));
  } catch (error) {
    console.error('Section 4 (Rider Ages donut) load/draw error:', error);
    statusEl.text(`Chart could not load: ${error.message}. Check ../data/exports/age_group_cycling_participation.csv.`).style('color', '#B91C1C');
  }
}

init();
