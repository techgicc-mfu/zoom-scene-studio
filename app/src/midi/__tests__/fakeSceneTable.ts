import { pack7, unpack7 } from '../sceneTable';

/** The scene-table half of an emulated MS-50G (firmware N2+): answers F0 7D 'SCN' commands. */
export function makeSceneTableEmulator(preload?: { blobs: Uint8Array[][]; meta: Uint8Array[] }) {
  const blobs: (Uint8Array | null)[][] = Array.from({ length: 50 }, () => [null, null, null]);
  const meta: (Uint8Array | null)[] = Array.from({ length: 50 }, () => null);
  const valid: number[] = new Array(50).fill(0);
  let tableOk = false;
  const log: string[] = [];
  if (preload) {
    tableOk = true;
    preload.blobs.forEach((b, r) => {
      blobs[r] = b.map((x) => Uint8Array.from(x));
      meta[r] = Uint8Array.from(preload.meta[r]);
      valid[r] = 1;
    });
  }
  const frame = (cmd: number, nonce: number, data: number[]) => new Uint8Array([0xf0, 0x7d, 0x53, 0x43, 0x4e, cmd, nonce, ...data, 0xf7]);
  /** Returns the reply to a scene-table message, or undefined when `m` is not one. */
  function handle(m: Uint8Array): Uint8Array | undefined {
    if (m[0] !== 0xf0 || m[1] !== 0x7d || m[2] !== 0x53) return undefined;
    const cmd = m[5];
    const nonce = m[6];
    const a = Array.from(m.slice(7, m.length - 1));
    log.push(`cmd${cmd}`);
    switch (cmd) {
      case 1:
        return frame(0x61, nonce, [1, 50, tableOk ? 1 : 0, ...valid]);
      case 2:
        if (!tableOk) return frame(0x62, nonce, [a[0], a[1], 2]);
        blobs[a[0]][a[1]] = unpack7(a.slice(2), 64);
        return frame(0x62, nonce, [a[0], a[1], 0]);
      case 3:
        if (!tableOk) return frame(0x63, nonce, [a[0], 2]);
        meta[a[0]] = Uint8Array.from(a.slice(1, 9));
        return frame(0x63, nonce, [a[0], 0]);
      case 4: {
        const v = a[1] & 0x0f;
        if (a[0] === 127) return frame(0x64, nonce, [127, a[1], 0]);
        if (v === 2) {
          tableOk = true;
          valid.fill(0);
        }
        if (v === 1) valid[a[0]] = 1;
        return frame(0x64, nonce, [a[0], a[1] & 0x0f, 0]);
      }
      case 5:
        return frame(0x65, nonce, [a[0], a[1], ...pack7(blobs[a[0]][a[1]] ?? new Uint8Array(64))]);
      case 6:
        return frame(0x66, nonce, [a[0], ...Array.from(meta[a[0]] ?? new Uint8Array(8))]);
      default:
        return undefined;
    }
  }
  return { handle, blobs, meta, valid, log, isTableOk: () => tableOk };
}
