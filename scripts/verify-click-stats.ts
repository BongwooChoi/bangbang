import assert from 'node:assert/strict';
import { FUNNEL_REPORT_SQL, RECORD_CLICK_SQL, RECORD_VISIT_SQL, statsDatabase } from '../src/lib/click-stats';
async function main() {
  const sql = statsDatabase();
  const event = ['d431c117-3daf-4a98-b756-8ed096702369', 'list', 'home', 'browser', 'same_tab'];
  // Temporary tables shadow production tables only inside this transaction and vanish on commit.
  const results = await sql.transaction([
    sql`CREATE TEMP TABLE click_receipts (LIKE public.click_receipts INCLUDING ALL) ON COMMIT DROP`,
    sql`CREATE TEMP TABLE click_daily (LIKE public.click_daily INCLUDING ALL) ON COMMIT DROP`,
    sql.query(RECORD_CLICK_SQL, event),
    sql.query(RECORD_CLICK_SQL, event),
    sql.query(RECORD_CLICK_SQL, ['f0612afd-0335-4d16-812d-3220863500f5', ...event.slice(1)]),
    sql`SELECT sum(clicks)::text AS total, min(day)::text AS day FROM click_daily`,
    sql`SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text AS today,
      ('2026-11-11T14:59:59Z'::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS before,
      ('2026-11-11T15:00:00Z'::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS after`,
  ]);
  assert.equal(results[5][0].total, '2');
  assert.equal(results[5][0].day, results[6][0].today);
  assert.equal(results[6][0].before, '2026-11-11');
  assert.equal(results[6][0].after, '2026-11-12');
  const v1 = event[0], v2 = '11111111-1111-4111-8111-111111111111';
  const v3 = '22222222-2222-4222-8222-222222222222';
  const funnelResults = await sql.transaction([
    sql`CREATE TEMP TABLE funnel_visits (LIKE public.funnel_visits INCLUDING ALL) ON COMMIT DROP`,
    sql.query(RECORD_VISIT_SQL, [v1, 'share', 'in_app', true, false, 'draw', true]),
    sql.query(RECORD_VISIT_SQL, [v1, 'share', 'in_app', false, false, null, false]),
    sql.query(RECORD_VISIT_SQL, [v1, 'share', 'in_app', true, true, null, true]),
    sql.query(RECORD_VISIT_SQL, [v1, 'share', 'in_app', true, true, 'detail', true]),
    sql.query(RECORD_VISIT_SQL, [v2, 'guide', 'browser', false, false, null, false]),
    sql.query(RECORD_VISIT_SQL, [v2, 'guide', 'browser', false, false, null, true]),
    sql.query(RECORD_VISIT_SQL, [v3, 'home', 'browser', true, false, null, false]),
    sql.query(FUNNEL_REPORT_SQL, [1]),
  ]);
  const report = funnelResults[funnelResults.length - 1];
  const total = report.find(r => !r.day && !r.browser && !r.entry_page)!;
  assert.deepEqual([total.visits, total.ready, total.detail_views, total.exits, total.draw, total.detail], [2, 1, 1, 1, 1, 0]);
  assert.equal(report.find(r => r.browser === 'in_app')?.exits, 1);
  assert.equal(report.find(r => r.entry_page === 'guide')?.ready, 0);
  assert.equal(total.period_page_sessions, 3);
  assert.ok(!report.some(r => r.entry_page === 'home'));
  console.log('PASS: visit deduplication, late events, first-exit attribution and cohort reports in temporary tables.');
  console.log('PASS: database persistence, click deduplication, atomic increments, KST midnight; production counts untouched.');
}
main().catch(() => { console.error('Statistics database verification failed'); process.exitCode = 1; });
