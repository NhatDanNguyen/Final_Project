(() => {
    'use strict';
    const root = document.querySelector('.bd-page');
    if (!root)
        return;
    document.documentElement.classList.add('bd-enhanced');
    const steps = [...document.querySelectorAll('[data-bd-step]')];
    const panels = [...document.querySelectorAll('[data-bd-panel]')];
    const dots = [...document.querySelectorAll('.bd-stage-dots > span')];
    const counter = document.getElementById('bd-stage-count');
    let activeStep = -1;
    function activate(index) {
        if (!Number.isInteger(index) || index < 0 || index >= panels.length || index === activeStep)
            return;
        activeStep = index;
        steps.forEach((el, i) => el.classList.toggle('is-active', i === index));
        panels.forEach((el, i) => el.classList.toggle('is-active', i === index));
        dots.forEach((el, i) => el.classList.toggle('is-active', i === index));
        if (counter)
            counter.textContent = `${String(index + 1).padStart(2, '0')} / 04`;
    }
    activate(0);
    if (typeof window.scrollama === 'function') {
        const scroller = window.scrollama();
        scroller.setup({ step: '#bd-scrolly [data-bd-step]', offset: 0.45, debug: false })
            .onStepEnter((response) => activate(response.index));
        window.addEventListener('resize', () => scroller.resize(), { passive: true });
    }
    else if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(entries => {
            const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
            if (visible.length)
                activate(steps.indexOf(visible[0].target));
        }, { rootMargin: '-35% 0px -35% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] });
        steps.forEach(step => observer.observe(step));
    }
    const btnCounts = document.getElementById('bd-show-counts');
    const btnRates = document.getElementById('bd-show-rates');
    const compare = {
        vicValue: document.getElementById('bd-vic-value'), actValue: document.getElementById('bd-act-value'),
        vicBar: document.getElementById('bd-vic-bar'), actBar: document.getElementById('bd-act-bar'),
        conclusion: document.getElementById('bd-compare-conclusion'),
        explanation: document.getElementById('bd-compare-explanation'),
        source: document.getElementById('bd-compare-source')
    };
    const data = { count: { Vic: 2695, ACT: 333 }, rate: null };
    const integer = n => new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 }).format(n);
    const decimal = n => new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    function parseCsv(text) {
        const rows = text.trim().replace(/^\uFEFF/, '').split(/\r?\n/);
        function cells(line) {
            const values = [];
            let value = '', quoted = false;
            for (let i = 0; i < line.length; i++) {
                const ch = line[i];
                if (ch === '"') {
                    if (quoted && line[i + 1] === '"') {
                        value += '"';
                        i++;
                    }
                    else {
                        quoted = !quoted;
                    }
                }
                else if (ch === ',' && !quoted) {
                    values.push(value);
                    value = '';
                }
                else {
                    value += ch;
                }
            }
            values.push(value);
            return values;
        }
        const headers = cells(rows.shift());
        return rows.filter(Boolean).map(line => Object.fromEntries(cells(line).map((v, i) => [headers[i], v])));
    }
    let view = 'count';
    function showComparison(mode) {
        view = mode;
        const values = mode === 'count' ? data.count : data.rate;
        if (!values)
            return;
        const max = Math.max(values.Vic, values.ACT);
        compare.vicValue.textContent = mode === 'count' ? integer(values.Vic) : decimal(values.Vic);
        compare.actValue.textContent = mode === 'count' ? integer(values.ACT) : decimal(values.ACT);
        compare.vicBar.style.width = `${(values.Vic / max) * 100}%`;
        compare.actBar.style.width = `${(values.ACT / max) * 100}%`;
        btnCounts.classList.toggle('is-selected', mode === 'count');
        btnRates.classList.toggle('is-selected', mode === 'rate');
        btnCounts.setAttribute('aria-pressed', String(mode === 'count'));
        btnRates.setAttribute('aria-pressed', String(mode === 'rate'));
        compare.conclusion.textContent = mode === 'count'
            ? 'Victoria recorded more admissions in total.'
            : 'The ACT recorded more admissions per 100,000 residents.';
        compare.explanation.textContent = mode === 'count'
            ? 'Raw counts help describe hospital workload, but population size and cycling activity can affect the totals.'
            : 'Dividing by resident population changes the comparison. This still cannot tell us the risk for an individual cyclist.';
    }
    const countsPromise = fetch('../data/exports/state_hospitalisations_trend_pedal_cyclist.csv')
        .then(r => { if (!r.ok)
        throw new Error(`HTTP ${r.status}`); return r.text(); })
        .then(t => {
        const rows = parseCsv(t);
        const year = rows.filter(row => row.year === '2021');
        const vic = year.find(row => row.state === 'Vic');
        const act = year.find(row => row.state === 'ACT');
        if (!vic || !act)
            throw new Error('State records not found');
        data.count = { Vic: Number(vic.hospitalisations), ACT: Number(act.hospitalisations) };
        showComparison(view);
    });
    const ratesPromise = fetch('../data/exports/state_hospitalisations_rate_pedal_cyclist.csv')
        .then(r => { if (!r.ok)
        throw new Error(`HTTP ${r.status}`); return r.text(); })
        .then(t => {
        const rows = parseCsv(t).filter(row => row.year === '2021');
        const vic = rows.find(row => row.state === 'Vic');
        const act = rows.find(row => row.state === 'ACT');
        if (!vic || !act)
            throw new Error('Rate records not found');
        const parsed = { Vic: Number(vic.hosp_per_100k), ACT: Number(act.hosp_per_100k) };
        if (!Number.isFinite(parsed.Vic) || !Number.isFinite(parsed.ACT))
            throw new Error('Invalid rates');
        data.rate = parsed;
    });
    Promise.allSettled([countsPromise, ratesPromise]).then(results => {
        if (results[1].status === 'rejected') {
            btnRates.disabled = true;
            btnRates.title = 'The KNIME v2 rate export is missing or invalid';
            compare.source.textContent = 'Population-rate comparison is unavailable. Copy the supplied KNIME v2 rate CSV into data/exports to enable it.';
        }
        if (results[0].status === 'rejected') {
            btnCounts.title = 'Showing source-checked fallback counts. The original CSV could not be loaded';
        }
    });
    btnCounts.addEventListener('click', () => showComparison('count'));
    btnRates.addEventListener('click', () => showComparison('rate'));
    const messages = [
        'Correct. The national export records 5,391 cyclist hospitalisations in 2011 and 8,163 in 2021. That describes a change in admissions, not an individual risk rate.',
        'Correct. A high count is not proof of worse roads. Population, cycling exposure and reporting practices could all contribute to the difference.',
        'Correct. Non-collision is a recorded incident category, not proof that a cyclist was definitely alone in every case.'
    ];
    const misses = [
        'The records do support this statement: 8,163 hospitalisations were recorded in 2021 versus 5,391 in 2011.',
        'The hospitalisation dataset does not assess the quality or safety of roads in Victoria. More information would be needed.',
        'The incident code cannot establish the presence or absence of every other road user in the incident.'
    ];
    const answered = new Map();
    document.querySelectorAll('.bd-quiz-card').forEach((card, index) => {
        const feedback = card.querySelector('.bd-quiz-feedback');
        card.querySelectorAll('button[data-choice]').forEach(btn => btn.addEventListener('click', () => {
            const correct = btn.dataset.choice === card.dataset.answer;
            answered.set(index, correct);
            card.classList.toggle('is-correct', correct);
            card.classList.toggle('is-incorrect', !correct);
            card.querySelectorAll('button').forEach(b => {
                b.classList.toggle('is-picked', b === btn);
                b.setAttribute('aria-pressed', String(b === btn));
            });
            feedback.hidden = false;
            feedback.textContent = (correct ? '✓ ' : '↻ ') + (correct ? messages[index] : misses[index]);
            const total = answered.size;
            const score = [...answered.values()].filter(Boolean).length;
            document.getElementById('bd-quiz-summary').textContent = total === 3
                ? `${score} of 3 interpretations correct. The key is separating what the records show from what they cannot establish.`
                : `${total} of 3 claims explored. Keep going.`;
        }));
    });
})();
