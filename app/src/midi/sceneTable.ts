/**
 * Native scene storage on the MS-50G (firmware N2+, see zoom-ms-modding asm/scene/scn.c).
 *
 * The pedal keeps scenes B-D of every patch in a table of its own (saved with the pedal's settings), so no shadow patches are needed
 * and all 50 patches can be rigs. Scene A is the patch itself. A scene travels as a 64-byte blob:
 *   [0] trim (0..24), [1..3] unused, then 5 slots x 12 bytes: the nine knob values bit-packed LSB first (widths 13 13 13 8 8 8 8 9 8 = 88 bits)
 *   followed by one byte whose bit 0 is "effect on".
 * The knob values are the very bit fields of the stock 122-byte patch record, so a blob is built from (and turned back into) a record.
 * SysEx: F0 7D 'S' 'C' 'N' cmd nonce args F7, answered with the same nonce.
 */
import { STARTER_TEMPLATES } from '../data/starterTemplates';
import { GigRig, PedalChain5, SceneId } from '../types/rig';
import { SCENE_ZDL_PATCH_ID } from '../data/effectCatalog';
import { decodeExpressionMeta, encodeExpressionMeta, packRawPatch128, unpackRawPatch128 } from './zoomProtocol';

export const SCN_PATCHES = 50;
export const SCN_BLOB_BYTES = 64;
export const SCN_META_BYTES = 8;

const WID = [13, 13, 13, 8, 8, 8, 8, 9, 8];
/** Start bit of each knob field inside an 18-byte slot of a patch record (LSB-first numbering). */
const BIT = [29, 42, 55, 68, 76, 84, 92, 100, 128];
const SLOT_BYTES = 18;

function getBits(buf: ArrayLike<number>, base: number, bit: number, w: number): number {
  let v = 0;
  for (let i = 0; i < w; i++, bit++) v |= ((buf[base + (bit >> 3)] >> (bit & 7)) & 1) << i;
  return v >>> 0;
}

function setBits(buf: Uint8Array, base: number, bit: number, w: number, v: number): void {
  for (let i = 0; i < w; i++, bit++) {
    const idx = base + (bit >> 3);
    const m = 1 << (bit & 7);
    if ((v >>> i) & 1) buf[idx] |= m;
    else buf[idx] &= ~m;
  }
}

/** The scene blob of a 122-byte patch record whose slot 0 is SCENE.ZDL carrying the trim and whose slots 1..5 are the chain. */
export function sceneBlobFromRaw(raw: Uint8Array): Uint8Array {
  const blob = new Uint8Array(SCN_BLOB_BYTES);
  blob[0] = Math.min(255, getBits(raw, 0, BIT[2], WID[2]));
  for (let k = 0; k < 5; k++) {
    const slotBase = SLOT_BYTES * (k + 1);
    let pos = 0;
    for (let i = 0; i < 9; i++) {
      setBits(blob, 4 + 12 * k, pos, WID[i], getBits(raw, slotBase, BIT[i], WID[i]));
      pos += WID[i];
    }
    blob[4 + 12 * k + 11] = raw[slotBase] & 1;
  }
  return blob;
}

/** `rawA` (the patch record) with the trim, on/off and knob values of a scene blob written over it: a record for that scene. */
export function rawFromSceneBlob(rawA: Uint8Array, blob: Uint8Array): Uint8Array {
  const raw = Uint8Array.from(rawA);
  setBits(raw, 0, BIT[2], WID[2], blob[0]);
  for (let k = 0; k < 5; k++) {
    const slotBase = SLOT_BYTES * (k + 1);
    let pos = 0;
    for (let i = 0; i < 9; i++) {
      setBits(raw, slotBase, BIT[i], WID[i], getBits(blob, 4 + 12 * k, pos, WID[i]));
      pos += WID[i];
    }
    raw[slotBase] = (raw[slotBase] & ~1) | (blob[4 + 12 * k + 11] & 1);
  }
  return raw;
}

export interface SceneTable {
  /** blobs[rig][0..2] = scenes B, C, D */
  blobs: Uint8Array[][];
  /** The 8 expression bytes of each rig ('E' + 7 nibble characters). */
  meta: Uint8Array[];
}

export function expressionMetaBytes(rig: GigRig): Uint8Array {
  const s = encodeExpressionMeta(rig.expression);
  return Uint8Array.from({ length: SCN_META_BYTES }, (_, i) => s.charCodeAt(i) & 0x7f);
}

/** Scenes B-D (and the expression routing) of every rig, as the pedal's table wants them. */
export function compileSceneTable(rigs: GigRig[]): SceneTable {
  const blobs: Uint8Array[][] = [];
  const meta: Uint8Array[] = [];
  for (const rig of rigs) {
    blobs.push(
      (['B', 'C', 'D'] as SceneId[]).map((sc) =>
        sceneBlobFromRaw(
          packRawPatch128(
            [
              { enabled: true, fxid: SCENE_ZDL_PATCH_ID, params: [0, 0, rig.sceneTrims[sc], 0, 0, 0, 0, 0, 0] },
              ...rig.scenes[sc],
            ],
            '',
            rig.tempo
          )
        )
      )
    );
    meta.push(expressionMetaBytes(rig));
  }
  return { blobs, meta };
}

// ---- SysEx --------------------------------------------------------------------------------------------------------------
export const SCN_CMD = { HELLO: 1, PUT: 2, META: 3, FINISH: 4, GET: 5, GET_META: 6, MIGRATE: 7 } as const;
export const SCN_NO_SAVE = 0x10;
export const SCN_CLEAR = 2;
export const SCN_SAVE_ONLY = 127;

/** Groups of 7 data bytes led by a byte of their high bits (as the MIDISTOMP SysEx). */
export function pack7(raw: ArrayLike<number>): number[] {
  const out: number[] = [];
  let h = 0;
  for (let i = 0; i < raw.length; i++) {
    const k = i % 7;
    if (k === 0) {
      h = out.length;
      out.push(0);
    }
    if (raw[i] & 0x80) out[h] |= 0x40 >> k;
    out.push(raw[i] & 0x7f);
  }
  return out;
}

export function unpack7(p: ArrayLike<number>, n: number): Uint8Array {
  const out = new Uint8Array(n);
  let j = 0;
  let h = 0;
  for (let i = 0; i < n; i++) {
    const k = i % 7;
    if (k === 0) h = j++;
    out[i] = p[j++] | ((p[h] << (k + 1)) & 0x80);
  }
  return out;
}

export function scnMessage(cmd: number, nonce: number, args: ArrayLike<number> = []): Uint8Array {
  return Uint8Array.from([0xf0, 0x7d, 0x53, 0x43, 0x4e, cmd, nonce & 0x7f, ...Array.from(args), 0xf7]);
}

export const scnHello = (nonce: number): Uint8Array => scnMessage(SCN_CMD.HELLO, nonce);
export const scnPut = (nonce: number, rig: number, scene: number, blob: Uint8Array): Uint8Array =>
  scnMessage(SCN_CMD.PUT, nonce, [rig, scene, ...pack7(blob)]);
export const scnMeta = (nonce: number, rig: number, meta: Uint8Array): Uint8Array =>
  scnMessage(SCN_CMD.META, nonce, [rig, ...Array.from(meta)]);
export const scnFinish = (nonce: number, rig: number, v: number): Uint8Array =>
  scnMessage(SCN_CMD.FINISH, nonce, [rig, v]);
export const scnGet = (nonce: number, rig: number, scene: number): Uint8Array =>
  scnMessage(SCN_CMD.GET, nonce, [rig, scene]);
export const scnGetMeta = (nonce: number, rig: number): Uint8Array => scnMessage(SCN_CMD.GET_META, nonce, [rig]);

export interface ScnReply {
  /** 0x61 hello, 0x62 put, 0x63 meta, 0x64 finish, 0x65 get, 0x66 get meta, 0x67 migrate */
  cmd: number;
  nonce: number;
  data: Uint8Array;
}

export function parseScnReply(msg: ArrayLike<number>): ScnReply | null {
  if (msg.length < 8 || msg[0] !== 0xf0 || msg[1] !== 0x7d || msg[2] !== 0x53 || msg[3] !== 0x43 || msg[4] !== 0x4e) return null;
  if (msg[msg.length - 1] !== 0xf7) return null;
  return { cmd: msg[5], nonce: msg[6], data: Uint8Array.from(Array.from(msg).slice(7, msg.length - 1)) };
}

/** Hello reply: the table exists, and which patches have native scenes. */
export function parseHello(r: ScnReply): { version: number; tableOk: boolean; valid: boolean[] } | null {
  if (r.cmd !== 0x61 || r.data.length < 3 + SCN_PATCHES) return null;
  return { version: r.data[0], tableOk: r.data[2] === 1, valid: Array.from(r.data.slice(3, 3 + SCN_PATCHES), (v) => v === 1) };
}

// ---- Building rigs back from what the pedal holds -------------------------------------------------------------------------

export interface PedalScenes {
  /** scenes B-D of this patch, or null when the patch has no native scenes (they then play as scene A). */
  blobs: (Uint8Array | null)[] | null;
  meta: Uint8Array | null;
}

/** Rig `idx` from its patch record (scene A) and its table entry. A patch with no native scenes comes back with B-D equal to A. */
export function rigFromPedal(idx: number, rawA: Uint8Array, scenes: PedalScenes): GigRig {
  const a = unpackRawPatch128(rawA);
  const fallback = STARTER_TEMPLATES[idx % 4].createRig(idx);
  const chains: Record<SceneId, PedalChain5> = { A: a.slots6.slice(1, 6) as PedalChain5, B: null as never, C: null as never, D: null as never };
  const trims: Record<SceneId, number> = { A: Math.min(24, a.slots6[0].params[2] ?? 12), B: 12, C: 12, D: 12 };
  (['B', 'C', 'D'] as SceneId[]).forEach((sc, s) => {
    const blob = scenes.blobs?.[s];
    if (blob) {
      const rec = unpackRawPatch128(rawFromSceneBlob(rawA, blob));
      chains[sc] = rec.slots6.slice(1, 6) as PedalChain5;
      trims[sc] = Math.min(24, rec.slots6[0].params[2] ?? 12);
    } else {
      chains[sc] = JSON.parse(JSON.stringify(chains.A)) as PedalChain5;
      trims[sc] = trims.A;
    }
  });
  const metaName = scenes.meta ? String.fromCharCode(...Array.from(scenes.meta)) : '';
  const expression = decodeExpressionMeta(metaName) ?? { targetSlot: 0, targetParam: 1, minPct: 0, maxPct: 100, curve: 'vp1' as const };
  return {
    index: idx,
    name: a.name || fallback.name,
    tempo: a.tempo,
    sceneNames: { ...fallback.sceneNames },
    sceneTrims: trims,
    scenes: chains,
    expression,
  };
}

/** Scene A of every rig: the patch records the pedal stores as patches 1..N. */
export function compileScenePatchesA(rigs: GigRig[]): Uint8Array[] {
  return rigs.map((rig) =>
    packRawPatch128(
      [{ enabled: true, fxid: SCENE_ZDL_PATCH_ID, params: [0, 0, rig.sceneTrims.A, 0, 0, 0, 0, 0, 0] }, ...rig.scenes.A],
      rig.name.slice(0, 10),
      rig.tempo
    )
  );
}

/** Plain-English differences between the rigs and what the pedal holds (scene A from the patches, B-D from the table). */
export function compareRigsToPedal(
  rigs: GigRig[],
  rawA: (Uint8Array | undefined)[],
  table: { blobs: (Uint8Array | null)[]; }[] | null
): { messages: string[]; patches: Set<number> } {
  const out: string[] = [];
  const bad = new Set<number>();
  rigs.forEach((rig, r) => {
    const a = rawA[r];
    if (!a) return;
    (['A', 'B', 'C', 'D'] as SceneId[]).forEach((sc, sIdx) => {
      let raw: Uint8Array | null = a;
      if (sIdx > 0) {
        const blob = table?.[r]?.blobs?.[sIdx - 1];
        raw = blob ? rawFromSceneBlob(a, blob) : null;
      }
      const tag = `Rig ${String(r + 1).padStart(2, '0')} Scene ${sc}`;
      const before = out.length;
      if (!raw) {
        out.push(`${tag}: not stored in the pedal's scene table`);
      } else {
        const { slots6 } = unpackRawPatch128(raw);
        rig.scenes[sc].forEach((want, p) => {
          const got = slots6[p + 1];
          if (got.fxid !== want.fxid) out.push(`${tag}: Pedal ${p + 1} is a different effect than expected`);
          else if (got.enabled !== want.enabled) out.push(`${tag}: Pedal ${p + 1} is ${got.enabled ? 'ON' : 'OFF'}, expected ${want.enabled ? 'ON' : 'OFF'}`);
        });
      }
      if (out.length > before) bad.add(r);
    });
  });
  return { messages: out, patches: bad };
}
