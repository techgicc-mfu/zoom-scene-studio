import { create } from 'zustand';
import { getEffectDefinition, isGuitarAmpFxid } from '../data/effectCatalog';
import { createDefaultRigs, STARTER_TEMPLATES } from '../data/starterTemplates';
import { webMidiService } from '../midi/webMidiService';
import {
  ExpressionConfig,
  GigRig,
  PedalSlotState,
  RIG_COUNT,
  SCENE_IDS,
  SceneId,
} from '../types/rig';

const STORAGE_KEY = 'ms50g-scene-studio-v1';
const SYNCED_KEY = 'ms50g-scene-studio-synced-v1';
const CHOCO_KEY = 'ms50g-scene-studio-choco-v1';

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isValidSlot(slot: unknown): slot is PedalSlotState {
  if (!isRecord(slot)) return false;
  return (
    typeof slot.enabled === 'boolean' &&
    typeof slot.fxid === 'number' &&
    Number.isFinite(slot.fxid) &&
    Array.isArray(slot.params) &&
    slot.params.length === 9 &&
    slot.params.every((p) => typeof p === 'number' && Number.isFinite(p))
  );
}

export function isValidGigRigArray(data: unknown): data is GigRig[] {
  if (!Array.isArray(data) || (data.length !== 12 && data.length !== RIG_COUNT)) return false;
  return data.every((rig) => {
    if (!isRecord(rig)) return false;
    if (typeof rig.name !== 'string') return false;
    if (typeof rig.tempo !== 'number' || !Number.isFinite(rig.tempo)) return false;
    if (!isRecord(rig.sceneNames) || !isRecord(rig.sceneTrims) || !isRecord(rig.scenes)) {
      return false;
    }
    for (const sc of SCENE_IDS) {
      if (typeof rig.sceneNames[sc] !== 'string') return false;
      if (typeof rig.sceneTrims[sc] !== 'number' || !Number.isFinite(rig.sceneTrims[sc])) {
        return false;
      }
      const chain = rig.scenes[sc];
      if (!Array.isArray(chain) || chain.length !== 5 || !chain.every(isValidSlot)) {
        return false;
      }
    }
    const exp = rig.expression;
    if (!isRecord(exp)) return false;
    if (
      typeof exp.targetSlot !== 'number' ||
      typeof exp.targetParam !== 'number' ||
      typeof exp.minPct !== 'number' ||
      typeof exp.maxPct !== 'number' ||
      typeof exp.curve !== 'string'
    ) {
      return false;
    }
    return true;
  });
}

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  const desc = Object.getOwnPropertyDescriptor(window, 'localStorage');
  if (!desc || typeof desc.value?.getItem !== 'function') return null;
  return desc.value as Storage;
}

/** Older saves and rig packs hold 12 rigs; the pedal now has 50, so the rest are filled with the starter templates. */
export function padRigs(list: GigRig[]): GigRig[] {
  if (list.length >= RIG_COUNT) return list;
  return [...list, ...createDefaultRigs(RIG_COUNT).slice(list.length)];
}

function loadSavedRigs(): GigRig[] {
  try {
    const storage = getSafeStorage();
    if (!storage) return createDefaultRigs();
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultRigs();
    const parsed = JSON.parse(raw);
    if (isValidGigRigArray(parsed)) {
      return padRigs(parsed);
    }
  } catch {
    // Fall back to clean defaults
  }
  return createDefaultRigs();
}

function persistRigs(rigs: GigRig[]): void {
  try {
    const storage = getSafeStorage();
    if (storage) {
      storage.setItem(STORAGE_KEY, JSON.stringify(rigs));
    }
  } catch {
    // Ignore storage quota errors in headless environments
  }
}

function loadSynced(): GigRig[] | null {
  try {
    const storage = getSafeStorage();
    const raw = storage?.getItem(SYNCED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidGigRigArray(parsed) ? padRigs(parsed) : null;
  } catch {
    return null;
  }
}

function persistSynced(rigs: GigRig[] | null): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    if (rigs) storage.setItem(SYNCED_KEY, JSON.stringify(rigs));
    else storage.removeItem(SYNCED_KEY);
  } catch {
    // best effort
  }
}

function loadChocoFlag(): boolean {
  try {
    return getSafeStorage()?.getItem(CHOCO_KEY) === '1';
  } catch {
    return false;
  }
}

/** Indices of the rigs that differ from what was last put on (or read from) the pedal; null when nothing is known. */
export function diffRigs(rigs: GigRig[], synced: GigRig[] | null): number[] | null {
  if (!synced || synced.length < rigs.length) return null;
  const out: number[] = [];
  rigs.forEach((r, i) => {
    if (JSON.stringify(r) !== JSON.stringify(synced[i])) out.push(i);
  });
  return out;
}

function cloneRigs(rigs: GigRig[]): GigRig[] {
  return JSON.parse(JSON.stringify(rigs)) as GigRig[];
}

export interface RigStoreState {
  rigs: GigRig[];
  activeRigIndex: number;
  activeScene: SceneId;
  liveFootCc: number;
  selectRig: (rigIndex: number) => void;
  renameRig: (rigIndex: number, name: string) => void;
  setScene: (scene: SceneId) => void;
  renameScene: (scene: SceneId, label: string) => void;
  setSceneTrim: (scene: SceneId, trimIdx: number) => void;
  copySceneAToCurrent: () => void;
  togglePedal: (pedalIdx0to4: number) => void;
  setPedalParam: (pedalIdx0to4: number, paramIdx0to8: number, value: number) => void;
  setPedalModel: (pedalIdx0to4: number, newFxid: number) => void;
  /** Pairs a guitar amp with a cabinet (0 = cab off). Applies to all four scenes: the amp is one physical effect. */
  setPedalCab: (pedalIdx0to4: number, cabId: number) => void;
  /** Moves a pedal to another position in the chain (all four scenes together, as on the device). */
  movePedal: (fromIdx0to4: number, toIdx0to4: number) => void;
  setExpression: (patch: Partial<ExpressionConfig>) => void;
  loadTemplateIntoActiveRig: (templateId: string) => void;
  loadRigsFromPedal: (rigs: GigRig[]) => void;
  /** Rigs as last synced to / read from the pedal (null = unknown, so the next sync sends everything). */
  syncedRigs: GigRig[] | null;
  chocolateProgrammed: boolean;
  /** Rigs that changed since the last sync, or null when there is no baseline. */
  changedRigIndices: () => number[] | null;
  /** Records a successful sync: `sent` are the rigs that were written (all of them = full baseline). */
  markSynced: (sent?: number[]) => void;
  clearSynced: () => void;
  markChocolateProgrammed: () => void;
  setLiveFootCc: (ccVal: number) => void;
  exportRigPackJson: () => string;
  importRigPackJson: (jsonText: string) => { ok: boolean; error?: string };
  resetToDefaults: () => void;
  setRawSlotForTest: (pedalIdx0to4: number, rawSlot: PedalSlotState) => void;
}

export const useRigStore = create<RigStoreState>((set, get) => ({
  rigs: loadSavedRigs(),
  activeRigIndex: 0,
  activeScene: 'A',
  liveFootCc: 0,
  syncedRigs: loadSynced(),
  chocolateProgrammed: loadChocoFlag(),

  selectRig: (rigIndex: number) => {
    const clamped = Math.max(0, Math.min(RIG_COUNT - 1, rigIndex));
    set({ activeRigIndex: clamped, activeScene: 'A' });
    webMidiService.sendRigSelectPreview(clamped);
  },

  renameRig: (rigIndex: number, name: string) => {
    const next = cloneRigs(get().rigs);
    next[rigIndex].name = name.slice(0, 22);
    persistRigs(next);
    set({ rigs: next });
  },

  setScene: (scene: SceneId) => {
    set({ activeScene: scene });
    webMidiService.sendScenePreview(scene);
  },

  renameScene: (scene: SceneId, label: string) => {
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    next[activeRigIndex].sceneNames[scene] = label.slice(0, 18);
    persistRigs(next);
    set({ rigs: next });
  },

  setSceneTrim: (scene: SceneId, trimIdx: number) => {
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    const clampedTrim = Math.max(0, Math.min(24, Math.round(trimIdx)));
    next[activeRigIndex].sceneTrims[scene] = clampedTrim;
    persistRigs(next);
    set({ rigs: next });
    webMidiService.sendTrimPreview(clampedTrim);
  },

  copySceneAToCurrent: () => {
    const { rigs, activeRigIndex, activeScene } = get();
    if (activeScene === 'A') return;
    const next = cloneRigs(rigs);
    const rig = next[activeRigIndex];
    rig.scenes[activeScene] = JSON.parse(JSON.stringify(rig.scenes.A));
    rig.sceneTrims[activeScene] = rig.sceneTrims.A;
    persistRigs(next);
    set({ rigs: next });
  },

  togglePedal: (pedalIdx0to4: number) => {
    const { rigs, activeRigIndex, activeScene } = get();
    const next = cloneRigs(rigs);
    const slot = next[activeRigIndex].scenes[activeScene][pedalIdx0to4];
    slot.enabled = !slot.enabled;
    persistRigs(next);
    set({ rigs: next });
    webMidiService.sendPedalBypassPreview(pedalIdx0to4, slot.enabled);
  },

  setPedalParam: (pedalIdx0to4: number, paramIdx0to8: number, value: number) => {
    const { rigs, activeRigIndex, activeScene } = get();
    const next = cloneRigs(rigs);
    const slot = next[activeRigIndex].scenes[activeScene][pedalIdx0to4];
    slot.params[paramIdx0to8] = Math.round(value);
    persistRigs(next);
    set({ rigs: next });
    webMidiService.sendKnobPreview(pedalIdx0to4, slot.fxid, paramIdx0to8, slot.params[paramIdx0to8]);
  },

  setPedalModel: (pedalIdx0to4: number, newFxid: number) => {
    const { rigs, activeRigIndex } = get();
    const def = getEffectDefinition(newFxid);
    const defaultParams = Array.from({ length: 9 }, (_, i) => def?.params[i]?.defaultValue ?? 0);
    const next = cloneRigs(rigs);
    const rig = next[activeRigIndex];
    for (const sc of SCENE_IDS) {
      const wasEnabled = rig.scenes[sc][pedalIdx0to4].enabled;
      rig.scenes[sc][pedalIdx0to4] = {
        enabled: wasEnabled,
        fxid: newFxid,
        params: [...defaultParams],
      };
    }
    const maxParams = def?.params.length ?? 3;
    if (rig.expression.targetSlot === pedalIdx0to4 + 2 && rig.expression.targetParam > maxParams) {
      rig.expression.targetParam = 1;
    }
    persistRigs(next);
    set({ rigs: next });
  },

  movePedal: (fromIdx0to4: number, toIdx0to4: number) => {
    if (fromIdx0to4 === toIdx0to4) return;
    if (fromIdx0to4 < 0 || fromIdx0to4 > 4 || toIdx0to4 < 0 || toIdx0to4 > 4) return;
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    const rig = next[activeRigIndex];
    for (const sc of SCENE_IDS) {
      const chain = rig.scenes[sc];
      const [moved] = chain.splice(fromIdx0to4, 1);
      chain.splice(toIdx0to4, 0, moved);
    }
    // The expression target follows the pedal it points at (targetSlot 2..6 = pedals 1..5).
    const t = rig.expression.targetSlot;
    if (t >= 2) {
      const idx = t - 2;
      let newIdx = idx;
      if (idx === fromIdx0to4) newIdx = toIdx0to4;
      else if (fromIdx0to4 < toIdx0to4 && idx > fromIdx0to4 && idx <= toIdx0to4) newIdx = idx - 1;
      else if (fromIdx0to4 > toIdx0to4 && idx >= toIdx0to4 && idx < fromIdx0to4) newIdx = idx + 1;
      rig.expression.targetSlot = newIdx + 2;
    }
    persistRigs(next);
    set({ rigs: next });
  },

  setPedalCab: (pedalIdx0to4: number, cabId: number) => {
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    const rig = next[activeRigIndex];
    if (!isGuitarAmpFxid(rig.scenes.A[pedalIdx0to4].fxid)) return;
    const value = Math.max(0, Math.min(511, Math.round(cabId)));
    for (const sc of SCENE_IDS) {
      rig.scenes[sc][pedalIdx0to4].params[7] = value;
    }
    persistRigs(next);
    set({ rigs: next });
  },

  setExpression: (patch: Partial<ExpressionConfig>) => {
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    next[activeRigIndex].expression = {
      ...next[activeRigIndex].expression,
      ...patch,
    };
    persistRigs(next);
    set({ rigs: next });
  },

  loadTemplateIntoActiveRig: (templateId: string) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const { rigs, activeRigIndex } = get();
    const next = cloneRigs(rigs);
    next[activeRigIndex] = tpl.createRig(activeRigIndex);
    persistRigs(next);
    set({ rigs: next, activeScene: 'A' });
  },

  loadRigsFromPedal: (rigs: GigRig[]) => {
    if (!isValidGigRigArray(rigs)) return;
    const cloned = cloneRigs(padRigs(rigs));
    persistRigs(cloned);
    // What was just read is what the pedal holds.
    const baseline = cloneRigs(cloned);
    persistSynced(baseline);
    set({ rigs: cloned, activeRigIndex: 0, activeScene: 'A', syncedRigs: baseline });
  },

  changedRigIndices: () => diffRigs(get().rigs, get().syncedRigs),

  markSynced: (sent?: number[]) => {
    const { rigs, syncedRigs } = get();
    if (!sent || sent.length === 0) return;
    let next: GigRig[];
    if (sent.length >= rigs.length || !syncedRigs) {
      if (sent.length < rigs.length) return; // partial send without a baseline: stay unknown
      next = cloneRigs(rigs);
    } else {
      next = cloneRigs(syncedRigs);
      for (const i of sent) next[i] = JSON.parse(JSON.stringify(rigs[i])) as GigRig;
    }
    persistSynced(next);
    set({ syncedRigs: next });
  },

  clearSynced: () => {
    persistSynced(null);
    set({ syncedRigs: null });
  },

  markChocolateProgrammed: () => {
    try {
      getSafeStorage()?.setItem(CHOCO_KEY, '1');
    } catch {
      // best effort
    }
    set({ chocolateProgrammed: true });
  },

  setLiveFootCc: (ccVal: number) => {
    set({ liveFootCc: Math.max(0, Math.min(127, ccVal)) });
  },

  exportRigPackJson: (): string => {
    return JSON.stringify(
      {
        format: 'ms50g-scene-studio-rigpack',
        version: 1,
        rigs: get().rigs,
      },
      null,
      2
    );
  },

  importRigPackJson: (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText);
      const list = Array.isArray(parsed) ? parsed : parsed?.rigs;
      if (!isValidGigRigArray(list)) {
        return {
          ok: false,
          error:
            'Rig Pack file is invalid or incomplete. Expected 12 or 50 complete Gig Rigs with Scenes A–D.',
        };
      }
      const full = padRigs(list);
      persistRigs(full);
      set({ rigs: cloneRigs(full), activeRigIndex: 0, activeScene: 'A' });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Invalid JSON file: ${(err as Error).message}` };
    }
  },

  resetToDefaults: () => {
    const fresh = createDefaultRigs();
    persistRigs(fresh);
    set({ rigs: fresh, activeRigIndex: 0, activeScene: 'A', liveFootCc: 0 });
  },

  setRawSlotForTest: (pedalIdx0to4: number, rawSlot: PedalSlotState) => {
    const { rigs, activeRigIndex, activeScene } = get();
    const next = cloneRigs(rigs);
    next[activeRigIndex].scenes[activeScene][pedalIdx0to4] = rawSlot;
    set({ rigs: next });
  },
}));
