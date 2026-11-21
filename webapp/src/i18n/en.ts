// All UI text. A value is a string, or a function when the text contains values.
// In strings rendered with <Rich>, **text** is bold and `text` is code.
// What the board itself prints (help, settings descriptions, log lines) comes from the firmware.

export const en = {
  app: {
    title: 'MEB Steering Wheel Adapter',
    firmwareUpdate: 'Firmware update',
    demo: 'Demo',
    disconnect: 'Disconnect',
    stopWaiting: 'Stop waiting',
    connect: 'Connect',
    reconnect: 'Reconnect',
    version: (n: number) => `Firmware version: ${n}`,
    hardware: (type: string) => `Hardware type: ${type}`,
  },

  status: {
    notConnected: 'Not connected',
    demo: 'Demo',
    connected: 'Connected',
    updateMode: 'Update mode',
    restarting: 'Restarting…',
    waiting: 'Waiting for the board…',
  },

  time: {
    justNow: 'just now',
    secondsAgo: (n: number) => `${n} s ago`,
    minutesAgo: (n: number) => `${n} min ago`,
  },

  modes: {
    normal: {
      title: 'Normal',
      description: 'Normal mode: the bridge is operative and modules rewrite frames.',
    },
    passive: {
      title: 'Passive',
      description: 'Passive mode: the board does not transmit anything and only logs traffic.',
    },
    carsim: {
      title: 'Car sim',
      description: "Bench only: the board plays the car on J2. The modules' carsim settings say what it sends.",
    },
  },

  modeCard: {
    title: 'Operation mode',
    carsimState: (state: string) => `car sim: ${state}`,
    switching: (mode: string) => `Switching to ${mode}…`,
    confirmTitle: (mode: string) => `Switch to ${mode}?`,
    confirmNote: 'The board restarts without saving. Use Save to flash to keep the change after power-off.',
    confirmButton: (mode: string) => `Switch to ${mode}`,
    cancel: 'Cancel',
  },

  settings: {
    title: 'Adapter settings',
    restarting: 'Restarting…',
  },

  cpu: {
    title: 'Processor speed',
    option: (mhz: number) => `${mhz} MHz`,
    hint: 'Recommended to set to 48 MHz. Running at full speed can cause the 5 V regulator to run too hot.',
    descriptions: {
      48: 'The processor draws less power, so the 5 V regulator on the board runs cooler. Fast enough for everything the adapter does.',
      125: 'The processor draws more power at full speed and can cause the 5 V regulator to become too hot or overheat. Proceed with caution.',
    } as Record<number, string>,
    confirmTitle: (mhz: number) => `Run the processor at ${mhz} MHz?`,
    confirmNote: 'The board saves the processor speed to flash and restarts. Other unsaved changes are kept until power-off.',
    save: 'Save and restart',
    notSupported: "This firmware version can't change the processor speed. Update the firmware to get this option.",
  },

  lin: {
    title: 'LIN wiring',
    option: { normal: 'Normal: car on J1', swapped: 'Swapped: car on J2' } as Record<string, string>,
    hint: "Normal: the car's LIN wire on J1, the buttons' on J2. Choose swapped only for a harness wired the other way round that can't be re-pinned: the buttons work, but stay unlit.",
    hardwareB: "Hardware B can't swap the LIN wires in firmware. Wire the car's LIN to J1 and the buttons' to J2.",
    descriptions: {
      normal:
        'The board reads the car on J1 and sends the rewritten backlight frame to the buttons on J2. This is how the harness is meant to be wired.',
      swapped:
        "The board reads the car on J2 and sends the rewritten backlight frame to the buttons on J1. Only for a harness with the LIN wires crossed: on a correctly wired harness the board's frame collides with the car's own, the car misses button polls and the buttons stay dark.",
    } as Record<string, string>,
    confirmTitle: (lin: string) => (lin === 'swapped' ? 'Swap the LIN wires (car on J2)?' : 'Set the LIN wiring to normal (car on J1)?'),
    confirmNote: 'The board saves the LIN wiring to flash and restarts. Other unsaved changes are kept until power-off.',
    save: 'Save and restart',
    notSupported: "This firmware version can't swap the LIN wires. Update the firmware to get this option.",
  },

  carsimDanger: {
    title: 'Danger: do not use car sim when already installed in the car',
    lead: 'Car sim is not allowed while the board is installed in the car, and must not be left on when the board goes into the car.',
    points: [
      "In car sim the board is a LIN master itself. In the car it would fight the car's gateway on the steering wheel bus: button presses, heated wheel and Travel Assist can fail and the car can log faults.",
      'Use it only on the bench, with the board powered from a bench supply and nothing but the buttons or a second board on J2.',
      'Car sim is never saved: at every power-up the board starts in its saved mode (**Normal** or **Passive**), so you have to pick car sim again each time.',
    ],
    blockedTitle: 'Blocked: another LIN master is active',
    blockedText: (ago: string) =>
      `The board saw a frame ${ago}. Something else (the car, a tester or a second board) is driving this bus, so car sim can't be switched on. Disconnect it first.`,
    notInCar: 'The board is not installed in the car. It is on the bench.',
    willSwitchBack: 'I will switch back to Normal or Passive before installing it in the car.',
    cancel: 'Cancel',
    confirm: 'Switch to Car sim',
  },

  modules: {
    title: 'Modules',
    waitingForList: 'Waiting for the board to list its modules…',
    connectToSee: 'Connect the board to see its modules.',
    waitingForBoard: 'Waiting for the board…',
    active: 'Active',
    inactive: 'Inactive',
    switchOff: 'Switch the module off (not saved until you save)',
    switchOn: 'Switch the module on (not saved until you save)',
    reloadLabel: (module: string) => `Reload ${module} settings and help from the board`,
    reloadHint: 'Reload settings and help from the board',
    carsimBox: 'Car sim',
    footer: 'Changes apply right away but are not saved yet.',
    allDefaults: 'Reset all defaults',
    allDefaultsTitle: 'Reset all modules to their defaults?',
    allDefaultsText: "Every module's settings go back to the defaults. The board saves them to flash and restarts.",
    allDefaultsConfirm: 'Reset all',
    cancel: 'Cancel',
    saveSettings: 'Save to flash',
    revert: 'Reset',
    revertHint: 'Undo unsaved module changes: back to the settings in flash',
    // A module whose settings each pick one of the other settings (the firmware's help spec "*"),
    // shown as a list of select boxes. The text is per module; other modules show the firmware's own.
    mapHints: {
      buttons: 'Remap buttons to different ones. Works in normal mode.',
    } as Record<string, string>,
    mapSelectLabel: (name: string) => `Sent instead of ${name}`,
    // How a module's settings are named in its list. A name that isn't listed is shown as the
    // firmware has it, with dashes as spaces (so a button added to the firmware needs no entry).
    settingNames: {
      buttons: {
        'menu-right': 'Menu right',
        'menu-left': 'Menu left',
        up: 'Up',
        down: 'Down',
        ok: 'OK',
        'vol-up': 'Volume +',
        'vol-down': 'Volume −',
        next: 'Next track',
        previous: 'Prev track',
        voice: 'Voice',
        view: 'View',
        heat: 'Wheel heating',
        radar: 'Radar',
        set: 'SET',
        'cruise-up': 'Cruise +',
        'cruise-down': 'Cruise −',
        res: 'RES',
        distance: 'Distance',
        'travel-assist': 'Travel Assist',
      },
    } as Record<string, Record<string, string>>,
  },

  backlight: {
    title: 'Backlight (frame 0x0D)',
    fromCar: 'Received from car',
    wheelReceives: 'Wheel receives',
    byte0: (hex: string, detail: string) => `byte 0 = 0x${hex} · ${detail}`,
    rewritten: '(rewritten)',
    simulated: 'simulated car (backlight carmode)',
    moduleInactive: 'The backlight module is inactive, so frame 0x0D passes unchanged.',
    mqbFormat: (bytes: string) => `MQB format (${bytes})`,
    idFormat: (bytes: string) => `ID format (${bytes})`,
  },

  buttons: {
    title: 'Button presses',
    travelAssist: 'Travel Assist', // frame 0x0F byte 3, bit 0x40
    pressOne: 'Press a button on the wheel.',
    // Codes from waldo22's capture2.txt (frame 0x0E byte 1, frame 0x0F byte 2).
    keys0E: {
      0x02: 'Menu right',
      0x03: 'Menu left',
      0x04: 'Up',
      0x05: 'Down',
      0x07: 'OK',
      0x0c: 'Radar',
      0x10: 'Volume +',
      0x11: 'Volume −',
      0x15: 'Next track',
      0x16: 'Prev track',
      0x19: 'Voice',
      0x23: 'View',
      0x25: 'Wheel heating',
      0x74: 'Travel Assist', // sent together with 0x0F byte 3 bit 0x40
    } as Record<number, string>,
    keys0F: {
      0x84: 'Cruise −',
      0x82: 'Cruise +',
      0xb0: 'Distance',
      0x88: 'RES',
      0x81: 'SET',
    } as Record<number, string>,
    unknownKey: (frame: string, code: string) => `${frame} key ${code}`,
    // A press the buttons module remapped: what the car got, then the button pressed on the wheel.
    remapped: (wheel: string, car: string) => `${car} (${wheel})`,
  },

  bus: {
    title: 'Bus',
    asleep: (why: string) => `asleep: ${why}`,
    active: 'active',
    quiet: 'quiet',
    lastFrame: (ago: string) => ` · last frame ${ago}`,
    framesPerSecond: 'frames / s',
    framesTotal: 'frames total',
    badChecksums: 'bad checksums',
    droppedInLog: 'dropped in log',
  },

  frames: {
    title: 'Frames',
    none: 'No frames yet.',
    id: 'ID',
    count: 'Count',
    frequency: 'Frequency',
    lastData: 'Last data',
    ms: (n: number) => `${n} ms`,
    headerOnly: 'header only',
    names: {
      0x0d: 'Backlight / keep-alive',
      0x0e: 'Buttons: wheel keys',
      0x0f: 'Buttons: cruise / TA',
      0x11: 'Hands-on sensor (J1158)',
      0x13: 'Buttons: status',
      0x3a: 'Heated wheel temperature',
      0x3c: 'Diagnostic request',
      0x3d: 'Diagnostic response',
    } as Record<number, string>,
  },

  // What a frame line in the log means, shown after it in brackets.
  describe: {
    press: (key: string) => `PRESS ${key}`,
    pressRemapped: (key: string, wheel: string) => `PRESS ${key} (${wheel})`,
    release: (key: string) => `RELEASE ${key}`,
    held: (key: string) => `${key} held`,
    noKey: 'no key',
    unknownFrame: 'unknown frame',
    firstSeen: 'first seen',
    lengthChanged: (from: number, to: number) => `length ${from} → ${to}`,
    byteChanged: (i: number, from: string, to: string) => `byte ${i} ${from} → ${to}`,
    wheelSent: (keys: string) => `wheel sent ${keys}`,
    brightness: (n: number) => `brightness ${n}`,
    toWheel: (n: number) => `wheel gets ${n}`,
    idFormat: 'ID format',
    mqbFormat: 'MQB format',
    goToSleep: 'go to sleep',
    nad: (nad: string) => `NAD 0x${nad}`,
    read: (did: string, what: string | undefined) => `read ${did}${what ? ` (${what})` : ''}`,
    service: (sid: string) => `service 0x${sid}`,
    firstOf: (bytes: number) => `first part of ${bytes} bytes`,
    part: (n: number) => `part ${n + 1}`,
    dids: {
      0xf17c: 'VW production code',
      0xf187: 'part number',
      0xf189: 'software version',
      0xf18c: 'serial number',
      0xf197: 'system name',
    } as Record<number, string>,
    check: {
      'bad checksum': 'bad checksum',
      'bad crc': 'bad E2E CRC',
      'bad parity': 'bad parity',
      'no response': 'no response',
    },
  },

  log: {
    title: 'Log',
    eventsOnly: 'Events only',
    follow: 'Follow',
    clearOnReconnect: 'Clear on reconnect',
    filter: 'Filter',
    filterLabel: 'Filter log lines',
    pause: 'Pause',
    resume: 'Resume',
    clear: 'Clear',
    export: 'Export log',
    exportHint: 'Every line with date and time, as .txt',
    copy: 'Copy log',
    copyHint: 'Every line with date and time, to the clipboard',
    command: 'Command',
    commandPlaceholder: 'Command (e.g. help)',
    send: 'Send',
    // Lines the app itself adds to the log
    demoConnected: 'demo board connected (simulated)',
    connected: 'connected',
    disconnected: 'disconnected',
    restarting: 'board restarting…',
    restartingIntoUpdate: 'board restarting into update mode',
    restartingIntoUpdateDrive: 'board restarting into update mode (drive RPI-RP2)',
    couldNotSend: (why: string) => `! could not send: ${why}`,
  },

  export: {
    header: (when: string) => `# MEB Steering Wheel Adapter log, ${when}`,
    boardMode: (mode: string, lines: number) => `# board mode: ${mode}, ${lines} lines`,
    unknownMode: 'unknown',
    trimmed: (n: number) => `# the ${n} oldest lines were dropped to save memory`,
  },

  notices: {
    noSerialTitle: "This browser can't talk to USB serial devices",
    noSerialText: 'Open this page in Chrome or Edge on a computer. The demo still works.',
    carsimStoppedTitle: 'Car sim stopped',
    carsimStoppedText:
      'The board saw another LIN master on the bus, so it only listens now. This happens when a board in car sim is connected to the car.',
    inUpdateMode: 'The board is in update mode. Finish the firmware update to bring it back.',
    disconnected: 'The board disconnected. It reconnects automatically when it comes back.',
    notBack: 'The board has not come back by itself. Click Reconnect and pick it again.',
    couldNotOpen: (why: string) =>
      `Could not open the board: ${why}. Is another program (a serial terminal) still connected to it?`,
    couldNotReopen: (why: string) => `Could not reopen the board: ${why}`,
    restarting: 'Restarting board…',
    firmwareUpdated: (mode: string, build: number | null) =>
      `Firmware updated${build != null ? ` to version ${build}` : ''}. The board is back in ${mode} mode.`,
  },

  toasts: {
    saved: 'Settings saved to flash.',
    reverted: 'Unsaved changes discarded.',
    saveFailed: 'The board could not save the settings to flash.',
    allDefaults: 'Default settings restored and saved for all modules.',
    moduleDefaults: (module: string) => `${module}: settings back to the defaults. Save to keep them.`,
    moduleActive: (module: string, active: boolean) => `${module} is now ${active ? 'active' : 'inactive'}.`,
    boardSays: (text: string) => `The board says: ${text}`,
    exported: (file: string) => `Log exported as ${file}.`,
    copied: (n: number) => `${n} log lines copied to the clipboard.`,
    copyFailed: 'Could not copy the log to the clipboard.',
  },

  firmware: {
    title: 'Firmware update',
    intro: [
      'Copies a new firmware file to the RP2040-Zero over USB.',
      'Saved settings and operation mode are kept (written to flash), any unsaved changes are lost.',
      'In update mode, the board keeps operating under passive mode.',
    ],
    step1: 'Choose the firmware file',
    chooseFile: 'Choose .uf2 file',
    buildPath: 'The build writes it to `firmware/build/lin_light_bridge.uf2`.',
    step2: 'Put the board in update mode',
    demoCantUpdate: "The demo board can't be updated. Disconnect it and connect a real board.",
    restartButton: 'Restart board into update mode',
    restartHint: 'The board leaves the serial port and shows up as a USB drive named **RPI-RP2**.',
    inUpdate: 'The board is in update mode: a drive named RPI-RP2 should be visible.',
    howToUpdateMode:
      'Connect the board first and use the button here, or hold the **BOOT** button on the RP2040-Zero while plugging in USB. Either way a drive named **RPI-RP2** appears.',
    step3: 'Copy the firmware to the board',
    saveButton: 'Save to the RPI-RP2 drive…',
    writing: 'Writing…',
    saveHint:
      'In the save dialog, open the RPI-RP2 drive and click Save. If the browser refuses to save there, drag the .uf2 file onto the RPI-RP2 drive in File Explorer instead.',
    dragHint: 'Drag the .uf2 file onto the RPI-RP2 drive in File Explorer.',
    cantSaveThere: (why: string) => `The browser can't save there: ${why}. Drag the file onto the RPI-RP2 drive instead.`,
    writeFailed: (why: string) => `Writing failed: ${why}. Drag the file onto the RPI-RP2 drive instead.`,
    pickerDescription: 'UF2 firmware',
    currentVersion: (v: string) => `Current firmware version: ${v}`,
    versionUnknown: 'unknown',
    versionNotConnected: 'unknown (connect the board)',
    step4: 'Restarts with the new firmware',
    back: (mode: string, build: number | null) =>
      `The board is back, in ${mode} mode${build != null ? `, running version ${build}` : ''}.`,
    backOtherBuild: (got: number | null, want: number) =>
      `${got != null ? `The board reports version ${got}` : "The board doesn't report a version"}, not version ${want} from the file. The copy may not have finished: try again.`,
    waitingForBoard: 'Waiting for the board to come back…',
    restartsByItself: 'The board restarts itself once the copy is complete, and this page reconnects.',
    done: 'Done',
    close: 'Close',
    fileSize: (kb: string, blocks: number) => `${kb} KB · ${blocks} blocks`,
    flashRange: (start: string, end: string) => ` · flash 0x${start}–0x${end}`,
    cantUse: "This file can't be used",
    isRp2040: 'RP2040 firmware',
    isThisProject: "This project's firmware (lin_light_bridge)",
    notThisProject: "Not this project's firmware: it doesn't contain the name lin_light_bridge.",
    build: (n: number) => `Version ${n}`,
    newerThanBoard: (n: number, board: number) => `Version ${n}, newer than the board's version ${board}`,
    sameAsBoard: (n: number) => `Version ${n}, the same as on the board`,
    olderThanBoard: (n: number, board: number) => `Version ${n}, older than the board's version ${board}`,
    noBuild: 'No version number: firmware from before version numbers',
    overwritesSettings:
      'It overwrites the last flash sector, so the saved settings are lost (the board starts in normal mode with default modules).',
  },

  uf2: {
    badSize: 'Not a UF2 file: the size is not a multiple of 512 bytes.',
    noMarkers: (block: number) => `Not a UF2 file: block ${block} has no UF2 markers.`,
    blockCount: (block: number, says: number, has: number) => `Block ${block} says the file has ${says} blocks, but it has ${has}.`,
    badPayload: (block: number) => `Block ${block} has an invalid payload size.`,
    notRp2040: 'This UF2 is not built for the RP2040.',
    tooBig: "The image does not fit in the RP2040-Zero's 2 MB flash.",
  },
};

export type Messages = typeof en;
