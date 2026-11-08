import { store, type Link } from './store';

export const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

const RP2040_VID = 0x2e8a;
const isPico = (port: SerialPort) => port.getInfo().usbVendorId === RP2040_VID;
const enc = new TextEncoder();

export async function openSerial(port: SerialPort) {
  await port.open({ baudRate: 115200 });
  try {
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
  } catch {
    // not every driver supports it; the firmware only needs DTR to see a terminal
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  const link: Link = {
    kind: 'serial',
    port,
    closed: false,
    async write(text: string) {
      if (!port.writable) throw new Error('port is not writable');
      const w = port.writable.getWriter();
      try {
        await w.write(enc.encode(text));
      } finally {
        w.releaseLock();
      }
    },
    async close() {
      this.closed = true;
      try {
        await reader?.cancel();
      } catch {
        // already gone
      }
      try {
        await port.close();
      } catch {
        // already closed
      }
    },
  };
  store.attach(link);

  void (async () => {
    const dec = new TextDecoder();
    let buf = '';
    try {
      while (port.readable && !link.closed) {
        reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i: number;
            while ((i = buf.indexOf('\n')) >= 0) {
              store.onLine(buf.slice(0, i));
              buf = buf.slice(i + 1);
            }
          }
        } finally {
          reader.releaseLock();
        }
      }
    } catch {
      // NetworkError: the board went away
    }
    if (!link.closed) {
      link.closed = true;
      port.close().catch(() => {});
    }
    store.lost(link);
    // Some browsers drop the permission when the device re-enumerates; then it has to be picked again.
    setTimeout(() => {
      if (store.want && !store.link && !store.updating) {
        store.setNotice({ status: 'warning', text: 'The board has not come back by itself. Click Reconnect and pick it again.' });
      }
    }, 8000);
  })();

  // The firmware prints its status when a terminal opens the port; ask again in case that line was missed.
  setTimeout(() => {
    if (store.link === link && !store.mode) void store.send('status');
  }, 600);
}

export async function connectBoard() {
  let port: SerialPort;
  try {
    port = await navigator.serial.requestPort({ filters: [{ usbVendorId: RP2040_VID }] });
  } catch {
    return; // chooser cancelled
  }
  store.want = true;
  try {
    await openSerial(port);
  } catch (e) {
    store.setNotice({
      status: 'error',
      text: `Could not open the board: ${(e as Error).message}. Is another program (a serial terminal) still connected to it?`,
    });
  }
}

/**
 * Restarts the board into its USB bootloader (drive RPI-RP2). Setting the line to 1200 baud
 * does it: the Pico SDK's USB serial resets into BOOTSEL on that magic baud rate.
 */
export async function restartIntoBootloader(): Promise<boolean> {
  const link = store.link;
  if (!link || link.kind !== 'serial' || !link.port) return false;
  const port = link.port;
  store.want = true;
  store.updating = true;
  store.link = null;
  await link.close();
  try {
    await port.open({ baudRate: 1200 });
  } catch {
    // the board may already be resetting
  }
  try {
    await port.close();
  } catch {
    // gone already
  }
  store.addLog('board restarting into update mode (drive RPI-RP2)', 'event');
  store.setNotice({ status: 'info', text: 'The board is in update mode. Finish the firmware update to bring it back.' });
  return true;
}

export function initSerial() {
  if (!serialSupported) return;
  navigator.serial.addEventListener('connect', (e) => {
    const port = e.target as SerialPort;
    if (!store.want || store.link || !isPico(port)) return;
    // Give the firmware a moment to finish enumerating before opening.
    setTimeout(() => {
      if (store.want && !store.link) {
        openSerial(port).catch((err: Error) =>
          store.setNotice({ status: 'error', text: `Could not reopen the board: ${err.message}` }),
        );
      }
    }, 300);
  });
  // Reconnect to a board this page was already allowed to use.
  void navigator.serial.getPorts().then((ports) => {
    const port = ports.find(isPico);
    if (!port || store.link) return;
    store.want = true;
    openSerial(port).catch(() => {
      store.want = false;
      store.changed();
    });
  });
}
