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
      description: 'In the LIN wire: the bridge runs and the modules that are on rewrite their frames.',
    },
    passive: {
      title: 'Passive',
      description: 'Bypass closed, the board never transmits and only logs. The modules just observe.',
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
    confirmNote: 'The board saves all settings, including unsaved module changes, and restarts.',
    confirmButton: (mode: string) => `Switch to ${mode}`,
    cancel: 'Cancel',
  },

  carsimDanger: {
    title: 'Danger: do not use car sim when already installed in the car',
    lead: 'Car sim is not allowed while the board is installed in the car, and must not be left on when the board goes into the car.',
    points: [
      "In car sim the board is a LIN master itself. In the car it would fight the car's gateway on the steering wheel bus: button presses, heated wheel and Travel Assist can fail and the car can log faults.",
      'Use it only on the bench, with the board powered from a bench supply and nothing but the buttons or a second board on J2.',
      'Switch back to **Normal** or **Passive** before the board is installed. The mode is saved, so a board left in car sim stays in car sim after a restart.',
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
    resetSettings: 'Reset settings',
    resetConfirm: 'Click to confirm',
    resetHint: "Put this module's settings back to its defaults (not saved until you save)",
    reloadLabel: (module: string) => `Reload ${module} settings and help from the board`,
    reloadHint: 'Reload settings and help from the board',
    carsimBox: 'Car sim',
    footer: 'Changes apply right away but are not saved yet.',
    allDefaults: 'All defaults',
    allDefaultsTitle: 'Reset all modules to their defaults?',
    allDefaultsText: "Every module's settings go back to the defaults. Nothing is saved to flash until you click Save settings.",
    allDefaultsConfirm: 'Reset all',
    cancel: 'Cancel',
    saveSettings: 'Save settings',
    revert: 'Reset',
    revertHint: 'Undo the unsaved changes: back to the settings in flash',
  },

  backlight: {
    title: 'Backlight (frame 0x0D)',
    fromCar: 'Received from car',
    wheelReceives: 'Wheel receives',
    byte0: (hex: string, detail: string) => `byte 0 = 0x${hex} · ${detail}`,
    rewritten: 'rewritten by the backlight module',
    simulated: 'simulated car (backlight carlevel)',
    moduleInactive: 'The backlight module is inactive, so frame 0x0D passes unchanged.',
    mqbFormat: (bytes: string) => `MQB format (${bytes})`,
    idFormat: (bytes: string) => `ID format (${bytes})`,
  },

  buttons: {
    title: 'Buttons',
    travelAssist: 'Travel Assist', // frame 0x0F byte 3, bit 0x40
    pressOne: 'Press a button on the wheel.',
    // Codes from waldo22's capture2.txt (frame 0x0E byte 1, frame 0x0F byte 2).
    keys0E: {
      0x02: 'Menu right',
      0x03: 'Menu left',
      0x04: 'Up',
      0x05: 'Down',
      0x07: 'OK',
      0x10: 'Volume +',
      0x11: 'Volume −',
      0x15: 'Next track',
      0x16: 'Prev track',
      0x19: 'Voice',
      0x23: 'View',
      0x25: 'Wheel heating',
      0x74: '0/1 (probably)',
    } as Record<number, string>,
    keys0F: {
      0x84: 'Cruise −',
      0x82: 'Cruise +',
      0xb0: 'Distance',
      0x88: 'RES',
      0x81: 'SET',
    } as Record<number, string>,
    unknownKey: (frame: string, code: string) => `${frame} key ${code}`,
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
    what: 'What',
    count: 'Count',
    every: 'Every',
    lastData: 'Last data',
    check: 'Check',
    ms: (n: number) => `${n} ms`,
    headerOnly: 'header only',
    bad: (n: number) => `${n} bad`,
    checks: {
      ok: 'ok',
      'bad checksum': 'bad checksum',
      'bad parity': 'bad parity',
      'no response': 'no response',
    },
    names: {
      0x0d: 'Backlight / keep-alive',
      0x0e: 'Buttons: wheel keys',
      0x0f: 'Buttons: cruise / TA',
      0x11: 'Unknown, 8 bytes',
      0x13: 'Unknown, 2 bytes',
      0x3a: 'Heated wheel',
      0x3c: 'Diagnostic request',
      0x3d: 'Diagnostic response',
    } as Record<number, string>,
  },

  log: {
    title: 'Log',
    eventsOnly: 'Events only',
    follow: 'Follow',
    filter: 'Filter',
    filterLabel: 'Filter log lines',
    pause: 'Pause',
    resume: 'Resume',
    clear: 'Clear',
    export: 'Export log',
    exportHint: 'Every line with date and time, as .txt',
    command: 'Command',
    commandPlaceholder: 'Command, e.g. status · help · backlight min 10 · save',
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
    header: (when: string) => `# MEB Steering Wheel Adapter log, exported ${when}`,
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
    restartingIn: (mode: string) => `The board saves its settings and restarts in ${mode} mode…`,
    firmwareUpdated: (mode: string) => `Firmware updated. The board is back in ${mode} mode.`,
  },

  toasts: {
    saved: 'Settings saved to flash.',
    reverted: 'Unsaved changes undone. The settings are back to what is in flash.',
    saveFailed: 'The board could not save the settings to flash.',
    allDefaults: 'All modules are back to their defaults. Save to keep them.',
    moduleDefaults: (module: string) => `${module}: settings back to the defaults. Save to keep them.`,
    moduleActive: (module: string, active: boolean) => `${module} is now ${active ? 'active' : 'inactive'}.`,
    boardSays: (text: string) => `The board says: ${text}`,
    exported: (file: string) => `Log exported as ${file}.`,
  },

  firmware: {
    title: 'Firmware update',
    intro:
      'This copies a new firmware file to the RP2040-Zero over USB. The board keeps its saved mode and module settings, but loses unsaved changes when it restarts. In update mode its bypass is closed, so the buttons keep working without backlight.',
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
    step4: 'The board restarts with the new firmware',
    back: (mode: string) => `The board is back, in ${mode} mode.`,
    waitingForBoard: 'Waiting for the board to come back…',
    restartsByItself: 'It restarts by itself once the copy is complete, and this page reconnects.',
    done: 'Done',
    close: 'Close',
    fileSize: (kb: string, blocks: number) => `${kb} KB · ${blocks} blocks`,
    flashRange: (start: string, end: string) => ` · flash 0x${start}–0x${end}`,
    cantUse: "This file can't be used",
    isRp2040: 'RP2040 firmware',
    isThisProject: "This project's firmware (lin_light_bridge)",
    notThisProject: "Not this project's firmware: it doesn't contain the name lin_light_bridge.",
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
