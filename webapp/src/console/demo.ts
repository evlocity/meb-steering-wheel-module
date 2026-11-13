import { CPU_SPEEDS, KEYS_0E, KEYS_0F, KEY_0E_TA, KEY_0F_IDLE, e2eCrc, hex, hexs, linChecksum, linPid, type Mode } from './lin';
import { store, type Link } from './store';

interface LightSettings {
  on: boolean;
  mode: 'follow' | 'fixed';
  min: number;
  level: number;
  carlevel: 'steps' | number;
  carframe: 'id' | 'mqb';
}
const LIGHT_DEFAULTS: LightSettings = { on: true, mode: 'follow', min: 0, level: 100, carlevel: 'steps', carframe: 'mqb' };
// Demo only: the simulated car always sends full brightness (in car sim with carlevel=steps too,
// where the firmware would step through 100/50/11/0).
const DEMO_CAR_LEVEL = 100;
const DEMO_BUILD = 1; // any number: the demo board never gets updated
const LIGHT_HELP = [
  'mode follow|fixed',
  'min 0-100             follow: min brightness',
  'level 0-100           fixed: fixed brightness',
  'carlevel steps|0-100  carsim: steps = 100, 50, 11, 0 every 3 s',
  'carframe id|mqb       carsim: backlight frame sent by the module',
];

// A simulated board that prints what the firmware prints, so the console can be tried without hardware.
class DemoBoard {
  private mode: Mode = 'carsim';
  private cpu = 48; // MHz, as on a blank board
  private live: LightSettings = { ...LIGHT_DEFAULTS };
  private saved: LightSettings = { ...LIGHT_DEFAULTS };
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

  private frame(id: number, data?: number[], wheel?: number[] | null) {
    const pid = linPid(id);
    let line = 'C ' + hex(pid);
    if (data) line += ' ' + hexs([...data, linChecksum(pid, data)]);
    if (wheel) line += '   -> W ' + hexs([...wheel, linChecksum(pid, wheel)]);
    this.out(line);
  }

  // ---- what the firmware prints ----

  private moduleLine() {
    const s = this.live;
    return `backlight: ${s.on ? 'on' : 'off'} mode=${s.mode} min=${s.min} level=${s.level} carlevel=${s.carlevel} carframe=${s.carframe}`;
  }
  private status() {
    this.out(`firmware: lin_light_bridge build ${DEMO_BUILD}`);
    this.out('hardware: A');
    this.out(`mode: ${this.mode}` + (this.mode === 'carsim' ? ` (${this.carsimState})` : ''));
    this.out(`cpu: ${this.cpu} MHz`);
    this.out(this.moduleLine());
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
    this.out('  save                         write settings to flash');
    this.out('  revert                       undo unsaved changes (restores settings stored in flash)');
    this.out('  defaults                     reset all modules to their defaults (saves and restarts the board)');
    this.out('  <module>                     lists module info');
    this.out('  <module> on|off              loads/unloads a module');
    this.out('  <module> defaults            resets module settings to its defaults');
    this.out('  <module> <setting> <value>   changes a setting (without saving it)');
    this.out('modules:');
    this.out("  backlight MQB format");
  }
  private lightHelp() {
    this.out(this.moduleLine());
    this.out("  MQB format");
    for (const h of LIGHT_HELP) this.out('  backlight ' + h);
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
      const key = r < 0.65 ? { e: pick(keys0E) } : r < 0.9 ? { f: pick(keys0F) } : { e: KEY_0E_TA, ta: true };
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
          const b = s.carlevel === 'steps' ? DEMO_CAR_LEVEL : s.carlevel;
          if (b !== this.lastCarLevel) {
            this.out(`backlight: car brightness ${b}`);
            this.lastCarLevel = b;
          }
          this.frame(0x0d, s.carframe === 'mqb' ? [this.wheelLevel(b), 0xf9, 0xff, 0x3f] : [b, 0x7f, b, 0x3f]);
        } else if (id === 0x0e) this.frame(0x0e, this.buttons0E());
        else this.frame(0x0f, this.buttons0F());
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
      } else if (id === 0x0e) this.frame(0x0e, this.buttons0E());
      else if (id === 0x0f) this.frame(0x0f, this.buttons0F());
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
    } else if (key === 'carlevel') {
      const n = v === 'steps' ? 'steps' : level(v);
      if (n == null) return 'carlevel is steps or 0-100';
      s.carlevel = n;
    } else if (key === 'carframe') {
      if (v !== 'id' && v !== 'mqb') return 'carframe is id or mqb';
      s.carframe = v;
    } else {
      return 'settings are mode, min, level, carlevel, carframe';
    }
    return null;
  }

  private input(text: string) {
    for (const cmd of text.split('\n').map((x) => x.trim()).filter(Boolean)) {
      const w = cmd.split(/\s+/);
      if (w.length > 3) this.out('error: too many words');
      else if (w[0] === 'status') this.status();
      else if (w[0] === 'help') this.help();
      else if (w[0] === 'modules' && w.length === 1) {
        this.out(`modules: ${this.live.on ? 1 : 0} of 1 loaded`);
        this.out(`  ${'backlight'.padEnd(10)} ${(this.live.on ? 'on' : 'off').padEnd(4)} ${'0x0D'.padEnd(12)} MQB format`);
      }
      else if (w[0] === 'save') {
        this.saved = { ...this.live };
        this.unsaved = false;
        if (this.mode !== 'carsim') this.savedMode = this.mode;
        this.savedCpu = this.cpu;
        this.out('settings: saved');
      } else if (w[0] === 'revert') {
        this.live = { ...this.saved, carlevel: this.live.carlevel, carframe: this.live.carframe };
        this.unsaved = false;
        this.status();
      } else if (w[0] === 'defaults') {
        this.restart('defaults: saved, restarting', () => {
          this.live = { ...LIGHT_DEFAULTS };
          this.saved = { ...LIGHT_DEFAULTS };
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
            if (w[1] !== 'carlevel' && w[1] !== 'carframe') this.unsaved = true;
            this.out(this.moduleLine());
          }
        } else this.out('error: backlight: expected: on, off, defaults or <setting> <value>');
      } else this.out('error: unknown command, type help');
    }
  }

  private restart(announce: string, change: () => void) {
    this.out(announce);
    change(); // anything not saved carries over
    // carsim settings are RAM-only on the board: back to their defaults after the restart
    this.live.carlevel = LIGHT_DEFAULTS.carlevel;
    this.live.carframe = LIGHT_DEFAULTS.carframe;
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

