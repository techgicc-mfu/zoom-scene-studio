# 🎸 Zoom MS-50G Scene Studio

Switch between **4 sounds (Scenes A, B, C, D)** on your Zoom MS-50G with one footswitch tap, **with no gap in the audio**. Edit **50 rigs** on your computer, **hear them on the pedal before you save**, then send only what changed to your pedals in one click. The pedal shows the rig and scene on its own screen and can save a scene right on the pedal.

> [!CAUTION]
> **Use at your own risk.** This project installs **unofficial, modified firmware** on your Zoom MS-50G. A power cut or loose cable during the install can **brick the pedal** (stop it working for good). Clicking **SYNC ALL TO PEDALS** also **overwrites the patches** on the pedal and the settings in your Chocolate Plus. **Back up your patches first.**

---

## What you need

* **Zoom MS-50G** (the original one)
* **M-Vave Chocolate Plus** 4-button foot controller
* *Optional:* **M-Vave Wireless MIDI-B** (cable-free stage setup)
* *Optional:* **Salfini VP-1** expression pedal and a **stereo TRS** cable (two black rings on the plug)
* A Windows PC with **Chrome or Edge**, Python 3.10+, and Node.js 18+
* Zoom's own **MS-70CDR v2.10 Updater.exe** (not included; download it from Zoom)

---

## What you get

**On the footswitch**

| You do this | This happens |
|---|---|
| Tap **A / B / C / D** | Instantly switches to Scene A / B / C / D |
| Hold **A** / **B** | Previous / next rig |
| Hold **C** | Tuner on/off |
| Hold **D** | Tap tempo |
| Move the **expression pedal** | Controls one knob you choose per rig (wah, reverb mix, etc.) |

**On the pedal (scene firmware, shown as `SCENE STUDIO v0.9` at power-on)**

<p align="center"><img src="docs/images/boot-logo-preview.png" alt="Boot screen preview" width="320"></p>
<p align="center"><img src="docs/images/rig-screen-n8-render.png" alt="Rig screen: rig name, rig number, scene letter and five effect boxes" width="900"></p>

* **Rig screen.** Shows the rig name, the rig number (01–50), the scene letter (A–D) and the five effects as boxes (filled = on, outline = off). It appears after you change rig or scene and gives way to the normal screens as soon as you start editing an effect.
* **`*` marker.** A star next to the scene letter means the sound on the pedal is different from the saved scene.
* **SAVE SCENE.** A menu entry that stores the current sound as the active scene (A, B, C or D) without the computer.

**In the app (the editor)**

* **50 rigs × 4 scenes.** Each scene remembers which pedals are on and where every knob is. The rig list is on the left, the scenes along the top.
* **Icon signal chain.** The five effects are icon tiles from In to Out. Click a tile to edit it. **Drag a tile** (or press **Alt + ← / →**) to change the order. Scenes keep each effect's on/off state and knobs when you move it.
* **Effect panel.** The model drop-down, ON/OFF, and every real parameter of the effect (for amps that includes Tube, the CAB choice and OUT).
* **🔊 Audition (not saved).** Hear what you are editing on the real pedal without saving.
* **DSP meter.** Shows roughly how full the pedal is (about 100 = full).
* **Faster sync.** **SYNC ALL TO PEDALS** sends only the rigs that changed since the last sync, then reads them back to check them. **Full sync** resends all 50.
* **Read from MS-50G.** Brings all 50 rigs, with scenes B–D, from the pedal into the app.
* **Genre templates, your own effects, Footswitch Test, Device Library, Auto-backup, Save/Load Rig File.**

---

## How the memory is used (the trade-off)

| | Normal MS-50G | With Scene Studio |
|---|---|---|
| Patches you can play | 50 | **50 rigs**, 4 scenes each |
| Effects per patch | 6 | **5** (slot 1 is a small helper effect called SCENE) |
| Scene A | The patch | The patch (as usual) |
| Scenes B, C, D | n/a | Stored in the pedal's own **scene table** (not in patches) |
| Editing | On the pedal | In the app (and SAVE SCENE on the pedal) |

A rig's four scenes share the same 5 effects. A scene changes **on/off, knobs, and volume trim**, not which effects are loaded.

---

## Quick start (everyday use, after setup)

1. Double-click **`Start-Scene-Studio.bat`**.
2. Plug in the MS-50G and the Chocolate Plus (**side switch on U**). Click **Scan USB**. Both badges turn green.
3. Pick a rig. Edit scenes A–D. Click **🔊 Audition** to hear your changes.
4. Click **SYNC ALL TO PEDALS** and wait for it to finish. The button shows how many rigs changed.
5. Click **Footswitch Test** to check the switches and the expression pedal.
6. Unplug from the computer and play.

## First time here?

📖 Follow the **[Step-by-Step Guide (`docs/TUTORIAL.md`)](docs/TUTORIAL.md)**. It covers backing up, installing the firmware, connecting everything, and has a **Troubleshooting** section in plain English. You can also click **⚡ Wireless & Setup Guide** inside the app.

> **One pedal setting matters:** set **PC START NO. = 0** in the pedal's MIDI settings. The app sends program changes starting at 0; with the wrong value every rig reads back one patch off.

---

## Stage wiring (no long cable to your feet)

1. **At the amp/board:** powered USB OTG Y-cable → 5V charger + MIDI-B (in **Host Mode**) + Mini-USB into the MS-50G.
2. **At your feet:** the VP-1 **OUTPUT** goes by **stereo TRS cable** into the Chocolate Plus **PEDAL** jack. Leave the VP-1 **INPUT** empty. Turn the Chocolate Plus on in wireless mode.

---

## Quick troubleshooting

| Problem | Try this |
|---|---|
| Pedal not found | Use Chrome/Edge, close other MIDI programs, use a **data** USB cable, click **Scan USB** |
| "does not answer the scene-table commands" | The scene firmware is not installed (or the pedal needs a power cycle). Install build N3 or newer (N8 is current) |
| Rigs read back one patch off, or every rig is the same | Set **PC START NO. = 0** on the pedal, power-cycle it, read again |
| "Chocolate Plus did not confirm…" | Unplug its USB, side switch on **U**, replug, **Scan USB**, then **Program Chocolate Plus** |
| Expression pedal does nothing | Use a **stereo TRS** cable, VP-1 OUTPUT → PEDAL jack, flip the VP-1's own switch, **Program Chocolate Plus**, retest |
| Sound crackles / "DSP FULL" | Check the DSP meter; swap the heaviest effect (big reverbs and amps) for a lighter one |

More fixes are in the [tutorial](docs/TUTORIAL.md#troubleshooting-find-your-problem-below).

**Known issue:** the `*` marker can come back while you cycle through scenes without editing, because a knob that does not store back exactly is counted as a change. It does not affect the sound.

---

## Project layout

| Folder | What is in it |
|---|---|
| `app/` | The editor (React + TypeScript). `npm run dev` / `npm test` |
| `firmware/n8/` | **Current scene firmware (N8)**: C and assembly, patch files, generators and tests. Build steps in [`firmware/n8/README-N8.md`](firmware/n8/README-N8.md) |
| `firmware/midistomp_patch`, `firmware/scene_zdl` | `SCENE.ZDL` (the helper effect) and the older scene-engine generator |
| `docs/` | Tutorial and design notes |
| `scripts/` | Windows helper scripts |

---

<details>
<summary><b>🧠 How it works (technical, optional)</b></summary>

* **`SCENE.ZDL` in slot 1** is the anchor. The Chocolate Plus sends `CC 15` (scene 0–3), `CC 16` (expression) and `CC 17` (trim) to it. Because that is only a parameter change, the pedal never reloads the patch, so there is no audio gap.
* **Rigs and scenes:** patches `01–50` hold Scene A of each rig. Scenes B, C, D (and the expression routing) live in a table in the pedal's flash, written over SysEx and saved with one flash write. The engine caches the four scenes of the current rig in RAM when a rig loads; a scene change reads from RAM and updates knobs first, then on/off bits.
* **Firmware extras (N8):** the rig screen, the `*` unsaved marker, the **SAVE SCENE** menu entry, the boot screen, and a program-change hook that drops a redundant reload of the patch already playing.
* **Sync:** the app compares each rig with what it last put on (or read from) the pedal and writes only the differences, waiting for the pedal's confirmation after each patch, then reads the written rigs back and compares them.
* **Audition** writes a temporary patch to the pedal's edit buffer (never stores it). The DSP meter uses Zoom's published effect power chart, so it is an estimate.
* **Legacy:** `docs/scene-engine-v2.md` describes the first engine that kept scenes B–D in patches 13–48. The app no longer uses it.

</details>

---

## 🙏 Credits

Scene Studio (the editor, the scene firmware source and these docs): **techgicc-mfu**.

Built on **[matujuice / zoom-ms-modding](https://github.com/matujuice/zoom-ms-modding)** (MIDISTOMP firmware, the `zoomms` patcher, and the reverse-engineered Zoom OS internals, MIT licence). All core MIDISTOMP work belongs to **matujuice**.
