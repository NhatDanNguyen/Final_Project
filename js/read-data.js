// CSV loading, strict parsing, within-workbook summaries, and source-data validation
// for all 10 finalized KNIME 5.12 CSV exports.
// Guardrails:
//   - Never join BITRE National (Sections 1-3) with BITRE State (Section 4).
//   - Keep Austroads NCPS (2015-2019 biennial survey avg) strictly unjoined as exposure context.

import {
  AGE_GROUPS,
  AGE_ORDER,
  AUSTROADS_AGE_GROUPS,
  AUSTROADS_AGE_ORDER,
  COUNTERPARTY_KEYS,
  DATA_URLS,
  OLDER_AGE_GROUPS,
  ROAD_USERS,
  ROAD_USER_ORDER,
  STATES,
  STATE_BY_CODE,
  WORKBOOKS,
  YEAR_RANGE,
  fmtInt
} from './share-constants.js';

// --- Strict parsing helpers (blank cells become null, never zero) ---

function assertColumns(columns, required, datasetName) {
  if (!Array.isArray(columns)) {
    throw new Error(`${datasetName}: missing CSV header column list.`);
  }
  const missing = required.filter(col => !columns.includes(col));
  if (missing.length) {
    throw new Error(`${datasetName}: CSV is missing column(s): ${missing.join(', ')}`);
  }
}

function parseText(value) {
  const s = (value ?? '').trim();
  return s === '' ? null : s;
}

function parseInteger(value, col, context) {
  const s = (value ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isInteger(n)) {
    throw new Error(`Invalid integer for ${col} (${context}): "${s}"`);
  }
  return n;
}

function parseNumber(value, col, context) {
  const s = (value ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) {
    throw new Error(`Non-numeric ${col} (${context}): "${s}"`);
  }
  return n;
}

// Returns null if any row has a missing value (prevents silently treating nulls as 0 in totals).
function sumStrict(rows, accessor) {
  let total = 0;
  for (const row of rows) {
    const v = accessor(row);
    if (v == null) return null;
    total += v;
  }
  return total;
}

function assertUniqueKeys(rows, keyFn, datasetName) {
  const seen = new Set();
  for (const row of rows) {
    const key = keyFn(row);
    if (seen.has(key)) {
      throw new Error(`${datasetName}: duplicate key "${key}"`);
    }
    seen.add(key);
  }
}

// --- Pure CSV row parsers (one per exported dataset) ---

// 1. road_user_trend.csv ("year","road_user","hospitalisations")
export function parseRoadUserTrend(raw, columns = raw?.columns) {
  assertColumns(columns, ['year', 'road_user', 'hospitalisations'], 'road_user_trend.csv');
  const rows = raw.map((r, i) => {
    const year = parseInteger(r.year, 'year', `row ${i + 1}`);
    const roadUser = parseText(r.road_user);
    if (year == null) throw new Error(`Missing year at row ${i + 1} in road_user_trend.csv`);
    if (roadUser == null) throw new Error(`Missing road_user at row ${i + 1} in road_user_trend.csv`);
    return {
      year,
      roadUser,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', `${roadUser} ${year}`)
    };
  }).sort((a, b) => {
    const orderA = ROAD_USER_ORDER.get(a.roadUser) ?? 99;
    const orderB = ROAD_USER_ORDER.get(b.roadUser) ?? 99;
    return orderA - orderB || a.year - b.year;
  });
  assertUniqueKeys(rows, d => `${d.roadUser}|${d.year}`, 'road_user_trend.csv');
  return rows;
}

// 2. pedal_cyclist_counterparty.csv ("counterparty","hospitalisations")
export function parseCounterparty(raw, columns = raw?.columns) {
  assertColumns(columns, ['counterparty', 'hospitalisations'], 'pedal_cyclist_counterparty.csv');
  const rows = raw.map((r, i) => {
    const counterparty = parseText(r.counterparty);
    if (counterparty == null) throw new Error(`Missing counterparty at row ${i + 1} in pedal_cyclist_counterparty.csv`);
    return {
      counterparty,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', counterparty),
      isNonCollision: counterparty === COUNTERPARTY_KEYS.nonCollision,
      isCarCollision: counterparty === COUNTERPARTY_KEYS.carCollision,
      isUnspecified: counterparty === COUNTERPARTY_KEYS.unspecified
    };
  }).sort((a, b) => (b.hospitalisations ?? -Infinity) - (a.hospitalisations ?? -Infinity));
  assertUniqueKeys(rows, d => d.counterparty, 'pedal_cyclist_counterparty.csv');

  const total = sumStrict(rows, d => d.hospitalisations);
  return rows.map(d => ({
    ...d,
    share: d.hospitalisations != null && total != null && total > 0 ? d.hospitalisations / total : null
  }));
}

// 3. age_grp_2011_vs_2021.csv ("year","age_group","hospitalisations")
export function parseAgeComparison(raw, columns = raw?.columns) {
  assertColumns(columns, ['year', 'age_group', 'hospitalisations'], 'age_grp_2011_vs_2021.csv');
  const rows = raw.map((r, i) => {
    const year = parseInteger(r.year, 'year', `row ${i + 1}`);
    const ageGroup = parseText(r.age_group);
    if (year == null) throw new Error(`Missing year at row ${i + 1} in age_grp_2011_vs_2021.csv`);
    if (ageGroup == null) throw new Error(`Missing age_group at row ${i + 1} in age_grp_2011_vs_2021.csv`);
    return {
      year,
      ageGroup,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', `${ageGroup} ${year}`)
    };
  }).sort((a, b) => {
    const orderA = AGE_ORDER.get(a.ageGroup) ?? 99;
    const orderB = AGE_ORDER.get(b.ageGroup) ?? 99;
    return orderA - orderB || a.year - b.year;
  });
  assertUniqueKeys(rows, d => `${d.ageGroup}|${d.year}`, 'age_grp_2011_vs_2021.csv');
  return rows;
}

// 4. avg_bds_age_grp.csv ("age_group","net_bed_days","hospitalisations","avg_bds")
export function parseAvgBedDaysByAge(raw, columns = raw?.columns) {
  assertColumns(columns, ['age_group', 'net_bed_days', 'hospitalisations', 'avg_bds'], 'avg_bds_age_grp.csv');
  const rows = raw.map((r, i) => {
    const ageGroup = parseText(r.age_group);
    if (ageGroup == null) throw new Error(`Missing age_group at row ${i + 1} in avg_bds_age_grp.csv`);
    return {
      ageGroup,
      netBedDays: parseInteger(r.net_bed_days, 'net_bed_days', ageGroup),
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', ageGroup),
      avgBedDays: parseNumber(r.avg_bds, 'avg_bds', ageGroup)
    };
  }).sort((a, b) => (AGE_ORDER.get(a.ageGroup) ?? 99) - (AGE_ORDER.get(b.ageGroup) ?? 99));
  assertUniqueKeys(rows, d => d.ageGroup, 'avg_bds_age_grp.csv');
  return rows;
}

// 5. age_group_cycling_participation.csv ("age_group","weekly_pct","monthly_pct","annual_pct")
export function parseAgeCyclingParticipation(raw, columns = raw?.columns) {
  assertColumns(columns, ['age_group', 'weekly_pct', 'monthly_pct', 'annual_pct'], 'age_group_cycling_participation.csv');
  const rows = raw.map((r, i) => {
    const ageGroup = parseText(r.age_group);
    if (ageGroup == null) throw new Error(`Missing age_group at row ${i + 1} in age_group_cycling_participation.csv`);
    return {
      ageGroup,
      weeklyPct: parseNumber(r.weekly_pct, 'weekly_pct', ageGroup),
      monthlyPct: parseNumber(r.monthly_pct, 'monthly_pct', ageGroup),
      annualPct: parseNumber(r.annual_pct, 'annual_pct', ageGroup),
      isOlder50Plus: ageGroup === '50+'
    };
  }).sort((a, b) => (AUSTROADS_AGE_ORDER.get(a.ageGroup) ?? 99) - (AUSTROADS_AGE_ORDER.get(b.ageGroup) ?? 99));
  assertUniqueKeys(rows, d => d.ageGroup, 'age_group_cycling_participation.csv');
  return rows;
}

// 6. state_hospitalisations_total_pedal_cyclist.csv ("state","hospitalisations","bed_days")
export function parseStateTotals(raw, columns = raw?.columns) {
  assertColumns(columns, ['state', 'hospitalisations', 'bed_days'], 'state_hospitalisations_total_pedal_cyclist.csv');
  const rows = raw.map((r, i) => {
    const state = parseText(r.state);
    if (state == null) throw new Error(`Missing state at row ${i + 1} in state_hospitalisations_total_pedal_cyclist.csv`);
    const meta = STATE_BY_CODE.get(state);
    return {
      state,
      stateName: meta ? meta.name : state,
      gridCol: meta ? meta.gridCol : null,
      gridRow: meta ? meta.gridRow : null,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', state),
      bedDays: parseInteger(r.bed_days, 'bed_days', state)
    };
  }).sort((a, b) => (b.hospitalisations ?? -Infinity) - (a.hospitalisations ?? -Infinity));
  assertUniqueKeys(rows, d => d.state, 'state_hospitalisations_total_pedal_cyclist.csv');
  return rows;
}

// 7. state_hospitalisations_trend_pedal_cyclist.csv ("year","road_user","state","hospitalisations","bed_days")
export function parseStateTrends(raw, columns = raw?.columns) {
  assertColumns(columns, ['year', 'road_user', 'state', 'hospitalisations', 'bed_days'], 'state_hospitalisations_trend_pedal_cyclist.csv');
  const rows = raw.map((r, i) => {
    const year = parseInteger(r.year, 'year', `row ${i + 1}`);
    const roadUser = parseText(r.road_user);
    const state = parseText(r.state);
    if (year == null) throw new Error(`Missing year at row ${i + 1} in state_hospitalisations_trend_pedal_cyclist.csv`);
    if (roadUser == null) throw new Error(`Missing road_user at row ${i + 1} in state_hospitalisations_trend_pedal_cyclist.csv`);
    if (state == null) throw new Error(`Missing state at row ${i + 1} in state_hospitalisations_trend_pedal_cyclist.csv`);
    return {
      year,
      roadUser,
      state,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', `${state} ${year}`),
      bedDays: parseInteger(r.bed_days, 'bed_days', `${state} ${year}`)
    };
  }).sort((a, b) => a.state.localeCompare(b.state) || a.year - b.year);
  assertUniqueKeys(rows, d => `${d.state}|${d.year}`, 'state_hospitalisations_trend_pedal_cyclist.csv');
  return rows;
}

// 8. state_hospitalisations_rate_pedal_cyclist.csv ("year","state","hosp_per_100k")
export function parseStateRates(raw, columns = raw?.columns) {
  assertColumns(columns, ['year', 'state', 'hosp_per_100k'], 'state_hospitalisations_rate_pedal_cyclist.csv');
  const rows = raw.map((r, i) => {
    const year = parseInteger(r.year, 'year', `row ${i + 1}`);
    const state = parseText(r.state);
    if (year == null) throw new Error(`Missing year at row ${i + 1} in state_hospitalisations_rate_pedal_cyclist.csv`);
    if (state == null) throw new Error(`Missing state at row ${i + 1} in state_hospitalisations_rate_pedal_cyclist.csv`);
    return {
      year,
      state,
      hospPer100k: parseNumber(r.hosp_per_100k, 'hosp_per_100k', `${state} ${year}`)
    };
  }).sort((a, b) => a.state.localeCompare(b.state) || a.year - b.year);
  assertUniqueKeys(rows, d => `${d.state}|${d.year}`, 'state_hospitalisations_rate_pedal_cyclist.csv');
  return rows;
}

// 9. state_hospitalisations_total_rate_pedal_cyclist.csv
//    ("state","hospitalisations","bed_days","person_years"|"population","avg_annual_rate_per_100k")
export function parseStateTotalRates(raw, columns = raw?.columns) {
  assertColumns(columns, ['state', 'hospitalisations', 'bed_days', 'avg_annual_rate_per_100k'], 'state_hospitalisations_total_rate_pedal_cyclist.csv');
  if (!columns.includes('person_years') && !columns.includes('population')) {
    throw new Error('state_hospitalisations_total_rate_pedal_cyclist.csv: missing person_years / population column');
  }
  const rows = raw.map((r, i) => {
    const state = parseText(r.state);
    if (state == null) throw new Error(`Missing state at row ${i + 1} in state_hospitalisations_total_rate_pedal_cyclist.csv`);
    const meta = STATE_BY_CODE.get(state);
    const popRaw = r.person_years ?? r.population;
    return {
      state,
      stateName: meta ? meta.name : state,
      gridCol: meta ? meta.gridCol : null,
      gridRow: meta ? meta.gridRow : null,
      hospitalisations: parseInteger(r.hospitalisations, 'hospitalisations', state),
      bedDays: parseInteger(r.bed_days, 'bed_days', state),
      personYears: parseInteger(popRaw, 'person_years', state),
      avgAnnualRatePer100k: parseNumber(r.avg_annual_rate_per_100k, 'avg_annual_rate_per_100k', state)
    };
  }).sort((a, b) => (b.avgAnnualRatePer100k ?? -Infinity) - (a.avgAnnualRatePer100k ?? -Infinity));
  assertUniqueKeys(rows, d => d.state, 'state_hospitalisations_total_rate_pedal_cyclist.csv');
  return rows;
}

// 10. state_cycling_participation.csv ("state","weekly_pct","monthly_pct","annual_pct")
export function parseStateCyclingParticipation(raw, columns = raw?.columns) {
  assertColumns(columns, ['state', 'weekly_pct', 'monthly_pct', 'annual_pct'], 'state_cycling_participation.csv');
  const rows = raw.map((r, i) => {
    const state = parseText(r.state);
    if (state == null) throw new Error(`Missing state at row ${i + 1} in state_cycling_participation.csv`);
    const meta = STATE_BY_CODE.get(state);
    return {
      state,
      stateName: meta ? meta.name : state,
      weeklyPct: parseNumber(r.weekly_pct, 'weekly_pct', state),
      monthlyPct: parseNumber(r.monthly_pct, 'monthly_pct', state),
      annualPct: parseNumber(r.annual_pct, 'annual_pct', state)
    };
  }).sort((a, b) => (b.weeklyPct ?? -Infinity) - (a.weeklyPct ?? -Infinity));
  assertUniqueKeys(rows, d => d.state, 'state_cycling_participation.csv');
  return rows;
}

// --- Within-workbook derived summaries (never join National and State workbooks) ---

export function buildSection1Summary(roadUserTrend) {
  const byRoadUser = new Map();
  for (const row of roadUserTrend) {
    if (!byRoadUser.has(row.roadUser)) byRoadUser.set(row.roadUser, []);
    byRoadUser.get(row.roadUser).push(row);
  }

  const orderedUsers = [
    ...ROAD_USERS.filter(u => byRoadUser.has(u)),
    ...[...byRoadUser.keys()].filter(u => !ROAD_USER_ORDER.has(u))
  ];

  const series = orderedUsers.map(roadUser => {
    const rows = byRoadUser.get(roadUser).slice().sort((a, b) => a.year - b.year);
    const byYear = new Map(rows.map(r => [r.year, r.hospitalisations]));
    const vStart = byYear.get(YEAR_RANGE.start) ?? null;
    const v2019 = byYear.get(2019) ?? null;
    const v2020 = byYear.get(2020) ?? null;
    const vEnd = byYear.get(YEAR_RANGE.end) ?? null;
    const change2011To2021 = vStart != null && vEnd != null ? vEnd - vStart : null;
    const change2019To2020 = v2019 != null && v2020 != null ? v2020 - v2019 : null;
    return {
      roadUser,
      isPrimary: roadUser === 'Pedal cyclist',
      rows,
      byYear,
      value2011: vStart,
      value2019: v2019,
      value2020: v2020,
      value2021: vEnd,
      change2011To2021,
      pctChange2011To2021: change2011To2021 != null && vStart > 0 ? change2011To2021 / vStart : null,
      change2019To2020,
      pctChange2019To2020: change2019To2020 != null && v2019 > 0 ? change2019To2020 / v2019 : null,
      total2011To2021: sumStrict(rows, r => r.hospitalisations)
    };
  });

  const years = [...new Set(roadUserTrend.map(r => r.year))].sort((a, b) => a - b);
  return { years, series };
}

export function buildSection2Summary(counterparty) {
  const total = sumStrict(counterparty, d => d.hospitalisations);
  return {
    total,
    rows: counterparty,
    nonCollision: counterparty.find(d => d.isNonCollision) ?? null,
    unspecified: counterparty.find(d => d.isUnspecified) ?? null,
    carCollision: counterparty.find(d => d.isCarCollision) ?? null
  };
}

export function buildSection3Summary(ageComparison, avgBedDaysByAge) {
  const compareByAge = new Map();
  for (const row of ageComparison) {
    if (!compareByAge.has(row.ageGroup)) compareByAge.set(row.ageGroup, {});
    compareByAge.get(row.ageGroup)[row.year] = row.hospitalisations;
  }
  const bedDaysByAge = new Map(avgBedDaysByAge.map(r => [r.ageGroup, r]));

  const byAgeGroup = AGE_GROUPS.map(ageGroup => {
    const cmp = compareByAge.get(ageGroup) ?? {};
    const bds = bedDaysByAge.get(ageGroup) ?? {};
    const hosp2011 = cmp[YEAR_RANGE.start] ?? null;
    const hosp2021 = cmp[YEAR_RANGE.end] ?? null;
    const change = hosp2011 != null && hosp2021 != null ? hosp2021 - hosp2011 : null;
    return {
      ageGroup,
      isOlder40Plus: OLDER_AGE_GROUPS.has(ageGroup),
      hosp2011,
      hosp2021,
      change,
      pctChange: change != null && hosp2011 > 0 ? change / hosp2011 : null,
      totalHospitalisations: bds.hospitalisations ?? null,
      netBedDays: bds.netBedDays ?? null,
      avgBedDays: bds.avgBedDays ?? null
    };
  });

  const hosp2011 = sumStrict(byAgeGroup, d => d.hosp2011);
  const hosp2021 = sumStrict(byAgeGroup, d => d.hosp2021);
  const totalGrowth = hosp2011 != null && hosp2021 != null ? hosp2021 - hosp2011 : null;
  const older40PlusGrowth = sumStrict(byAgeGroup.filter(d => d.isOlder40Plus), d => d.change);

  return {
    byAgeGroup,
    totals: {
      hosp2011,
      hosp2021,
      totalGrowth,
      older40PlusGrowth,
      older40PlusGrowthShare: older40PlusGrowth != null && totalGrowth != null && totalGrowth !== 0
        ? older40PlusGrowth / totalGrowth
        : null,
      totalHospitalisations: sumStrict(byAgeGroup, d => d.totalHospitalisations),
      totalNetBedDays: sumStrict(byAgeGroup, d => d.netBedDays)
    }
  };
}

export function buildSection4Summary(stateTotals, stateTrends, stateRates = [], stateTotalRates = []) {
  const trendsByState = new Map();
  for (const row of stateTrends) {
    if (!trendsByState.has(row.state)) trendsByState.set(row.state, []);
    trendsByState.get(row.state).push(row);
  }
  const ratesByState = new Map();
  for (const row of stateRates) {
    if (!ratesByState.has(row.state)) ratesByState.set(row.state, []);
    ratesByState.get(row.state).push(row);
  }
  const totalsByState = new Map(stateTotals.map(r => [r.state, r]));
  const totalRatesByState = new Map(stateTotalRates.map(r => [r.state, r]));

  const byState = STATES.map(meta => {
    const tot = totalsByState.get(meta.code);
    const totRate = totalRatesByState.get(meta.code);
    const series = (trendsByState.get(meta.code) ?? []).slice().sort((a, b) => a.year - b.year);
    const rateSeries = (ratesByState.get(meta.code) ?? []).slice().sort((a, b) => a.year - b.year);
    const byYear = new Map(series.map(r => [r.year, r.hospitalisations]));
    const rateByYear = new Map(rateSeries.map(r => [r.year, r.hospPer100k]));
    const value2011 = byYear.get(YEAR_RANGE.start) ?? null;
    const value2021 = byYear.get(YEAR_RANGE.end) ?? null;
    const change2011To2021 = value2011 != null && value2021 != null ? value2021 - value2011 : null;
    return {
      state: meta.code,
      stateName: meta.name,
      gridCol: meta.gridCol,
      gridRow: meta.gridRow,
      totalHospitalisations: tot ? tot.hospitalisations : null,
      totalBedDays: tot ? tot.bedDays : null,
      personYears: totRate ? totRate.personYears : null,
      avgAnnualRatePer100k: totRate ? totRate.avgAnnualRatePer100k : null,
      value2011,
      value2021,
      change2011To2021,
      pctChange2011To2021: change2011To2021 != null && value2011 > 0 ? change2011To2021 / value2011 : null,
      series,
      rateSeries,
      byYear,
      rateByYear
    };
  });

  return {
    byState,
    totals: {
      totalHospitalisations: sumStrict(byState, d => d.totalHospitalisations),
      totalBedDays: sumStrict(byState, d => d.totalBedDays)
    }
  };
}

// --- Async CSV loaders using D3 v7 ---

async function fetchCsv(url, parser) {
  if (!globalThis.d3?.csv) {
    throw new Error('D3 v7 is required before calling CSV loaders (ensure d3.min.js loads first).');
  }
  const raw = await globalThis.d3.csv(url);
  return parser(raw, raw.columns);
}

export const loadRoadUserTrend             = (url = DATA_URLS.roadUserTrend)             => fetchCsv(url, parseRoadUserTrend);
export const loadCounterparty              = (url = DATA_URLS.counterparty)              => fetchCsv(url, parseCounterparty);
export const loadAgeComparison             = (url = DATA_URLS.ageComparison)             => fetchCsv(url, parseAgeComparison);
export const loadAvgBedDaysByAge           = (url = DATA_URLS.avgBedDaysByAge)           => fetchCsv(url, parseAvgBedDaysByAge);
export const loadAgeCyclingParticipation   = (url = DATA_URLS.ageCyclingParticipation)   => fetchCsv(url, parseAgeCyclingParticipation);
export const loadStateTotals               = (url = DATA_URLS.stateTotals)               => fetchCsv(url, parseStateTotals);
export const loadStateTrends               = (url = DATA_URLS.stateTrends)               => fetchCsv(url, parseStateTrends);
export const loadStateRates                = (url = DATA_URLS.stateRates)                => fetchCsv(url, parseStateRates);
export const loadStateTotalRates           = (url = DATA_URLS.stateTotalRates)           => fetchCsv(url, parseStateTotalRates);
export const loadStateCyclingParticipation = (url = DATA_URLS.stateCyclingParticipation) => fetchCsv(url, parseStateCyclingParticipation);

export async function loadAustraliaGeoJson(url = DATA_URLS.australiaGeoJson) {
  if (!globalThis.d3?.json) {
    throw new Error('D3 v7 is required before calling loadAustraliaGeoJson.');
  }
  const geo = await globalThis.d3.json(url);
  if (!geo || geo.type !== 'FeatureCollection' || !Array.isArray(geo.features)) {
    throw new Error('Invalid Australia GeoJSON FeatureCollection.');
  }
  return geo;
}

// Load all 10 exported CSVs in parallel, partitioned strictly by source dataset.
export async function loadAllData(urls = DATA_URLS) {
  const [
    roadUserTrend,
    counterparty,
    ageComparison,
    avgBedDaysByAge,
    ageParticipation,
    stateTotals,
    stateTrends,
    stateRates,
    stateTotalRates,
    stateParticipation
  ] = await Promise.all([
    loadRoadUserTrend(urls.roadUserTrend),
    loadCounterparty(urls.counterparty),
    loadAgeComparison(urls.ageComparison),
    loadAvgBedDaysByAge(urls.avgBedDaysByAge),
    loadAgeCyclingParticipation(urls.ageCyclingParticipation),
    loadStateTotals(urls.stateTotals),
    loadStateTrends(urls.stateTrends),
    loadStateRates(urls.stateRates),
    loadStateTotalRates(urls.stateTotalRates),
    loadStateCyclingParticipation(urls.stateCyclingParticipation)
  ]);

  return {
    national: {
      workbook: WORKBOOKS.national,
      roadUserTrend,
      counterparty,
      ageComparison,
      avgBedDaysByAge,
      section1: buildSection1Summary(roadUserTrend),
      section2: buildSection2Summary(counterparty),
      section3: buildSection3Summary(ageComparison, avgBedDaysByAge)
    },
    state: {
      workbook: WORKBOOKS.state,
      totals: stateTotals,
      trends: stateTrends,
      rates: stateRates,
      totalRates: stateTotalRates,
      section4: buildSection4Summary(stateTotals, stateTrends, stateRates, stateTotalRates)
    },
    austroads: {
      workbook: WORKBOOKS.austroads,
      ageParticipation,
      stateParticipation
    }
  };
}

// --- Source-data validation (kept separate from chart rendering) ---

export function validateAllData(datasets) {
  const checks = [];
  const add = (section, label, pass, detail = '', level = 'warn') => {
    checks.push({ section, label, pass, detail, level });
  };

  const { national, state, austroads } = datasets;
  const expectedYears = Array.from(
    { length: YEAR_RANGE.end - YEAR_RANGE.start + 1 },
    (_, i) => YEAR_RANGE.start + i
  );

  // Section 1: road_user_trend.csv
  const s1Series = national.section1.series;
  const pcSeries = s1Series.find(s => s.roadUser === 'Pedal cyclist');
  const allModesPresent =
    s1Series.length === ROAD_USERS.length &&
    ROAD_USERS.every(u => s1Series.some(s => s.roadUser === u));
  const allModesCompleteYears =
    national.roadUserTrend.length === ROAD_USERS.length * expectedYears.length &&
    s1Series.every(s =>
      s.rows.length === expectedYears.length &&
      s.rows.every((r, i) => r.year === expectedYears[i] && r.hospitalisations != null && r.hospitalisations >= 0)
    );
  add('Section 1', 'Exactly 4 expected transport modes present', allModesPresent, `${s1Series.length} modes`, 'error');
  add('Section 1', 'Every mode covers 2011–2021 with no gaps, extras, or null counts', allModesCompleteYears, `${national.roadUserTrend.length} rows`, 'error');

  // Section 2: pedal_cyclist_counterparty.csv
  const cpNonEmpty = national.counterparty.length === 10 && national.counterparty.every(d => d.hospitalisations != null && d.hospitalisations >= 0);
  const cpReconciles = pcSeries != null && national.section2.total === pcSeries.total2011To2021;
  add('Section 2', 'Counterparty counts are complete and non-negative', cpNonEmpty, `${national.counterparty.length} categories`, 'error');
  add('Section 2', 'Counterparty total reconciles with Section 1 Pedal cyclist 2011–2021 total', cpReconciles,
    `Counterparty ${fmtInt(national.section2.total)} vs Trend ${fmtInt(pcSeries?.total2011To2021)}`, 'error');

  // Section 3: BITRE age tables + Austroads age participation
  const ageRows = national.section3.byAgeGroup;
  const ageComplete =
    national.ageComparison.length === AGE_GROUPS.length * 2 &&
    national.avgBedDaysByAge.length === AGE_GROUPS.length &&
    ageRows.every(d => d.hosp2011 != null && d.hosp2021 != null && d.netBedDays != null && d.totalHospitalisations != null && d.avgBedDays != null);
  const ageReconciles =
    pcSeries != null &&
    national.section3.totals.hosp2011 === pcSeries.value2011 &&
    national.section3.totals.hosp2021 === pcSeries.value2021 &&
    national.section3.totals.totalHospitalisations === pcSeries.total2011To2021;
  add('Section 3', 'Exactly 7 canonical BITRE age groups with complete 2011/2021 and bed-day records', ageComplete, `${ageRows.length} age bands`, 'error');
  add('Section 3', 'Age sums reconcile with Section 1 Pedal cyclist counts (National workbook)', ageReconciles, '', 'error');

  if (austroads?.ageParticipation) {
    const ap = austroads.ageParticipation;
    const apValid = ap.length === AUSTROADS_AGE_GROUPS.length && ap.every(r => AUSTROADS_AGE_ORDER.has(r.ageGroup) && r.weeklyPct != null && r.annualPct != null);
    add('Section 3', 'Austroads NCPS age participation has all 4 unjoined survey bands', apValid, `${ap.length} bands`, 'error');
  }

  // Section 4: BITRE state counts + ABS population rates + Austroads state participation
  const stateRows = state.section4.byState;
  const stateTotalsComplete =
    state.totals.length === STATES.length &&
    stateRows.every(s => s.totalHospitalisations != null && s.totalBedDays != null);
  const stateTrendsComplete =
    state.trends.length === STATES.length * expectedYears.length &&
    stateRows.every(s =>
      s.series.length === expectedYears.length &&
      s.series.every((r, i) => r.year === expectedYears[i] && r.roadUser === 'Pedal cyclist' && r.hospitalisations != null && r.bedDays != null)
    );
  const stateRatesComplete =
    (!state.rates || state.rates.length === STATES.length * expectedYears.length) &&
    (!state.totalRates || state.totalRates.length === STATES.length) &&
    stateRows.every(s => s.avgAnnualRatePer100k != null && s.rateSeries.length === expectedYears.length);
  add('Section 4', 'Exactly 8 Australian jurisdictions present in state totals & trends', stateTotalsComplete && stateTrendsComplete, `${state.trends.length} trend rows`, 'error');
  add('Section 4', 'ABS population-adjusted per-100k rates complete across 88 state-years + 8 totals', stateRatesComplete, `${state.rates?.length ?? 0} rate rows`, 'error');

  if (austroads?.stateParticipation) {
    const sp = austroads.stateParticipation;
    const spValid = sp.length === STATES.length && sp.every(r => STATE_BY_CODE.has(r.state) && r.weeklyPct != null && r.annualPct != null);
    add('Section 4', 'Austroads NCPS state participation has all 8 unjoined jurisdictions', spValid, `${sp.length} jurisdictions`, 'error');
  }

  add(
    'Guardrail',
    'National, State/ABS, and Austroads NCPS workbooks kept strictly unjoined',
    true,
    `National (${fmtInt(pcSeries?.total2011To2021)}), State/ABS (${fmtInt(state.section4.totals.totalHospitalisations)}), and Austroads NCPS (2015–2019 avg) remain separate.`,
    'note'
  );

  return {
    checks,
    blocking: checks.some(c => !c.pass && c.level === 'error')
  };
}
