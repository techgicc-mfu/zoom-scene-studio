"""Build patches/scene-badge.yaml: the scene badge C (asm/scene/sbadge_vec.asm + sbadge.c, linked at 0xC011BC00 in
the 8 KB lent from the looper's region 1) and the retarget of the draw callp 0xC00BB0EC.

    python scripts/build_scene_badge.py [--write]
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_looper_ui import build  # noqa: E402
from build_mixer_ui import _hex_lines  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
YAML = ROOT / "patches/scene-badge.yaml"
ADDR, END = 0xC011BC00, 0xC011BEC0
HOOK = 0xC00BB0EC


def callp_word(target: int, at: int) -> int:           # CALLP .S2, p-bit set (parallel with the ldw, as stock)
    disp = (target - (at & ~31)) >> 2
    return 0x10000013 | ((disp & 0x1FFFFF) << 7)


def code() -> bytes:
    return build((ROOT / "asm/scene/sbadge_vec.asm", ROOT / "asm/scene/sbadge.c"), ADDR, END, "sbadge_draw")


def text(img: bytes) -> str:
    return f"""# Scene badge: the current scene A-D on the pedal's screen (cover: A B C D bar, knob page: letter in the
# soft-key bar). Code in the 0xC011BC00-0xC011BEBF lent from the looper's region 1 (state at 0xC011BEC0).
# Built by scripts/build_scene_badge.py from asm/scene/sbadge.c. Apply after looper.yaml (it retargets that hook).
name: scene-badge
description: Current scene A-D on the pedal screen (cover bar, knob-page soft-key cell)
builds: [ms70cdr-2.10]
write:
  - model: ms70cdr-2.10
    addr: 0x{HOOK:08X}
    expect: "13647410"
    data: "{struct.pack('<I', callp_word(ADDR, HOOK)).hex()}"
section:
  - model: ms70cdr-2.10
    addr: 0x{ADDR:08X}
    source: asm/scene/sbadge.c
    data: >-
{_hex_lines(img)}"""


if __name__ == "__main__":
    img = code()
    print(f"badge: {len(img)} bytes at 0x{ADDR:08X}")
    if "--write" in sys.argv:
        YAML.write_text(text(img))
        print("written")
