import { describe, it, expect, beforeEach } from 'vitest';
import { useRigStore, diffRigs } from '../rigStore';

describe('changed-rig tracking for faster syncs', () => {
  beforeEach(() => {
    useRigStore.getState().resetToDefaults();
    useRigStore.getState().clearSynced();
  });

  it('knows nothing until a sync or a read, then reports exactly the edited rigs', () => {
    const st = useRigStore.getState();
    expect(st.changedRigIndices()).toBeNull();
    st.markSynced(useRigStore.getState().rigs.map((_, i) => i));
    expect(useRigStore.getState().changedRigIndices()).toEqual([]);
    useRigStore.getState().selectRig(5);
    useRigStore.getState().togglePedal(1);
    useRigStore.getState().renameRig(9, 'New Name');
    expect(useRigStore.getState().changedRigIndices()).toEqual([5, 9]);
  });

  it('a partial sync updates only the rigs that were sent', () => {
    useRigStore.getState().markSynced(useRigStore.getState().rigs.map((_, i) => i));
    useRigStore.getState().renameRig(2, 'A');
    useRigStore.getState().renameRig(7, 'B');
    useRigStore.getState().markSynced([2]);
    expect(useRigStore.getState().changedRigIndices()).toEqual([7]);
  });

  it('treats rigs read from the pedal as already on the pedal', () => {
    const rigs = JSON.parse(JSON.stringify(useRigStore.getState().rigs));
    rigs[1].name = 'FromPedal';
    useRigStore.getState().loadRigsFromPedal(rigs);
    expect(useRigStore.getState().changedRigIndices()).toEqual([]);
  });

  it('diffRigs returns null without a baseline', () => {
    expect(diffRigs(useRigStore.getState().rigs, null)).toBeNull();
  });
});
