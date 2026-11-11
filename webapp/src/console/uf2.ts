// UF2 checks before a file is copied to the RP2040's bootloader drive.
// Format: https://github.com/microsoft/uf2 (512-byte blocks, 476 bytes of payload each).

import { t } from '../i18n';

const MAGIC_START0 = 0x0a324655;
const MAGIC_START1 = 0x9e5d5157;
const MAGIC_END = 0x0ab16f30;
const FLAG_FAMILY_ID = 0x2000;
const FAMILY_RP2040 = 0xe48bff56;
const FLASH_START = 0x10000000;
const FLASH_SIZE = 2 * 1024 * 1024; // RP2040-Zero
const MODE_SECTOR = FLASH_START + FLASH_SIZE - 4096; // where the firmware keeps its settings
const PROGRAM_NAME = 'lin_light_bridge';
const BUILD_ID = /lin_light_bridge build (\d+)/; // firmware_id in console.c

export interface Uf2Info {
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  blocks: number;
  start: number;
  end: number;
  familyOk: boolean;
  isThisProject: boolean;
  build: number | null; // null: firmware from before build numbers, or not this project's
  touchesModeSector: boolean;
  errors: string[];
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
    build: null,
    touchesModeSector: false,
    errors,
  };
  if (bytes.length === 0 || bytes.length % 512 !== 0) {
    errors.push(t.uf2.badSize);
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
      errors.push(t.uf2.noMarkers(b));
      return info;
    }
    const flags = u32(8);
    const addr = u32(12);
    const size = u32(16);
    if (!(flags & FLAG_FAMILY_ID) || u32(28) !== FAMILY_RP2040) family = false;
    if (u32(24) !== count) errors.push(t.uf2.blockCount(b, u32(24), count));
    if (size > 476) {
      errors.push(t.uf2.badPayload(b));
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
  let text = '';
  for (let i = 0; i < payloadLen; i += 8192) {
    text += String.fromCharCode(...payload.subarray(i, Math.min(i + 8192, payloadLen)));
  }
  info.isThisProject = text.includes(PROGRAM_NAME);
  const id = text.match(BUILD_ID);
  info.build = id ? Number(id[1]) : null;
  info.touchesModeSector = end > MODE_SECTOR;
  if (!family) errors.push(t.uf2.notRp2040);
  if (start < FLASH_START || end > FLASH_START + FLASH_SIZE) {
    errors.push(t.uf2.tooBig);
  }
  return info;
}
