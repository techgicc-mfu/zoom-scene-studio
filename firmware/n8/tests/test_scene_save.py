"""asm/scene/scnsave.c on the host (N4B): the unsaved marker's comparison and SAVE SCENE."""
from __future__ import annotations

import ctypes
import random
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
WID = [13, 13, 13, 8, 8, 8, 8, 9, 8]
BIT = [29, 42, 55, 68, 76, 84, 92, 100, 128]
T_VALID, T_META, T_SCENES = 8, 64, 464
STATE_MAGIC = 0x5CE4E002
SCENE_FXID = 0x02000195


@pytest.fixture(scope="module")
def lib(tmp_path_factory):
    so = tmp_path_factory.mktemp("scnx") / "scnx.so"
    subprocess.run(["gcc", "-shared", "-fPIC", "-O1", "-DSCN_HOST", "-DSCNX_HOST", "-o", str(so), str(ROOT / "asm/scene/scn.c"),
                    str(ROOT / "asm/scene/scnsave.c"), str(ROOT / "tests/scn_host_stubs.c"), str(ROOT / "tests/scnx_host_stubs.c")], check=True)
    return ctypes.CDLL(str(so))


def put(buf, bit, w, v):
    for i in range(w):
        b = bit + i
        if v >> i & 1:
            buf[b >> 3] |= 1 << (b & 7)
        else:
            buf[b >> 3] &= ~(1 << (b & 7))


def get(buf, bit, w):
    return sum(((buf[(bit + i) >> 3] >> ((bit + i) & 7)) & 1) << i for i in range(w))


def random_scene(rng, fxids):
    """(trim, [(on, [9 knob values]) x 5])"""
    return rng.randrange(25), [(rng.randrange(2), [rng.randrange(1 << w) if w < 13 else rng.randrange(400) for w in WID]) for _ in range(5)]


def record_of(scene):
    """The 256-byte record image of a scene (what scn_load builds)."""
    r = bytearray(256)
    trim, slots = scene
    put(r, BIT[2], 13, trim)
    for k, (on, knobs) in enumerate(slots):
        base = 18 * (k + 1)
        sl = bytearray(18)
        for i, v in enumerate(knobs):
            put(sl, BIT[i], WID[i], v)
        sl[0] |= on
        r[base:base + 18] = sl
    return r


def blob_of(scene):
    b = bytearray(64)
    trim, slots = scene
    b[0] = trim
    for k, (on, knobs) in enumerate(slots):
        pos = 0
        for i, v in enumerate(knobs):
            put(b, (4 + 12 * k) * 8 + pos, WID[i], v)
            pos += WID[i]
        b[4 + 12 * k + 11] = on
    return bytes(b)


class H:
    def __init__(self, lib, rig=3, scene=0, expr=None):
        self.l = lib
        self.live = (ctypes.c_uint * 66).in_dll(lib, "host_live")
        self.cache = (ctypes.c_ubyte * 1024).in_dll(lib, "host_cache")
        self.tab = (ctypes.c_ubyte * 10064).in_dll(lib, "host_tab")
        self.st = (ctypes.c_uint * 8).in_dll(lib, "host_state")
        self.cur = ctypes.c_int.in_dll(lib, "host_cur")
        self.mode = ctypes.c_int.in_dll(lib, "host_mode")
        self.stock = ctypes.c_int.in_dll(lib, "host_stock_saves")
        self.setsave = ctypes.c_int.in_dll(lib, "host_settings_saves")
        self.name = ctypes.c_uint.in_dll(lib, "host_menu_name")
        self.l.scn_load.argtypes = [ctypes.c_int, ctypes.c_void_p]
        self.rng = random.Random(7)
        for i in range(10064):
            self.tab[i] = 0
        for i, b in enumerate(b"SCN1"):
            self.tab[i] = b
        self.rig = rig
        self.scenes = [random_scene(self.rng, None) for _ in range(4)]
        self.cur.value = rig
        self.mode.value = 0
        self.stock.value = 0
        self.setsave.value = 0
        for s in range(3):
            self.tab[T_SCENES + 64 * (3 * rig + s):T_SCENES + 64 * (3 * rig + s) + 64] = blob_of(self.scenes[s + 1])
        self.tab[T_VALID + rig] = 1
        if expr:
            for i, c in enumerate(expr):
                self.tab[T_META + 8 * rig + i] = ord(c)
        self.cache[0:256] = record_of(self.scenes[0])
        self.l.scn_load(rig, ctypes.addressof(self.cache))
        self.go(scene)

    def go(self, s):
        """Load scene s into the live state (as the engine would) and make it current."""
        self.st[3] = STATE_MAGIC
        self.st[1] = s
        self.live[1] = SCENE_FXID
        trim, slots = self.scenes[s]
        self.live[4] = trim
        for k, (on, knobs) in enumerate(slots):
            w = 11 * (k + 1)
            self.live[w] = on
            self.live[w + 1] = 0x01000010 + k          # plain effects
            for i, v in enumerate(knobs):
                self.live[w + 2 + i] = v

    def dirty(self):
        return self.l.scnx_dirty()

    def table_blob(self, s):
        o = T_SCENES + 64 * (3 * self.rig + s)
        return bytes(self.tab[o:o + 64])


def test_unchanged_scene_is_not_dirty_and_any_edit_is(lib):
    for s in range(4):
        h = H(lib, scene=s)
        assert h.dirty() == 0
        h.live[11 * 2 + 4] += 1                      # a knob of slot 2
        assert h.dirty() == 1
        h.live[11 * 2 + 4] -= 1
        assert h.dirty() == 0
        h.live[11 * 4] ^= 1                          # an effect on/off
        assert h.dirty() == 1
        h.live[11 * 4] ^= 1
        h.live[4] ^= 1                               # the trim
        assert h.dirty() == 1


def test_amp_cab_and_the_expression_knob_are_not_part_of_the_comparison(lib):
    # the cab (knob 8) of the amp can be anything live without the scene counting as changed (it is the OS's)
    h = H(lib, scene=1)
    h.live[11 * 3 + 1] = 0x040000F0
    stored = h.dirty()
    h.live[11 * 3 + 2 + 7] += 5
    assert h.dirty() == stored
    # the expression knob: slot 2, knob 4 ('E', slot 2, knob 4 -> chars 0x30 + n)
    h = H(lib, scene=2, expr="E" + "".join(chr(0x30 + n) for n in (2, 4, 0, 0, 0, 0, 0)))
    h.live[11 * 2 + 2 + 3] += 9
    assert h.dirty() == 0
    h.live[11 * 2 + 2 + 2] += 1                      # another knob of that slot still counts
    assert h.dirty() == 1


def test_no_marker_outside_a_scene_patch(lib):
    h = H(lib, scene=0)
    h.live[1] = 0x01000010                           # slot 0 is not SCENE.ZDL
    h.live[11 * 2 + 4] += 1
    assert h.dirty() == 0


def test_save_scene_b_writes_the_table_and_refreshes_the_cache(lib):
    h = H(lib, scene=2)
    h.live[11 * 1 + 2] ^= 0x15
    h.live[11 * 5] ^= 1
    assert h.dirty() == 1
    assert lib.scnx_save() == 1
    assert h.setsave.value == 1 and h.stock.value == 0
    assert h.dirty() == 0
    # table scene C (index 1) is the live sound now, the neighbours are unchanged
    live_scene = (h.live[4], [(h.live[11 * (k + 1)] & 1, [h.live[11 * (k + 1) + 2 + i] & ((1 << WID[i]) - 1) for i in range(9)]) for k in range(5)])
    assert h.table_blob(1) == blob_of(live_scene)
    assert h.table_blob(0) == blob_of(h.scenes[1])
    assert h.table_blob(2) == blob_of(h.scenes[3])
    assert h.name.value != 0


def test_save_scene_a_uses_the_stock_patch_save(lib):
    h = H(lib, scene=0)
    h.live[11 * 3 + 5] += 3
    assert h.dirty() == 1
    assert lib.scnx_save() == 1
    assert h.stock.value == 1 and h.setsave.value == 0


def test_save_into_a_rig_without_scenes_starts_from_what_plays(lib):
    h = H(lib, rig=30, scene=1)
    h.tab[T_VALID + 30] = 0                          # no scenes: B-D play as scene A
    h.cache[256:512] = h.cache[0:256]
    h.cache[512:768] = h.cache[0:256]
    h.cache[768:1024] = h.cache[0:256]
    h.go(0)
    h.st[1] = 1
    h.live[11 * 2 + 3] += 4
    assert lib.scnx_save() == 1
    assert h.tab[T_VALID + 30] == 1
    assert h.table_blob(0) != h.table_blob(1)        # B has the edit
    assert h.table_blob(1) == h.table_blob(2) == blob_of(h.scenes[0])


def test_save_does_nothing_off_a_scene_patch(lib):
    h = H(lib, scene=1)
    h.live[1] = 0
    assert lib.scnx_save() == 0
    assert h.setsave.value == 0 and h.stock.value == 0
