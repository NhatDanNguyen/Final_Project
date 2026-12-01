// Shared constants, metadata, colour palette, and formatters
// for "The Quiet Surge: Why Pedal Cyclists Became Australia's Fastest-Growing Road Trauma Burden (2011-2021)".

export const DATA_URLS = {
  // BITRE/AIHW National workbook (Cause of injury = Traffic) — Sections 1 to 3
  roadUserTrend: '../data/exports/road_user_trend.csv',
  counterparty: '../data/exports/pedal_cyclist_counterparty.csv',
  ageComparison: '../data/exports/age_grp_2011_vs_2021.csv',
  avgBedDaysByAge: '../data/exports/avg_bds_age_grp.csv',

  // BITRE/AIHW State & Territory workbook + ABS Table 4 population rates — Section 4
  stateTotals: '../data/exports/state_hospitalisations_total_pedal_cyclist.csv',
  stateTrends: '../data/exports/state_hospitalisations_trend_pedal_cyclist.csv',
  stateRates: '../data/exports/state_hospitalisations_rate_pedal_cyclist.csv',
  stateTotalRates: '../data/exports/state_hospitalisations_total_rate_pedal_cyclist.csv',

  // Austroads NCPS (2015, 2017, 2019 biennial survey avg) — Unjoined exposure context
  ageCyclingParticipation: '../data/exports/age_group_cycling_participation.csv',
  stateCyclingParticipation: '../data/exports/state_cycling_participation.csv',

  // Simplified Australian states & territories GeoJSON (ABS boundaries, local)
  australiaGeoJson: '../data/australia-states.geojson'
};

export const WORKBOOKS = {
  national: {
    id: 'national',
    name: 'BITRE/AIHW National Hospitalised Injury Workbook',
    filter: 'Cause of injury = Traffic',
    sections: [1, 2, 3],
    framingNote: 'Confirmed hospitalisation counts (hospital demand), not per-capita or per-kilometre crash risk.'
  },
  state: {
    id: 'state',
    name: 'BITRE/AIHW State & Territory Hospitalised Injury Workbook + ABS Table 4 ERP',
    filter: 'Road user = Pedal cyclist',
    sections: [5],
    framingNote: 'Confirmed hospitalisation counts and population-adjusted rates (per 100,000 residents); kept separate from National workbook totals.'
  },
  austroads: {
    id: 'austroads',
    name: 'Austroads National Cycling Participation Survey (NCPS)',
    filter: '2015, 2017 & 2019 biennial waves (post-stratification weighted)',
    sections: [4, 6],
    framingNote: 'Unjoined exposure context only; never joined onto BITRE/ABS axes or divided into hospitalisation counts.'
  }
};

export const SECTIONS = [
  { id: 'act-1', number: '01', label: 'The outlier', question: 'What changed?', workbook: 'national' },
  { id: 'act-2', number: '02', label: 'The myth', question: 'What happened?', workbook: 'national' },
  { id: 'act-3', number: '03', label: 'Ageing riders', question: 'Who needs care?', workbook: 'national' },
  { id: 'act-4', number: '04', label: 'Rider ages', question: 'Who rides by age?', workbook: 'austroads' },
  { id: 'act-5', number: '05', label: 'The map', question: 'Where is demand highest?', workbook: 'state' },
  { id: 'act-6', number: '06', label: 'Participation', question: 'Does riding volume explain it?', workbook: 'austroads' }
];

export const YEAR_RANGE = { start: 2011, end: 2021 };

export const BREAKS = [
  {
    year: 2012,
    jurisdiction: 'Vic',
    label: '2012 · Vic break',
    note: 'Change in hospital admission counting criteria in Victoria (2012).'
  },
  {
    year: 2017,
    jurisdiction: 'NSW',
    label: '2017 · NSW break',
    note: 'Change in hospital admission counting criteria in NSW (2017).'
  }
];

export const ROAD_USERS = [
  'Pedal cyclist',
  'Car occupant',
  'Motorcyclist',
  'Pedestrian'
];

// Ascending order for canonical data storage; Section 3 displays 75+ down to 0-7.
export const AGE_GROUPS = [
  '0-7',
  '8-16',
  '17-25',
  '26-39',
  '40-64',
  '65-74',
  '75+'
];

export const AGE_GROUPS_DESC = [...AGE_GROUPS].reverse();
export const OLDER_AGE_GROUPS = new Set(['40-64', '65-74', '75+']);
export const SENIOR_AGE_GROUPS = new Set(['65-74', '75+']);

// Austroads NCPS 4 survey age bands (kept strictly separate from BITRE's 7 age bands).
export const AUSTROADS_AGE_GROUPS = ['0-9', '10-24', '25-49', '50+'];
export const AUSTROADS_AGE_ORDER = new Map(AUSTROADS_AGE_GROUPS.map((g, i) => [g, i]));

export const COUNTERPARTY_KEYS = {
  nonCollision: 'Non-collision transport accident',
  unspecified: 'Other and unspecified transport accidents',
  carCollision: 'Car, pick-up truck or van'
};

// Canonical Australian states/territories with equal-area tile-grid coordinates for Section 4.
export const STATES = [
  { code: 'WA',  name: 'Western Australia',            gridCol: 0, gridRow: 1 },
  { code: 'NT',  name: 'Northern Territory',           gridCol: 1, gridRow: 0 },
  { code: 'SA',  name: 'South Australia',              gridCol: 1, gridRow: 1 },
  { code: 'Qld', name: 'Queensland',                   gridCol: 2, gridRow: 0 },
  { code: 'NSW', name: 'New South Wales',              gridCol: 2, gridRow: 1 },
  { code: 'Vic', name: 'Victoria',                     gridCol: 2, gridRow: 2 },
  { code: 'ACT', name: 'Australian Capital Territory', gridCol: 3, gridRow: 2 },
  { code: 'Tas', name: 'Tasmania',                     gridCol: 2, gridRow: 3 }
];

export const STATE_BY_CODE = new Map(STATES.map(s => [s.code, s]));
export const AGE_ORDER = new Map(AGE_GROUPS.map((g, i) => [g, i]));
export const ROAD_USER_ORDER = new Map(ROAD_USERS.map((u, i) => [u, i]));

export const CHART_LAYOUT = {
  width: 840,
  height: 420,
  margin: { top: 40, right: 120, bottom: 54, left: 72 },
  tileGrid: { cols: 4, rows: 4, tileWidth: 180, tileHeight: 130, gap: 12 },
  tooltip: { offsetX: 14, offsetY: -14 },
  transitionMs: 450
};

// Sage & Deep-Teal Editorial Palette (WCAG AA >= 4.5:1 text contrast).
export const COLORS = {
  headerDark: '#13262F',
  text: '#122026',
  muted: '#4B5E66',
  grid: '#E2EBE7',
  axis: '#647982',
  border: '#D8E3DE',
  surface: '#FFFFFF',
  pageBg: '#F4F7F5',
  ctaSand: '#F2ECE1',

  // Chart semantic roles
  cyclist: '#0F766E',           // Primary signal: Pedal cyclist, Non-collision, 2021 dots, focal highlights
  cyclistDark: '#0C4F4A',       // Escalated dark teal for 65–74 & 75+ bed-day bars and top tile fills
  carOccupant: '#334E68',       // Secondary comparison: Car occupant, Car/van collisions
  motorcyclist: '#627D98',      // Comparison mode
  pedestrian: '#9FB3C8',        // Comparison mode & secondary bars
  unspecifiedBase: '#E2E8F0',   // Section 2 hatched bar base (Other & unspecified)
  unspecifiedStripe: '#64748B', // Section 2 diagonal hatch stripe
  baseline2011: '#94A3B8',      // Section 3 2011 dots & dumbbell stem neutral
  dumbbellStem: '#CBD5E1',      // Section 3 connector line
  bedDays: '#0F766E',           // Section 3 right panel bars (0–64)
  bedDaysSenior: '#0C4F4A',     // Section 3 right panel bars (65–74, 75+)
  breakAmber: '#D97706',        // 2012/2017 break lines & limitation accents
  limitationAccent: '#D97706',
  pandemicBand: '#FEF3C7',      // Soft amber tint for 2020 lockdown band

  // Austroads 100% stacked bar fills (muted sage-grey for 0–49, focal teal for 50+)
  austroadsAge: {
    '0-9':   { fill: '#DCE6E2', text: '#122026' },
    '10-24': { fill: '#C2D3CD', text: '#122026' },
    '25-49': { fill: '#9FB8B0', text: '#122026' },
    '50+':   { fill: '#0F766E', text: '#FFFFFF' }
  },

  // Sequential teal ramp for Section 4 equal-area tiles
  tileRamp: ['#E6F4F1', '#B7DFD8', '#73BFB4', '#2F968A', '#0F766E']
};

export const ROAD_USER_COLORS = {
  'Pedal cyclist': COLORS.cyclist,
  'Car occupant': COLORS.carOccupant,
  'Motorcyclist': COLORS.motorcyclist,
  'Pedestrian': COLORS.pedestrian
};

// Formatters use D3 in the browser and fall back cleanly in Node checks.
export const fmtInt = value => {
  if (value == null || !Number.isFinite(value)) return '—';
  return globalThis.d3?.format ? globalThis.d3.format(',.0f')(value) : Math.round(value).toLocaleString('en-AU');
};

export const fmtDec = (value, decimals = 2) => {
  if (value == null || !Number.isFinite(value)) return '—';
  return globalThis.d3?.format ? globalThis.d3.format(`,.${decimals}f`)(value) : Number(value).toFixed(decimals);
};

export const fmtPct = (ratio, decimals = 1) => {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return globalThis.d3?.format ? globalThis.d3.format(`.${decimals}%`)(ratio) : `${(ratio * 100).toFixed(decimals)}%`;
};

export const fmtSignedPct = (ratio, decimals = 1) => {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return globalThis.d3?.format ? globalThis.d3.format(`+.${decimals}%`)(ratio) : `${ratio >= 0 ? '+' : ''}${(ratio * 100).toFixed(decimals)}%`;
};

export const fmtSignedNumber = (value, decimals = 1) => {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${Number(value).toFixed(decimals)}%`;
};
