// Reports stay in memory for this authenticated browser session. No sensitive
// attendance or payment data is written to persistent browser storage.
export type ReportSnapshot<T> = { value?: T; syncedAt?: number; loading: boolean; error: string };
const empty: ReportSnapshot<never> = Object.freeze({ loading: false, error: '' });
let owner = '';
let generation = 0;
const entries = new Map<string, ReportSnapshot<unknown>>();
const pending = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();

export function reportSessionScope() {
 const jwt = localStorage.getItem('jwt') || '';
 return jwt ? JSON.stringify([jwt, localStorage.getItem('role'), localStorage.getItem('login'), localStorage.getItem('email')]) : '';
}

function ensureSession() {
 const next = reportSessionScope();
 if (next !== owner) {
  owner = next; generation++; entries.clear(); pending.clear();
 }
 return next;
}
function notify() { listeners.forEach(listener => listener()); }
export function clearReportSessionCache() {
 owner = ''; generation++; entries.clear(); pending.clear(); notify();
}
export function subscribeReportCache(listener: () => void) {
 listeners.add(listener);
 return () => { listeners.delete(listener); };
}
export function peekReportResource<T>(key: string): ReportSnapshot<T> {
 if (!ensureSession()) return empty;
 return (entries.get(key) as ReportSnapshot<T> | undefined) ?? empty;
}
export function loadReportResource<T>(key: string, loader: (force: boolean) => Promise<T>, force = false): Promise<T> {
 const session = ensureSession();
 if (!session) return Promise.reject(new Error('Sign in to load reports.'));
 const version = generation;
 const existing = pending.get(key);
 if (existing) return existing as Promise<T>;
 const previous = peekReportResource<T>(key);
 if (!force && previous.value !== undefined) return Promise.resolve(previous.value);
 const stillCurrent = () => ensureSession() === session && generation === version;
 const request = Promise.resolve().then(() => {
  if (!stillCurrent()) throw new Error('Report session changed');
  return loader(force);
 }).then(value => {
  if (stillCurrent() && pending.get(key) === request) {
   entries.set(key, { value, syncedAt: Date.now(), loading: false, error: '' });
   pending.delete(key); notify();
  }
  return value;
 }, cause => {
  if (stillCurrent() && pending.get(key) === request) {
   const prior = peekReportResource<T>(key);
   entries.set(key, { ...prior, loading: false, error: cause instanceof Error ? cause.message : 'Unable to sync report.' });
   pending.delete(key); notify();
  }
  throw cause;
 });
 pending.set(key, request);
 entries.set(key, { ...previous, loading: true, error: '' }); notify();
 return request;
}
// Confirmed local changes (e.g. approving payments) are retained across routes.
export function updateReportResource<T>(key: string, session: string, update: (value: T) => T) {
 if (ensureSession() !== session) return;
 const prior = peekReportResource<T>(key);
 if (prior.value === undefined) return;
 entries.set(key, { ...prior, value: update(prior.value) });
 notify();
}

// Refresh only months touched by a changed away period; discard stale in-flight data.
export function invalidateAwayReports(ranges?: readonly {start_date:string;end_date:string}[]) {
 ensureSession();
 for (const key of new Set([...entries.keys(), ...pending.keys()])) {
  const month=key.match(/(\d{4}-\d{2})$/)?.[1];
  if (/^(monthly:|attendance:|away:)/.test(key) && (!ranges || !month || ranges.some(r=>r.start_date.slice(0,7)<=month&&r.end_date.slice(0,7)>=month))) { entries.delete(key); pending.delete(key); }
 }
 notify();
}
