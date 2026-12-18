import React, { useState } from 'react';
import { Clock, Cpu, Plus, Sun, Trash2 } from 'lucide-react';
import type {
  EquipmentCategory,
  EquipmentItem,
  LightingSlot,
  TankProject,
} from '../types/aquarium';
import { calculateLightingHours, formatCurrency } from '../utils/calculations';

interface HardwareLightingPanelProps {
  tank: TankProject;
  equipment: EquipmentItem[];
  onUpdateLighting: (slots: LightingSlot[]) => void;
  onAddEquipment: (item: EquipmentItem) => void;
  onDeleteEquipment: (id: string) => void;
}

const EQ_CAT_LABELS: Record<EquipmentCategory, string> = {
  tank: '魚缸缸體',
  filter: '過濾系統',
  air_pump: '打氣設備',
  lighting: '照明燈具',
  heater: '加溫控溫',
  cooling: '降溫風扇',
  other: '其他設備',
};

export const HardwareLightingPanel: React.FC<HardwareLightingPanelProps> = ({
  tank,
  equipment,
  onUpdateLighting,
  onAddEquipment,
  onDeleteEquipment,
}) => {
  const [slots, setSlots] = useState<LightingSlot[]>(tank.lightingSchedule);
  const [showAddEq, setShowAddEq] = useState(false);

  const [eqCat, setEqCat] = useState<EquipmentCategory>('filter');
  const [eqName, setEqName] = useState('');
  const [eqModel, setEqModel] = useState('');
  const [eqSpecs, setEqSpecs] = useState('');
  const [eqDate, setEqDate] = useState(new Date().toISOString().slice(0, 10));
  const [eqPrice, setEqPrice] = useState('');

  const totalHours = calculateLightingHours(slots);

  const addSlot = () => {
    setSlots((prev) => [
      ...prev,
      { id: `light-${Date.now()}`, startTime: '15:30', endTime: '20:30' },
    ]);
  };

  const updateSlot = (id: string, field: 'startTime' | 'endTime', value: string) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSaveLighting = () => {
    onUpdateLighting(slots);
  };

  const handleAddEqSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim() || !eqModel.trim()) return;
    onAddEquipment({
      id: `eq-${Date.now()}`,
      tankId: tank.id,
      category: eqCat,
      name: eqName.trim(),
      brandModel: eqModel.trim(),
      specs: eqSpecs.trim() || '無備註規格',
      purchaseDate: eqDate,
      price: Number(eqPrice) || 0,
    });
    setEqName('');
    setEqModel('');
    setEqSpecs('');
    setEqPrice('');
    setShowAddEq(false);
  };

  const totalEqSpend = equipment.reduce((sum, e) => sum + e.price, 0);

  return (
    <div className="space-y-5">
      {/* 每日燈光排程設定（爆藻控管關鍵） */}
      <div className="rounded-2xl border border-amber-500/25 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">每日燈光排程設定（控藻關鍵）</h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300 border border-amber-400/30">
            <Clock className="h-3.5 w-3.5" />
            每日總開燈：{totalHours} 小時
          </span>
        </div>

        <p className="text-xs text-slate-400">
          調整開燈時數並儲存時，系統會自動在時間軸留下一筆「燈光調整」紀錄，方便後續對照玻璃水藻狀況。
        </p>

        <div className="space-y-2">
          {slots.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">目前尚未設定每日開燈時段。</p>
          ) : (
            slots.map((slot, idx) => (
              <div key={slot.id} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400 w-12">時段 {idx + 1}</span>
                <input
                  type="time"
                  value={slot.startTime}
                  onChange={(e) => updateSlot(slot.id, 'startTime', e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                />
                <span className="text-slate-400">至</span>
                <input
                  type="time"
                  value={slot.endTime}
                  onChange={(e) => updateSlot(slot.id, 'endTime', e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => removeSlot(slot.id)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={addSlot}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:border-amber-400/50"
          >
            <Plus className="h-3.5 w-3.5" />
            新增開燈時段
          </button>
          <button
            type="button"
            onClick={handleSaveLighting}
            className="rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition"
          >
            儲存燈光排程
          </button>
        </div>
      </div>

      {/* 硬體設備清單 */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">
              本缸硬體設備（{equipment.length} 項・小計 {formatCurrency(totalEqSpend)}）
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAddEq((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            新增硬體（同步記帳）
          </button>
        </div>

        {showAddEq && (
          <form
            onSubmit={handleAddEqSubmit}
            className="rounded-xl border border-cyan-500/30 bg-slate-950/80 p-3 space-y-2.5 text-xs"
          >
            <div className="grid sm:grid-cols-3 gap-2">
              <select
                value={eqCat}
                onChange={(e) => setEqCat(e.target.value as EquipmentCategory)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
              >
                {Object.entries(EQ_CAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="設備名稱（如：外掛過濾器）"
                value={eqName}
                onChange={(e) => setEqName(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
              <input
                type="text"
                required
                placeholder="品牌／型號"
                value={eqModel}
                onChange={(e) => setEqModel(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="規格（流量、功率、尺寸）"
                value={eqSpecs}
                onChange={(e) => setEqSpecs(e.target.value)}
                className="sm:col-span-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
              <input
                type="date"
                value={eqDate}
                onChange={(e) => setEqDate(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
              <input
                type="number"
                min={0}
                required
                placeholder="購入金額 (NT$)"
                value={eqPrice}
                onChange={(e) => setEqPrice(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddEq(false)}
                className="rounded-lg px-3 py-1 text-slate-400"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-cyan-500 px-3 py-1 font-bold text-slate-950"
              >
                新增設備
              </button>
            </div>
          </form>
        )}

        <div className="grid gap-2.5 md:grid-cols-2">
          {equipment.map((eq) => (
            <div
              key={eq.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
                    {EQ_CAT_LABELS[eq.category]}
                  </span>
                  <h4 className="mt-1 text-sm font-semibold text-slate-100">{eq.brandModel}</h4>
                  <p className="text-xs text-slate-400">{eq.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteEquipment(eq.id)}
                  className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed">{eq.specs}</p>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/80 pt-2 text-xs">
                <span className="text-slate-500">購入日：{eq.purchaseDate}</span>
                <span className="font-bold text-emerald-300">{formatCurrency(eq.price)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
