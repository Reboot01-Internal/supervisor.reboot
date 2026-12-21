import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useAuth } from './auth';
import { loadReportResource, peekReportResource, reportSessionScope, subscribeReportCache, updateReportResource } from './reportSessionCache';

export function useReportResource<T>(key: string, loader: (force: boolean) => Promise<T>, revision = 0) {
 const { authenticated } = useAuth();
 const session = authenticated ? reportSessionScope() : '';
 const read = useCallback(() => peekReportResource<T>(key), [key]);
 const snapshot = useSyncExternalStore(subscribeReportCache, read, read);
 const lastRevision = useRef(revision);
 useEffect(() => {
  const force = lastRevision.current !== revision;
  lastRevision.current = revision;
  if (session) void loadReportResource(key, loader, force).catch(() => {});
 }, [key, loader, revision, session]);
 const sync = useCallback(() => {
  if (session && session === reportSessionScope()) void loadReportResource(key, loader, true).catch(() => {});
 }, [key, loader, session]);
 const update = useCallback((fn: (value: T) => T) => updateReportResource(key, session, fn), [key, session]);
 return { ...snapshot, loading: snapshot.loading || (snapshot.value === undefined && !snapshot.error), sync, update };
}
