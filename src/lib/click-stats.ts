import { neon } from '@neondatabase/serverless';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { OutboundClick } from './outbound';
import type { VisitEvent } from './funnel';

export function statsDatabase() {
  const url = process.env.STATS_DATABASE_URL ?? process.env.STATS_URL;
  if (!url) throw new Error('Click statistics storage is not configured');
  return neon(url, { fetchOptions: { signal: AbortSignal.timeout(8000) } });
}

// One atomic statement: a repeated transmission of the same click never increments twice.
// Event IDs identify clicks, not people/devices. Only the deduplication IDs expire.
export const RECORD_CLICK_SQL = `
WITH accepted AS (
  INSERT INTO click_receipts (id) VALUES ($1::uuid)
  ON CONFLICT DO NOTHING RETURNING id
), cleanup AS (
  DELETE FROM click_receipts WHERE received_at < now() - interval '7 days'
)
INSERT INTO click_daily (day, placement, page, browser, activation, clicks)
SELECT (now() AT TIME ZONE 'Asia/Seoul')::date, $2, $3, $4, $5, 1 FROM accepted
ON CONFLICT (day, placement, page, browser, activation)
DO UPDATE SET clicks = click_daily.clicks + 1
RETURNING clicks`;

export async function persistClick(event: OutboundClick) {
  await statsDatabase().query(RECORD_CLICK_SQL, [event.id ?? randomUUID(), event.placement, event.page, event.browser, event.activation]);
}

// Later stages prove a candidate was available, even if its earlier beacon was lost.
export const RECORD_VISIT_SQL = `
WITH cleanup AS (
  DELETE FROM funnel_visits WHERE first_seen < now() - interval '90 days'
)
INSERT INTO funnel_visits (visit_id, entry_page, browser, ready, detail_open, exit_source, interacted)
VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)
ON CONFLICT (visit_id) DO UPDATE SET
  ready = funnel_visits.ready OR excluded.ready,
  detail_open = funnel_visits.detail_open OR excluded.detail_open,
  exit_source = coalesce(funnel_visits.exit_source, excluded.exit_source),
  interacted = funnel_visits.interacted OR excluded.interacted`;

export async function persistVisit(event: VisitEvent) {
  await statsDatabase().query(RECORD_VISIT_SQL, [
    event.visitId, event.entryPage, event.browser, event.stage !== 'entry',
    event.stage === 'detail' || event.source === 'detail' || event.source === 'map', event.source ?? null, event.interacted === true,
  ]);
}

export const FUNNEL_REPORT_SQL = `
WITH visits AS (
  SELECT (first_seen AT TIME ZONE 'Asia/Seoul')::date AS day, entry_page, browser, ready, detail_open, exit_source, interacted
  FROM funnel_visits
  WHERE first_seen >= (((now() AT TIME ZONE 'Asia/Seoul')::date - ($1::int - 1))::timestamp AT TIME ZONE 'Asia/Seoul')
)
SELECT day::text, browser, entry_page, count(*)::int AS visits,
  (SELECT count(*)::int FROM visits) AS period_page_sessions,
  count(*) FILTER (WHERE ready)::int AS ready,
  count(*) FILTER (WHERE detail_open)::int AS detail_views,
  count(exit_source)::int AS exits,
  count(*) FILTER (WHERE exit_source = 'recommendation')::int AS recommendation,
  count(*) FILTER (WHERE exit_source = 'draw')::int AS draw,
  count(*) FILTER (WHERE exit_source = 'list')::int AS list,
  count(*) FILTER (WHERE exit_source = 'map')::int AS map,
  count(*) FILTER (WHERE exit_source = 'detail')::int AS detail
FROM visits WHERE interacted GROUP BY GROUPING SETS ((), (day), (browser), (entry_page))
ORDER BY day DESC NULLS LAST, browser, entry_page`;

export function authorizedStats(request: Request, token = process.env.STATS_ADMIN_TOKEN, password = process.env.STATS_ADMIN_PASSWORD): boolean {
  const bearer = token && token.length >= 32 ? token : undefined;
  const header = request.headers.get('authorization') ?? '';
  let expected: string | undefined;
  let supplied: string;
  if (header.startsWith('Bearer ')) {
    expected = bearer;
    supplied = header.slice(7);
  } else if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    if (!decoded.startsWith('admin:')) return false;
    expected = password ?? bearer;
    supplied = decoded.slice(6);
  } else return false;
  if (!expected) return false;
  const a = Buffer.from(supplied); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function readClickStats(days: number) {
  const sql = statsDatabase();
  const funnelDays = Math.min(days, 90);
  const [metadata, totals, daily, funnelRows] = await sql.transaction([
    sql`SELECT started_at::text, interaction_started_at::text FROM click_stats_meta WHERE id = 1`,
    sql`SELECT coalesce(sum(clicks), 0)::text AS clicks FROM click_daily`,
    sql`SELECT d.day::date::text AS day,
      coalesce(sum(c.clicks),0)::text AS total,
      coalesce(sum(c.clicks) FILTER (WHERE c.placement = 'list'),0)::text AS list,
      coalesce(sum(c.clicks) FILTER (WHERE c.placement = 'detail'),0)::text AS detail,
      coalesce(sum(c.clicks) FILTER (WHERE c.page = 'share'),0)::text AS share,
      coalesce(sum(c.clicks) FILTER (WHERE c.browser = 'in_app'),0)::text AS in_app
      FROM generate_series(
        greatest((now() AT TIME ZONE 'Asia/Seoul')::date - (${days}::int - 1),
          (SELECT (started_at AT TIME ZONE 'Asia/Seoul')::date FROM click_stats_meta WHERE id = 1)),
        (now() AT TIME ZONE 'Asia/Seoul')::date, interval '1 day') d(day)
      LEFT JOIN click_daily c ON c.day = d.day::date
      GROUP BY d.day ORDER BY d.day DESC`,
    sql.query(FUNNEL_REPORT_SQL, [funnelDays]),
  ]);
  const funnel = {
    startedAt: metadata[0]?.interaction_started_at, days: funnelDays, basis: 'interacted_sessions',
    total: funnelRows.find(r => !r.day && !r.browser && !r.entry_page)!,
    daily: funnelRows.filter(r => r.day), byBrowser: funnelRows.filter(r => r.browser),
    byEntryPage: funnelRows.filter(r => r.entry_page),
  };
  return { timezone: 'Asia/Seoul', startedAt: metadata[0]?.started_at ?? null, allTimeClicks: totals[0].clicks as string, daily, funnel };
}
