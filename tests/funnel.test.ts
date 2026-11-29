import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVisitEvent } from '../src/lib/funnel';
import { trackVisit } from '../src/lib/visit-tracker';

const visit = { event: 'visit_stage', visitId: '3a992c75-52ea-4d42-8b0f-a4c016777ebd', entryPage: 'guide', browser: 'in_app', stage: 'exit', source: 'draw' };
test('visit events accept only known stages, source labels and anonymous identifiers', () => {
  assert.deepEqual(parseVisitEvent(visit), visit);
  for (const invalid of [{ interacted: 'yes' }, { stage: 'ready' }, { visitId: 'private' }, { source: 'unknown' }, { search: 'query' }, { entryPage: {toString: 1} }]) {
    assert.equal(parseVisitEvent({ ...visit, ...invalid }), null);
  }
});

test('a visible tab keeps its entry across navigation, sends stages once, and renews after inactivity', t => {
  const seen: Array<typeof visit & { interacted?: true }> = [];
  const values = new Map<string, string>();
  const doc = { visibilityState: 'hidden' };
  const location = { pathname: '/guide' };
  const globals: Record<string, unknown> = {
    document: doc, location, window: { matchMedia: () => ({ matches: false }) },
    navigator: { userAgent: 'KAKAOTALK', sendBeacon: (_: string, body: string) => { seen.push(JSON.parse(body)); return true; } },
    sessionStorage: { getItem: (key: string) => values.get(key), setItem: (key: string, v: string) => values.set(key, v) },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else Reflect.deleteProperty(globalThis, name); });
  }
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  trackVisit('entry');
  assert.equal(seen.length, 0);
  doc.visibilityState = 'visible';
  trackVisit('entry'); location.pathname = '/'; trackVisit('entry'); trackVisit('ready');
  trackVisit('entry', undefined, { type: 'click', isTrusted: false } as Event);
  trackVisit('entry', undefined, { type: 'pageshow', isTrusted: true } as Event);
  assert.ok(seen.every(e => !e.interacted));
  trackVisit('entry', undefined, { type: 'click', isTrusted: true } as Event);
  trackVisit('exit', 'draw'); trackVisit('exit', 'list');
  assert.deepEqual(seen.map(e => e.stage), ['entry', 'ready', 'entry', 'exit']);
  assert.ok(seen[2].interacted && seen[3].interacted);
  assert.ok(seen.every(e => e.visitId === seen[0].visitId && e.entryPage === 'guide' && e.browser === 'in_app'));
  time += 30 * 60_000;
  trackVisit('entry');
  assert.notEqual(seen[4].visitId, seen[0].visitId);
  assert.equal(seen[4].entryPage, 'home');
  assert.equal(seen[4].interacted, undefined);
});
