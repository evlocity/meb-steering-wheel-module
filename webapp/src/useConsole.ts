import { useSyncExternalStore } from 'react';
import { store } from './console/store';

/** Re-renders the component whenever the console state changes (at most every 100 ms). */
export function useConsole() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}

export function ago(ms: number) {
  if (ms < 1500) return 'just now';
  if (ms < 60_000) return `${Math.round(ms / 1000)} s ago`;
  return `${Math.round(ms / 60_000)} min ago`;
}
