import type { BrowsingEnvironment } from './outbound';

export const exitLabels = { recommendation: '첫 화면 추천', draw: '한 집 뽑기', list: '목록', map: '지도', detail: '상세' } as const;
export type ExitSource = keyof typeof exitLabels;
export type VisitStage = 'entry' | 'ready' | 'detail' | 'exit';
export type VisitEvent = {
  event: 'visit_stage'; visitId: string; entryPage: 'home' | 'share' | 'guide' | 'other';
  browser: BrowsingEnvironment; stage: VisitStage; source?: ExitSource; interacted?: true;
};

export function parseVisitEvent(value: unknown): VisitEvent | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (row.event !== 'visit_stage' || typeof row.visitId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.visitId)
    || typeof row.entryPage !== 'string' || !['home','share','guide','other'].includes(row.entryPage)
    || typeof row.browser !== 'string' || !['browser','in_app','standalone'].includes(row.browser)
    || typeof row.stage !== 'string' || !['entry','ready','detail','exit'].includes(row.stage)
    || (row.stage === 'exit' ? typeof row.source !== 'string' || !Object.hasOwn(exitLabels, row.source) : 'source' in row)
    || ('interacted' in row && row.interacted !== true)
    || Object.keys(row).some(key => !['event','visitId','entryPage','browser','stage','source','interacted'].includes(key))) return null;
  return row as VisitEvent;
}
