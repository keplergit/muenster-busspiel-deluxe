import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceQueue, GAP_MS } from '../src/voiceQueue.js';

/** Every clip takes 1000 ms unless `len` says otherwise. `ready` = time from which a clip is loaded. */
function setup({ len = {}, ready = {} } = {}) {
  let t = 0;
  const log = [];
  const fades = [];
  const q = createVoiceQueue({
    now: () => t,
    start(id) {
      if ((ready[id] ?? 0) > t) return null;
      const ms = len[id] ?? 1000;
      if (!ms) return 0;
      const open = log.at(-1);
      assert.ok(!open || open.end <= t, `${id} starts while ${open?.id} is speaking`);
      log.push({ id, at: t, end: t + ms });
      return ms;
    },
    fadeOut(ms) {
      fades.push(t);
      log.at(-1).end = Math.min(log.at(-1).end, t + ms);
    }
  });
  const run = (ms) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      q.tick();
    }
  };
  return { q, log, fades, run, said: () => log.map((l) => l.id) };
}

test('the clips of one sentence follow each other with a short pause', () => {
  const { q, log, run } = setup();
  q.push({ ids: ['a', 'b', 'c'] });
  run(4000);
  assert.deepEqual(log.map((l) => l.id), ['a', 'b', 'c']);
  for (let i = 1; i < log.length; i++) {
    const gap = log[i].at - log[i - 1].end;
    assert.ok(gap >= GAP_MS && gap <= GAP_MS + 20, `gap ${gap}`);
  }
  assert.equal(q.speaking, false);
});

test('a red light interrupts softly and nothing old comes afterwards', () => {
  const { q, fades, run, said } = setup();
  q.push({ ids: ['next'] });
  q.push({ ids: ['praise'] });
  run(300);
  q.push({ ids: ['red'], cls: 'urgent' });
  run(5000);
  assert.deepEqual(said(), ['next', 'red']);
  assert.equal(fades.length, 1);
});

test('a word that is nearly finished is not cut, but the rest of the sentence is dropped', () => {
  const { q, fades, run, said } = setup();
  q.push({ ids: ['a', 'b'] });
  run(800);
  q.push({ ids: ['red'], cls: 'urgent' });
  run(3000);
  assert.deepEqual(said(), ['a', 'red']);
  assert.equal(fades.length, 0);
});

test('announcements wait for each other, answers to a tap make room', () => {
  const { q, fades, run, said } = setup();
  q.push({ ids: ['tap'], cls: 'ambient' });
  run(200);
  q.push({ ids: ['one'] });
  q.push({ ids: ['two'] });
  run(4000);
  assert.deepEqual(said(), ['tap', 'one', 'two']);
  assert.equal(fades.length, 1);
});

test('hints and answers never disturb an announcement', () => {
  const { q, run, said } = setup();
  q.push({ ids: ['next'] });
  assert.equal(q.push({ ids: ['help'], cls: 'hint' }), false);
  assert.equal(q.push({ ids: ['rain'], cls: 'ambient' }), false);
  run(3000);
  assert.deepEqual(said(), ['next']);
});

test('hammering on buttons: the latest answer wins, no backlog', () => {
  const { q, log, run } = setup();
  for (let i = 0; i < 50; i++) {
    q.push({ ids: [`t${i % 5}`], cls: 'ambient' });
    assert.ok(q.waiting <= 2);
    run(40);
  }
  const before = log.length;
  run(5000);
  assert.ok(log.length - before <= 1);
  assert.equal(log.at(-1).id, 't4');
});

test('hammering on one button does not stutter', () => {
  const { q, run, said } = setup();
  for (let i = 0; i < 9; i++) {
    q.push({ ids: ['dino'], cls: 'ambient' });
    run(40);
  }
  run(2000);
  assert.deepEqual(said(), ['dino']);
});

test('many announcements: at most two wait, the same one never twice', () => {
  const { q, run, said } = setup();
  q.push({ ids: ['x'] });
  for (let i = 0; i < 20; i++) q.push({ ids: [`n${i % 4}`] });
  assert.ok(q.waiting <= 2);
  q.push({ ids: ['x'] });
  run(9000);
  assert.deepEqual(said(), ['x', 'n2', 'n3']);
});

test('what comes too late is not said any more', () => {
  const { q, run, said } = setup({ len: { long: 5000 } });
  q.push({ ids: ['long'] });
  q.push({ ids: ['old'], ttlMs: 3000 });
  run(9000);
  assert.deepEqual(said(), ['long']);
});

test('delayed announcements start later and are gone after clear()', () => {
  const { q, log, run } = setup();
  q.push({ ids: ['gong'], delayMs: 450 });
  run(2000);
  assert.ok(log[0].at >= 450 && log[0].at <= 470);
  q.push({ ids: ['never'], delayMs: 450 });
  q.clear();
  run(2000);
  assert.equal(log.length, 1);
});

test('a slow or missing clip is skipped, the rest is spoken', () => {
  const { q, log, run } = setup({ ready: { slow: 9e9, soon: 300 }, len: { broken: 0 } });
  q.push({ ids: ['broken', 'soon', 'slow', 'end'] });
  run(6000);
  assert.deepEqual(log.map((l) => l.id), ['soon', 'end']);
  assert.ok(log[0].at >= 300 && log[0].at < 330);
});
