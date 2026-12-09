# Scene Studio firmware, build N8

Source for the on-pedal part of Scene Studio: scenes A-D per rig, SAVE SCENE, the rig cover screen,
the "SCENE STUDIO v0.9" boot screen and the program-change handling.

It is a set of patches on top of the MIDISTOMP firmware tooling by Luca
(<https://github.com/matujuice/zoom-ms-modding>, MIT licence), checked out at the commit in `UPSTREAM_COMMIT.txt`.
No Zoom firmware or updater is stored here; you need your own stock **ZOOM MS-70CDR v2.10 Updater.exe**.

## What is here

| Folder / file | Contents |
| --- | --- |
| `asm/scene/` | C and assembly for the scene engine, badge, SAVE SCENE and rig screen (`scnsave.c` is the newest) |
| `patches/` | The patch files the build applies (`scene-*.yaml`, `nsa-h1.yaml`, `scene-engine.yaml`, boot logo, version and label) |
| `scripts/` | Generators for those patch files (`build_scene_save.py` writes `scene-save.yaml`) |
| `tests/` | Host tests for the rig screen, SAVE SCENE and scene table |
| `upstream-looper-changes.patch` | Three small changes to upstream files (`asm/looper/block.S`, `patches/looper.yaml`, `tests/test_looper_patch.py`) |

## Quick build (Windows)

Put Zoom's `ZOOM MS-70CDR v2.10 Updater.exe` in the project's main folder and double-click **`Build-N8.bat`**.
It needs Git and Python 3.10+, downloads the tooling at the right commit, adds these files, builds, and writes
`dist\MIDISTOMP-N8.exe`. The TI C compiler is **not** needed for this; it is only needed to change the C code.
(The built updater contains Zoom's firmware, so it is ignored by git and must not be shared.)

## Build by hand

1. Clone the tooling and go to the commit in `UPSTREAM_COMMIT.txt`:
   `git clone https://github.com/matujuice/zoom-ms-modding` then `git checkout <commit>`.
2. Copy the folders `asm`, `patches`, `scripts` and `tests` from here over the clone, then run
   `git apply path/to/upstream-looper-changes.patch` inside the clone.
3. Install the tooling (`pip install -e .`). The TI C6000 compiler (cgt 8.5.0, `cl6x`) is only needed if you change the C code.
4. Regenerate the scene patch if you changed the C code: `python scripts/build_scene_save.py --write`.
5. Build (replace the updater path with your own):

```
zoomms build "ZOOM MS-70CDR v2.10 Updater.exe" --build-id ms70cdr-2.10 --out MIDISTOMP-N8.exe ^
  --stamp version=V0.9 --stamp label=SCENE-N8 ^
  --patch patches/version-0.9.yaml --patch patches/boot-logo-scene.yaml --patch patches/midi-cc.yaml ^
  --patch patches/midi-clock.yaml --patch patches/midi-settings.yaml --patch patches/tempo-hold.yaml ^
  --patch patches/scroll.yaml --patch patches/looper.yaml --patch patches/mixer-m2.yaml ^
  --patch patches/diag.yaml --patch patches/fx-category.yaml --patch patches/pc-force-reload.yaml ^
  --patch patches/sysex-fx-slots.yaml --patch patches/identity-tag.yaml --patch patches/scene-store.yaml ^
  --patch patches/nsa-h1.yaml --patch patches/scene-engine.yaml --patch patches/scene-badge.yaml ^
  --patch patches/scene-sysex.yaml --patch patches/scene-save.yaml --patch patches/studio-label.yaml
```

6. Run the updater it produces with the pedal in update mode. Set PC START NO. to 0 on the pedal so the
   program-change numbers match what Scene Studio sends.

Run the host tests with `python -m pytest tests/test_rig_screen.py tests/test_scene_save.py tests/test_scene_table.py`.
(`tests/test_looper_patch.py` and `tests/test_diag_patch.py` in upstream already fail on some toolchains; that is not caused by these patches.)
