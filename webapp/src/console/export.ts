import { hexs, parseFrameLine } from './lin';
import { store } from './store';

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
    `# LIN Light Console log, exported ${isoLocal(Date.now())}`,
    `# board mode: ${store.mode ?? 'unknown'}, ${store.log.length} lines`,
  ];
  if (store.logTrimmed) lines.push(`# the ${store.logTrimmed} oldest lines were dropped to save memory`);
  return lines;
}

/** Every log line with its date and time, as received. */
export function exportText() {
  const lines = header();
  for (const e of store.log) lines.push(`${isoLocal(e.t)}  ${e.text}`);
  download(`lin-log-${stampForFile()}.txt`, [lines.join('\n') + '\n'], 'text/plain');
}

/** One row per LIN frame, for a spreadsheet. */
export function exportCsv() {
  const rows = ['time,elapsed_s,id,pid,data,checksum,check,sent_to_wheel'];
  let t0: number | null = null;
  for (const e of store.log) {
    const f = parseFrameLine(e.text);
    if (!f) continue;
    t0 ??= e.t;
    rows.push(
      [
        isoLocal(e.t),
        ((e.t - t0) / 1000).toFixed(3),
        '0x' + f.id.toString(16).toUpperCase().padStart(2, '0'),
        '0x' + f.pid.toString(16).toUpperCase().padStart(2, '0'),
        hexs(f.data),
        f.checksum == null ? '' : f.checksum.toString(16).toUpperCase().padStart(2, '0'),
        f.check,
        f.wheel ? hexs(f.wheel) : '',
      ].join(','),
    );
  }
  download(`lin-frames-${stampForFile()}.csv`, [rows.join('\n') + '\n'], 'text/csv');
}
