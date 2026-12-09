import { describe, expect, it } from 'vitest';
import { RAW_STARTER_TEMPLATES } from '../../data/starterTemplates';
import { packRawPatch128, unpackRawPatch128 } from '../zoomProtocol';
import {
  compileSceneTable,
  pack7,
  parseHello,
  parseScnReply,
  rawFromSceneBlob,
  sceneBlobFromRaw,
  scnFinish,
  scnPut,
  unpack7,
} from '../sceneTable';
import backup from './fixtures/pedal-scene-table-backup.json';

const rawDefaults = () => Array.from({ length: 12 }, (_, i) => RAW_STARTER_TEMPLATES[i % 4].createRig(i));
const pedal = backup.rigs as Record<string, { scenes: number[][]; meta: number[] }>;

describe('scene table blobs', () => {
  it('pack7 matches the firmware packing (reference vector) and round-trips', () => {
    const raw = Array.from({ length: 20 }, (_, i) => (i * 37 + 11) & 0xff);
    expect(pack7(raw)).toEqual([7, 11, 48, 85, 122, 31, 68, 105, 7, 14, 51, 88, 125, 34, 71, 108, 14, 17, 54, 91, 0, 37, 74]);
    expect(Array.from(unpack7(pack7(raw), 20))).toEqual(raw);
    const big = Array.from({ length: 64 }, (_, i) => (i * 91 + 5) & 0xff);
    expect(pack7(big)).toHaveLength(74);
    expect(Array.from(unpack7(pack7(big), 64))).toEqual(big);
  });

  it('builds exactly what the pedal itself made from the same starter rigs (firmware migrate as the oracle)', () => {
    const table = compileSceneTable(rawDefaults());
    // rigs 2 and 4 of the pedal backup (and their copies) are untouched starter templates
    for (const [idx, pedalRig] of [[1, '2'], [3, '4']] as const) {
      for (let s = 0; s < 3; s++) {
        expect(Array.from(table.blobs[idx][s]), `rig ${idx + 1} scene ${s}`).toEqual(pedal[pedalRig].scenes[s]);
      }
    }
  });

  it('turns a blob back into the record of that scene, keeping the chain of the patch', () => {
    const rigs = rawDefaults();
    const table = compileSceneTable(rigs);
    const rig = rigs[3];
    const rawA = packRawPatch128([{ enabled: true, fxid: 0x02000195, params: [0, 0, rig.sceneTrims.A, 0, 0, 0, 0, 0, 0] }, ...rig.scenes.A], rig.name, rig.tempo);
    for (const [s, sc] of (['B', 'C', 'D'] as const).entries()) {
      const rec = unpackRawPatch128(rawFromSceneBlob(rawA, table.blobs[3][s]));
      expect(rec.slots6[0].params[2]).toBe(rig.sceneTrims[sc]);
      rec.slots6.slice(1).forEach((slot, k) => {
        expect(slot.enabled).toBe(rig.scenes[sc][k].enabled);
        expect(slot.fxid).toBe(rig.scenes.A[k].fxid);
        expect(slot.params).toEqual(unpackRawPatch128(packRawPatch128([rec.slots6[0], ...rig.scenes[sc]], '', 120)).slots6[k + 1].params);
      });
      expect(Array.from(sceneBlobFromRaw(rawFromSceneBlob(rawA, table.blobs[3][s])))).toEqual(Array.from(table.blobs[3][s]));
    }
  });

  it('expression meta is E plus seven nibble characters', () => {
    const rigs = rawDefaults();
    rigs[0].expression = { targetSlot: 3, targetParam: 4, minPct: 5, maxPct: 100, curve: 'swell' };
    const m = compileSceneTable(rigs).meta[0];
    expect(String.fromCharCode(...m)).toBe('E2420064'.replace('E2420064', 'E' + [2, 4, 2, 0, 5, 6, 4].map((n) => String.fromCharCode(0x30 + n)).join('')));
    expect(m).toHaveLength(8);
  });
});

describe('scene SysEx messages', () => {
  it('frames a PUT and a FINISH', () => {
    const blob = new Uint8Array(64).fill(0x81);
    const put = scnPut(5, 19, 2, blob);
    expect(Array.from(put.slice(0, 9))).toEqual([0xf0, 0x7d, 0x53, 0x43, 0x4e, 2, 5, 19, 2]);
    expect(put).toHaveLength(84);
    expect(put[put.length - 1]).toBe(0xf7);
    expect(Array.from(put.slice(1, -1)).every((b) => b < 0x80)).toBe(true);
    expect(Array.from(scnFinish(6, 3, 1 | 0x10))).toEqual([0xf0, 0x7d, 0x53, 0x43, 0x4e, 4, 6, 3, 0x11, 0xf7]);
  });

  it('parses replies', () => {
    const hello = [0xf0, 0x7d, 0x53, 0x43, 0x4e, 0x61, 3, 1, 50, 1, ...Array.from({ length: 50 }, (_, i) => (i === 0 || i === 19 ? 1 : 0)), 0xf7];
    const r = parseScnReply(hello)!;
    expect(r.cmd).toBe(0x61);
    const h = parseHello(r)!;
    expect(h.tableOk).toBe(true);
    expect(h.valid.filter(Boolean)).toHaveLength(2);
    expect(parseScnReply([0xf0, 0x52, 0x00, 0x58, 0x28, 0xf7])).toBeNull();
  });
});
