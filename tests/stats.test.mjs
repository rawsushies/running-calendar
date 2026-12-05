import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isJoint, runKm, monthTotals, raceTotals, pendingCounters, daysBetween,
} from '../js/stats.js';

const A = 'Bhaz';
const B = 'Sari';
const run = (o) => ({ participants: [A, B], status: 'planned', distanceKm: 10, ...o });

test('isJoint needs two different runners', () => {
  assert.equal(isJoint(run({})), true);
  assert.equal(isJoint(run({ participants: [A] })), false);
  assert.equal(isJoint(run({ participants: [A, A] })), false);
});

test('runKm uses actual km only when done', () => {
  assert.equal(runKm(run({ actualKm: 12 })), 10);
  assert.equal(runKm(run({ status: 'done', actualKm: 12 })), 12);
  assert.equal(runKm(run({ status: 'done', actualKm: null })), 10);
});

test('monthTotals splits done and planned, ignores solo and other months', () => {
  const runs = [
    run({ date: '2026-12-01', status: 'done', distanceKm: 5 }),
    run({ date: '2026-12-10', distanceKm: 8.5 }),
    run({ date: '2026-12-11', participants: [A], distanceKm: 20 }), // solo proposal
    run({ date: '2027-01-02', distanceKm: 30 }), // other month
  ];
  const t = monthTotals(runs, '2026-12');
  assert.deepEqual(t.done, { runs: 1, km: 5 });
  assert.deepEqual(t.planned, { runs: 1, km: 8.5 });
  assert.deepEqual(t.all, { runs: 2, km: 13.5 });
  assert.deepEqual(t.proposed, { runs: 1, km: 20 }); // solo proposal counted apart
});

test('raceTotals are cumulative up to and including race day, sorted by date', () => {
  const runs = [
    run({ date: '2026-12-01', status: 'done', distanceKm: 5 }),
    run({ date: '2027-03-01', distanceKm: 10 }),
    run({ date: '2027-06-20', distanceKm: 42.2 }), // on race day
    run({ date: '2027-06-21', distanceKm: 7 }),
  ];
  const races = [
    { name: 'Late', date: '2027-06-20' },
    { name: 'Early', date: '2027-02-01' },
  ];
  const [early, late] = raceTotals(runs, races);
  assert.equal(early.race.name, 'Early');
  assert.deepEqual(early.all, { runs: 1, km: 5 });
  assert.equal(late.race.name, 'Late');
  assert.deepEqual(late.done, { runs: 1, km: 5 });
  assert.deepEqual(late.planned, { runs: 2, km: 52.2 });
});

test('pendingCounters finds suggestions against my proposals', () => {
  const runs = [
    { id: 'o', date: '2026-12-18', proposedBy: A, participants: [A] },
    { id: 'c', date: '2026-12-19', proposedBy: B, participants: [B], counterTo: 'o' },
  ];
  const mine = pendingCounters(runs, A);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].counter.id, 'c');
  assert.equal(mine[0].original.id, 'o');
  assert.equal(pendingCounters(runs, B).length, 0);
  runs[1].participants.push(A);
  assert.equal(pendingCounters(runs, A).length, 0);
});

test('daysBetween', () => {
  assert.equal(daysBetween('2026-12-05', '2026-12-18'), 13);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('parsePace accepts phone-keyboard friendly input', async () => {
  const { parsePace } = await import('../js/stats.js');
  for (const [inp, out] of [
    ['8', '8:00'], ['8:30', '8:30'], ['8.30', '8:30'], ['8,30', '8:30'], ['8 30', '8:30'],
    ['8-30', '8:30'], ['830', '8:30'], ['8.3', '8:30'], ['6:05', '6:05'], ['1015', '10:15'],
    [' 7.45 ', '7:45'], ['', ''],
  ]) assert.equal(parsePace(inp), out, `input "${inp}"`);
  for (const bad of ['8:75', 'abc', '0', '8:3:0', '12345']) assert.equal(parsePace(bad), null, `input "${bad}"`);
});
