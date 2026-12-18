import React, { useState } from 'react';
import { Fish, Leaf, Plus, Trash2 } from 'lucide-react';
import type {
  LivestockCategory,
  LivestockItem,
  LivestockStatus,
  PlantItem,
  PlantVisualStyle,
  PlantZone,
} from '../types/aquarium';

interface BiotaPanelProps {
  tankId: string;
  livestock: LivestockItem[];
  plants: PlantItem[];
  onAddLivestock: (item: LivestockItem, purchasePrice?: number) => void;
  onUpdateLivestock: (id: string, patch: Partial<LivestockItem>) => void;
  onDeleteLivestock: (id: string) => void;
  onAddPlant: (item: PlantItem, purchasePrice?: number) => void;
  onDeletePlant: (id: string) => void;
}

const STATUS_BADGE: Record<LivestockStatus, { label: string; cls: string }> = {
  healthy: { label: '健康', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' },
  breeding: { label: '繁殖／成長中', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30' },
  sick: { label: '生病觀察', cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30' },
  quarantine: { label: '隔離治療', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30' },
  deceased: { label: '已畢業', cls: 'bg-slate-700/60 text-slate-400 border-slate-600' },
};

const PLANT_STYLE_LABELS: Record<PlantVisualStyle, string> = {
  floating: '漂浮／懸垂水草（金魚藻）',
  stem: '有莖水草（水羅蘭／宮廷）',
  rosette: '叢生闊葉（小榕／鐵皇冠）',
  moss: '莫絲／莫絲球',
  carpet: '前景草皮',
  driftwood: '自然流木／沉木',
  rock: '造景青龍石／火山岩',
  cave: '三孔躲避蝦屋',
};

const ZONE_LABELS: Record<PlantZone, string> = {
  foreground: '前景',
  midground: '中景',
  background: '後景',
  floating: '水面漂浮',
};

export const BiotaPanel: React.FC<BiotaPanelProps> = ({
  tankId,
  livestock,
  plants,
  onAddLivestock,
  onUpdateLivestock,
  onDeleteLivestock,
  onAddPlant,
  onDeletePlant,
}) => {
  const [showAddFish, setShowAddFish] = useState(false);
  const [species, setSpecies] = useState('');
  const [category, setCategory] = useState<LivestockCategory>('tetra');
  const [colorHex, setColorHex] = useState('#38bdf8');
  const [count, setCount] = useState(2);
  const [fishPrice, setFishPrice] = useState('');
  const [fishNotes, setFishNotes] = useState('');

  const [showAddPlant, setShowAddPlant] = useState(false);
  const [plantName, setPlantName] = useState('');
  const [plantStyle, setPlantStyle] = useState<PlantVisualStyle>('stem');
  const [plantZone, setPlantZone] = useState<PlantZone>('midground');
  const [plantPosX, setPlantPosX] = useState(50);
  const [plantPrice, setPlantPrice] = useState('');

  const totalAlive = livestock
    .filter((l) => l.status !== 'deceased')
    .reduce((sum, l) => sum + l.count, 0);

  const submitFish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!species.trim()) return;
    const priceNum = fishPrice ? Number(fishPrice) : undefined;
    onAddLivestock(
      {
        id: `ls-${Date.now()}`,
        tankId,
        species: species.trim(),
        category,
        colorHex,
        count: Math.max(1, count),
        status: 'healthy',
        addedDate: new Date().toISOString().slice(0, 10),
        price: priceNum,
        notes: fishNotes.trim() || undefined,
      },
      priceNum
    );
    setSpecies('');
    setFishPrice('');
    setFishNotes('');
    setShowAddFish(false);
  };

  const submitPlant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plantName.trim()) return;
    const priceNum = plantPrice ? Number(plantPrice) : undefined;
    onAddPlant(
      {
        id: `pl-${Date.now()}`,
        tankId,
        name: plantName.trim(),
        style: plantStyle,
        zone: plantZone,
        positionX: Math.max(0.05, Math.min(0.95, plantPosX / 100)),
        count: 1,
        status: 'thriving',
        addedDate: new Date().toISOString().slice(0, 10),
        price: priceNum,
      },
      priceNum
    );
    setPlantName('');
    setPlantPrice('');
    setShowAddPlant(false);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* 活體管理（魚／蝦／螺） */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Fish className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">
              活體清單（{livestock.length} 種・共 {totalAlive} 隻）
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAddFish((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            加入魚／蝦／螺
          </button>
        </div>

        {showAddFish && (
          <form
            onSubmit={submitFish}
            className="rounded-xl border border-cyan-500/30 bg-slate-950/80 p-3 space-y-2.5 text-xs"
          >
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="魚種名稱（如：紅蓮燈）"
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LivestockCategory)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
              >
                <option value="tetra">燈魚／小型魚</option>
                <option value="cory">鼠魚／底棲魚</option>
                <option value="rasbora">鯉科／白雲山</option>
                <option value="top_fish">上層魚（女王燈等）</option>
                <option value="round_fish">圓身魚（神仙／金魚）</option>
                <option value="shrimp">米蝦／觀賞蝦</option>
                <option value="snail">除藻螺</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
                <span className="text-slate-400">數量</span>
                <input
                  type="number"
                  min={1}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full bg-transparent text-center text-slate-100 outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
                <span className="text-slate-400">色系</span>
                <input
                  type="color"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  className="h-5 w-8 cursor-pointer bg-transparent"
                />
              </label>
              <input
                type="number"
                min={0}
                placeholder="購入金額(選填)"
                value={fishPrice}
                onChange={(e) => setFishPrice(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
              />
            </div>
            <input
              type="text"
              placeholder="備註（例如體型大小、習性）"
              value={fishNotes}
              onChange={(e) => setFishNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddFish(false)}
                className="rounded-lg px-3 py-1 text-slate-400 hover:text-slate-200"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-cyan-500 px-3 py-1 font-bold text-slate-950"
              >
                加入並同步 3D 缸
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {livestock.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">本缸尚未加入魚蝦活體</p>
          ) : (
            livestock.map((item) => {
              const badge = STATUS_BADGE[item.status];
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                      style={{ backgroundColor: item.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-100">{item.species}</span>
                        <span className="text-xs font-bold text-cyan-300">× {item.count}</span>
                      </div>
                      {item.notes && <p className="text-xs text-slate-400 truncate">{item.notes}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={item.status}
                      onChange={(e) =>
                        onUpdateLivestock(item.id, { status: e.target.value as LivestockStatus })
                      }
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium bg-slate-900 ${badge.cls}`}
                    >
                      {Object.entries(STATUS_BADGE).map(([k, v]) => (
                        <option key={k} value={k} className="bg-slate-900 text-slate-100">
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLivestock(item.id, { count: Math.max(0, item.count - 1) })
                        }
                        className="px-2 py-1 text-slate-300 hover:text-cyan-300"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateLivestock(item.id, { count: item.count + 1 })}
                        className="px-2 py-1 text-slate-300 hover:text-cyan-300 border-l border-slate-700"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteLivestock(item.id)}
                      className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 水草與造景管理 */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-100">
              水草與造景配置（{plants.length} 項）
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAddPlant((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 border border-emerald-400/30 hover:bg-emerald-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            加入水草／造景
          </button>
        </div>

        {showAddPlant && (
          <form
            onSubmit={submitPlant}
            className="rounded-xl border border-emerald-500/30 bg-slate-950/80 p-3 space-y-2.5 text-xs"
          >
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="名稱（如：小榕、金魚藻）"
                value={plantName}
                onChange={(e) => setPlantName(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
              <select
                value={plantStyle}
                onChange={(e) => setPlantStyle(e.target.value as PlantVisualStyle)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
              >
                {Object.entries(PLANT_STYLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={plantZone}
                onChange={(e) => setPlantZone(e.target.value as PlantZone)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
              >
                {Object.entries(ZONE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <label className="flex flex-col justify-center rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
                <span className="text-[10px] text-slate-400">左右位置 ({plantPosX}%)</span>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={plantPosX}
                  onChange={(e) => setPlantPosX(Number(e.target.value))}
                  className="accent-emerald-400"
                />
              </label>
              <input
                type="number"
                min={0}
                placeholder="金額(選填)"
                value={plantPrice}
                onChange={(e) => setPlantPrice(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddPlant(false)}
                className="rounded-lg px-3 py-1 text-slate-400 hover:text-slate-200"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-slate-950"
              >
                加入並同步 3D 缸
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {plants.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">本缸尚未加入水草或造景</p>
          ) : (
            plants.map((pl) => (
              <div
                key={pl.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-100">{pl.name}</span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                      {ZONE_LABELS[pl.zone]}
                    </span>
                  </div>
                  {pl.notes && <p className="text-xs text-slate-400 truncate mt-0.5">{pl.notes}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onDeletePlant(pl.id)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
