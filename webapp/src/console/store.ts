import {
  FRAME_NAMES,
  KEYS_0E,
  KEYS_0F,
  KEY_0E_TA,
  KEY_0F_IDLE,
  OPERATION_MODES,
  describeFrame,
  hex,
  lightFormat,
  moduleLabel,
  parseFrameLine,
  type FrameCheck,
  type Mode,
} from './lin';
import { t } from '../i18n';

/**
 * Bits that change in normal traffic or are decoded elsewhere (brightness, keys, counters, CRCs,
 * sensor values), per byte. A change in any other bit is something we don't understand yet, so
 * "Events only" keeps it. 'all' = the whole frame is routine; IDs not listed are unknown.
 */
const ROUTINE_BITS: Record<number, readonly number[] | 'all'> = {
  0x0d: [0xff], // brightness; bytes 1-3 are unmapped flags
  0x0e: [0xff, 0xff, 0x00, 0xff], // counter, key code, held flag
  0x0f: [0xff, 0xff, 0xff, 0x40], // CRC, counter, key code, Travel Assist bit
  0x11: 'all', // hands-on sensor values
  0x13: [],
  0x3a: [0xff], // wheel temperature
};
const DIAG_IDS = new Set([0x3c, 0x3d]);

export type LogKind = '' | 'tx' | 'event' | 'key' | 'warn' | 'bad' | 'light';

export interface LogEntry {
  t: number; // Date.now() when the line arrived
  text: string;
  kind: LogKind;
  routine: boolean; // hidden by "Events only"
  desc?: string; // key PRESS / RELEASE; other descriptions are derived from the text when shown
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
  fromWheel: number[] | null; // what the wheel sent, when the adapter changed it for the car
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
  name: string; // the button the car got
  at: number;
  wheel?: string; // the button pressed on the wheel, when the buttons module sent another one
}

/** One setting of a module, as the firmware's `<module>` help describes it. */
export interface SettingHelp {
  spec: string; // e.g. "follow|fixed", "0-100", "none|*"
  desc: string;
}

export interface ModuleInfo {
  name: string;
  on: boolean;
  settings: [string, string][]; // in the firmware's order
  summary: string;
  help: Map<string, SettingHelp>;
}

const LOG_KEEP_MAX = 500_000; // about 1.5 h of traffic
const MODULES_CACHE_KEY = 'lin-console:modules';

type CachedModule = Omit<ModuleInfo, 'help'> & { help: [string, SettingHelp][] };

function loadCachedModules(): ModuleInfo[] {
  try {
    const raw = localStorage.getItem(MODULES_CACHE_KEY);
    const list = raw ? (JSON.parse(raw) as CachedModule[]) : [];
    return list.map((m) => ({ ...m, help: new Map(m.help) }));
  } catch {
    return [];
  }
}
export interface ToastMsg {
  status: Notice['status'];
  text: string;
}

/** A command whose reply gets a toast: the reply line tells whether it worked. */
type Pending =
  | { kind: 'save' | 'defaults' | 'revert' }
  | { kind: 'on' | 'off' | 'module-defaults'; module: string };

const NOT_MODULES = new Set(['firmware', 'hardware', 'lin', 'mode', 'cpu', 'settings', 'carsim', 'error', 'sleep', 'commands', 'modules', 'probe']);

/** A restart the board announced: into another operation mode, or at another processor speed (MHz). */
const CLEAR_ON_RECONNECT_KEY = 'log.clearOnReconnect';

function readFlag(key: string) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export type Restart = { mode: Mode } | { cpu: number } | { lin: string } | { defaults: true } | { reset: true };

class ConsoleStore {
  link: Link | null = null;
  want = false; // stay connected: reopen the board when it comes back
  restarting: Restart | null = null;
  updating = false; // the board was sent into its USB bootloader for a firmware update
  connectedAt = 0;
  notice: Notice | null = null;

  build: number | null = null; // firmware build the board reports; null before build numbers
  lin: string | null = null; // LIN wiring: normal (car on J1) or swapped (car on J2); null before build 15
  hardware: string | null = null; // hardware type (A, B) the firmware found; null on firmware that only knows type A
  mode: Mode | null = null;
  carsimState: string | null = null;
  cpu: number | null = null; // processor speed in MHz; null on firmware from before the `cpu` command
  modules = new Map<string, ModuleInfo>();
  /** The modules seen last time, so the list stays visible while no board is connected. */
  cachedModules: ModuleInfo[] = loadCachedModules();
  settingsSaved: boolean | null = null;
  carBrightness: number | null = null; // what the simulated car sends (carsim)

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

  log: LogEntry[] = [];
  logTrimmed = 0;
  logEpoch = 0; // bumped by clearLog, so the log view redraws
  clearOnReconnect = readFlag(CLEAR_ON_RECONNECT_KEY);

  version = 0;
  private held0E = 0;
  private held0F = KEY_0F_IDLE;
  private heldTA = false;
  // What the wheel itself reports: the same as the car side unless the buttons module remaps.
  private wheel0E = 0;
  private wheel0F = KEY_0F_IDLE;
  private wheelTA = false;
  private lightChangedAt: { car?: number; frame?: number } = {};
  private rate: number[] = [];
  private dirty = true;
  private listeners = new Set<() => void>();
  private logListeners = new Set<(entries: LogEntry[]) => void>();
  private toastListeners = new Set<(t: ToastMsg) => void>();
  private pending: Pending | null = null;
  private pendingLog: LogEntry[] = [];
  private helpSection: 'commands' | 'modules' | 'loaded' | null = null;
  private lastModuleLine: string | null = null;
  private lastHelpKey: { module: string; key: string } | null = null;
  private introSent = false;
  private noticeTimer: number | undefined;
  private cacheTimer: number | undefined;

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

  private cacheModules() {
    window.clearTimeout(this.cacheTimer);
    this.cacheTimer = window.setTimeout(() => {
      this.cachedModules = [...this.modules.values()].map((m) => ({ ...m, help: new Map(m.help) }));
      try {
        const list: CachedModule[] = this.cachedModules.map((m) => ({ ...m, help: [...m.help] }));
        localStorage.setItem(MODULES_CACHE_KEY, JSON.stringify(list));
      } catch {
        // storage blocked (private window): the list just isn't remembered
      }
    }, 500);
  }

  framesPerSecond(now = performance.now()) {
    while (this.rate.length && now - this.rate[0] > 1000) this.rate.shift();
    return this.rate.length;
  }

  onToast(fn: (t: ToastMsg) => void) {
    this.toastListeners.add(fn);
    return () => {
      this.toastListeners.delete(fn);
    };
  }

  /** A short message that goes away by itself (unlike `notice`, which follows the connection state). */
  toast(status: ToastMsg['status'], text: string) {
    this.toastListeners.forEach((fn) => fn({ status, text }));
  }

  private pendingFor(cmd: string): Pending | null {
    const w = cmd.trim().split(/\s+/);
    if (w.length === 1 && (w[0] === 'save' || w[0] === 'defaults' || w[0] === 'revert')) return { kind: w[0] };
    if (w.length === 2 && this.modules.has(w[0])) {
      if (w[1] === 'on' || w[1] === 'off') return { kind: w[1], module: w[0] };
      if (w[1] === 'defaults') return { kind: 'module-defaults', module: w[0] };
    }
    return null;
  }

  // ---- connection ----------------------------------------------------------

  attach(link: Link) {
    this.link = link;
    this.connectedAt = Date.now();
    this.resetBoard();
    if (this.clearOnReconnect) this.clearLog();
    if (!this.updating) this.notice = null;
    this.addLog(link.kind === 'demo' ? t.log.demoConnected : t.log.connected, 'event');
    this.changed();
  }

  /** The board went away by itself: restart, update mode, unplugged or asleep. */
  lost(link: Link) {
    if (this.link !== link) return;
    this.link = null;
    if (this.updating) {
      this.addLog(t.log.restartingIntoUpdate, 'event');
      this.notice = { status: 'info', text: t.notices.inUpdateMode };
    } else if (this.restarting) {
      this.addLog(t.log.restarting, 'event');
    } else {
      this.addLog(t.log.disconnected, 'event');
      if (this.want) {
        this.notice = { status: 'warning', text: t.notices.disconnected };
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
    this.addLog(t.log.disconnected, 'event');
    this.notice = null;
    this.changed();
  }

  async send(cmd: string) {
    const link = this.link;
    if (!link) return;
    this.addLog('> ' + cmd, 'tx');
    this.pending = this.pendingFor(cmd);
    try {
      await link.write(cmd + '\n');
    } catch (e) {
      this.addLog(t.log.couldNotSend((e as Error).message), 'bad');
    }
    this.changed();
  }

  setNotice(n: Notice | null, ms = 0) {
    window.clearTimeout(this.noticeTimer);
    this.notice = n;
    if (n && ms) {
      this.noticeTimer = window.setTimeout(() => {
        if (this.notice === n) this.setNotice(null);
      }, ms);
    }
    this.changed();
  }

  private resetBoard() {
    this.build = null;
    this.hardware = null;
    this.lin = null;
    this.mode = null;
    this.carsimState = null;
    this.cpu = null;
    this.modules = new Map();
    this.settingsSaved = null;
    this.carBrightness = null;
    this.frames.clear();
    this.lastGood.clear();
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
    this.heldTA = false;
    this.held0E = 0;
    this.held0F = KEY_0F_IDLE;
    this.wheelTA = false;
    this.wheel0E = 0;
    this.wheel0F = KEY_0F_IDLE;
    this.helpSection = null;
    this.lastModuleLine = null;
    this.lastHelpKey = null;
    this.introSent = false;
  }

  /** After the first status block: ask for the module list and each module's settings help. */
  private sendIntro() {
    if (this.introSent || !this.link) return;
    this.introSent = true;
    const link = this.link;
    // Each module's own command gives its summary and settings help; `help` isn't needed.
    void (async () => {
      for (const name of this.modules.keys()) {
        if (this.link !== link) return;
        await this.send(name);
      }
    })();
  }

  // ---- log -----------------------------------------------------------------

  addLog(text: string, kind: LogKind, routine = false, desc?: string) {
    const e: LogEntry = { t: Date.now(), text, kind, routine };
    if (desc) e.desc = desc;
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
    this.logEpoch++;
    this.changed();
  }

  setClearOnReconnect(on: boolean) {
    this.clearOnReconnect = on;
    try {
      localStorage.setItem(CLEAR_ON_RECONNECT_KEY, on ? '1' : '0');
    } catch {
      // storage blocked: the choice lasts for this page only
    }
    this.changed();
  }

  // ---- firmware output -----------------------------------------------------

  onLine(raw: string) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) return;
    let kind: LogKind = 'event';
    let routine = false;
    let desc: string | undefined;
    if (line.startsWith('C ')) {
      ({ kind, routine, desc } = this.onFrame(line));
    } else if (line.startsWith('  ')) {
      this.onIndented(line);
      kind = '';
    } else {
      this.helpSection = null;
      kind = this.onMessage(line);
      if (kind === 'light') routine = this.fading('car'); // the simulated car's brightness
    }
    this.addLog(line, kind, routine, desc);
    this.changed();
  }

  private onMessage(line: string): LogKind {
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^firmware: .*\bbuild (\d+)$/))) {
      this.build = Number(m[1]);
      return '';
    } else if ((m = line.match(/^hardware: (\w+)$/))) {
      this.hardware = m[1];
      return '';
    } else if ((m = line.match(/^mode: (\w+)(?: saved| until power-off)?, restarting/))) {
      this.restarting = { mode: m[1] as Mode };
      this.setNotice({ status: 'info', text: t.notices.restarting });
    } else if ((m = line.match(/^cpu: (\d+) MHz(?: saved)?, restarting/))) {
      this.restarting = { cpu: Number(m[1]) };
      this.setNotice({ status: 'info', text: t.notices.restarting });
    } else if ((m = line.match(/^lin: (normal|swapped) saved, restarting/))) {
      this.restarting = { lin: m[1] };
      this.setNotice({ status: 'info', text: t.notices.restarting });
    } else if ((m = line.match(/^lin: (normal|swapped)(?: \(|$)/))) {
      this.lin = m[1];
      return '';
    } else if (/^lin: swapped is set, but /.test(line)) {
      this.lin = 'normal'; // stored, but this hardware can't: the board runs normal
      return '';
    } else if ((m = line.match(/^defaults: (saved, )?restarting/))) {
      if (this.pending?.kind === 'defaults') this.pending = null;
      if (m[1]) this.toast('success', t.toasts.allDefaults);
      this.restarting = { defaults: true };
      this.setNotice({ status: 'info', text: t.notices.restarting });
    } else if (/^restart: .*restarting/.test(line)) {
      this.restarting = { reset: true };
      this.setNotice({ status: 'info', text: t.notices.restarting });
    } else if ((m = line.match(/^cpu: (?:already )?(\d+) MHz$/))) {
      this.cpu = Number(m[1]);
    } else if ((m = line.match(/^mode: already (\w+)/))) {
      this.mode = m[1] as Mode;
    } else if ((m = line.match(/^mode: (\w+)(?: \((.*)\))?$/)) && OPERATION_MODES.includes(m[1] as Mode)) {
      this.mode = m[1] as Mode;
      this.carsimState = m[1] === 'carsim' ? (m[2] ?? null) : null;
      if (this.restarting) {
        this.restarting = null;
        this.setNotice(null);
      }
      if (this.updating) {
        this.updating = false;
        this.setNotice({ status: 'success', text: t.notices.firmwareUpdated(m[1], this.build) }, 15_000);
      }
    } else if ((m = line.match(/^settings: (saved|not saved|save failed)$/))) {
      const p = this.pending;
      this.pending = null;
      if (m[1] === 'save failed') {
        this.toast('error', t.toasts.saveFailed);
        return 'bad';
      }
      if (p?.kind === 'save' && m[1] === 'saved') this.toast('success', t.toasts.saved);
      if (p?.kind === 'defaults') this.toast('success', t.toasts.allDefaults);
      if (p?.kind === 'revert') this.toast('success', t.toasts.reverted);
      this.settingsSaved = m[1] === 'saved';
      setTimeout(() => this.sendIntro(), 0); // the status block ends with this line; log it first
    } else if ((m = line.match(/^carsim: (.*)$/))) {
      this.carsimState = m[1] === 'bus quiet, sending' ? 'sending' : m[1];
      if (m[1].startsWith('stopped')) return 'bad';
    } else if ((m = line.match(/^(?:backlight|light): car brightness (\d+)$/))) {
      this.carBrightness = Number(m[1]);
      return 'light';
    } else if ((m = line.match(/^([a-z][\w-]*): (on|off)((?: [\w-]+=\S+)*)\s*$/)) && !NOT_MODULES.has(m[1])) {
      const name = m[1];
      const settings = m[3]
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((kv) => kv.split('=') as [string, string]);
      const old = this.modules.get(name);
      this.modules.set(name, {
        name,
        on: m[2] === 'on',
        settings,
        summary: old?.summary ?? '',
        help: old?.help ?? new Map(),
      });
      this.lastModuleLine = name;
      const p = this.pending;
      if (p && 'module' in p && p.module === name) {
        this.pending = null;
        const label = moduleLabel(name);
        if (p.kind === 'module-defaults') this.toast('success', t.toasts.moduleDefaults(label));
        else this.toast('success', t.toasts.moduleActive(label, p.kind === 'on'));
      }
      // A module line after a change means the live settings differ from flash until `save`.
      if (this.settingsSaved !== null && this.lastCommandChangedSettings()) this.settingsSaved = false;
      this.cacheModules();
      return '';
    } else if ((m = line.match(/^error: (.*)$/))) {
      this.pending = null;
      this.toast('error', t.toasts.boardSays(m[1]));
      return 'bad';
    } else if (line === 'commands:') {
      this.helpSection = 'commands';
      return '';
    } else if (line === 'modules:') {
      this.helpSection = 'modules';
      return '';
    } else if (/^modules: \d+ of \d+ loaded$/.test(line)) {
      this.helpSection = 'loaded'; // the `modules` command's list follows
      return '';
    } else if ((m = line.match(/^sleep: (.*)/))) {
      this.asleep = m[1];
    } else if ((m = line.match(/^! dropped (\d+)/))) {
      this.dropped += Number(m[1]);
      return 'warn';
    } else if (line.startsWith('probe: ')) {
      // an event, so "Events only" keeps the probe steps
    } else {
      return '';
    }
    return 'event';
  }

  private lastCommandChangedSettings() {
    for (let i = this.log.length - 1; i >= 0 && i > this.log.length - 50; i--) {
      const e = this.log[i];
      if (e.kind !== 'tx') continue;
      const words = e.text.slice(2).trim().split(/\s+/);
      const mod = this.modules.get(words[0]);
      if (!mod || words.length < 2) return false;
      // carsim settings are never saved by the firmware, so they leave nothing unsaved
      return !(words.length === 3 && mod.help.get(words[1])?.desc.startsWith('carsim:'));
    }
    return false;
  }

  /** Help text: the `help` command's module list, and a module's `<module>` settings help. */
  private onIndented(line: string) {
    let m: RegExpMatchArray | null;
    if (this.helpSection === 'commands') return;
    if (this.helpSection === 'loaded') {
      // "  <name> on|off <frame IDs> <summary>"
      if ((m = line.match(/^ {2}(\S+)\s+(on|off)\s/)) && this.modules.has(m[1])) this.modules.get(m[1])!.on = m[2] === 'on';
      return;
    }
    this.cacheModules();
    if (this.helpSection === 'modules') {
      if ((m = line.match(/^ {2}(\S+)\s+(.+)$/)) && this.modules.has(m[1])) this.modules.get(m[1])!.summary = m[2];
      return;
    }
    if (
      (m = line.match(/^ {2}(\S+) (\S+) (\S+)(?:\s{2,}(.+))?\s*$/)) &&
      this.modules.has(m[1]) &&
      // the description is optional, but then the key must be one of the module's settings
      (m[4] || this.modules.get(m[1])!.settings.some(([k]) => k === m![2]))
    ) {
      this.modules.get(m[1])!.help.set(m[2], { spec: m[3], desc: m[4] ?? '' });
      this.lastHelpKey = { module: m[1], key: m[2] };
    } else if ((m = line.match(/^ {2}(\S+) {3,}(\S.*)$/)) && this.modules.has(m[1]) && this.lastHelpKey?.module === m[1]) {
      const h = this.modules.get(m[1])!.help.get(this.lastHelpKey.key);
      if (h) h.desc += ' ' + m[2];
    } else if (this.lastModuleLine && this.modules.has(this.lastModuleLine)) {
      const mod = this.modules.get(this.lastModuleLine)!;
      if (!mod.summary) mod.summary = line.trim();
    }
  }

  /**
   * True if this brightness also changed within the last second: a fade (car sim breathing), which
   * "Events only" hides, and not a single change.
   */
  private fading(what: 'car' | 'frame') {
    const now = performance.now();
    const fading = now - (this.lightChangedAt[what] ?? -Infinity) < 1000;
    this.lightChangedAt[what] = now;
    return fading;
  }

  private keyPress(name: string, at: number, wheel?: string) {
    this.lastKey = { name, at, wheel };
    this.recentKeys = [this.lastKey, ...this.recentKeys].slice(0, 10);
  }

  /** The button held on the wheel itself right now, null if none. */
  private wheelKey(): string | null {
    if (this.wheelTA || this.wheel0E === KEY_0E_TA) return t.buttons.travelAssist;
    if (this.wheel0E) return KEYS_0E[this.wheel0E] ?? t.buttons.unknownKey('0x0E', hex(this.wheel0E));
    if (this.wheel0F !== KEY_0F_IDLE) return KEYS_0F[this.wheel0F] ?? t.buttons.unknownKey('0x0F', hex(this.wheel0F));
    return null;
  }

  private onFrame(line: string): { kind: LogKind; routine: boolean; desc?: string } {
    const f = parseFrameLine(line);
    if (!f) return { kind: '', routine: false };
    const now = performance.now();
    let s = this.frames.get(f.id);
    if (!s) {
      s = { id: f.id, pid: f.pid, name: FRAME_NAMES[f.id] ?? '', count: 0, at: 0, period: null, data: [], wheel: null, fromWheel: null, check: 'ok', bad: 0, noResponse: 0 };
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
    s.fromWheel = f.fromWheel;
    s.check = f.check;
    if (f.check === 'no response') s.noResponse++;
    this.total++;
    this.lastFrameAt = now;
    this.asleep = null;
    this.rate.push(now);

    let kind: LogKind = '';
    let routine = true;
    const changes = f.check === 'ok' ? this.unknownChanges(f.id, f.data) : null;
    if (changes) routine = false;
    if (DIAG_IDS.has(f.id)) routine = false; // diagnostics are rare: always worth seeing
    if (f.check === 'bad checksum' || f.check === 'bad crc' || f.check === 'bad parity') {
      s.bad++;
      this.badFrames++;
      kind = 'bad';
      routine = false;
    }
    const d = f.data;
    const wallNow = Date.now();
    if (f.id === 0x0d && d.length >= 4) {
      const wheel = f.wheel && f.wheel.length >= 4 ? f.wheel : d; // without a rewrite the wheel gets the frame as it is
      // In carsim the board itself is the car: what it simulates comes from "backlight: car brightness".
      const sim = this.mode === 'carsim' && this.carBrightness != null;
      const car = sim ? this.carBrightness! : d[0];
      if (this.light.car !== car || this.light.wheel !== wheel[0]) {
        if (!this.fading('frame')) routine = false;
        kind ||= 'light';
      }
      this.light = {
        car,
        carFormat: sim ? t.backlight.simulated : lightFormat(d),
        wheel: wheel[0],
        wheelFormat: lightFormat(wheel),
        rewritten: !!f.wheel,
      };
    }
    // Key changes become PRESS / RELEASE events. A damaged frame could fake one, so only good frames count.
    const events: string[] = [];
    const press = (name: string) => {
      // A frame the adapter changed carries a button other than the one held on the wheel.
      const wheel = f.fromWheel ? this.wheelKey() : null;
      const remapped = wheel != null && wheel !== name;
      this.keyPress(name, wallNow, remapped ? wheel : undefined);
      events.push(remapped ? t.describe.pressRemapped(name, wheel) : t.describe.press(name));
    };
    const name0E = (c: number) => KEYS_0E[c] ?? t.buttons.unknownKey('0x0E', hex(c));
    const name0F = (c: number) => KEYS_0F[c] ?? t.buttons.unknownKey('0x0F', hex(c));
    const w = f.fromWheel ?? d; // the wheel's own frame: the same one unless the adapter changed it
    if (f.check === 'ok' && w.length >= 4) {
      if (f.id === 0x0e) this.wheel0E = w[1];
      if (f.id === 0x0f) {
        this.wheel0F = w[2];
        this.wheelTA = (w[3] & 0x40) !== 0;
      }
    }
    if (f.id === 0x0e && d.length >= 4 && f.check === 'ok') {
      const code = d[1];
      // TA also sets 0x0F byte 3 bit 6, which is where its events come from.
      if (code !== this.held0E) {
        if (this.held0E && this.held0E !== KEY_0E_TA) events.push(t.describe.release(name0E(this.held0E)));
        if (code && code !== KEY_0E_TA) press(name0E(code));
        this.held0E = code;
        routine = false;
      }
      if (code) kind ||= 'key';
    }
    if (f.id === 0x0f && d.length >= 4 && f.check === 'ok') {
      const code = d[2];
      const ta = (d[3] & 0x40) !== 0;
      if (code !== this.held0F) {
        if (this.held0F !== KEY_0F_IDLE) events.push(t.describe.release(name0F(this.held0F)));
        if (code !== KEY_0F_IDLE) press(name0F(code));
        this.held0F = code;
        routine = false;
      }
      if (ta !== this.heldTA) {
        if (ta) press(t.buttons.travelAssist);
        else events.push(t.describe.release(t.buttons.travelAssist));
        this.heldTA = ta;
        routine = false;
      }
      if (ta) kind ||= 'key';
      if (code !== KEY_0F_IDLE) kind ||= 'key';
    }
    if (events.length) kind ||= 'key';
    this.keyHeld = this.held0E !== 0 || this.held0F !== KEY_0F_IDLE || this.heldTA;
    let desc = events.length ? events.join(' · ') : undefined;
    if (changes) desc = [desc ?? describeFrame(line) ?? t.describe.unknownFrame, changes].join(' · ');
    return { kind, routine, desc };
  }

  private lastGood = new Map<number, number[]>();

  /**
   * What changed in this frame that we don't decode: an ID we don't know (and its first frame),
   * or a known frame's unmapped bits. Null when there's nothing new.
   */
  private unknownChanges(id: number, d: number[]): string | null {
    const prev = this.lastGood.get(id);
    this.lastGood.set(id, d);
    if (DIAG_IDS.has(id)) return null; // rare and decoded: never routine, see below
    const mask = ROUTINE_BITS[id];
    if (mask === 'all') return null;
    if (!prev) return mask ? null : t.describe.firstSeen;
    if (prev.length !== d.length) return t.describe.lengthChanged(prev.length, d.length);
    const changed = d
      .map((b, i) => ({ i, from: prev[i], to: b }))
      .filter(({ i, from, to }) => ((from ^ to) & ~(mask?.[i] ?? 0) & 0xff) !== 0)
      .map(({ i, from, to }) => t.describe.byteChanged(i, hex(from), hex(to)));
    return changed.length ? changed.join(', ') : null;
  }
}

export const store = new ConsoleStore();
// A hot update would leave the open link on the old module's state: reload the page instead.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

export type { ConsoleStore };
