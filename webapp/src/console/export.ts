import { store } from './store';
import { t } from '../i18n';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function clock(t: number) {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function isoLocal(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(t)}`;
}

function stampForFile(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function download(name: string, parts: BlobPart[], type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(parts, { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function header() {
  const lines = [
    t.export.header(isoLocal(Date.now())),
    t.export.boardMode(store.mode ?? t.export.unknownMode, store.log.length),
  ];
  if (store.logTrimmed) lines.push(t.export.trimmed(store.logTrimmed));
  return lines;
}

/** Every log line with its date and time, as received. */
function logText() {
  const lines = header();
  for (const e of store.log) lines.push(`${isoLocal(e.t)}  ${e.text}`);
  return lines.join('\n') + '\n';
}

export function exportText() {
  const name = `lin-log-${stampForFile()}.txt`;
  download(name, [logText()], 'text/plain');
  store.toast('success', t.toasts.exported(name));
}

export async function copyText() {
  try {
    await navigator.clipboard.writeText(logText());
    store.toast('success', t.toasts.copied(store.log.length));
  } catch {
    store.toast('error', t.toasts.copyFailed);
  }
}
