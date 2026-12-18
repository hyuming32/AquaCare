import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, SlidersHorizontal, Trees } from 'lucide-react';
import type { EquipmentItem, EquipmentPlacement, PlantItem } from '../types/aquarium';

interface SceneLayoutControlsProps {
  equipment: EquipmentItem[];
  plants: PlantItem[];
  onUpdateEquipmentPlacement: (id: string, placement: EquipmentPlacement) => void;
  onUpdatePlantLayout: (id: string, patch: Partial<PlantItem>) => void;
}

export const SceneLayoutControls: React.FC<SceneLayoutControlsProps> = ({
  equipment,
  plants,
  onUpdateEquipmentPlacement,
  onUpdatePlantLayout,
}) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'decor' | 'equipment'>('decor');

  // 篩選出可在 3D 呈現的設備（過濾器、水妖精、加溫棒，或已設定 placement 者）
  const placeableEquipment = equipment.filter(
    (e) => e.placement || e.category === 'filter' || e.category === 'heater'
  );

  const [selectedPlantId, setSelectedPlantId] = useState<string>(plants[0]?.id || '');
  const [selectedEqId, setSelectedEqId] = useState<string>(placeableEquipment[0]?.id || '');

  const currentPlant =
    plants.find((p) => p.id === selectedPlantId) || plants[0] || null;
  const currentEq =
    placeableEquipment.find((e) => e.id === selectedEqId) || placeableEquipment[0] || null;

  const getEffectivePlacement = (eq: EquipmentItem): EquipmentPlacement => {
    if (eq.placement) return eq.placement;
    const isSponge = eq.name.includes('水妖精') || eq.brandModel.includes('水妖精');
    return {
      showIn3D: true,
      visualType:
        eq.category === 'heater'
          ? 'heater'
          : isSponge
            ? 'sponge_filter'
            : 'hob_filter',
      positionX: eq.category === 'heater' ? 0.6 : isSponge ? 0.15 : 0.88,
      positionZ: eq.category === 'heater' ? 0.14 : 0.25,
      positionY: 0.48,
      tiltDeg: 25,
      scale: 1.0,
    };
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-slate-800/60 transition"
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
          3D 缸內佈置與設備微調（水妖精／外掛過濾／加溫棒／蝦屋／沉木 位置與大小）
        </span>
        <span className="flex items-center gap-1 text-slate-400">
          {open ? '收合' : '展開微調'}
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-800 p-4 space-y-3 text-xs">
          {/* 切換：缸內造景水草 vs 硬體設備 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('decor')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                mode === 'decor'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <Trees className="h-3.5 w-3.5" />
              造景與水草（蝦屋／沉木／水草）
            </button>
            <button
              type="button"
              onClick={() => setMode('equipment')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                mode === 'equipment'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              硬體設備（水妖精／外掛／加溫棒）
            </button>
          </div>

          {/* 模式 A：造景與水草微調 */}
          {mode === 'decor' && (
            <div className="space-y-3">
              {plants.length === 0 ? (
                <p className="text-slate-500 py-2">本缸尚未新增造景或水草。</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {plants.map((pl) => {
                      const active = currentPlant?.id === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setSelectedPlantId(pl.id)}
                          className={`rounded-full border px-3 py-1 transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 font-semibold'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {pl.name}
                        </button>
                      );
                    })}
                  </div>

                  {currentPlant && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <label className="space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>左右位置 (左→右)</span>
                          <span className="text-emerald-300 font-mono">
                            {Math.round(currentPlant.positionX * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={Math.round(currentPlant.positionX * 100)}
                          onChange={(e) =>
                            onUpdatePlantLayout(currentPlant.id, {
                              positionX: Number(e.target.value) / 100,
                            })
                          }
                          className="w-full accent-emerald-400"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>前後位置 (後→前)</span>
                          <span className="text-emerald-300 font-mono">
                            {Math.round((currentPlant.positionZ ?? 0.5) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={Math.round((currentPlant.positionZ ?? 0.5) * 100)}
                          onChange={(e) =>
                            onUpdatePlantLayout(currentPlant.id, {
                              positionZ: Number(e.target.value) / 100,
                            })
                          }
                          className="w-full accent-emerald-400"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>大小縮放</span>
                          <span className="text-emerald-300 font-mono">
                            {Math.round((currentPlant.scale ?? 1.0) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={200}
                          step={5}
                          value={Math.round((currentPlant.scale ?? 1.0) * 100)}
                          onChange={(e) =>
                            onUpdatePlantLayout(currentPlant.id, {
                              scale: Number(e.target.value) / 100,
                            })
                          }
                          className="w-full accent-emerald-400"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>水平旋轉角度</span>
                          <span className="text-emerald-300 font-mono">
                            {currentPlant.rotationDeg ?? 0}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          step={5}
                          value={currentPlant.rotationDeg ?? 0}
                          onChange={(e) =>
                            onUpdatePlantLayout(currentPlant.id, {
                              rotationDeg: Number(e.target.value),
                            })
                          }
                          className="w-full accent-emerald-400"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 模式 B：硬體設備微調 */}
          {mode === 'equipment' && (
            <div className="space-y-3">
              {placeableEquipment.length === 0 ? (
                <p className="text-slate-500 py-2">本缸尚未新增過濾器、水妖精或加溫棒。</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {placeableEquipment.map((eq) => {
                      const active = currentEq?.id === eq.id;
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => setSelectedEqId(eq.id)}
                          className={`rounded-full border px-3 py-1 transition ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 font-semibold'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {eq.name}
                        </button>
                      );
                    })}
                  </div>

                  {currentEq && (() => {
                    const p = getEffectivePlacement(currentEq);
                    const patchPlacement = (patch: Partial<EquipmentPlacement>) =>
                      onUpdateEquipmentPlacement(currentEq.id, { ...p, ...patch });

                    return (
                      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-200">
                            {currentEq.brandModel}
                          </span>
                          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={p.showIn3D}
                              onChange={(e) => patchPlacement({ showIn3D: e.target.checked })}
                              className="accent-cyan-400"
                            />
                            在 3D 魚缸中顯示
                          </label>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <label className="space-y-1">
                            <div className="flex justify-between text-slate-400">
                              <span>
                                左右位置{p.visualType === 'hob_filter' ? '（自動吸附左/後/右壁）' : ''}
                              </span>
                              <span className="text-cyan-300 font-mono">
                                {Math.round(p.positionX * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              value={Math.round(p.positionX * 100)}
                              onChange={(e) =>
                                patchPlacement({ positionX: Number(e.target.value) / 100 })
                              }
                              className="w-full accent-cyan-400"
                            />
                          </label>

                          <label className="space-y-1">
                            <div className="flex justify-between text-slate-400">
                              <span>前後位置 (後→前)</span>
                              <span className="text-cyan-300 font-mono">
                                {Math.round(p.positionZ * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={88}
                              value={Math.round(p.positionZ * 100)}
                              onChange={(e) =>
                                patchPlacement({ positionZ: Number(e.target.value) / 100 })
                              }
                              className="w-full accent-cyan-400"
                            />
                          </label>

                          <label className="space-y-1">
                            <div className="flex justify-between text-slate-400">
                              <span>尺寸縮放</span>
                              <span className="text-cyan-300 font-mono">
                                {Math.round((p.scale ?? 1.0) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={60}
                              max={160}
                              step={5}
                              value={Math.round((p.scale ?? 1.0) * 100)}
                              onChange={(e) =>
                                patchPlacement({ scale: Number(e.target.value) / 100 })
                              }
                              className="w-full accent-cyan-400"
                            />
                          </label>

                          {p.visualType === 'heater' && (
                            <>
                              <label className="space-y-1">
                                <div className="flex justify-between text-slate-400">
                                  <span>上下高度</span>
                                  <span className="text-cyan-300 font-mono">
                                    {Math.round((p.positionY ?? 0.48) * 100)}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={90}
                                  value={Math.round((p.positionY ?? 0.48) * 100)}
                                  onChange={(e) =>
                                    patchPlacement({ positionY: Number(e.target.value) / 100 })
                                  }
                                  className="w-full accent-cyan-400"
                                />
                              </label>
                              <label className="space-y-1">
                                <div className="flex justify-between text-slate-400">
                                  <span>斜放角度</span>
                                  <span className="text-cyan-300 font-mono">
                                    {p.tiltDeg ?? 25}°
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={-60}
                                  max={60}
                                  step={2}
                                  value={p.tiltDeg ?? 25}
                                  onChange={(e) =>
                                    patchPlacement({ tiltDeg: Number(e.target.value) })
                                  }
                                  className="w-full accent-cyan-400"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
