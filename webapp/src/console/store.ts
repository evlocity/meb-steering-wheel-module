import {
  FRAME_NAMES,
  KEYS_0E,
  KEYS_0F,
  KEY_0F_IDLE,
  hex,
  lightFormat,
  parseFrameLine,
  type FrameCheck,
  type Mode,
} from './lin';

export type LogKind = '' | 'tx' | 'event' | 'key' | 'warn' | 'bad' | 'light';

export interface LogEntry {
  t: number; // Date.now() when the line arrived
  text: string;
  kind: LogKind;
  routine: boolean; // hidden by "Events only"
}

export interface Link {
  kind: 'serial' | 'demo';
  port?: SerialPort;
  closed: boolean;
  write(text: string): Promise<void>;
  close(): Promise<void>;
}

export interface Notice {
  status: 'info' | 'warning' | 'error' | 'success';
  text: string;
}

export interface FrameStat {
  id: number;
  pid: number;
  name: string;
  count: number;
  at: number;
  period: number | null;
  data: number[];
  wheel: number[] | null;
  check: FrameCheck;
  bad: number;
  noResponse: number;
}

export interface Light {
  car: number | null;
  carFormat: string;
  wheel: number | null;
  wheelFormat: string;
  rewritten: boolean;
}

export interface KeyPress {
  name: string;
  at: number;
}

const LOG_KEEP_MAX = 500_000; // about 1.5 h of traffic

class ConsoleStore {
  link: Link | null = null;
  want = false; // stay connected: reopen the board when it comes back
  restarting: Mode | null = null;
  updating = false; // the board was sent into its USB bootloader for a firmware update
  connectedAt = 0;
  notice: Notice | null = null;

  mode: Mode | null = null;
  benchState: string | null = null;
  benchLight: 'auto' | number | null = null;
  benchLevel: number | null = null;

  frames = new Map<number, FrameStat>();
  total = 0;
  badFrames = 0;
  dropped = 0;
  lastFrameAt = 0;
  asleep: string | null = null;
  light: Light = { car: null, carFormat: '', wheel: null, wheelFormat: '', rewritten: false };
  lastKey: KeyPress | null = null;
  keyHeld = false;
  recentKeys: KeyPress[] = [];
  taBit: boolean | null = null;

  log: LogEntry[] = [];
  logTrimmed = 0;

  version = 0;
  private held0E = 0;
  private held0F = KEY_0F_IDLE;
  private rate: number[] = [];
  private dirty = true;
  private listeners = new Set<() => void>();
  private logListeners = new Set<(entries: LogEntry[]) => void>();
  private pendingLog: LogEntry[] = [];

  constructor() {
    setInterval(() => this.tick(), 100);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  onLogEntries(fn: (entries: LogEntry[]) => void) {
    this.logListeners.add(fn);
    return () => {
      this.logListeners.delete(fn);
    };
  }

  private tick() {
    if (this.pendingLog.length) {
      const batch = this.pendingLog;
      this.pendingLog = [];
      this.logListeners.forEach((fn) => fn(batch));
    }
    // Keep re-rendering while connected so ages and rates stay current.
    if (this.dirty || this.link) {
      this.dirty = false;
      this.version++;
      this.listeners.forEach((fn) => fn());
    }
  }

  changed() {
    this.dirty = true;
  }

  framesPerSecond(now = performance.now()) {
    while (this.rate.length && now - this.rate[0] > 1000) this.rate.shift();
    return this.rate.length;
  }

  // ---- connection ----------------------------------------------------------

  attach(link: Link) {
    this.link = link;
    this.connectedAt = Date.now();
    this.resetBoard();
    if (!this.updating) this.notice = null;
    this.addLog(link.kind === 'demo' ? 'demo board connected (simulated)' : 'connected', 'event');
    this.changed();
  }

  /** The board went away by itself: restart, update mode, unplugged or asleep. */
  lost(link: Link) {
    if (this.link !== link) return;
    this.link = null;
    if (this.updating) {
      this.addLog('board restarting into update mode', 'event');
      this.notice = { status: 'info', text: 'The board is in update mode. Finish the firmware update to bring it back.' };
    } else if (this.restarting) {
      this.addLog('board restarting…', 'event');
    } else {
      this.addLog('disconnected', 'event');
      if (this.want) {
        this.notice = { status: 'warning', text: 'The board disconnected. It reconnects automatically when it comes back.' };
      }
    }
    this.changed();
  }

  /** User-initiated disconnect. */
  async disconnect() {
    this.want = false;
    this.restarting = null;
    this.updating = false;
    const link = this.link;
    this.link = null;
    if (link) await link.close();
    this.addLog('disconnected', 'event');
    this.notice = null;
    this.changed();
  }

  async send(cmd: string) {
    const link = this.link;
    if (!link) return;
    this.addLog('> ' + cmd, 'tx');
    try {
      await link.write(cmd + '\n');
    } catch (e) {
      this.addLog('! could not send: ' + (e as Error).message, 'bad');
    }
    this.changed();
  }

  setNotice(n: Notice | null) {
    this.notice = n;
    this.changed();
  }

  private resetBoard() {
    this.mode = null;
    this.benchState = null;
    this.benchLight = null;
    this.benchLevel = null;
    this.frames.clear();
    this.total = 0;
    this.badFrames = 0;
    this.dropped = 0;
    this.lastFrameAt = 0;
    this.asleep = null;
    this.rate = [];
    this.light = { car: null, carFormat: '', wheel: null, wheelFormat: '', rewritten: false };
    this.lastKey = null;
    this.keyHeld = false;
    this.recentKeys = [];
    this.taBit = null;
    this.held0E = 0;
    this.held0F = KEY_0F_IDLE;
  }

  // ---- log -----------------------------------------------------------------

  addLog(text: string, kind: LogKind, routine = false) {
    const e: LogEntry = { t: Date.now(), text, kind, routine };
    this.log.push(e);
    if (this.log.length > LOG_KEEP_MAX) {
      const n = this.log.length - LOG_KEEP_MAX;
      this.log.splice(0, n);
      this.logTrimmed += n;
    }
    this.pendingLog.push(e);
  }

  clearLog() {
    this.log = [];
    this.logTrimmed = 0;
    this.pendingLog = [];
    this.changed();
  }

  // ---- firmware output -----------------------------------------------------

  onLine(raw: string) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) return;
    let kind: LogKind = 'event';
    let routine = false;
    let m: RegExpMatchArray | null;
    if (line.startsWith('C ')) {
      ({ kind, routine } = this.onFrame(line));
    } else if ((m = line.match(/^mode: (\w+) saved, restarting/))) {
      this.restarting = m[1] as Mode;
      this.notice = { status: 'info', text: `The board is restarting in ${m[1]} mode…` };
    } else if ((m = line.match(/^mode: already (\w+)/))) {
      this.mode = m[1] as Mode;
    } else if ((m = line.match(/^mode: (\w+)(?: \((.*)\))?$/))) {
      this.mode = m[1] as Mode;
      if (this.restarting) {
        this.restarting = null;
        this.notice = null;
      }
      if (this.updating) {
        this.updating = false;
        this.notice = { status: 'success', text: `Firmware updated. The board is back in ${m[1]} mode.` };
      }
      const extra = m[2]?.match(/^(.*), light (auto|\d+)$/);
      this.benchState = extra ? extra[1] : null;
      this.benchLight = extra ? (extra[2] === 'auto' ? 'auto' : Number(extra[2])) : null;
    } else if (line.startsWith('commands:')) {
      kind = '';
    } else if ((m = line.match(/^bench: 0x0D byte 0 = ([0-9A-F]{2})/))) {
      this.benchLevel = parseInt(m[1], 16);
      kind = 'light';
    } else if (line === 'bench: bus quiet, sending') {
      this.benchState = 'sending';
    } else if (line.startsWith('bench: stopped')) {
      this.benchState = line.slice('bench: '.length);
      kind = 'bad';
    } else if ((m = line.match(/^bench: light (auto|\d+)$/))) {
      this.benchLight = m[1] === 'auto' ? 'auto' : Number(m[1]);
      if (this.benchLight !== 'auto') this.benchLevel = this.benchLight;
      kind = 'light';
    } else if ((m = line.match(/^sleep: (.*)/))) {
      this.asleep = m[1];
    } else if ((m = line.match(/^! dropped (\d+)/))) {
      this.dropped += Number(m[1]);
      kind = 'warn';
    } else {
      kind = '';
    }
    this.addLog(line, kind, routine);
    this.changed();
  }

  private keyPress(name: string, at: number) {
    this.lastKey = { name, at };
    this.recentKeys = [{ name, at }, ...this.recentKeys].slice(0, 10);
  }

  private onFrame(line: string): { kind: LogKind; routine: boolean } {
    const f = parseFrameLine(line);
    if (!f) return { kind: '', routine: false };
    const now = performance.now();
    let s = this.frames.get(f.id);
    if (!s) {
      s = { id: f.id, pid: f.pid, name: FRAME_NAMES[f.id] ?? '', count: 0, at: 0, period: null, data: [], wheel: null, check: 'ok', bad: 0, noResponse: 0 };
      this.frames.set(f.id, s);
    }
    if (s.at) {
      const dt = now - s.at;
      s.period = s.period == null ? dt : s.period * 0.8 + dt * 0.2;
    }
    s.at = now;
    s.count++;
    s.pid = f.pid;
    s.data = f.data;
    s.wheel = f.wheel;
    s.check = f.check;
    if (f.check === 'no response') s.noResponse++;
    this.total++;
    this.lastFrameAt = now;
    this.asleep = null;
    this.rate.push(now);

    let kind: LogKind = '';
    let routine = true;
    if (f.check === 'bad checksum' || f.check === 'bad parity') {
      s.bad++;
      this.badFrames++;
      kind = 'bad';
      routine = false;
    }
    const d = f.data;
    const wallNow = Date.now();
    if (f.id === 0x0d && d.length >= 4) {
      const wheel = f.wheel && f.wheel.length >= 4 ? f.wheel : d; // without a rewrite the wheel gets the frame as it is
      if (this.light.car !== d[0]) {
        routine = false;
        kind ||= 'light';
      }
      this.light = {
        car: d[0],
        carFormat: lightFormat(d),
        wheel: wheel[0],
        wheelFormat: lightFormat(wheel),
        rewritten: !!f.wheel,
      };
    }
    if (f.id === 0x0e && d.length >= 4) {
      const code = d[1];
      if (code !== this.held0E) {
        if (code) this.keyPress(KEYS_0E[code] ?? `0x0E key ${hex(code)}`, wallNow);
        this.held0E = code;
        routine = false;
      }
      if (code) kind ||= 'key';
    }
    if (f.id === 0x0f && d.length >= 4) {
      const code = d[2];
      const ta = (d[3] & 0x40) !== 0;
      if (code !== this.held0F) {
        if (code !== KEY_0F_IDLE) this.keyPress(KEYS_0F[code] ?? `0x0F key ${hex(code)}`, wallNow);
        this.held0F = code;
        routine = false;
      }
      if (this.taBit !== null && this.taBit !== ta) routine = false;
      this.taBit = ta;
      if (code !== KEY_0F_IDLE) kind ||= 'key';
    }
    this.keyHeld = this.held0E !== 0 || this.held0F !== KEY_0F_IDLE;
    return { kind, routine };
  }
}

export const store = new ConsoleStore();
export type { ConsoleStore };
