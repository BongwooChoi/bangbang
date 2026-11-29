import { browsingEnvironment, sendDiagnostic } from './outbound';
import { parseVisitEvent, type VisitEvent, type VisitStage, type ExitSource } from './funnel';

const storageKey = 'bangbang-visit-v1';
const idleLimit = 30 * 60_000;
type Visit = Pick<VisitEvent, 'visitId' | 'entryPage' | 'browser' | 'interacted'> & { lastActive: number };
let current: Visit | undefined;
let sent = new Set<VisitStage>();

function restore(): Visit | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    if (saved && Number.isFinite(saved.lastActive) && parseVisitEvent({
      event: 'visit_stage', stage: 'entry', visitId: saved.visitId, entryPage: saved.entryPage, browser: saved.browser,
    })) return saved;
  } catch { /* Session storage may be unavailable. */ }
}

export function trackVisit(stage: VisitStage, source?: ExitSource, input?: Event) {
  try {
    if (document.visibilityState !== 'visible' || navigator.webdriver) return;
    const now = Date.now();
    current ??= restore();
    if (!current || now - current.lastActive >= idleLimit || now < current.lastActive) {
      const path = location.pathname;
      current = { visitId: crypto.randomUUID(), lastActive: now,
        entryPage: path === '/' ? 'home' : path === '/share' ? 'share' : path === '/guide' ? 'guide' : 'other',
        browser: browsingEnvironment(navigator.userAgent, window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true) };
      sent = new Set();
    }
    if (!current.interacted && input?.isTrusted && inputEvents.includes(input.type)) {
      current.interacted = true;
      // Resend current stages with the signal, including a previously recorded entry.
      sent.clear();
    }
    if (sent.has(stage) && now - current.lastActive < 1000) return;
    current.lastActive = now;
    try { sessionStorage.setItem(storageKey, JSON.stringify(current)); } catch { /* In-memory fallback. */ }
    if (sent.has(stage)) return;
    sent.add(stage);
    sendDiagnostic({ event: 'visit_stage', visitId: current.visitId, entryPage: current.entryPage, browser: current.browser, stage, source, interacted: current.interacted } satisfies VisitEvent);
  } catch { /* Measurement never blocks browsing or navigation. */ }
}

/** Re-evaluate the currently visible stage when a tab resumes after inactivity. */
const inputEvents = ['pointerdown', 'keydown', 'wheel', 'click', 'auxclick'];
export function observeVisit(activity: (event?: Event) => void) {
  activity();
  const events = ['visibilitychange', ...inputEvents];
  // Capture the original gesture before a link navigates or a random pick clicks its hidden anchor.
  for (const name of events) document.addEventListener(name, activity, { passive: true, capture: true });
  window.addEventListener('pageshow', activity);
  return () => {
    for (const name of events) document.removeEventListener(name, activity, true);
    window.removeEventListener('pageshow', activity);
  };
}
