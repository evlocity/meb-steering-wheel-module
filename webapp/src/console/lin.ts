import { t } from '../i18n';

export const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');
export const hexs = (a: readonly number[]) => a.map(hex).join(' ');
export const parseHex = (s: string) =>
  s.trim().split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16));

export function linPid(id: number): number {
  id &= 0x3f;
  const b = (i: number) => (id >> i) & 1;
  const p0 = b(0) ^ b(1) ^ b(2) ^ b(4);
  const p1 = ~(b(1) ^ b(3) ^ b(4) ^ b(5)) & 1;
  return id | (p0 << 6) | (p1 << 7);
}

// Classic checksum for the diagnostic frames 0x3C/0x3D, enhanced (PID included) otherwise.
export function linChecksum(pid: number, data: readonly number[]): number {
  const id = pid & 0x3f;
  let sum = id === 0x3c || id === 0x3d ? 0 : pid;
  for (const d of data) {
    sum += d;
    if (sum > 0xff) sum -= 0xff;
  }
  return ~sum & 0xff;
}

export const FRAME_NAMES = t.frames.names;

export const KEYS_0E = t.buttons.keys0E;
export const KEYS_0F = t.buttons.keys0F;
export const KEY_0F_IDLE = 0x80;

/** How a module is shown. Firmware before the rename (and lists cached from it) still say "light". */
export const moduleLabel = (name: string) => (name === 'light' ? 'backlight' : name);

/** Operation mode: what the board as a whole does on the bus. */
export type Mode = 'normal' | 'passive' | 'carsim';
export const OPERATION_MODES: readonly Mode[] = ['normal', 'passive', 'carsim'];

export const MODES: { id: Mode; title: string; description: string }[] = OPERATION_MODES.map((id) => ({ id, ...t.modes[id] }));

export function lightFormat(d: readonly number[]): string {
  if (d.length < 4) return '';
  if (d[1] === 0xf9) return t.backlight.mqbFormat(hexs(d));
  if (d[1] === 0x7f || d[1] === 0x7e) return t.backlight.idFormat(hexs(d));
  return hexs(d);
}

export type FrameCheck = 'ok' | 'bad checksum' | 'bad parity' | 'no response';

export interface ParsedFrame {
  pid: number;
  id: number;
  data: number[];
  checksum: number | null;
  check: FrameCheck;
  wheel: number[] | null; // what the adapter sent to the wheel instead (0x0D in bridge mode), without checksum
}

// One firmware log line: "C <PID> <data…> <checksum>" plus "   -> W <data…> <checksum>" for a rewritten 0x0D.
export function parseFrameLine(line: string): ParsedFrame | null {
  if (!/^C [0-9A-F]{2}/.test(line)) return null;
  const [carPart, wPart] = line.slice(2).split('->');
  const car = parseHex(carPart);
  const w = wPart ? parseHex(wPart.replace(/^\s*W/, '')) : null;
  const pid = car[0];
  const id = pid & 0x3f;
  let data: number[] = [];
  let checksum: number | null = null;
  let check: FrameCheck = 'ok';
  if (car.length >= 3) {
    data = car.slice(1, -1);
    checksum = car[car.length - 1];
    if (linChecksum(pid, data) !== checksum) check = 'bad checksum';
  } else if (car.length === 2) {
    checksum = car[1];
    check = 'bad checksum'; // one byte can't be data plus checksum
  } else {
    check = 'no response';
  }
  if (linPid(id) !== pid) check = 'bad parity';
  return { pid, id, data, checksum, check, wheel: w && w.length > 1 ? w.slice(0, -1) : null };
}
