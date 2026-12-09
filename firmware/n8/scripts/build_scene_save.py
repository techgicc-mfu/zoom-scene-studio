"""Build patches/scene-save.yaml: SAVE SCENE and the unsaved marker (N4B). The C (asm/scene/scnx_vec.asm + scnsave.c) is linked at 0xC0124200
(0x1000 lent from the looper's region 1), the draw callp 0xC00BB0EC goes to it (it calls the scene badge on) and the mixer's menu ENTER window
(0x1181F0F0) jumps into it for the last menu entry, which becomes SAVE SCENE (it was KALEIDO).

    python scripts/build_scene_save.py [--write]
"""
from __future__ import annotations

import struct
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_looper_ui import build  # noqa: E402
from build_mixer_ui import _hex_lines  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
YAML = ROOT / "patches/scene-save.yaml"
ADDR, END = 0xC0124200, 0xC0126200
HOOK = 0xC00BB0EC
BADGE = 0xC011BC00
PC_HOOK = 0xC00AEE90                                   # the call into midi_gate (midi-settings' gate_trampoline 0xC00B2D0C)
WINDOW = 0x1181F0F0
MIXER_WINDOW = "285cb002e807e002d82a8c00146a14025aa30002006000000000000034e29401"   # mixer-m2.yaml's menu_enter.S


def callp_word(target: int, at: int) -> int:           # CALLP .S2, p-bit set (parallel with the ldw, as stock)
    disp = (target - (at & ~31)) >> 2
    return 0x10000013 | ((disp & 0x1FFFFF) << 7)


def code() -> bytes:
    return build((ROOT / "asm/scene/scnx_vec.asm", ROOT / "asm/scene/scnsave.c"), ADDR, END, "scnx_draw", ("-ms0", "--disable_push_pop"))


def window() -> str:
    out = subprocess.run(["zoomms", "asm", str(ROOT / "asm/scene/menu_window.S"), "--addr", f"0x{WINDOW:08X}"],
                         check=True, capture_output=True, text=True).stdout.split()
    return out[-1]


def text(img: bytes) -> str:
    return f"""# SAVE SCENE and the unsaved marker (N4B). Code in the 0xC0124200-0xC01261FF lent from the looper's region 1.
# Built by scripts/build_scene_save.py from asm/scene/scnsave.c. Apply after mixer-m2.yaml (its menu ENTER window) and scene-badge.yaml (its draw hook).
#   - the draw callp 0xC00BB0EC goes to scnx_draw: a `*` left of the scene badge while the live sound differs from the stored scene
#   - the menu's last entry (KALEIDO) reads SAVE SCENE; ENTER on it saves the live sound into the active scene A-D
name: scene-save
description: SAVE SCENE menu entry (replaces KALEIDO) and the unsaved marker on the scene badge
builds: [ms70cdr-2.10]
write:
  - model: ms70cdr-2.10
    addr: 0x{HOOK:08X}
    expect: "{struct.pack('<I', callp_word(BADGE, HOOK)).hex()}"
    data: "{struct.pack('<I', callp_word(ADDR, HOOK)).hex()}"
  # Program Change: the call into the MIDI gate goes to scnx_pc (+48), which drops a PC to the patch that is already loaded on a scene rig
  - model: ms70cdr-2.10
    addr: 0x{PC_HOOK:08X}
    expect: "{struct.pack('<I', callp_word(0xC00B2D0C, PC_HOOK)).hex()}"
    data: "{struct.pack('<I', callp_word(ADDR + 48, PC_HOOK)).hex()}"
  # mixer-m2's mk_enter window: its first 16 bytes become a jump to menu_asm (+8); the rest is dead code
  - model: ms70cdr-2.10
    addr: 0x{WINDOW:08X}
    expect: "{MIXER_WINDOW[:32]}"
    data: "{window()}"
section:
  - model: ms70cdr-2.10
    addr: 0x{ADDR:08X}
    source: asm/scene/scnsave.c
    data: >-
{_hex_lines(img)}"""


if __name__ == "__main__":
    img = code()
    print(f"scene save: {len(img)} bytes at 0x{ADDR:08X}")
    if "--write" in sys.argv:
        YAML.write_text(text(img))
        print("written")
