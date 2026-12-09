"""Build patches/scene-sysex.yaml: the native scene storage C (asm/scene/scn_vec.asm + scn.c, linked at 0xC011DC00, in the
memory lent from the looper's region 1) and the retarget of Task_MIDI's byte-loop callp 0xC00AEEE0 (diag_me -> scn_me, which calls diag_me).

    python scripts/build_scene_sysex.py [--write]
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_looper_ui import build  # noqa: E402
from build_mixer_ui import _hex_lines  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
YAML = ROOT / "patches/scene-sysex.yaml"
ADDR, END = 0xC011DC00, 0xC011EC00
HOOK = 0xC00AEEE0
DIAG_ME_CALLP = "12578810"                       # diag.yaml's callp at HOOK (diag vector +152)


def callp_word(target: int, at: int) -> int:     # CALLP .S2, p-bit clear
    disp = (target - (at & ~31)) >> 2
    return 0x10000012 | ((disp & 0x1FFFFF) << 7)


def code() -> bytes:
    return build((ROOT / "asm/scene/scn_vec.asm", ROOT / "asm/scene/scn.c"), ADDR, END, "scn_me", ("-ms0", "--disable_push_pop"))


def text(img: bytes) -> str:
    return f"""# Native scene storage, N2: the SysEx receiver (F0 7D 'S' 'C' 'N' ...) and scn_load for the scene engine. Code in the
# 0xC011DC00-0xC011EBFF lent from the looper's region 1. Built by scripts/build_scene_sysex.py from asm/scene/scn.c.
# Apply after diag.yaml (it retargets that callp) and scene-store.yaml.
name: scene-sysex
description: Scene table SysEx (write, read back, save) and the loader the scene engine calls
builds: [ms70cdr-2.10]
write:
  - model: ms70cdr-2.10
    addr: 0x{HOOK:08X}
    expect: "{DIAG_ME_CALLP}"
    data: "{struct.pack('<I', callp_word(ADDR, HOOK)).hex()}"
section:
  - model: ms70cdr-2.10
    addr: 0x{ADDR:08X}
    source: asm/scene/scn.c
    data: >-
{_hex_lines(img)}"""


if __name__ == "__main__":
    assert struct.pack("<I", callp_word(0xC00F3198, HOOK)).hex() == DIAG_ME_CALLP
    img = code()
    print(f"scene sysex: {len(img)} bytes at 0x{ADDR:08X}")
    if "--write" in sys.argv:
        YAML.write_text(text(img))
        print("written")
