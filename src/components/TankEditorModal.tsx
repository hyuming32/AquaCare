import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { TankProject, TankShape } from '../types/aquarium';
import { calculateTankVolumes } from '../utils/calculations';
import { resampleSubstrateGrid } from '../utils/substrateGrid';

interface TankEditorModalProps {
  initialTank?: TankProject;
  onClose: () => void;
  onSave: (tank: TankProject) => void;
}

export const TankEditorModal: React.FC<TankEditorModalProps> = ({
  initialTank,
  onClose,
  onSave,
}) => {
  const isEdit = Boolean(initialTank);

  const [name, setName] = useState(initialTank?.name || '');
  const [brandModel, setBrandModel] = useState(initialTank?.brandModel || '');
  const [shape, setShape] = useState<TankShape>(initialTank?.shape || 'rect');
  const [lengthCm, setLengthCm] = useState(initialTank?.lengthCm || 45);
  const [widthCm, setWidthCm] = useState(initialTank?.widthCm || 27);
  const [heightCm, setHeightCm] = useState(initialTank?.heightCm || 30);
  const [glassThicknessMm, setGlassThicknessMm] = useState(initialTank?.glassThicknessMm || 5);
  const [waterMarginCm, setWaterMarginCm] = useState(initialTank?.waterMarginCm ?? 2);
  const [gridCols, setGridCols] = useState(initialTank?.substrateGridCols || 16);
  const [gridRows, setGridRows] = useState(initialTank?.substrateGridRows || 10);
  const [setupDate, setSetupDate] = useState(
    initialTank?.setupDate || new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState(initialTank?.notes || '');

  const draftTank: TankProject = {
    id: initialTank?.id || `tank-${Date.now()}`,
    name: name.trim() || '新魚缸專案',
    brandModel: brandModel.trim() || '自訂尺寸魚缸',
    shape,
    lengthCm: Math.max(10, Number(lengthCm) || 30),
    widthCm: Math.max(10, Number(widthCm) || 20),
    heightCm: Math.max(10, Number(heightCm) || 20),
    glassThicknessMm: Math.max(0, Number(glassThicknessMm) || 4),
    waterMarginCm: Math.max(0, Number(waterMarginCm) || 0),
    setupDate,
    substrateGridCols: Math.max(4, Math.min(32, Number(gridCols) || 16)),
    substrateGridRows: Math.max(4, Math.min(24, Number(gridRows) || 10)),
    substrates: initialTank?.substrates || [
      {
        id: `sub-${Date.now()}`,
        label: '全缸底砂',
        type: 'aqua_soil',
        customName: '黑土（可至上視圖方格分區調整）',
        depthCm: 2.0,
        ratioPercent: 100,
        col: 0,
        row: 0,
        colSpan: Math.max(4, Math.min(32, Number(gridCols) || 16)),
        rowSpan: Math.max(4, Math.min(24, Number(gridRows) || 10)),
      },
    ],
    // 保留使用者畫好的底砂格子地圖，避免儲存尺寸後退回最初的矩形分區
    substrateGrid: initialTank?.substrateGrid?.length
      ? resampleSubstrateGrid(
          initialTank.substrateGrid,
          Math.max(4, Math.min(32, Number(gridCols) || 16)),
          Math.max(4, Math.min(24, Number(gridRows) || 10))
        )
      : undefined,
    lightingSchedule: initialTank?.lightingSchedule || [
      { id: `light-${Date.now()}`, startTime: '15:30', endTime: '20:30' },
    ],
    feedPresets: initialTank?.feedPresets || ['小型魚微粒飼料', '沉底鼠魚飼料'],
    notes: notes.trim() || undefined,
  };

  const volumes = calculateTankVolumes(draftTank);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftTank);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-5 py-3.5 backdrop-blur">
          <h3 className="text-base font-bold text-slate-100">
            {isEdit ? '編輯魚缸專案尺寸與設定' : '建立新魚缸專案'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">魚缸專案名稱</span>
              <input
                type="text"
                required
                placeholder="例：客廳 1.5 尺水草缸"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">品牌／型號</span>
              <input
                type="text"
                placeholder="例：Mr.Aqua 超白缸"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">缸體造型</span>
              <select
                value={shape}
                onChange={(e) => setShape(e.target.value as TankShape)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="rect">直角方缸 / ㄇ 型缸</option>
                <option value="curved">前方圓弧彎角缸</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">開缸／購入日期</span>
              <input
                type="date"
                value={setupDate}
                onChange={(e) => setSetupDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>

          {/* 尺寸輸入 */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="text-slate-400">長度 (cm)</span>
              <input
                type="number"
                step="0.05"
                min={10}
                value={lengthCm}
                onChange={(e) => setLengthCm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm font-semibold text-cyan-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">寬度/深 (cm)</span>
              <input
                type="number"
                step="0.1"
                min={10}
                value={widthCm}
                onChange={(e) => setWidthCm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm font-semibold text-cyan-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">高度 (cm)</span>
              <input
                type="number"
                step="0.1"
                min={10}
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm font-semibold text-cyan-200"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="text-slate-400">玻璃厚度 (mm)</span>
              <input
                type="number"
                step="0.1"
                min={0}
                value={glassThicknessMm}
                onChange={(e) => setGlassThicknessMm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">離頂水位 (cm)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                value={waterMarginCm}
                onChange={(e) => setWaterMarginCm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">底砂格線欄數</span>
              <input
                type="number"
                min={4}
                max={32}
                value={gridCols}
                onChange={(e) => setGridCols(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">底砂格線列數</span>
              <input
                type="number"
                min={4}
                max={24}
                value={gridRows}
                onChange={(e) => setGridRows(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center text-slate-100"
              />
            </label>
          </div>

          {/* 即時容量估算結果 */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-emerald-200 flex items-center justify-between">
            <span>估算滿水容積：{volumes.grossLiters} 公升</span>
            <span className="font-bold">實際淨水量：約 {volumes.netLiters} 公升</span>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-400">專案備註</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-cyan-500 px-5 py-2 font-bold text-slate-950 hover:bg-cyan-400"
            >
              {isEdit ? '儲存魚缸設定' : '建立並生成 3D 魚缸'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
