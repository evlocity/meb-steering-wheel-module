import { CPU_SPEEDS, KEYS_0E, KEYS_0F, KEY_0E_TA, KEY_0F_IDLE, e2eCrc, hex, hexs, linChecksum, linPid, type Mode } from './lin';
import { store, type Link } from './store';

interface LightSettings {
  on: boolean;
  mode: 'follow' | 'fixed';
  min: number;
  level: number;
  carmode: 'fixed' | 'breathing';
  carfixed: number;
  carframe: 'id' | 'mqb';
  carflags: string; // MQB frame bytes 1-3 as 6 hex digits
}
const LIGHT_DEFAULTS: LightSettings = {
  on: true,
  mode: 'follow',
  min: 0,
  level: 100,
  carmode: 'breathing',
  carfixed: 100,
  carframe: 'mqb',
  carflags: 'F9FF3F',
};
const DEMO_CAR_LEVEL = 100; // what the demo's car sends in normal and passive mode
const BREATH_MS = 4000; // car sim breathing: 0 to 100 and back, as in the firmware
const WALK_BITS = 24; // carwalk, as in the firmware: each bit of carflags flipped in turn
const WALK_STEP_MS = 3000;
const WALK_FLIP_MS = 2000;
const SWEEP_MS = 120; // carwalk byte1-3: each value of the byte for this long, looping
const WALKS = ['off', 'bits', 'byte1', 'byte2', 'byte3'] as const;
const DEMO_BUILD = 1; // any number: the demo board never gets updated
const LIGHT_HELP = [
  'mode follow|fixed',
  'min 0-100             follow: min brightness',
  'level 0-100           fixed: fixed brightness',
  'carmode fixed|breathing  carsim: car brightness: fixed, or breathing from 0 to 100 and back',
  'carfixed 0-100           carsim: fixed: fixed car brightness',
  'carframe id|mqb          carsim: backlight frame sent by the module',
  'carflags <hex>           carsim: bytes 1-3 of the MQB frame, default F9FF3F',
  'carwalk off|bits|byte1|byte2|byte3  carsim: at brightness carfixed: bits flips each bit of',
  '                         carflags in turn (2 s flipped, 1 s back, 72 s, then off); byte1-3 runs',
  '                         that byte through 00-FF (0.12 s each, 31 s a round) until off',
];
const flagBytes = (hex6: string) => [0, 2, 4].map((i) => parseInt(hex6.slice(i, i + 2), 16));

// The buttons module's list, as in the firmware (modules/buttons.c): name, frame, code.
type ButtonFrame = 'keys' | 'cruise' | 'both';
interface DemoButton {
  name: string;
  in: ButtonFrame;
  code: number;
}
const BUTTONS: DemoButton[] = (
  [
    ['menu-right', 'keys', 0x02],
    ['menu-left', 'keys', 0x03],
    ['up', 'keys', 0x04],
    ['down', 'keys', 0x05],
    ['ok', 'keys', 0x07],
    ['vol-up', 'keys', 0x10],
    ['vol-down', 'keys', 0x11],
    ['next', 'keys', 0x15],
    ['previous', 'keys', 0x16],
    ['voice', 'keys', 0x19],
    ['view', 'keys', 0x23],
    ['heat', 'keys', 0x25],
    ['radar', 'keys', 0x0c],
    ['set', 'cruise', 0x81],
    ['cruise-up', 'cruise', 0x82],
    ['cruise-down', 'cruise', 0x84],
    ['res', 'cruise', 0x88],
    ['distance', 'cruise', 0xb0],
    ['travel-assist', 'both', KEY_0E_TA],
  ] as [string, ButtonFrame, number][]
).map(([name, frame, code]) => ({ name, in: frame, code }));
const BUTTONS_SUMMARY = 'button remap';
const BUTTONS_HELP = '* none|*  the button the car gets instead; none = no remap';
const TA_BIT = 0x40;

// Probe mode, as modules/buttons.c: keys[0] sends the code, keys[1] steps forward, keys[2] back.
interface ProbeState {
  on: boolean;
  in: 'keys' | 'cruise';
  code: number;
  keys: number[];
  last: number; // the last wheel key, so a held key steps once
}
const newProbe = (): ProbeState => ({ on: false, in: 'keys', code: 0x01, keys: [0x23, 0x04, 0x05], last: 0 });
const PROBE_SET_KEY = ['setsendbutton', 'setnextbutton', 'setprevbutton'];

interface RemapSettings {
  on: boolean;
  sent: Record<string, string>; // button -> the button the car gets instead
}
const copyRemap = (r: RemapSettings): RemapSettings => ({ on: r.on, sent: { ...r.sent } });
const REMAP_DEFAULTS: Record<string, string> = { previous: 'up', next: 'down' }; // as the firmware's defaults

// A simulated board that prints what the firmware prints, so the console can be tried without hardware.
class DemoBoard {
  private mode: Mode = 'carsim';
  private cpu = 48; // MHz, as on a blank board
  private lin = 'normal'; // LIN wiring, saved straight away like the speed
  private live: LightSettings = { ...LIGHT_DEFAULTS };
  private saved: LightSettings = { ...LIGHT_DEFAULTS };
  private remap: RemapSettings = { on: true, sent: { ...REMAP_DEFAULTS } };
  private savedRemap: RemapSettings = { on: true, sent: { ...REMAP_DEFAULTS } };
  private heldFrames = new Map<number, number[]>(); // the wheel's last response per relayed frame
  private wheelKey = 0; // what the wheel last reported, for remaps that cross frames
  private wheelCruise = KEY_0F_IDLE;
  private probe = newProbe(); // console `probe`, never saved
  private probeChanged = false;
  private unsaved = false; // module changes; mode and speed are compared with the saved ones
  private savedMode: Mode = 'normal';
  private savedCpu = 48;
  private carsimState = 'listening';
  private timers: number[] = [];
  private link: Link | null = null;
  private cnt = 0;
  private key0E = 0;
  private key0F = KEY_0F_IDLE;
  private ta = false;
  private lastCarLevel = -1;

  open() {
    store.want = true;
    const link: Link = {
      kind: 'demo',
      closed: false,
      write: async (text) => this.input(text),
      close: async () => this.stop(),
    };
    this.link = link;
    store.attach(link);
    this.boot();
  }

  private stop() {
    this.timers.forEach((t) => clearInterval(t));
    this.timers = [];
    if (this.link) this.link.closed = true;
  }

  private out(line: string) {
    if (this.link && !this.link.closed) store.onLine(line);
  }
  private every(ms: number, fn: () => void) {
    this.timers.push(window.setInterval(fn, ms));
  }
  private later(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private frame(id: number, data?: number[] | null, wheel?: number[] | null, fromWheel?: number[] | null) {
    const pid = linPid(id);
    let line = 'C ' + hex(pid);
    if (data) line += ' ' + hexs([...data, linChecksum(pid, data)]);
    if (wheel) line += '   -> W ' + hexs([...wheel, linChecksum(pid, wheel)]);
    if (fromWheel) line += '   <- W ' + hexs([...fromWheel, linChecksum(pid, fromWheel)]);
    this.out(line);
  }

  // ---- buttons module, as modules/buttons.c does it ----

  private sentFor(b: DemoButton | undefined) {
    const to = b && this.remap.sent[b.name];
    return to ? BUTTONS.find((x) => x.name === to) : undefined;
  }
  private pressed(frame: 'keys' | 'cruise', code: number) {
    return BUTTONS.find((b) => b.code === code && (b.in === frame || (b.in === 'both' && frame === 'keys')));
  }
  /** Whether a remap involves this frame: only then the module takes it. */
  private takes(id: number) {
    if (this.mode === 'passive' || !this.remap.on) return false;
    if (this.probe.on && (id === 0x0e || this.probe.in === 'cruise')) return true;
    return BUTTONS.some((b) => {
      const to = this.sentFor(b);
      if (!to) return false;
      return id === 0x0e ? b.in !== 'cruise' || to.in !== 'cruise' : b.in !== 'keys' || to.in !== 'keys';
    });
  }
  private takenIds() {
    return [0x0e, 0x0f].filter((id) => this.takes(id));
  }
  private relayKeys(wheel: number[]) {
    const d = [...wheel];
    let to = this.sentFor(this.pressed('keys', d[1]));
    const role = this.probeRole(d[1]);
    if (role === 0) {
      d[1] = this.probe.in === 'keys' ? this.probe.code : 0;
      if (this.probe.in !== 'keys') d[3] = 0;
    } else if (role > 0) {
      if (d[1] !== this.probe.last) {
        this.probe.code = this.probeStep(this.probe.in, this.probe.code, role === 1 ? 1 : -1);
        this.probeChanged = true;
      }
      d[1] = 0;
      d[3] = 0;
    } else if (to && to.in === 'cruise') {
      d[1] = 0;
      d[3] = 0;
    } else if (to) {
      d[1] = to.code;
    } else if (d[1] === 0) {
      to = this.sentFor(this.pressed('cruise', this.wheelCruise));
      if (to && to.in !== 'cruise') {
        d[1] = to.code;
        d[3] = 1;
      }
    }
    this.wheelKey = wheel[1];
    this.probe.last = wheel[1];
    return d;
  }
  private relayCruise(wheel: number[]) {
    const d = [...wheel];
    let to: DemoButton | undefined;
    if ((wheel[3] & TA_BIT) !== 0 && (to = this.sentFor(this.pressed('keys', KEY_0E_TA)))) {
      d[3] &= ~TA_BIT;
      if (to.in === 'cruise' && d[2] === KEY_0F_IDLE) d[2] = to.code;
    }
    if ((to = this.sentFor(this.pressed('cruise', wheel[2])))) {
      d[2] = to.in === 'cruise' ? to.code : KEY_0F_IDLE;
      if (to.in === 'both') d[3] |= TA_BIT;
    }
    const role = this.probeRole(this.wheelKey);
    if (role === 0) {
      if (this.probe.in === 'cruise' && d[2] === KEY_0F_IDLE) d[2] = this.probe.code;
    } else if (role < 0 && this.wheelKey !== KEY_0E_TA && (to = this.sentFor(this.pressed('keys', this.wheelKey)))) {
      if (to.in === 'cruise' && d[2] === KEY_0F_IDLE) d[2] = to.code;
      if (to.in === 'both') d[3] |= TA_BIT;
    }
    d[0] = e2eCrc(0x0f, d) ?? d[0];
    this.wheelCruise = wheel[2];
    return d;
  }
  /**
   * A button frame as the board logs it. While the module takes it in normal mode, the car gets
   * the wheel's previous response, remapped (none the first time), as the adapter does it. In
   * car sim the board is the car and takes the wheel's response remapped at once.
   */
  private buttonFrame(id: number, wheel: number[]) {
    if (!this.takes(id)) {
      this.heldFrames.delete(id);
      this.frame(id, wheel);
      return;
    }
    const from = this.mode === 'carsim' ? wheel : this.heldFrames.get(id);
    this.heldFrames.set(id, wheel);
    if (!from) {
      this.frame(id, null);
      return;
    }
    const car = id === 0x0e ? this.relayKeys(from) : this.relayCruise(from);
    const changed = car.some((b, i) => b !== from[i]);
    this.frame(id, car, null, changed ? from : null);
    if (this.probeChanged) {
      this.probeChanged = false;
      this.out(this.probeLine());
    }
  }

  // ---- what the firmware prints ----

  private moduleLine() {
    const s = this.live;
    return `backlight: ${s.on ? 'on' : 'off'} mode=${s.mode} min=${s.min} level=${s.level} carmode=${s.carmode} carfixed=${s.carfixed} carframe=${s.carframe} carflags=${s.carflags} carwalk=${this.walk}`;
  }
  private buttonsLine() {
    const r = this.remap;
    return `buttons: ${r.on ? 'on' : 'off'} ` + BUTTONS.map((b) => `${b.name}=${r.sent[b.name] ?? 'none'}`).join(' ');
  }
  private status() {
    this.out(`firmware: lin_light_bridge build ${DEMO_BUILD}`);
    this.out('hardware: A');
    this.out(this.lin === 'swapped' ? 'lin: swapped (car on J2, buttons on J1)' : 'lin: normal (car on J1, buttons on J2)');
    this.out(`mode: ${this.mode}` + (this.mode === 'carsim' ? ` (${this.carsimState})` : ''));
    this.out(`cpu: ${this.cpu} MHz`);
    this.out(this.moduleLine());
    this.out(this.buttonsLine());
    const notSaved =
      this.unsaved || (this.mode !== 'carsim' && this.mode !== this.savedMode) || this.cpu !== this.savedCpu;
    this.out(`settings: ${notSaved ? 'not saved' : 'saved'}`);
  }
  private help() {
    this.out('commands:');
    this.out('  status                       shows adapter info such as firmware build, mode, speed, modules');
    this.out('  modules                      lists all modules');
    this.out('  mode normal|passive|carsim   changes operation mode (restarts the board, without saving)');
    this.out('  cpu 48|125                   changes processor speed (saves it and restarts the board)');
    this.out('  lin normal|swapped           swapped: car on J2, buttons on J1 (saves it and restarts; hardware A)');
    this.out('  probe on|off                 enable/disables probe mode');
    this.out('  probe send <hex>|next|prev   sends a probe code (enables probe mode)');
    this.out('  probe setframe normal|cruise set frame to be sent in probe mode (normal = 0x0E, cruise = 0x0F)');
    this.out('  probe setsendbutton <button> set button to send probe code');
    this.out('  probe setnextbutton <button> set buttons to cycle probe codes');
    this.out('  probe setprevbutton <button> set buttons to cycle probe codes');
    this.out('  save                         write settings to flash');
    this.out('  revert                       undo unsaved changes (restores settings stored in flash)');
    this.out('  defaults                     reset all modules to their defaults (saves and restarts the board)');
    this.out('  <module>                     lists module info');
    this.out('  <module> on|off              loads/unloads a module');
    this.out('  <module> defaults            resets module settings to its defaults');
    this.out('  <module> <setting> <value>   changes a setting (without saving it)');
    this.out('modules:');
    this.out("  backlight MQB format");
    this.out(`  buttons  ${BUTTONS_SUMMARY}`);
  }
  private lightHelp() {
    this.out(this.moduleLine());
    this.out("  MQB format");
    for (const h of LIGHT_HELP) this.out('  backlight ' + h);
  }
  private buttonsHelp() {
    this.out(this.buttonsLine());
    this.out('  ' + BUTTONS_SUMMARY);
    this.out('  buttons ' + BUTTONS_HELP);
  }
  private listModules() {
    const row = (name: string, on: boolean, ids: string, summary: string) =>
      this.out(`  ${name.padEnd(10)} ${(on ? 'on' : 'off').padEnd(4)} ${ids.padEnd(12)} ${summary}`);
    this.out(`modules: ${Number(this.live.on) + Number(this.remap.on)} of 2 loaded`);
    row('backlight', this.live.on, '0x0D', 'MQB format');
    row('buttons', this.remap.on, this.takenIds().map((id) => '0x' + hex(id)).join(',') || '-', BUTTONS_SUMMARY);
  }

  private wheelLevel(car: number) {
    const s = this.live;
    if (s.mode === 'fixed') return s.level;
    return Math.max(s.min, Math.min(100, car));
  }

  // ---- traffic ----

  private boot() {
    this.cnt = 0;
    this.key0E = 0;
    this.key0F = KEY_0F_IDLE;
    this.ta = false;
    this.carsimState = 'listening';
    this.lastCarLevel = -1;
    this.heldFrames.clear();
    this.wheelKey = 0;
    this.wheelCruise = KEY_0F_IDLE;
    this.probe = newProbe(); // a restart ends probe mode and resets its keys
    this.status();
    const keys0E = Object.keys(KEYS_0E).map(Number).filter((k) => k !== KEY_0E_TA);
    const keys0F = Object.keys(KEYS_0F).map(Number);
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const press = (key: { e?: number; f?: number; ta?: boolean }, hold: number) => {
      if (key.e) this.key0E = key.e;
      if (key.f) this.key0F = key.f;
      if (key.ta) this.ta = true;
      this.later(hold, () => {
        this.key0E = 0;
        this.key0F = KEY_0F_IDLE;
        this.ta = false;
      });
    };
    // Like a driver: mostly quiet for 2.5-10 s, then one press, or now and then a few taps of
    // the same button in a row. Taps last 0.1-0.25 s; one single press in seven is held ~1 s.
    const next = () => {
      const r = Math.random();
      // Half the presses are buttons with a remap (or View while probing), so a change shows up soon.
      const remapped = BUTTONS.filter(
        (b) => this.remap.on && (this.remap.sent[b.name] || (this.probe.on && b.in === 'keys' && this.probe.keys.includes(b.code))),
      );
      const b = remapped.length && Math.random() < 0.5 ? pick(remapped) : null;
      const key = b
        ? b.in === 'keys'
          ? { e: b.code }
          : b.in === 'cruise'
            ? { f: b.code }
            : { e: KEY_0E_TA, ta: true }
        : r < 0.65
          ? { e: pick(keys0E) }
          : r < 0.9
            ? { f: pick(keys0F) }
            : { e: KEY_0E_TA, ta: true };
      const taps = Math.random() < 0.3 ? 2 + Math.floor(Math.random() * 3) : 1;
      let t = 0;
      for (let i = 0; i < taps; i++) {
        const hold = taps === 1 && Math.random() < 0.15 ? 800 + Math.random() * 700 : 100 + Math.random() * 150;
        this.later(t, () => press(key, hold));
        t += hold + 300 + Math.random() * 500;
      }
      this.later(t + 2500 + Math.random() * 7500, next);
    };
    this.later(1500 + Math.random() * 3000, next);
    if (this.mode === 'carsim') this.bootCarsim();
    else this.bootCar();
  }

  private buttons0E() {
    const c = this.cnt++ & 0x0f;
    return [0x80 | c, this.key0E, 0x00, this.key0E ? 0x01 : 0x00, 0xa0, 0, 0, 0];
  }
  private buttons0F() {
    const d = [0, 0x40 | (this.cnt & 0x0f), this.key0F, 0x2a | (this.ta ? 0x40 : 0), 0, 0, 0, 0];
    d[0] = e2eCrc(0x0f, d) ?? 0;
    return d;
  }

  private walkStart: number | null = null;
  private walkShown = -1;
  private walk: (typeof WALKS)[number] = 'off';

  /** carwalk: carflags with the current step's bit flipped, or null when no walk is running. */
  private walkFlags(): number[] | null {
    if (this.walkStart == null) return null;
    const base = flagBytes(this.live.carflags);
    const t = Date.now() - this.walkStart;
    const h = (b: number[]) => b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    if (this.walk.startsWith('byte')) {
      const byte = Number(this.walk.slice(4)) - 1;
      const value = Math.floor(t / SWEEP_MS) % 256;
      base[byte] = value;
      if (value !== this.walkShown) {
        this.walkShown = value;
        this.out(`backlight: sweep byte ${byte + 1} = ${h([value])}: ${h(base)}`);
      }
      return base;
    }
    const step = Math.floor(t / WALK_STEP_MS);
    if (step >= WALK_BITS) {
      this.walkStart = null;
      this.walk = 'off';
      this.out(`backlight: walk done, back to ${h(base)}`);
      this.out(this.moduleLine());
      return null;
    }
    const byte = Math.floor(step / 8);
    const bit = 7 - (step % 8);
    const flags = [...base];
    flags[byte] ^= 1 << bit;
    if (step !== this.walkShown) {
      this.walkShown = step;
      this.out(`backlight: walk ${step + 1}/${WALK_BITS}: byte ${byte + 1} bit ${bit} flipped: ${h(flags)}`);
    }
    return t % WALK_STEP_MS < WALK_FLIP_MS ? flags : base;
  }

  private bootCarsim() {
    this.later(1000, () => {
      this.carsimState = 'sending';
      this.out('carsim: bus quiet, sending');
      let slot = 0;
      this.every(20, () => {
        const sched = this.live.on ? [0x0d, 0x0e, 0x0f] : [0x0e, 0x0f];
        const id = sched[slot++ % sched.length];
        if (id === 0x0d) {
          const s = this.live;
          const walk = this.walkFlags();
          if (walk) {
            this.frame(0x0d, [this.wheelLevel(s.carfixed), ...walk]);
            return;
          }
          const t = Date.now() % BREATH_MS;
          const half = BREATH_MS / 2;
          const b = s.carmode === 'fixed' ? s.carfixed : Math.floor(((t < half ? t : BREATH_MS - t) * 100) / half);
          if (b !== this.lastCarLevel) {
            this.out(`backlight: car brightness ${b}`);
            this.lastCarLevel = b;
          }
          this.frame(0x0d, s.carframe === 'mqb' ? [this.wheelLevel(b), ...flagBytes(s.carflags)] : [b, 0x7f, b, 0x3f]);
        } else if (id === 0x0e) this.buttonFrame(0x0e, this.buttons0E());
        else this.buttonFrame(0x0f, this.buttons0F());
      });
    });
  }

  private bootCar() {
    const schedule = [0x0d, 0x0e, 0x0f, 0x11, 0x0e, 0x0f, 0x3a, 0x13, 0x0e, 0x0f, 0x11, 0x0e, 0x0f];
    let slot = 0;
    this.every(10, () => {
      const id = schedule[slot++ % schedule.length];
      if (id === 0x0d) {
        const carLevel = DEMO_CAR_LEVEL;
        const car = [carLevel, 0x7f, carLevel, 0x3f];
        const rewrite = this.mode === 'normal' && this.live.on;
        this.frame(0x0d, car, rewrite ? [this.wheelLevel(carLevel), 0xf9, 0xff, 0x3f] : null);
      } else if (id === 0x0e) this.buttonFrame(0x0e, this.buttons0E());
      else if (id === 0x0f) this.buttonFrame(0x0f, this.buttons0F());
      else if (id === 0x11) this.frame(0x11, [0xf0, 0x0c, 0x22, 0x2b, 0x32, 0, 0, 0]);
      else if (id === 0x3a) this.frame(0x3a, [0x56, 0xf8]);
      else this.frame(0x13, [0xa4, 0xfe]);
    });
  }

  // ---- commands ----

  private setLight(key: string, v: string): string | null {
    const s = this.live;
    const level = (x: string) => (/^\d+$/.test(x) && Number(x) <= 100 ? Number(x) : null);
    if (key === 'mode') {
      if (v !== 'follow' && v !== 'fixed') return 'mode is follow or fixed';
      s.mode = v;
    } else if (key === 'min') {
      const n = level(v);
      if (n == null) return 'min is 0-100';
      s.min = n;
    } else if (key === 'level') {
      const n = level(v);
      if (n == null) return 'level is 0-100';
      s.level = n;
    } else if (key === 'carmode') {
      if (v !== 'fixed' && v !== 'breathing') return 'carmode is fixed or breathing';
      s.carmode = v;
    } else if (key === 'carfixed') {
      const n = level(v);
      if (n == null) return 'carfixed is 0-100';
      s.carfixed = n;
    } else if (key === 'carframe') {
      if (v !== 'id' && v !== 'mqb') return 'carframe is id or mqb';
      s.carframe = v;
    } else if (key === 'carflags') {
      if (!/^[0-9a-fA-F]{6}$/.test(v)) return 'carflags is 6 hex digits, bytes 1-3 (MQB default F9FF3F)';
      s.carflags = v.toUpperCase();
    } else if (key === 'carwalk') {
      const w = v === 'on' ? 'bits' : WALKS.find((x) => x === v); // "on": build 12 name
      if (!w) return 'carwalk is off, bits, byte1, byte2 or byte3';
      if (w !== 'off' && s.carframe !== 'mqb') return 'carwalk needs carframe mqb';
      this.walk = w;
      this.walkStart = w === 'off' ? null : Date.now();
      this.walkShown = -1;
    } else {
      return 'settings are mode, min, level, carmode, carfixed, carframe, carflags, carwalk';
    }
    return null;
  }

  private input(text: string) {
    for (const cmd of text.split('\n').map((x) => x.trim()).filter(Boolean)) {
      const w = cmd.split(/\s+/);
      if (w.length > 3) this.out('error: too many words');
      else if (w[0] === 'status') this.status();
      else if (w[0] === 'help') this.help();
      else if (w[0] === 'modules' && w.length === 1) this.listModules();
      else if (w[0] === 'save') {
        this.saved = { ...this.live };
        this.savedRemap = copyRemap(this.remap);
        this.unsaved = false;
        if (this.mode !== 'carsim') this.savedMode = this.mode;
        this.savedCpu = this.cpu;
        this.out('settings: saved');
      } else if (w[0] === 'revert') {
        const { carmode, carfixed, carframe, carflags } = this.live;
        this.live = { ...this.saved, carmode, carfixed, carframe, carflags };
        this.remap = copyRemap(this.savedRemap);
        this.unsaved = false;
        this.status();
      } else if (w[0] === 'defaults') {
        this.restart('defaults: saved, restarting', () => {
          this.live = { ...LIGHT_DEFAULTS };
          this.saved = { ...LIGHT_DEFAULTS };
          this.remap = { on: true, sent: { ...REMAP_DEFAULTS } };
          this.savedRemap = { on: true, sent: { ...REMAP_DEFAULTS } };
          this.unsaved = false;
        });
      } else if (w[0] === 'restart' && w.length === 1) {
        this.restart('restart: from saved settings, restarting', () => {
          this.live = { ...this.saved };
          this.remap = copyRemap(this.savedRemap);
          this.mode = this.savedMode;
          this.unsaved = false;
        });
      } else if (w[0] === 'mode' && w.length === 2) {
        if (!['normal', 'passive', 'carsim'].includes(w[1])) this.out('error: mode is normal, passive or carsim');
        else if (w[1] === this.mode) this.out(`mode: already ${w[1]}`);
        else {
          const mode = w[1] as Mode;
          this.restart(mode === 'carsim' ? `mode: ${mode} until power-off, restarting` : `mode: ${mode}, restarting`, () => {
            this.mode = mode;
          });
        }
      } else if (w[0] === 'lin' && w.length <= 2) {
        const line = (l: string) => (l === 'swapped' ? 'lin: swapped (car on J2, buttons on J1)' : 'lin: normal (car on J1, buttons on J2)');
        if (w.length === 1 || w[1] === this.lin) this.out(line(this.lin));
        else if (w[1] !== 'normal' && w[1] !== 'swapped') this.out('error: lin is normal or swapped');
        else {
          const lin = w[1];
          this.restart(`lin: ${lin} saved, restarting`, () => {
            this.lin = lin; // saved straight away, like the speed
          });
        }
      } else if (w[0] === 'cpu' && w.length <= 2) {
        const mhz = /^\d+$/.test(w[1] ?? '') ? Number(w[1]) : NaN;
        if (w.length === 1) this.out(`cpu: ${this.cpu} MHz`);
        else if (!CPU_SPEEDS.includes(mhz)) this.out('error: cpu is 48 or 125 (MHz)');
        else if (mhz === this.cpu) this.out(`cpu: already ${mhz} MHz`);
        else {
          this.restart(`cpu: ${mhz} MHz saved, restarting`, () => {
            this.cpu = mhz;
            this.savedCpu = mhz; // only the speed is saved
          });
        }
      } else if (w[0] === 'backlight') {
        if (w.length === 1) this.lightHelp();
        else if (w.length === 2 && (w[1] === 'on' || w[1] === 'off')) {
          this.live.on = w[1] === 'on';
          this.walkStart = null;
          this.walk = 'off';
          this.unsaved = true;
          this.out(this.moduleLine());
        } else if (w.length === 2 && w[1] === 'defaults') {
          this.live = { ...LIGHT_DEFAULTS, on: this.live.on };
          this.unsaved = true;
          this.out(this.moduleLine());
        } else if (w.length === 3 && !this.live.on) {
          this.out('error: backlight: off (not loaded), switch it on first');
        } else if (w.length === 3) {
          const err = this.setLight(w[1], w[2]);
          if (err) this.out(`error: backlight: ${err}`);
          else {
            if (!w[1].startsWith('car')) this.unsaved = true; // car sim settings are never saved
            this.out(this.moduleLine());
          }
        } else this.out('error: backlight: expected: on, off, defaults or <setting> <value>');
      } else if (w[0] === 'probe') {
        this.probeCommand(w[1], w[2]);
      } else if (w[0] === 'buttons') {
        const r = this.remap;
        if (w.length === 1) this.buttonsHelp();
        else if (w.length === 2 && (w[1] === 'on' || w[1] === 'off')) {
          r.on = w[1] === 'on';
          this.unsaved = true;
          this.out(this.buttonsLine());
        } else if (w.length === 2 && w[1] === 'defaults') {
          r.sent = { ...REMAP_DEFAULTS };
          this.unsaved = true;
          this.out(this.buttonsLine());
        } else if (w.length === 3 && !r.on) {
          this.out('error: buttons: off (not loaded), switch it on first');
        } else if (w.length === 3) {
          const known = (name: string) => BUTTONS.some((b) => b.name === name);
          if (!known(w[1])) this.out('error: buttons: no such button; `buttons` lists them');
          else if (w[2] !== 'none' && !known(w[2])) this.out("error: buttons: the value is another button's name, or none");
          else {
            if (w[2] === 'none' || w[2] === w[1]) delete r.sent[w[1]];
            else r.sent[w[1]] = w[2];
            this.unsaved = true;
            this.out(this.buttonsLine());
          }
        } else this.out('error: buttons: expected: on, off, defaults or <setting> <value>');
      } else this.out('error: unknown command, type help');
    }
  }

  // ---- probe, as console.c and modules/buttons.c ----

  private probeRole(key: number) {
    return this.probe.on && key !== 0 ? this.probe.keys.indexOf(key) : -1;
  }
  private probeStep(frame: 'keys' | 'cruise', from: number, dir: number) {
    let code = from;
    for (let i = 0; i < 256; i++) {
      code = (code + dir + 256) & 0xff;
      if (code !== (frame === 'keys' ? 0 : KEY_0F_IDLE) && !this.pressed(frame, code)) break;
    }
    return code;
  }
  private probeLine() {
    const p = this.probe;
    const name = (code: number) => this.pressed('keys', code)?.name ?? '?';
    if (!p.on) return 'probe: off';
    return (
      `probe: on (press ${name(p.keys[0])} to send ` +
      `frame 0x${p.in === 'keys' ? '0E' : '0F'} with code ${hex(p.code)}, ` +
      `press ${name(p.keys[1])}/${name(p.keys[2])} to cycle codes)`
    );
  }
  /** As buttons_probe(): null = ok, else the error. */
  private probeSet(what: string, value?: string): string | null {
    const p = this.probe;
    if (!value && (what === 'on' || what === 'off')) {
      p.on = what === 'on';
      p.last = 0;
    } else if (!value && (what === 'next' || what === 'prev')) {
      Object.assign(p, { code: this.probeStep(p.in, p.code, what === 'next' ? 1 : -1), on: true, last: 0 });
    } else if (value && what === 'send') {
      if (!/^[0-9a-f]{1,2}$/i.test(value)) return 'the code is one or two hex digits, 00-FF';
      const code = parseInt(value, 16);
      if (code === (p.in === 'keys' ? 0 : KEY_0F_IDLE)) return p.in === 'keys' ? '00 is no key' : '80 is no cruise key';
      Object.assign(p, { code, on: true, last: 0 });
    } else if (value && what === 'setframe') {
      if (value !== 'normal' && value !== 'cruise') return 'the frame is normal (0x0E) or cruise (0x0F)';
      const frame = value === 'cruise' ? 'cruise' : 'keys';
      if (frame !== p.in) Object.assign(p, { in: frame, code: this.probeStep(frame, frame === 'keys' ? 0 : KEY_0F_IDLE, 1), last: 0 });
    } else if (value && PROBE_SET_KEY.includes(what)) {
      const role = PROBE_SET_KEY.indexOf(what);
      const b = BUTTONS.find((x) => x.name === value);
      if (!b || b.in !== 'keys') return 'a probe key is a wheel-key button (0x0E), see `buttons`';
      if (p.keys.some((k, i) => i !== role && k === b.code)) return 'that button already has another probe role';
      p.keys[role] = b.code;
    } else {
      return 'expected: on, off, next, prev, send <hex>, setframe normal|cruise or setsendbutton|setnextbutton|setprevbutton <button>';
    }
    return null;
  }
  private probeCommand(what?: string, value?: string) {
    if (what && !this.remap.on) return this.out('error: probe: buttons is off (not loaded), switch it on first');
    const err = what ? this.probeSet(what, value) : null;
    this.out(err ? `error: probe: ${err}` : this.probeLine());
  }

  private restart(announce: string, change: () => void) {
    this.out(announce);
    change(); // anything not saved carries over
    // carsim settings are RAM-only on the board: back to their defaults after the restart
    this.live.carmode = LIGHT_DEFAULTS.carmode;
    this.live.carfixed = LIGHT_DEFAULTS.carfixed;
    this.live.carframe = LIGHT_DEFAULTS.carframe;
    this.live.carflags = LIGHT_DEFAULTS.carflags;
    this.walkStart = null;
    this.walk = 'off';
    const link = this.link;
    this.stop();
    setTimeout(() => link && store.lost(link), 30);
    setTimeout(() => {
      if (store.want && !store.link) this.open();
    }, 1500);
  }
}

export const demo = new DemoBoard();
// A hot update would leave the open link on the old module's state: reload the page instead.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

