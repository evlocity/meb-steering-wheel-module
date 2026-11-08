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

export const FRAME_NAMES: Record<number, string> = {
  0x0d: 'Backlight / keep-alive',
  0x0e: 'Buttons: wheel keys',
  0x0f: 'Buttons: cruise / TA',
  0x11: 'Unknown, 8 bytes',
  0x13: 'Unknown, 2 bytes',
  0x3a: 'Heated wheel',
  0x3c: 'Diagnostic request',
  0x3d: 'Diagnostic response',
};

// Codes from waldo22's capture2.txt (frame 0x0E byte 1, frame 0x0F byte 2).
export const KEYS_0E: Record<number, string> = {
  0x02: 'Menu right',
  0x03: 'Menu left',
  0x04: 'Up',
  0x05: 'Down',
  0x07: 'OK',
  0x10: 'Volume +',
  0x11: 'Volume −',
  0x15: 'Next track',
  0x16: 'Previous track',
  0x19: 'Voice',
  0x23: 'View',
  0x25: 'Wheel heating',
  0x74: '0/1 (probably)',
};
export const KEYS_0F: Record<number, string> = {
  0x84: 'Cruise −',
  0x82: 'Cruise +',
  0xb0: 'Distance',
  0x88: 'RES',
  0x81: 'SET',
};
export const KEY_0F_IDLE = 0x80;

export type Mode = 'bridge' | 'sniff' | 'bench1' | 'bench2';
export const isBench = (m: Mode | null) => m === 'bench1' || m === 'bench2';

export const MODES: { id: Mode; title: string; short: string; description: string }[] = [
  {
    id: 'bridge',
    title: 'Bridge',
    short: 'Normal: rewrites 0x0D',
    description: "Normal operation: bypass open, the car's 0x0D is rewritten for the MQB buttons.",
  },
  {
    id: 'sniff',
    title: 'Sniff',
    short: 'Listen only, bypass closed',
    description: 'Passive listener: bypass closed, the board only logs.',
  },
  {
    id: 'bench1',
    title: 'Bench 1',
    short: 'Board drives the buttons',
    description: 'Bench master: the board polls the buttons and sends the MQB light frame on J2.',
  },
  {
    id: 'bench2',
    title: 'Bench 2',
    short: 'Board plays the car',
    description: "Bench master: the board plays the car (the ID's light frame) for a second board in bridge mode.",
  },
];

export function lightFormat(d: readonly number[]): string {
  if (d.length < 4) return '';
  if (d[1] === 0xf9) return `MQB format (${hexs(d)})`;
  if (d[1] === 0x7f || d[1] === 0x7e) return `ID format (${hexs(d)})`;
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
