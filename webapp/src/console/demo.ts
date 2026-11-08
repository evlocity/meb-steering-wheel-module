import { KEYS_0E, KEYS_0F, KEY_0F_IDLE, hex, hexs, linChecksum, linPid, type Mode } from './lin';
import { store, type Link } from './store';

// A simulated board that prints what the firmware prints, so the console can be tried without hardware.
class DemoBoard {
  mode: Mode = 'bench1';
  private light = -1;
  private timers: number[] = [];
  private link: Link | null = null;
  private cnt = 0;
  private key0E = 0;
  private key0F = KEY_0F_IDLE;
  private level = 0;
  private benchState = 'listening';

  get active() {
    return !!this.link && !this.link.closed;
  }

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

  /** Like the 1200-baud touch on the real board: drops off USB into "update mode". */
  enterUpdateMode() {
    const link = this.link;
    if (!link) return;
    store.updating = true;
    this.stop();
    store.lost(link);
  }

  /** Like copying a UF2: the board comes back after a moment, mode kept. */
  finishUpdate() {
    setTimeout(() => {
      if (store.want && !store.link) this.open();
    }, 1500);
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

  private status() {
    const bench = this.mode.startsWith('bench');
    const light = this.light < 0 ? 'auto' : String(this.light);
    this.out(`mode: ${this.mode}` + (bench ? ` (${this.benchState}, light ${light})` : ''));
    this.out('commands: status, mode bridge|sniff|bench1|bench2, light 0-100|auto (bench only)');
  }

  private boot() {
    this.cnt = 0;
    this.key0E = 0;
    this.key0F = KEY_0F_IDLE;
    this.benchState = 'listening';
    this.status();
    const keys0E = Object.keys(KEYS_0E).map(Number).filter((k) => k !== 0x74);
    const keys0F = Object.keys(KEYS_0F).map(Number);
    this.every(3500, () => {
      if (Math.random() < 0.7) this.key0E = keys0E[Math.floor(Math.random() * keys0E.length)];
      else this.key0F = keys0F[Math.floor(Math.random() * keys0F.length)];
      this.later(250 + Math.random() * 400, () => {
        this.key0E = 0;
        this.key0F = KEY_0F_IDLE;
      });
    });
    if (this.mode.startsWith('bench')) this.bootBench();
    else this.bootCar();
  }

  private buttons0E() {
    const c = this.cnt++ & 0x0f;
    return [0x80 | c, this.key0E, 0x00, this.key0E ? 0x01 : 0x00, 0xa0, 0, 0, 0];
  }
  private buttons0F() {
    return [Math.floor(Math.random() * 256), 0x40 | (this.cnt & 0x0f), this.key0F, 0x2a, 0, 0, 0, 0];
  }

  private bootBench() {
    const levels = [0x64, 0x32, 0x0b, 0x00];
    this.later(1000, () => {
      this.benchState = 'sending';
      this.out('bench: bus quiet, sending');
      this.level = 0;
      if (this.light < 0) this.out('bench: 0x0D byte 0 = ' + hex(levels[0]));
      this.every(3000, () => {
        if (this.light >= 0) return;
        this.level = (this.level + 1) % levels.length;
        this.out('bench: 0x0D byte 0 = ' + hex(levels[this.level]));
      });
      let slot = 0;
      this.every(20, () => {
        const id = [0x0d, 0x0e, 0x0f][slot++ % 3];
        const b = this.light >= 0 ? this.light : levels[this.level];
        if (id === 0x0d) this.frame(0x0d, this.mode === 'bench1' ? [b, 0xf9, 0xff, 0x3f] : [b, 0x7f, b, 0x3f]);
        else if (id === 0x0e) this.frame(0x0e, this.buttons0E());
        else this.frame(0x0f, this.buttons0F());
      });
    });
  }

  private bootCar() {
    const schedule = [0x0d, 0x0e, 0x0f, 0x11, 0x0e, 0x0f, 0x3a, 0x13, 0x0e, 0x0f, 0x11, 0x0e, 0x0f];
    let slot = 0;
    let carLevel = 0x64;
    this.every(6000, () => {
      carLevel = carLevel === 0x64 ? 0x0b : 0x64;
    });
    this.every(10, () => {
      const id = schedule[slot++ % schedule.length];
      if (id === 0x0d) {
        const car = [carLevel, 0x7f, carLevel, 0x3f];
        this.frame(0x0d, car, this.mode === 'bridge' ? [carLevel, 0xf9, 0xff, 0x3f] : null);
      } else if (id === 0x0e) this.frame(0x0e, this.buttons0E());
      else if (id === 0x0f) this.frame(0x0f, this.buttons0F());
      else if (id === 0x11) this.frame(0x11, [0xf0, 0x0c, 0x22, 0x2b, 0x32, 0, 0, 0]);
      else if (id === 0x3a) this.frame(0x3a, [0x56, 0xf8]);
      else this.frame(0x13, [0xa4, 0xfe]);
    });
  }

  private input(text: string) {
    for (const cmd of text.split('\n').map((s) => s.trim()).filter(Boolean)) {
      let m: RegExpMatchArray | null;
      if ((m = cmd.match(/^light (auto|\d+)$/)) && this.mode.startsWith('bench')) {
        if (m[1] === 'auto') {
          this.light = -1;
          this.out('bench: light auto');
        } else if (Number(m[1]) <= 100) {
          this.light = Number(m[1]);
          this.out('bench: light ' + this.light);
        } else this.status();
      } else if ((m = cmd.match(/^mode (bridge|sniff|bench1|bench2)$/))) {
        if (m[1] === this.mode) {
          this.out('mode: already ' + m[1]);
          continue;
        }
        this.out(`mode: ${m[1]} saved, restarting`);
        this.mode = m[1] as Mode;
        this.light = -1;
        const link = this.link;
        this.stop();
        setTimeout(() => link && store.lost(link), 30);
        setTimeout(() => {
          if (store.want && !store.link) this.open();
        }, 1500);
      } else {
        this.status();
      }
    }
  }
}

export const demo = new DemoBoard();
