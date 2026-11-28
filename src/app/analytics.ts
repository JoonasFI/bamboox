// Anonymous usage counts with Vercel Web Analytics: page views and a few named
// events. No cookies, no identifiers, and never anything about a design: only that
// something happened. Runs in the published site only.

type Queue = (...args: unknown[]) => void;
type AnalyticsWindow = Window & { va?: Queue; vaq?: unknown[][] };

const SCRIPT_URL = '/_vercel/insights/script.js';

/** The things that are counted. Add a name here before tracking something new. */
export type AnalyticsEvent =
  | 'export_3mf'
  | 'export_stl'
  | 'export_plate'
  | 'save_library'
  | 'save_file'
  | 'share_link'
  | 'open_preset';

let started = false;

/** Starts counting page views. Does nothing in development or outside a browser. */
export function startAnalytics(): void {
  if (started || !import.meta.env.PROD || typeof window === 'undefined') return;
  started = true;
  const w = window as AnalyticsWindow;
  // Calls made before the script has loaded wait in this queue.
  w.va ??= (...args: unknown[]) => {
    (w.vaq ??= []).push(args);
  };
  const script = document.createElement('script');
  script.defer = true;
  script.src = SCRIPT_URL;
  document.head.append(script);
}

/** Counts one occurrence of the event. Only the name is sent. */
export function track(event: AnalyticsEvent): void {
  if (!started) return;
  (window as AnalyticsWindow).va?.('event', { name: event });
}
