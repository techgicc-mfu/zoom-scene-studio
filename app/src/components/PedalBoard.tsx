import React, { useState } from 'react';
import { Box, CircleHelp, Fan, Gauge, Repeat, Speaker, Waves, Zap, type LucideIcon } from 'lucide-react';
import {
  CATEGORY_META,
  listEffects,
  getAvailableCabs,
  getEffectDefinition,
  isGuitarAmpFxid,
  normalizeCabValue,
} from '../data/effectCatalog';
import { useRigStore } from '../store/rigStore';
import { EffectCategory } from '../types/rig';

const CATEGORY_ORDER: EffectCategory[] = [
  'comp',
  'pedal',
  'drive',
  'amp',
  'mod',
  'delay',
  'reverb',
];

const CATEGORY_ICON: Record<EffectCategory, LucideIcon> = {
  comp: Gauge,
  pedal: Fan,
  drive: Zap,
  amp: Speaker,
  mod: Waves,
  delay: Repeat,
  reverb: Box,
};

export const PedalBoard: React.FC = () => {
  const rig = useRigStore((s) => s.rigs[s.activeRigIndex]);
  const activeScene = useRigStore((s) => s.activeScene);
  const togglePedal = useRigStore((s) => s.togglePedal);
  const setPedalParam = useRigStore((s) => s.setPedalParam);
  const setPedalModel = useRigStore((s) => s.setPedalModel);
  const setPedalCab = useRigStore((s) => s.setPedalCab);
  const movePedal = useRigStore((s) => s.movePedal);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const cabs = getAvailableCabs();
  const [selected, setSelected] = useState(0);

  const currentChain = rig.scenes[activeScene];
  const baselineChainA = rig.scenes.A;
  const pedalIdx = Math.min(selected, currentChain.length - 1);
  const slot = currentChain[pedalIdx];
  const baseSlotA = baselineChainA[pedalIdx];
  const def = getEffectDefinition(slot.fxid);
  const categoryInfo = def
    ? CATEGORY_META[def.category]
    : { label: 'Custom Effect', color: '#94a3b8', badgeBg: '#334155' };
  const enabledDiffers = activeScene !== 'A' && slot.enabled !== baseSlotA.enabled;
  const rawVisibleIndices = def
    ? []
    : [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(
        (idx) => idx < 3 || (slot.params[idx] ?? 0) !== 0 || (baseSlotA.params[idx] ?? 0) !== 0
      );

  return (
    <section className="pedalboard-chain" aria-label="5-Pedal Signal Chain">
      <div className="chain-header">
        <span className="chain-title">SIGNAL CHAIN · SCENE {activeScene}</span>
        <span className="chain-hint">Click an icon to edit · drag to reorder · bright = on · dim = off</span>
      </div>
      <div className="chain-row">
        <div className="chain-end">
          <span>In</span>
          <span>1</span>
        </div>
        {currentChain.map((sl, i) => {
          const a = baselineChainA[i];
          const d = getEffectDefinition(sl.fxid);
          const info = d ? CATEGORY_META[d.category] : { color: '#94a3b8' };
          const Icon = d ? CATEGORY_ICON[d.category] : CircleHelp;
          const label = d ? d.shortName : `Custom #${sl.fxid}`;
          const differs =
            activeScene !== 'A' &&
            (sl.enabled !== a.enabled ||
              sl.fxid !== a.fxid ||
              sl.params.some((v, k) => v !== a.params[k]));
          const color = sl.enabled ? info.color : '#5b6070';
          return (
            <React.Fragment key={i}>
              <span className="chain-wire" />
              <div
                className={`chain-node ${dragOver === i && dragFrom !== null && dragFrom !== i ? 'chain-node-drop' : ''}`}
                onDragOver={(e) => {
                  if (dragFrom === null) return;
                  e.preventDefault();
                  setDragOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null && dragFrom !== i) {
                    movePedal(dragFrom, i);
                    setSelected(i);
                  }
                  setDragFrom(null);
                  setDragOver(null);
                }}
              >
                <button
                  type="button"
                  className={`chain-tile ${i === pedalIdx ? 'chain-tile-selected' : ''} ${sl.enabled ? '' : 'chain-tile-off'}`}
                  style={{ borderColor: i === pedalIdx ? '#ffffff' : sl.enabled ? info.color : '#3a4050' }}
                  aria-pressed={i === pedalIdx}
                  aria-label={`Edit Pedal ${i + 1}: ${label} (${sl.enabled ? 'on' : 'off'})`}
                  onClick={() => setSelected(i)}
                  draggable
                  title="Drag to move this effect, or press Alt + ← / →"
                  onDragStart={(e) => {
                    setDragFrom(i);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(i));
                  }}
                  onDragEnd={() => {
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  onKeyDown={(e) => {
                    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                    const to = e.key === 'ArrowLeft' ? i - 1 : i + 1;
                    if (to < 0 || to > currentChain.length - 1) return;
                    e.preventDefault();
                    movePedal(i, to);
                    setSelected(to);
                  }}
                >
                  <Icon size={36} strokeWidth={1.6} color={color} />
                  {differs && <span className="chain-diff" title="Changed from Scene A">★</span>}
                </button>
                <span className="chain-label" style={{ color: sl.enabled ? '#c4c8d4' : '#6b7080' }}>
                  {label}
                </span>
              </div>
            </React.Fragment>
          );
        })}
        <span className="chain-wire" />
        <div className="chain-end">
          <span>Row</span>
          <span>Out</span>
        </div>
      </div>

      <div className="inspector">
        <div className="stompbox-header inspector-head">
          <span
            className="stompbox-category-pill"
            style={{ backgroundColor: categoryInfo.badgeBg, color: '#f8fafc' }}
          >
            PEDAL {pedalIdx + 1} · {categoryInfo.label}
          </span>
          <button
            type="button"
            onClick={() => togglePedal(pedalIdx)}
            className={`stompbox-led-btn ${slot.enabled ? 'led-lit' : 'led-dim'}`}
            aria-label={`Toggle ${def ? def.shortName : `Custom Pedal (#${slot.fxid})`}`}
          >
            <span className="led-dot" />
            {slot.enabled ? 'ON' : 'OFF'}
            {enabledDiffers && <span className="diff-star" title="Changed from Scene A"> ★</span>}
          </button>
        </div>

        {!def && (
          <div className="custom-pedal-banner">
            <strong>Custom Pedal (#{slot.fxid})</strong>
            <span className="custom-pedal-sub">
              Preserved safely from your MS-50G (swap below anytime)
            </span>
          </div>
        )}
        <select
          aria-label={`Select effect model for Pedal ${pedalIdx + 1}`}
          className="stompbox-model-select"
          value={slot.fxid}
          onChange={(e) => setPedalModel(pedalIdx, Number(e.target.value))}
        >
          {!def && (
            <option value={slot.fxid}>
              Custom Pedal (#{slot.fxid}) — Preserved
            </option>
          )}
          {CATEGORY_ORDER.map((cat) => (
            <optgroup key={cat} label={CATEGORY_META[cat].label}>
              {listEffects({ alsoInclude: slot.fxid }).filter((fx) => fx.category === cat).map((fx) => (
                <option key={fx.fxid} value={fx.fxid}>
                  {fx.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

            {/* Knobs / Sliders */}
            <div className="stompbox-knobs inspector-knobs">
              {def
                ? def.params.map((pSpec, pIdx) => {
                    if (isGuitarAmpFxid(slot.fxid) && pIdx === 7) {
                      const cabVal = normalizeCabValue(slot.fxid, slot.params[7] ?? pSpec.defaultValue);
                      const known = cabVal === 0 || cabs.some((c) => c.id === cabVal);
                      const ownCab = slot.fxid & 0x1ff;
                      return (
                        <div key="cab" className="knob-row cab-row">
                          <div className="knob-label-line">
                            <span className="knob-name">CAB</span>
                            <span className="knob-val">{cabVal === 0 ? 'Off' : ''}</span>
                          </div>
                          <select
                            className="stompbox-model-select cab-select"
                            aria-label={`Cabinet for Pedal ${pedalIdx + 1} (${def.shortName})`}
                            value={cabVal}
                            onChange={(e) => setPedalCab(pedalIdx, Number(e.target.value))}
                          >
                            <option value={0}>Cab Off (amp only)</option>
                            {cabs.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                                {c.id === ownCab ? ' (matching this amp)' : ''}
                              </option>
                            ))}
                            {!known && <option value={cabVal}>Custom cab #{cabVal} (kept as read)</option>}
                          </select>
                          <div className="cab-note">Same cab in all four scenes.</div>
                        </div>
                      );
                    }
                    const val = slot.params[pIdx] ?? pSpec.defaultValue;
                    const valA = baseSlotA.params[pIdx] ?? pSpec.defaultValue;
                    const paramDiffers = activeScene !== 'A' && val !== valA;

                    return (
                      <div
                        key={pSpec.name}
                        className={`knob-row ${paramDiffers ? 'knob-row-changed' : ''}`}
                      >
                        <div className="knob-label-line">
                          <span className="knob-name">
                            {pSpec.name}
                            {paramDiffers && (
                              <span className="diff-star" title={`Scene A is ${valA}`}> ★</span>
                            )}
                          </span>
                          <span className="knob-val">
                            {val}
                            {pSpec.unit ? ` ${pSpec.unit}` : ''}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={pSpec.min}
                          max={Math.max(pSpec.max, val)}
                          value={val}
                          aria-label={`${def.shortName} ${pSpec.name}`}
                          onChange={(e) => setPedalParam(pedalIdx, pIdx, Number(e.target.value))}
                        />
                      </div>
                    );
                  })
                : rawVisibleIndices.map((pIdx) => {
                    const val = slot.params[pIdx] ?? 0;
                    const valA = baseSlotA.params[pIdx] ?? 0;
                    const paramDiffers = activeScene !== 'A' && val !== valA;
                    const safeMax = Math.max(150, val, valA);
                    return (
                      <div key={pIdx} className={`knob-row ${paramDiffers ? 'knob-row-changed' : ''}`}>
                        <div className="knob-label-line">
                          <span className="knob-name">
                            Knob {pIdx + 1}
                            {paramDiffers && <span className="diff-star"> ★</span>}
                          </span>
                          <span className="knob-val">{val}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={safeMax}
                          value={val}
                          aria-label={`Custom #${slot.fxid} Knob ${pIdx + 1}`}
                          onChange={(e) => setPedalParam(pedalIdx, pIdx, Number(e.target.value))}
                        />
                      </div>
                    );
                  })}
            </div>
      </div>
    </section>
  );
};
