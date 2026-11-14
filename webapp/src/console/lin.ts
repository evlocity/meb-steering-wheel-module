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

// VW E2E protection in 0x0F and 0x11: byte 0 = CRC-8 (AUTOSAR, poly 0x2F) over bytes 1-7 plus a
// secret byte picked by the counter in byte 1's low nibble. Tables derived from the captures (README §1).
const E2E_SECRETS: Record<number, readonly number[]> = {
  0x0f: [0x6a, 0x38, 0xb4, 0x27, 0x22, 0xef, 0xe1, 0xbb, 0xf8, 0x80, 0x84, 0x49, 0xc7, 0x9e, 0x1e, 0x2b],
  0x11: [0xda, 0x6b, 0x0e, 0xb2, 0x78, 0xbd, 0x5a, 0x81, 0x7b, 0xd6, 0x41, 0x39, 0x76, 0xb6, 0xd7, 0x35],
};

function crc8h2f(bytes: readonly number[]): number {
  let crc = 0xff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x2f) & 0xff : (crc << 1) & 0xff;
  }
  return crc ^ 0xff;
}

/** The E2E byte 0 a frame should carry, or null for frames without E2E protection. */
export function e2eCrc(id: number, data: readonly number[]): number | null {
  const secrets = E2E_SECRETS[id];
  if (!secrets || data.length !== 8) return null;
  return crc8h2f([...data.slice(1), secrets[data[1] & 0x0f]]);
}

export const FRAME_NAMES = t.frames.names;

export const KEYS_0E = t.buttons.keys0E;
export const KEYS_0F = t.buttons.keys0F;
export const KEY_0F_IDLE = 0x80;
export const KEY_0E_TA = 0x74; // comes with 0x0F byte 3 bit 6, which is what reports Travel Assist

/** How a module is shown. Firmware before the rename (and lists cached from it) still say "light". */
export const moduleLabel = (name: string) => (name === 'light' ? 'backlight' : name);

/** Operation mode: what the board as a whole does on the bus. */
export type Mode = 'normal' | 'passive' | 'carsim';
export const OPERATION_MODES: readonly Mode[] = ['normal', 'passive', 'carsim'];

export const MODES: { id: Mode; title: string; description: string }[] = OPERATION_MODES.map((id) => ({ id, ...t.modes[id] }));

/** Processor speeds in MHz the firmware's `cpu` command takes. */
export const CPU_SPEEDS: readonly number[] = [48, 125];

export function lightFormat(d: readonly number[]): string {
  if (d.length < 4) return '';
  if (d[1] === 0xf9) return t.backlight.mqbFormat(hexs(d));
  if (d[1] === 0x7f || d[1] === 0x7e) return t.backlight.idFormat(hexs(d));
  return hexs(d);
}

export type FrameCheck = 'ok' | 'bad checksum' | 'bad crc' | 'bad parity' | 'no response';

export interface ParsedFrame {
  pid: number;
  id: number;
  data: number[];
  checksum: number | null;
  check: FrameCheck;
  wheel: number[] | null; // what the adapter sent to the wheel instead (0x0D in bridge mode), without checksum
  fromWheel: number[] | null; // what the wheel sent, when a module changed it for the car (button remap), without checksum
}

// One firmware log line: "C <PID> <data…> <checksum>", plus "   -> W <data…> <checksum>" for a
// rewritten 0x0D or "   <- W <data…> <checksum>" for a button frame the adapter changed.
export function parseFrameLine(line: string): ParsedFrame | null {
  if (!/^C [0-9A-F]{2}/.test(line)) return null;
  const [, carPart, arrow, wPart] = line.slice(2).match(/^(.*?)(?:\s*(->|<-)\s*W(.*))?$/)!;
  const car = parseHex(carPart);
  const w = wPart ? parseHex(wPart).slice(0, -1) : [];
  const pid = car[0];
  const id = pid & 0x3f;
  let data: number[] = [];
  let checksum: number | null = null;
  let check: FrameCheck = 'ok';
  let e2e: number | null;
  if (car.length >= 3) {
    data = car.slice(1, -1);
    checksum = car[car.length - 1];
    if (linChecksum(pid, data) !== checksum) check = 'bad checksum';
    else if ((e2e = e2eCrc(id, data)) !== null && e2e !== data[0]) check = 'bad crc';
  } else if (car.length === 2) {
    checksum = car[1];
    check = 'bad checksum'; // one byte can't be data plus checksum
  } else {
    check = 'no response';
  }
  if (linPid(id) !== pid) check = 'bad parity';
  return {
    pid,
    id,
    data,
    checksum,
    check,
    wheel: arrow === '->' && w.length ? w : null,
    fromWheel: arrow === '<-' && w.length ? w : null,
  };
}

/** The buttons a button frame reports as held: 0x0E byte 1, 0x0F byte 2 and its Travel Assist bit. */
export function heldKeys(id: number, d: readonly number[]): string[] {
  const keys: string[] = [];
  if (id === 0x0e && d.length >= 2 && d[1]) keys.push(KEYS_0E[d[1]] ?? t.buttons.unknownKey('0x0E', hex(d[1])));
  if (id === 0x0f && d.length >= 4) {
    if (d[2] !== KEY_0F_IDLE) keys.push(KEYS_0F[d[2]] ?? t.buttons.unknownKey('0x0F', hex(d[2])));
    if (d[3] & 0x40) keys.push(t.buttons.travelAssist);
  }
  return keys;
}

function lightDetail(d: readonly number[], label: (n: number) => string) {
  const D = t.describe;
  const format = d[1] === 0xf9 ? D.mqbFormat : d[1] === 0x7f || d[1] === 0x7e ? D.idFormat : '';
  return label(d[0]) + (format ? ` (${format})` : '');
}

// Diagnostics (UDS over LIN): byte 0 = NAD, byte 1 = PCI (0x0n single, 0x1n first, 0x2n next part).
function diagDetail(id: number, d: readonly number[]): string[] {
  const D = t.describe;
  if (id === 0x3c && d[0] === 0x00) return [D.goToSleep];
  const parts = [D.nad(hex(d[0]))];
  const pci = d[1] >> 4;
  if (pci === 2) return [...parts, D.part(d[1] & 0x0f)];
  const at = pci === 1 ? 3 : 2; // where the service byte sits
  const sid = d[at];
  const did = (d[at + 1] << 8) | d[at + 2];
  if (sid === 0x22 || sid === 0x62) parts.push(D.read(hex(d[at + 1]) + hex(d[at + 2]), D.dids[did]));
  else if (sid !== undefined) parts.push(D.service(hex(sid)));
  if (pci === 1) parts.push(D.firstOf(((d[1] & 0x0f) << 8) | d[2]));
  return parts;
}

/** What a firmware frame line means, for the log; null for other lines and unknown frame IDs. */
export function describeFrame(line: string): string | null {
  const f = parseFrameLine(line);
  const D = t.describe;
  if (f?.check === 'bad parity') return D.check['bad parity']; // the ID itself is unreliable
  const name = f && FRAME_NAMES[f.id];
  if (!f || !name) return null;
  const d = f.data;
  const parts = [name];
  if (f.check !== 'ok') {
    parts.push(D.check[f.check]);
  } else if (f.id === 0x0d && d.length >= 4) {
    parts.push(lightDetail(d, D.brightness));
    if (f.wheel && f.wheel.length >= 4) parts.push(lightDetail(f.wheel, D.toWheel));
  } else if ((f.id === 0x0e && d.length >= 2) || (f.id === 0x0f && d.length >= 4)) {
    const keys = heldKeys(f.id, d);
    parts.push(keys.length ? D.held(keys.join(' + ')) : D.noKey);
    if (f.fromWheel) parts.push(D.wheelSent(heldKeys(f.id, f.fromWheel).join(' + ') || D.noKey));
  } else if ((f.id === 0x3c || f.id === 0x3d) && d.length === 8) {
    parts.push(...diagDetail(f.id, d));
  }
  return parts.join(' · ');
}
