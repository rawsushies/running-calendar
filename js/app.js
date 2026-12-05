import { createStore } from './store.js';
import {
  isJoint, isDone, runKm, monthTotals, raceTotals, pendingCounters, daysBetween, toISO, round1, parsePace,
} from './stats.js';

const ME_KEY = 'calenderify:me';
const RUN_TYPES = ['Easy', 'Long run', 'Tempo', 'Intervals', 'Recovery', 'Race pace'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const $ = (sel) => document.querySelector(sel);
const dialog = $('#dialog');
const dialogBody = $('#dialog-body');

let store;
let data = { runs: [], races: [], settings: { runners: ['Me', 'Friend'] } };
let me = localStorage.getItem(ME_KEY); // 'a' | 'b'
let view = startOfMonth(new Date());
let openRender = null; // re-render function of the open dialog, for live updates

/* ---------- helpers ---------- */

function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function ym(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function today() { return toISO(new Date()); }
function nameOf(key) { return data.settings.runners[key === 'b' ? 1 : 0] || (key === 'b' ? 'Friend' : 'Me'); }
function other(key) { return key === 'a' ? 'b' : 'a'; }
function runById(id) { return data.runs.find((r) => r.id === id); }
function runsOn(iso) {
  return data.runs.filter((r) => r.date === iso).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', opts);
}

function fmtKm(km) { return `${round1(km)} km`; }

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
}

async function act(fn, okMsg) {
  try {
    await fn();
    if (okMsg) toast(okMsg);
  } catch (err) {
    console.error(err);
    toast(`Couldn't save: ${err.message || err}`);
  }
}

function openDialog(render) {
  openRender = render;
  render();
  if (!dialog.open) dialog.showModal();
}

function closeDialog() {
  openRender = null;
  if (dialog.open) dialog.close();
}

dialog.addEventListener('close', () => { openRender = null; });
dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });

/* ---------- top bar ---------- */

function renderWhoami() {
  $('#whoami').innerHTML = ['a', 'b'].map((k) => `
    <button type="button" class="seg-btn runner-${k} ${me === k ? 'on' : ''}" data-me="${k}" aria-pressed="${me === k}">
      ${esc(nameOf(k))}
    </button>`).join('');
  document.querySelectorAll('[data-runner]').forEach((el) => { el.textContent = nameOf(el.dataset.runner) + (el.dataset.suffix || ''); });
}

$('#whoami').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-me]');
  if (!btn) return;
  me = btn.dataset.me;
  localStorage.setItem(ME_KEY, me);
  renderAll();
});

/* ---------- inbox (counter-proposals waiting for me) ---------- */

function renderInbox() {
  const box = $('#inbox');
  if (!me) { box.innerHTML = ''; return; }
  const items = pendingCounters(data.runs, me);
  const invites = data.runs.filter((r) => r.proposedBy !== me && !r.counterTo
    && !(r.participants || []).includes(me) && r.date >= today());
  const html = [];
  for (const { counter, original } of items) {
    html.push(`
      <div class="notice notice-counter">
        <div><strong>${esc(nameOf(counter.proposedBy))}</strong> can't make ${esc(fmtDate(original.date))}.
          Suggested <strong>${esc(fmtDate(counter.date))}</strong> instead (${esc(fmtKm(runKm(counter)))}${counter.location ? ' · ' + esc(counter.location) : ''}).</div>
        <div class="notice-actions">
          <button class="btn btn-primary btn-small" data-accept="${counter.id}">Remove mine &amp; join</button>
          <button class="btn btn-ghost btn-small" data-view="${counter.id}">View</button>
        </div>
      </div>`);
  }
  for (const r of invites.slice(0, 3)) {
    html.push(`
      <div class="notice">
        <div><strong>${esc(nameOf(r.proposedBy))}</strong> wants to run ${esc(fmtKm(runKm(r)))} on <strong>${esc(fmtDate(r.date))}</strong>${r.location ? ' at ' + esc(r.location) : ''}.</div>
        <div class="notice-actions">
          <button class="btn btn-primary btn-small" data-join="${r.id}">Join</button>
          <button class="btn btn-ghost btn-small" data-view="${r.id}">View</button>
        </div>
      </div>`);
  }
  box.innerHTML = html.join('');
}

$('#inbox').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.accept) acceptCounter(runById(t.dataset.accept));
  if (t.dataset.join) joinRun(runById(t.dataset.join));
  if (t.dataset.view) showRun(t.dataset.view);
});

/* ---------- month ---------- */

function renderMonth() {
  $('#month-title').textContent = view.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  const t = monthTotals(data.runs, ym(view));
  $('#month-stats').innerHTML = `
    <div class="stat stat-done"><span class="stat-label">Ran together</span>
      <span class="stat-num">${round1(t.done.km)}<small> km</small></span>
      <span class="stat-sub">${t.done.runs} run${t.done.runs === 1 ? '' : 's'}</span></div>
    <div class="stat stat-planned"><span class="stat-label">Planned together</span>
      <span class="stat-num">${round1(t.planned.km)}<small> km</small></span>
      <span class="stat-sub">${t.planned.runs} run${t.planned.runs === 1 ? '' : 's'}</span></div>
    <div class="stat stat-proposed"><span class="stat-label">Proposed</span>
      <span class="stat-num">${round1(t.proposed.km)}<small> km</small></span>
      <span class="stat-sub">${t.proposed.runs} waiting to be joined</span></div>
    <div class="stat stat-total"><span class="stat-label">Month total</span>
      <span class="stat-num">${round1(t.all.km)}<small> km</small></span>
      <span class="stat-sub">${t.all.runs} run${t.all.runs === 1 ? '' : 's'}</span></div>`;

  const first = view;
  const offset = (first.getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const todayISO = today();
  const raceDates = new Map(data.races.map((r) => [r.date, r]));

  let html = DOW.map((d) => `<div class="dow" role="columnheader">${d}</div>`).join('');
  for (let i = 0; i < cells; i++) {
    const date = new Date(first.getFullYear(), first.getMonth(), 1 - offset + i);
    const iso = toISO(date);
    const inMonth = date.getMonth() === first.getMonth();
    const race = raceDates.get(iso);
    const chips = runsOn(iso).map(chipHTML).join('');
    html += `
      <div class="day ${inMonth ? '' : 'out'} ${iso === todayISO ? 'today' : ''} ${iso < todayISO ? 'past' : ''} ${race ? 'race-day' : ''}"
           role="gridcell" data-date="${iso}" tabindex="${inMonth ? 0 : -1}" aria-label="${esc(fmtDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }))}">
        <span class="day-num">${date.getDate()}</span>
        ${race ? `<span class="race-flag" title="${esc(race.name)}">🏁 ${esc(race.name)}</span>` : ''}
        <div class="chips">${chips}</div>
      </div>`;
  }
  $('#calendar').innerHTML = html;
}

function chipHTML(r) {
  const joint = isJoint(r);
  const cls = joint ? 'chip-joint' : `chip-solo runner-${r.proposedBy}`;
  const label = joint ? 'Together' : nameOf(r.proposedBy);
  const counter = r.counterTo ? ' ↺' : '';
  return `<button type="button" class="chip ${cls} ${isDone(r) ? 'done' : ''}" data-run="${r.id}"
    aria-label="${esc(`${label}, ${fmtKm(runKm(r))}${isDone(r) ? ', done' : ''}`)}">
    ${isDone(r) ? '<span class="chip-check">✓ </span>' : ''}${esc(String(round1(runKm(r))))}k<span class="chip-who"> ${esc(label)}${counter}</span></button>`;
}

$('#calendar').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-run]');
  if (chip) { showRun(chip.dataset.run); return; }
  const day = e.target.closest('[data-date]');
  if (day) showDay(day.dataset.date);
});
$('#calendar').addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.day')) {
    e.preventDefault();
    showDay(e.target.dataset.date);
  }
});

$('#prev-month').onclick = () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); renderMonth(); };
$('#next-month').onclick = () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); renderMonth(); };
$('#today-btn').onclick = () => { view = startOfMonth(new Date()); renderMonth(); };

/* ---------- races ---------- */

function renderRaces() {
  const todayISO = today();
  const rows = raceTotals(data.runs, data.races);
  if (!rows.length) {
    $('#races').innerHTML = `<p class="empty">No races yet. Add the next one you're both running.</p>`;
    return;
  }
  const maxKm = Math.max(1, ...rows.map((r) => r.all.km));
  $('#races').innerHTML = rows.map(({ race, done, planned, proposed, all }) => {
    const days = daysBetween(todayISO, race.date);
    const when = days > 0 ? `${days} day${days === 1 ? '' : 's'} to go` : days === 0 ? 'Race day!' : 'Finished';
    const donePct = (done.km / maxKm) * 100;
    const planPct = (planned.km / maxKm) * 100;
    return `
      <article class="race ${days < 0 ? 'race-past' : ''}">
        <header class="race-head">
          <div>
            <h3>${esc(race.name)}</h3>
            <p class="race-meta">${esc(fmtDate(race.date, { day: 'numeric', month: 'short', year: 'numeric' }))}${race.distance ? ' · ' + esc(race.distance) : ''}</p>
          </div>
          <span class="badge ${race.confirmed ? 'badge-ok' : 'badge-warn'}">${race.confirmed ? 'Confirmed' : 'Date TBC'}</span>
        </header>
        <div class="race-total"><span class="race-km">${round1(all.km)}</span> km together · ${all.runs} run${all.runs === 1 ? '' : 's'}</div>
        <div class="bar" role="img" aria-label="${esc(`${fmtKm(done.km)} done, ${fmtKm(planned.km)} planned`)}">
          <span class="bar-done" style="width:${donePct}%"></span><span class="bar-plan" style="width:${planPct}%"></span>
        </div>
        <div class="race-split"><span><i class="dot dot-joint"></i>${fmtKm(done.km)} done</span><span><i class="dot dot-plan"></i>${fmtKm(planned.km)} planned</span>${proposed.km ? `<span><i class="dot dot-prop"></i>${fmtKm(proposed.km)} proposed</span>` : ''}<span class="race-when">${when}</span></div>
        <button type="button" class="link-btn" data-edit-race="${race.id}">Edit</button>
      </article>`;
  }).join('');
}

$('#races').addEventListener('click', (e) => {
  const b = e.target.closest('[data-edit-race]');
  if (b) showRaceForm(data.races.find((r) => r.id === b.dataset.editRace));
});
$('#add-race-btn').onclick = () => showRaceForm(null);

function showRaceForm(race) {
  openDialog(() => {
    dialogBody.innerHTML = `
      <form class="form" id="race-form">
        <h2>${race ? 'Edit race' : 'Add a race'}</h2>
        <label>Race name<input name="name" required maxlength="60" value="${esc(race?.name)}" placeholder="e.g. Jakim 2027"></label>
        <div class="row">
          <label>Race day<input type="date" name="date" required value="${esc(race?.date)}"></label>
          <label>Distance<input name="distance" maxlength="30" value="${esc(race?.distance)}" placeholder="Marathon, 21K…"></label>
        </div>
        <label class="check"><input type="checkbox" name="confirmed" ${race?.confirmed ? 'checked' : ''}> Date is confirmed by the organiser</label>
        <div class="actions">
          ${race ? '<button type="button" class="btn btn-danger" id="del-race">Delete race</button>' : ''}
          <span class="spacer"></span>
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary">${race ? 'Save race' : 'Add race'}</button>
        </div>
      </form>`;
    const f = $('#race-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const payload = { name: v.name.trim(), date: v.date, distance: v.distance.trim(), confirmed: f.confirmed.checked };
      closeDialog();
      act(() => (race ? store.updateRace(race.id, payload) : store.addRace(payload)), race ? 'Race updated' : 'Race added');
    };
    $('#del-race')?.addEventListener('click', () => {
      if (!confirm(`Delete ${race.name}? Your runs stay.`)) return;
      closeDialog();
      act(() => store.deleteRace(race.id), 'Race deleted');
    });
  });
}

/* ---------- day & run dialogs ---------- */

function requireMe() {
  if (me) return true;
  showWhoPicker();
  return false;
}

function showDay(iso) {
  const runs = runsOn(iso);
  if (!runs.length) { showRunForm({ date: iso }); return; }
  openDialog(() => {
    const list = runsOn(iso);
    dialogBody.innerHTML = `
      <div class="form">
        <h2>${esc(fmtDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
        <div class="day-list">${list.map((r) => `
          <button type="button" class="day-item" data-run="${r.id}">
            ${chipHTML(r).replace('<button', '<span').replace('</button>', '</span>')}
            <span>${esc(r.type || 'Run')}${r.time ? ' · ' + esc(r.time) : ''}${r.location ? ' · ' + esc(r.location) : ''}</span>
          </button>`).join('')}</div>
        <div class="actions"><span class="spacer"></span>
          <button type="button" class="btn btn-ghost" data-close>Close</button>
          <button type="button" class="btn btn-primary" id="propose-here">Propose a run</button></div>
      </div>`;
    dialogBody.querySelectorAll('.day-item').forEach((b) => { b.onclick = () => showRun(b.dataset.run); });
    $('#propose-here').onclick = () => showRunForm({ date: iso });
  });
}

function showRun(id) {
  openDialog(() => {
    const r = runById(id);
    if (!r) { closeDialog(); return; }
    const parts = r.participants || [];
    const joined = parts.includes(me);
    const joint = isJoint(r);
    const mineAsProposer = r.proposedBy === me;
    const counters = data.runs.filter((x) => x.counterTo === r.id);
    const original = r.counterTo ? runById(r.counterTo) : null;
    const canAcceptCounter = original && original.proposedBy === me && !joined;
    const past = r.date <= today();

    const buttons = [];
    if (me && canAcceptCounter) buttons.push(`<button class="btn btn-primary" data-a="accept">Remove mine &amp; join</button>`);
    else if (me && !joined) buttons.push(`<button class="btn btn-primary" data-a="join">Join this run</button>`);
    if (me && !joined) buttons.push(`<button class="btn" data-a="counter">Can't make it: suggest another date</button>`);
    if (me && joint && !isDone(r) && past) buttons.push(`<button class="btn btn-primary" data-a="done">Mark as done</button>`);
    if (me && isDone(r)) buttons.push(`<button class="btn" data-a="undone">Not done after all</button>`);
    if (me && joined) buttons.push(`<button class="btn" data-a="edit">Edit</button>`);
    if (me && joined && joint) buttons.push(`<button class="btn btn-ghost" data-a="leave">I can't make it anymore</button>`);
    if (me && mineAsProposer && !joint) buttons.push(`<button class="btn btn-danger" data-a="withdraw">Withdraw proposal</button>`);

    dialogBody.innerHTML = `
      <div class="form run-detail">
        <p class="eyebrow">${joint ? '<span class="pill pill-joint">Together</span>' : `<span class="pill runner-${esc(r.proposedBy)}">Proposed by ${esc(nameOf(r.proposedBy))}</span>`}
          ${isDone(r) ? '<span class="pill pill-done">✓ Done</span>' : ''}</p>
        <h2>${esc(r.type || 'Run')} · ${esc(fmtDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
        <dl class="facts">
          <div><dt>Distance</dt><dd>${esc(fmtKm(r.distanceKm || 0))}${isDone(r) && r.actualKm ? ` <small>(ran ${esc(fmtKm(r.actualKm))})</small>` : ''}</dd></div>
          <div><dt>Target pace</dt><dd>${r.paceTarget ? esc(r.paceTarget) + ' /km' : '—'}</dd></div>
          <div><dt>Start</dt><dd>${esc(r.time || '—')}</dd></div>
          <div><dt>Location</dt><dd>${esc(r.location || '—')}</dd></div>
        </dl>
        ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
        <p class="who">Going: ${parts.map((p) => `<span class="pill runner-${esc(p)}">${esc(nameOf(p))}</span>`).join(' ') || '—'}</p>
        ${original ? `<p class="link-line">↺ Suggested instead of <button type="button" class="link-btn" data-goto="${original.id}">${esc(fmtDate(original.date))}</button></p>` : ''}
        ${counters.map((c) => `<p class="link-line">↪ ${esc(nameOf(c.proposedBy))} suggested <button type="button" class="link-btn" data-goto="${c.id}">${esc(fmtDate(c.date))}</button> instead</p>`).join('')}
        ${!me ? '<p class="hint">Pick who you are at the top to join or propose.</p>' : ''}
        <div class="actions stack">${buttons.join('')}<button type="button" class="btn btn-ghost" data-close>Close</button></div>
      </div>`;

    dialogBody.querySelectorAll('[data-goto]').forEach((b) => { b.onclick = () => showRun(b.dataset.goto); });
    dialogBody.querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'join') joinRun(r);
        if (a === 'accept') acceptCounter(r);
        if (a === 'counter') showRunForm({ ...r, id: undefined, date: '', counterTo: r.id });
        if (a === 'edit') showRunForm(r);
        if (a === 'done') showDoneForm(r);
        if (a === 'undone') act(() => store.updateRun(r.id, { status: 'planned', actualKm: null }), 'Back to planned');
        if (a === 'leave') act(() => store.updateRun(r.id, {
          participants: parts.filter((p) => p !== me),
          proposedBy: r.proposedBy === me ? other(me) : r.proposedBy,
        }), `Left the run. It's ${nameOf(other(me))}'s proposal now`);
        if (a === 'withdraw') {
          if (!confirm('Withdraw this proposal?')) return;
          closeDialog();
          act(() => store.deleteRun(r.id), 'Proposal withdrawn');
        }
      };
    });
  });
}

function joinRun(r) {
  if (!r || !requireMe()) return;
  const parts = Array.from(new Set([...(r.participants || []), me]));
  act(() => store.updateRun(r.id, { participants: parts }), `You're in! ${fmtDate(r.date)}, together 🤝`);
}

/** The flow from the brief: drop my original proposal and join the date they suggested. */
function acceptCounter(counter) {
  if (!counter || !requireMe()) return;
  const original = runById(counter.counterTo);
  act(async () => {
    await store.updateRun(counter.id, {
      participants: Array.from(new Set([...(counter.participants || []), me])),
      counterTo: null,
    });
    if (original && original.proposedBy === me && !isJoint(original)) await store.deleteRun(original.id);
  }, `Moved to ${fmtDate(counter.date)}, running together 🤝`);
}

function showRunForm(run) {
  if (!requireMe()) return;
  const editing = Boolean(run.id);
  const counterOf = run.counterTo && !editing ? runById(run.counterTo) : null;
  openDialog(() => {
    dialogBody.innerHTML = `
      <form class="form" id="run-form">
        <h2>${editing ? 'Edit run' : counterOf ? 'Suggest another date' : 'Propose a run'}</h2>
        ${counterOf ? `<p class="hint">${esc(nameOf(counterOf.proposedBy))} proposed ${esc(fmtDate(counterOf.date))}. Pick a date that works for you. Details are copied over, so change anything you like.</p>` : ''}
        <div class="row">
          <label>Date<input type="date" name="date" required value="${esc(run.date)}"></label>
          <label>Start time<input type="time" name="time" value="${esc(run.time)}"></label>
        </div>
        <div class="row">
          <label>Distance (km)<input type="number" name="distanceKm" required min="0.5" max="100" step="0.1" inputmode="decimal" value="${esc(run.distanceKm)}" placeholder="10"></label>
          <label>Target pace (min/km)<input name="paceTarget" maxlength="6" inputmode="decimal" autocomplete="off" value="${esc(run.paceTarget)}" placeholder="6:30 or 6.30"></label>
        </div>
        <div class="row">
          <label>Run type<select name="type">${RUN_TYPES.map((t) => `<option ${t === (run.type || 'Easy') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>Location<input name="location" maxlength="80" value="${esc(run.location)}" placeholder="GBK, Senayan"></label>
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="300" placeholder="Meet at gate 5, bring gels…">${esc(run.notes)}</textarea></label>
        <div class="actions"><span class="spacer"></span>
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary">${editing ? 'Save changes' : counterOf ? 'Send suggestion' : 'Propose run'}</button></div>
      </form>`;
    const f = $('#run-form');
    const pace = f.paceTarget;
    const checkPace = () => {
      const p = parsePace(pace.value);
      pace.setCustomValidity(p === null ? 'Type minutes and seconds per km, e.g. 6.30 or 630' : '');
      return p;
    };
    pace.addEventListener('input', checkPace);
    pace.addEventListener('blur', () => { const p = checkPace(); if (p) pace.value = p; });
    f.onsubmit = (e) => {
      e.preventDefault();
      const paceValue = checkPace();
      if (paceValue === null) { pace.reportValidity(); return; }
      const v = Object.fromEntries(new FormData(f));
      if (counterOf && v.date === counterOf.date) { toast('Pick a different date from the original'); return; }
      const payload = {
        date: v.date,
        time: v.time,
        distanceKm: Number(v.distanceKm),
        paceTarget: paceValue,
        type: v.type,
        location: v.location.trim(),
        notes: v.notes.trim(),
      };
      closeDialog();
      if (editing) {
        act(() => store.updateRun(run.id, payload), 'Run updated');
      } else {
        act(() => store.addRun({
          ...payload,
          proposedBy: me,
          participants: [me],
          counterTo: counterOf ? counterOf.id : null,
          status: 'planned',
          actualKm: null,
        }), counterOf ? `Suggested ${fmtDate(v.date)} to ${nameOf(counterOf.proposedBy)}` : `Proposed ${fmtDate(v.date)}. Waiting for ${nameOf(other(me))}`);
        view = startOfMonth(new Date(v.date + 'T00:00'));
      }
    };
  });
}

function showDoneForm(r) {
  openDialog(() => {
    dialogBody.innerHTML = `
      <form class="form" id="done-form">
        <h2>Nice run! 🎉</h2>
        <label>How far did you actually go? (km)<input type="number" name="actualKm" min="0.1" max="100" step="0.01" inputmode="decimal" value="${esc(r.distanceKm)}" required></label>
        <div class="actions"><span class="spacer"></span>
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary">Mark as done</button></div>
      </form>`;
    const f = $('#done-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const km = Number(new FormData(f).get('actualKm'));
      closeDialog();
      act(() => store.updateRun(r.id, { status: 'done', actualKm: km }), `${fmtKm(km)} logged together`);
    };
  });
}

/* ---------- who am I / settings ---------- */

function showWhoPicker() {
  openDialog(() => {
    dialogBody.innerHTML = `
      <div class="form who-picker">
        <h2>Who's running?</h2>
        <p class="hint">This device will remember you. You can switch any time at the top.</p>
        <div class="who-choices">${['a', 'b'].map((k) => `
          <button type="button" class="who-choice runner-${k}" data-pick="${k}"><span class="avatar">${esc(nameOf(k).slice(0, 1).toUpperCase())}</span>${esc(nameOf(k))}</button>`).join('')}</div>
        <button type="button" class="link-btn" id="rename-link">Change names</button>
      </div>`;
    dialogBody.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => { me = b.dataset.pick; localStorage.setItem(ME_KEY, me); closeDialog(); renderAll(); };
    });
    $('#rename-link').onclick = showSettings;
  });
}

function showSettings() {
  openDialog(() => {
    dialogBody.innerHTML = `
      <form class="form" id="settings-form">
        <h2>Runner names</h2>
        <p class="hint">Names update everywhere, past runs included.</p>
        <label>Runner 1<input name="a" required maxlength="20" value="${esc(nameOf('a'))}"></label>
        <label>Runner 2<input name="b" required maxlength="20" value="${esc(nameOf('b'))}"></label>
        <p class="hint small">Storage: ${store.mode === 'firebase' ? 'Firebase (shared live)' : 'This browser only. Add your Firebase config to share (see README)'}.</p>
        <div class="actions"><span class="spacer"></span>
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary">Save names</button></div>
      </form>`;
    const f = $('#settings-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      closeDialog();
      act(() => store.saveSettings({ runners: [v.a.trim(), v.b.trim()] }), 'Names saved');
    };
  });
}

$('#settings-btn').onclick = showSettings;
dialogBody.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeDialog(); });

/* ---------- boot ---------- */

function renderAll() {
  renderWhoami();
  renderInbox();
  renderMonth();
  renderRaces();
  if (openRender) openRender();
}

async function boot() {
  try {
    store = await createStore();
  } catch (err) {
    console.error(err);
    $('#foot').textContent = `Couldn't connect to Firebase: ${err.message}. Check js/firebase-config.js and your Firestore rules.`;
    return;
  }
  $('#foot').innerHTML = store.mode === 'firebase'
    ? 'Synced live with Firebase'
    : 'Demo mode: saved in this browser only. Add your Firebase config to share with your running buddy.';
  store.subscribe((snap) => { data = snap; renderAll(); });
  if (me !== 'a' && me !== 'b') { me = null; showWhoPicker(); }
}

boot();
