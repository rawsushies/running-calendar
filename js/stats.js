// Pure helpers: no DOM, no storage. Unit tested in tests/stats.test.mjs.

/** A run counts as "together" once both runners are in it. */
export function isJoint(run) {
  return Array.isArray(run.participants) && new Set(run.participants).size >= 2;
}

export function isDone(run) {
  return run.status === 'done';
}

/** Km that count for a run: actual km once done (if given), else planned km. */
export function runKm(run) {
  const actual = Number(run.actualKm);
  if (isDone(run) && Number.isFinite(actual) && actual > 0) return actual;
  const planned = Number(run.distanceKm);
  return Number.isFinite(planned) && planned > 0 ? planned : 0;
}

function emptyBucket() {
  return { runs: 0, km: 0 };
}

function add(bucket, run) {
  bucket.runs += 1;
  bucket.km = round1(bucket.km + runKm(run));
}

export function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Totals of joint runs split into done and planned. */
export function totals(runs) {
  const done = emptyBucket();
  const planned = emptyBucket();
  for (const run of runs) {
    if (!isJoint(run)) continue;
    add(isDone(run) ? done : planned, run);
  }
  return {
    done,
    planned,
    all: { runs: done.runs + planned.runs, km: round1(done.km + planned.km) },
  };
}

/** Joint run totals for one month. `ym` is "YYYY-MM". */
export function monthTotals(runs, ym) {
  return totals(runs.filter((r) => typeof r.date === 'string' && r.date.startsWith(ym + '-')));
}

/**
 * Cumulative joint run totals from the very first run up to and including race day,
 * for every race, sorted by date.
 */
export function raceTotals(runs, races) {
  return [...races]
    .filter((r) => r.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((race) => ({
      race,
      ...totals(runs.filter((r) => r.date && r.date <= race.date)),
    }));
}

/**
 * Counter-proposals made by someone else against runs proposed by `me`
 * that `me` has not joined yet.
 */
export function pendingCounters(runs, me) {
  const byId = new Map(runs.map((r) => [r.id, r]));
  return runs
    .filter((r) => r.counterTo && r.proposedBy !== me && !(r.participants || []).includes(me))
    .map((counter) => ({ counter, original: byId.get(counter.counterTo) }))
    .filter(({ original }) => original && original.proposedBy === me);
}

/** Whole days from `fromISO` to `toISO` (both "YYYY-MM-DD"). */
export function daysBetween(fromISO, toISO) {
  const a = Date.UTC(...isoParts(fromISO));
  const b = Date.UTC(...isoParts(toISO));
  return Math.round((b - a) / 86400000);
}

function isoParts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m - 1, d];
}

export function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
