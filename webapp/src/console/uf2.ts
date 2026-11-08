// UF2 checks before a file is copied to the RP2040's bootloader drive.
// Format: https://github.com/microsoft/uf2 (512-byte blocks, 476 bytes of payload each).

const MAGIC_START0 = 0x0a324655;
const MAGIC_START1 = 0x9e5d5157;
const MAGIC_END = 0x0ab16f30;
const FLAG_FAMILY_ID = 0x2000;
const FAMILY_RP2040 = 0xe48bff56;
const FLASH_START = 0x10000000;
const FLASH_SIZE = 2 * 1024 * 1024; // RP2040-Zero
const MODE_SECTOR = FLASH_START + FLASH_SIZE - 4096; // where the firmware keeps its mode
const PROGRAM_NAME = 'lin_light_bridge';

export interface Uf2Info {
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  blocks: number;
  start: number;
  end: number;
  familyOk: boolean;
  isThisProject: boolean;
  touchesModeSector: boolean;
  errors: string[];
}

function containsAscii(haystack: Uint8Array, needle: string) {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = 0; i + n.length <= haystack.length; i++) {
    for (let j = 0; j < n.length; j++) if (haystack[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

export function parseUf2(fileName: string, buffer: ArrayBuffer): Uf2Info {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const errors: string[] = [];
  const info: Uf2Info = {
    fileName,
    bytes,
    blocks: 0,
    start: 0,
    end: 0,
    familyOk: false,
    isThisProject: false,
    touchesModeSector: false,
    errors,
  };
  if (bytes.length === 0 || bytes.length % 512 !== 0) {
    errors.push('Not a UF2 file: the size is not a multiple of 512 bytes.');
    return info;
  }
  const count = bytes.length / 512;
  let start = Infinity;
  let end = 0;
  let family = true;
  const payload = new Uint8Array(count * 476);
  let payloadLen = 0;
  for (let b = 0; b < count; b++) {
    const o = b * 512;
    const u32 = (off: number) => view.getUint32(o + off, true);
    if (u32(0) !== MAGIC_START0 || u32(4) !== MAGIC_START1 || u32(508) !== MAGIC_END) {
      errors.push(`Not a UF2 file: block ${b} has no UF2 markers.`);
      return info;
    }
    const flags = u32(8);
    const addr = u32(12);
    const size = u32(16);
    if (!(flags & FLAG_FAMILY_ID) || u32(28) !== FAMILY_RP2040) family = false;
    if (u32(24) !== count) errors.push(`Block ${b} says the file has ${u32(24)} blocks, but it has ${count}.`);
    if (size > 476) {
      errors.push(`Block ${b} has an invalid payload size.`);
      return info;
    }
    start = Math.min(start, addr);
    end = Math.max(end, addr + size);
    payload.set(bytes.subarray(o + 32, o + 32 + size), payloadLen);
    payloadLen += size;
  }
  info.blocks = count;
  info.start = start;
  info.end = end;
  info.familyOk = family;
  info.isThisProject = containsAscii(payload.subarray(0, payloadLen), PROGRAM_NAME);
  info.touchesModeSector = end > MODE_SECTOR;
  if (!family) errors.push('This UF2 is not built for the RP2040.');
  if (start < FLASH_START || end > FLASH_START + FLASH_SIZE) {
    errors.push('The image does not fit in the RP2040-Zero\'s 2 MB flash.');
  }
  return info;
}
