import { useSyncExternalStore } from 'react';
import { store } from './console/store';
import { t } from './i18n';

/** Re-renders the component whenever the console state changes (at most every 100 ms). */
export function useConsole() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}

export function ago(ms: number) {
  if (ms < 1500) return t.time.justNow;
  if (ms < 60_000) return t.time.secondsAgo(Math.round(ms / 1000));
  return t.time.minutesAgo(Math.round(ms / 60_000));
}
