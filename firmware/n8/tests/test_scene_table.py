"""asm/scene/scn.c on the host: the scene table, its SysEx and the record images scn_load hands the scene engine."""
from __future__ import annotations

import ctypes
import random
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
WID = [13, 13, 13, 8, 8, 8, 8, 9, 8]
BIT = [29, 42, 55, 68, 76, 84, 92, 100, 128]     # in the 18-byte slot of a patch record (zoomProtocol.ts)
T_VALID, T_META, T_SCENES, T_SIZE = 8, 64, 464, 464 + 50 * 3 * 64


@pytest.fixture(scope="module")
def lib(tmp_path_factory):
    d = tmp_path_factory.mktemp("scn")
    so = d / "scn.so"
    subprocess.run(["gcc", "-shared", "-fPIC", "-O1", "-DSCN_HOST", "-o", str(so), str(ROOT / "asm/scene/scn.c"),
                    str(ROOT / "tests/scn_host_stubs.c")], check=True)
    return ctypes.CDLL(str(so))


class Host:
    def __init__(self, lib):
        self.l = lib
        self.tab = (ctypes.c_ubyte * 10064).in_dll(lib, "host_tab")
        self.out = (ctypes.c_ubyte * 4096).in_dll(lib, "host_out")
        self.state = (ctypes.c_uint * 8).in_dll(lib, "host_state")
        self.cur = ctypes.c_int.in_dll(lib, "host_cur")
        self.n = ctypes.c_int.in_dll(lib, "host_out_n")
        self.saves = ctypes.c_int.in_dll(lib, "host_saves")
        self.byte = ctypes.c_ubyte.in_dll(lib, "host_byte")
        for i in range(10064):
            self.tab[i] = random.Random(5).randrange(256) if False else 0xA5      # garbage: no magic
        self.n.value = 0
        self.saves.value = 0
        self.cur.value = 0
        self.l.scn_load.argtypes = [ctypes.c_int, ctypes.c_void_p]
        self.l.scn_load.restype = ctypes.c_int

    def send(self, cmd, nonce, args):
        self.n.value = 0
        for b in [0xF0, 0x7D, ord("S"), ord("C"), ord("N"), cmd, nonce, *args, 0xF7]:
            self.byte.value = b
            self.l.scn_mend()
        return self.reply()

    def reply(self):
        out = bytes(self.out[: self.n.value])
        self.n.value = 0
        return out

    def load(self, rig):
        buf = (ctypes.c_ubyte * 1024)(*([0xEE] * 1024))
        r = self.l.scn_load(rig, ctypes.addressof(buf))
        return r, bytes(buf)


def pack(raw):
    out, j, h, k = bytearray(), 0, 0, 7
    for i, v in enumerate(raw):
        if k == 7:
            k = 0
            h = len(out)
            out.append(0)
        if v & 0x80:
            out[h] |= 0x40 >> k
        out.append(v & 0x7F)
        k += 1
    return list(out)


def unpack(p, n):
    out, j, h, k = [], 0, 0, 7
    for i in range(n):
        if k == 7:
            k = 0
            h = j
            j += 1
        out.append(p[j] | ((p[h] << (k + 1)) & 0x80))
        j += 1
        k += 1
    return out


def blob(trim, slots):
    """slots: five (on, [nine knob values])."""
    b = [trim, 0, 0, 0]
    for on, kn in slots:
        bits = 0
        pos = 0
        for v, w in zip(kn, WID):
            bits |= (v & ((1 << w) - 1)) << pos
            pos += w
        b += list(bits.to_bytes(11, "little")) + [1 if on else 0]
    assert len(b) == 64
    return b


def field(img, base, bit, w):
    return sum(((img[base + ((bit + i) >> 3)] >> ((bit + i) & 7)) & 1) << i for i in range(w))


def rand_slots(rng):
    return [(rng.random() < 0.5, [rng.randrange(1 << w) for w in WID]) for _ in range(5)]


def test_pack_unpack_roundtrip():
    rng = random.Random(1)
    raw = [rng.randrange(256) for _ in range(64)]
    assert len(pack(raw)) == 74 and unpack(pack(raw), 64) == raw


def test_no_table_means_shadow_patches(lib):
    h = Host(lib)
    assert h.load(3)[0] == 0
    h.tab[0:4] = (ctypes.c_ubyte * 4)(0x53, 0x43, 0x4E, 0x31)       # magic, but patch 3 not valid
    assert h.load(3)[0] == 0 and h.load(99)[0] == 0 and h.load(-1)[0] == 0


def test_rig_without_scenes_beyond_12_copies_scene_a(lib):
    h = Host(lib)
    for tabled in (False, True):
        if tabled:
            h.tab[0:4] = (ctypes.c_ubyte * 4)(0x53, 0x43, 0x4E, 0x31)
        buf = (ctypes.c_ubyte * 1024)(*range(256), *([0] * 768))
        assert lib.scn_load(20, ctypes.addressof(buf)) == 1
        b = bytes(buf)
        assert b[256:512] == b[:256] == b[512:768] == b[768:]


def test_sysex_round_trip_and_load(lib):
    h = Host(lib)
    rng = random.Random(7)
    # a table has to exist before PUT
    r = h.send(2, 1, [3, 0] + pack(blob(5, rand_slots(rng))))
    assert r[:2] == bytes([0xF0, 0x7D]) and r[5] == 0x62 and r[6] == 1 and r[9] == 2 and r[-1] == 0xF7   # status 2: no table
    r = h.send(4, 2, [0, 2])                                              # CLEAR: creates the table, saves
    assert r[5] == 0x64 and r[-2] == 0 and h.saves.value == 1
    truth = {}
    for p in (3, 11, 49):
        for s in range(3):
            truth[(p, s)] = (rng.randrange(25), rand_slots(rng))
            r = h.send(2, 9, [p, s] + pack(blob(*truth[(p, s)])))
            assert r[5] == 0x62 and r[-2] == 0, (p, s, r)
        meta = [ord("E")] + [0x30 + rng.randrange(16) for _ in range(7)]
        assert h.send(3, 4, [p] + meta)[-2] == 0
        assert h.send(4, 5, [p, 1])[-2] == 0
        h.send  # keep flake8 quiet
        # read back
        for s in range(3):
            r = h.send(5, 6, [p, s])
            assert r[5] == 0x65 and unpack(list(r[9:-1]), 64) == blob(*truth[(p, s)])
        assert list(h.send(6, 7, [p])[8:-1]) == meta
        # what the engine gets
        ok, img = h.load(p)
        assert ok == 1
        assert img[256 + 111: 256 + 119] == bytes(meta)
        for s in range(3):
            base = 256 * (s + 1)
            trim, slots = truth[(p, s)]
            assert field(img, base, BIT[2], 13) == trim
            for k, (on, kn) in enumerate(slots):
                sb = base + 18 * (k + 1)
                assert img[sb] & 1 == int(on)
                assert [field(img, sb, BIT[i], WID[i]) for i in range(9)] == kn, (p, s, k)
    assert h.saves.value == 1 + 3
    assert h.load(4)[0] == 0                                              # never written
    hello = h.send(1, 3, [])
    assert hello[5] == 0x61 and hello[7] == 1 and hello[8] == 50 and hello[9] == 1
    flags = list(hello[10:-1])
    assert len(flags) == 50 and [i for i, f in enumerate(flags) if f] == [3, 11, 49]


def test_finish_on_the_patch_played_restarts_the_engine(lib):
    h = Host(lib)
    h.send(4, 1, [0, 2])
    h.state[3] = 0x5CE4E002
    h.cur.value = 5
    h.send(4, 2, [4, 1])
    assert h.state[3] == 0x5CE4E002          # another patch: the engine keeps its cache
    h.send(4, 3, [5, 1])
    assert h.state[3] == 0                   # the engine reloads on its next round


def test_bad_arguments_and_framing(lib):
    h = Host(lib)
    h.send(4, 1, [0, 2])
    assert h.send(2, 1, [50, 0] + pack([0] * 64))[-2] == 1
    assert h.send(2, 1, [1, 3] + pack([0] * 64))[-2] == 1
    assert h.send(4, 1, [50, 1])[-2] == 1
    assert h.send(2, 1, [1, 0] + pack([0] * 64)[:-1]) == b""            # short: ignored
    # a stock Zoom SysEx and a realtime byte inside a message do not disturb it
    for b in (0xF0, 0x52, 0x00, 0x58, 0x28, 0xF7):
        h.byte.value = b
        lib.scn_mend()
    assert h.n.value == 0
    msg = [0xF0, 0x7D, ord("S"), 0xF8, ord("C"), ord("N"), 1, 9, 0xF7]
    for b in msg:
        h.byte.value = b
        lib.scn_mend()
    assert h.reply()[5] == 0x61


def test_migrate_from_shadow_patches(lib):
    """cmd 07 turns a rig's shadow patches (stock record layout) into table scenes the engine gets back unchanged."""
    h = Host(lib)
    flash = (ctypes.c_ubyte * (64 * 128)).in_dll(lib, "host_flash")
    has = (ctypes.c_int * 64).in_dll(lib, "host_flash_has")
    rng = random.Random(3)
    truth = {}
    for p in (0, 5, 11):
        for s in range(3):
            slots = rand_slots(rng)
            trim = rng.randrange(25)
            rec = bytearray(122)
            put_bits = lambda base, bit, w, v: [rec.__setitem__(base + ((bit + i) >> 3), (rec[base + ((bit + i) >> 3)] & ~(1 << ((bit + i) & 7)) & 255) | (((v >> i) & 1) << ((bit + i) & 7))) for i in range(w)]
            put_bits(0, BIT[2], 13, trim)
            for k, (on, kn) in enumerate(slots):
                rec[18 * (k + 1)] |= int(on) | 0xE0                       # other bits of byte 0 (the effect id) must not matter
                for v, bit, w in zip(kn, BIT, WID):
                    put_bits(18 * (k + 1), bit, w, v)
            if s == 0:
                rec[111:119] = bytes([ord("E")] + [0x30 + x for x in (2, 3, 1, 0, 5, 6, 4)])
            idx = 12 + 3 * p + s
            for i in range(122):
                flash[idx * 128 + i] = rec[i]
            has[idx] = 1
            truth[(p, s)] = (trim, slots)
        r = h.send(7, 1, [p])
        assert r[5] == 0x67 and r[-2] == 0, r
    assert h.send(7, 2, [12])[-2] == 1          # only patches 0-11 have shadow patches
    assert h.send(7, 2, [1])[-2] == 1           # its records are not in flash
    for p in (0, 5, 11):
        ok, img = h.load(p)
        assert ok == 1
        assert img[256 + 111: 256 + 119] == bytes([ord("E")] + [0x30 + x for x in (2, 3, 1, 0, 5, 6, 4)])
        for s in range(3):
            trim, slots = truth[(p, s)]
            assert field(img, 256 * (s + 1), BIT[2], 13) == trim
            for k, (on, kn) in enumerate(slots):
                sb = 256 * (s + 1) + 18 * (k + 1)
                assert img[sb] & 1 == int(on) and [field(img, sb, BIT[i], WID[i]) for i in range(9)] == kn


def test_save_only_command(lib):
    h = Host(lib)
    assert h.send(4, 1, [127, 0])[-2] == 2 and h.saves.value == 0       # no table: nothing to save
    h.send(4, 1, [0, 2])
    s0 = h.saves.value
    assert h.send(4, 1, [127, 0])[-2] == 0 and h.saves.value == s0 + 1


def test_no_save_flag(lib):
    h = Host(lib)
    h.send(4, 1, [0, 2 | 0x10])
    assert h.saves.value == 0
    assert h.send(4, 2, [3, 1 | 0x10])[-3:-1] == bytes([1, 0])           # v echoed without the flag, status 0
    assert h.saves.value == 0 and h.tab[8 + 3] == 1
    assert h.send(4, 3, [127, 0])[-2] == 0 and h.saves.value == 1
