"""asm/scene/scnsave.c on the host (N5): the rig screen drawn over the play screen's cover."""
from __future__ import annotations

import ctypes
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
DRV, AMP, FLT, DLY, RVB = 0x03000001, 0x04000001, 0x02000002, 0x08000001, 0x09000001


@pytest.fixture(scope="module")
def lib(tmp_path_factory):
    so = tmp_path_factory.mktemp("rig") / "rig.so"
    subprocess.run(["gcc", "-shared", "-fPIC", "-O1", "-DSCN_HOST", "-DSCNX_HOST", "-I", str(ROOT / "tests"), "-o", str(so),
                    str(ROOT / "asm/scene/scn.c"), str(ROOT / "asm/scene/scnsave.c"), str(ROOT / "tests/scn_host_stubs.c"),
                    str(ROOT / "tests/scnx_host_stubs.c")], check=True, capture_output=True)
    return ctypes.CDLL(str(so))


def draw(lib, rig=24, scene=1, name="DELAY LEAD", chain=((DRV, 1), (AMP, 1), (FLT, 0), (DLY, 1), (RVB, 1)), unsaved=False,
         knobs=0, scene_slot0=True, fill=0, keep=False, mode=0, slot=3):
    arr = lambda n, t, c: (t * c).in_dll(lib, n)
    live, cache, st, fb = arr("host_live", ctypes.c_uint, 66), arr("host_cache", ctypes.c_ubyte, 1024), arr("host_state", ctypes.c_uint, 16), arr("host_fb", ctypes.c_ubyte, 1024)
    iv = lambda n: ctypes.c_int.in_dll(lib, n)
    if not keep:
        for i in range(8, 16):
            st[i] = 0
    for i in range(66):
        live[i] = 0
    for i in range(1024):
        cache[i] = 0
        fb[i] = fill
    live[1] = 0x02000195 if scene_slot0 else DRV
    for k, (fx, on) in enumerate(chain, 1):
        live[11 * k], live[11 * k + 1] = on, fx
        for sc in range(4):
            cache[256 * sc + 18 * k] = on
    for i, ch in enumerate(name.ljust(10)[:10]):
        for sc in range(4):
            cache[256 * sc + 111 + i] = ord(ch)
    st[1], st[3] = scene, 0x5CE4E002
    iv("host_cur").value, iv("host_mode").value, iv("host_pending").value = rig - 1, mode, 0
    iv("host_knobs").value, iv("host_cursor").value, iv("host_view").value = knobs, 0, 0
    (ctypes.c_uint * 36).in_dll(lib, "host_cursor_slot")[0] = slot
    live[4] = 7 if unsaved else 0
    lib.scnx_draw(0)
    return lambda x, y: fb[(y >> 3) * 128 + x] >> (y & 7) & 1, bytes(fb)


def test_cover_becomes_the_rig_screen(lib):
    px, _ = draw(lib, scene=1)
    assert px(2, 2) and px(125, 61) and not px(3, 3)             # frame
    assert px(71, 20) and px(120, 46)                            # inverted scene box
    holes = sum(1 for x in range(88, 103) for y in range(20, 47) if not px(x, y))
    assert 100 < holes < 300                                     # a letter cut out of the box
    assert px(30, 50) and px(102, 50)                            # chain boxes


def test_chain_on_filled_off_outlined_and_cursor_bar(lib):
    px, _ = draw(lib)
    assert px(5 + 24 * 1 + 2, 50)                                 # AMP on: solid inside the box's border row
    assert px(5 + 24 * 2 + 9, 49) and not px(5 + 24 * 2 + 9, 50)  # FLT off: outline only
    assert px(5 + 24 * 2 + 10, 60)                                # cursor slot 3 = the FLT box: bar under it
    assert not px(5 + 24 * 0 + 10, 60)                            # no bar under the first box


def test_unsaved_marker(lib):
    clean, _ = draw(lib, unsaved=False)
    dirty, _ = draw(lib, unsaved=True)
    assert not clean(8, 7) and dirty(4, 3)


def test_knob_pages_and_plain_patches_are_not_replaced(lib):
    _, before = draw(lib, knobs=1, fill=0xA5)
    assert before.count(0xA5) > 1000                              # the stock screen kept (badge/star touch a few bytes)
    _, plain = draw(lib, scene_slot0=False, fill=0xA5)
    assert plain.count(0xA5) > 1000


def test_names_scale_by_length(lib):
    _, short = draw(lib, name="Clean")
    _, long_ = draw(lib, name="DELAY LEAD")
    short_h = {y for y in range(3, 19) for x in range(10, 118) if short[(y >> 3) * 128 + x] >> (y & 7) & 1}
    long_h = {y for y in range(3, 19) for x in range(20, 108) if long_[(y >> 3) * 128 + x] >> (y & 7) & 1}
    assert max(short_h) - min(short_h) >= 12 and max(long_h) - min(long_h) <= 8


def shown(px):
    return bool(px(2, 2) and px(125, 61) and not px(3, 3))


def test_rig_screen_follows_the_buttons(lib):
    px, _ = draw(lib, rig=5, knobs=0)                            # boot / new patch: the rig screen
    assert shown(px)
    px, _ = draw(lib, rig=5, knobs=1, keep=True)                 # a knob page: stock
    assert not shown(px)
    px, _ = draw(lib, rig=5, knobs=0, keep=True)                 # EXIT from the knob page on the same slot: the rig screen
    assert shown(px)
    px, _ = draw(lib, rig=5, knobs=1, keep=True)
    px, _ = draw(lib, rig=5, knobs=0, keep=True, slot=4)         # moved to an empty slot: the stock cover
    assert not shown(px)


def test_replacing_an_effect_keeps_the_stock_screens(lib):
    draw(lib, rig=7, knobs=0)                                    # rig screen up
    draw(lib, rig=7, knobs=0, keep=True, mode=11)                # effect select open
    px, _ = draw(lib, rig=7, knobs=0, keep=True)                 # back after replacing: not the rig screen
    assert not shown(px)


def test_a_new_patch_or_scene_brings_it_back(lib):
    draw(lib, rig=7, knobs=1)
    px, _ = draw(lib, rig=8, knobs=0, keep=True)                 # patch change
    assert shown(px)
    draw(lib, rig=8, knobs=0, keep=True, mode=11)
    draw(lib, rig=8, knobs=0, keep=True)
    px, _ = draw(lib, rig=8, knobs=0, keep=True, scene=2)        # scene flipped while the cover is up
    assert shown(px)


def test_replacing_the_effect_hides_it_even_without_a_mode_change(lib):
    draw(lib, rig=9, knobs=0)
    px, _ = draw(lib, rig=9, knobs=0, keep=True, chain=((DRV, 1), (DLY, 1), (FLT, 0), (DLY, 1), (RVB, 1)))   # slot 2 AMP -> DLY
    assert not shown(px)


def pc(lib, pc_num, cur=4, slot0_scene=True, flags=16, typ=1):
    arr = lambda n, t, c: (t * c).in_dll(lib, n)
    live = arr("host_live", ctypes.c_uint, 66)
    iv = lambda n: ctypes.c_int.in_dll(lib, n)
    live[1] = 0x02000195 if slot0_scene else DRV
    iv("host_cur").value = cur
    iv("host_midi_flags").value = flags
    iv("host_gate_calls").value = 0
    lib.scnx_pc.restype = ctypes.c_int
    r = lib.scnx_pc(typ, 0, pc_num, 0)
    return r, iv("host_gate_calls").value


def test_pc_to_the_loaded_patch_on_a_scene_rig_is_dropped(lib):
    assert pc(lib, 4, cur=4, flags=16) == (0, 0)                 # START 0: PC 4 = patch index 4, already loaded
    assert pc(lib, 5, cur=4, flags=0) == (0, 0)                  # START 1: PC 5 = patch index 4


def test_other_pcs_reach_the_gate_unchanged(lib):
    assert pc(lib, 6, cur=4, flags=16) == (7, 1)                 # another patch
    assert pc(lib, 4, cur=4, slot0_scene=False) == (7, 1)        # not a scene rig: stock reload
    assert pc(lib, 4, cur=4, typ=0) == (7, 1)                    # not a PC
    a = ctypes.c_int.in_dll(lib, "host_gate_args")
    assert pc(lib, 9, cur=4, flags=0) == (7, 1)
