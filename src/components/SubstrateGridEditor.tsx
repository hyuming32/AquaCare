import React, { useMemo, useRef, useState } from 'react';
import { Grid, Layers, Trash2, Sparkles } from 'lucide-react';
import type { SubstrateType, SubstrateZone, TankProject } from '../types/aquarium';
import { SUBSTRATE_META } from '../utils/calculations';

interface SubstrateGridEditorProps {
  tank: TankProject;
  onChangeSubstrates: (zones: SubstrateZone[]) => void;
}

const ZONE_BORDER_COLORS = [
  '#38bdf8',
  '#f59e0b',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#facc15',
];

export const SubstrateGridEditor: React.FC<SubstrateGridEditorProps> = ({
  tank,
  onChangeSubstrates,
}) => {
  const cols = tank.substrateGridCols || 16;
  const rows = tank.substrateGridRows || 10;

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(
    tank.substrates[0]?.id ?? null
  );
  const [drawType, setDrawType] = useState<SubstrateType>('cory_river_sand');
  const [drawDepthMm, setDrawDepthMm] = useState<number>(10);

  // 拖曳框選狀態
  const [dragStart, setDragStart] = useState<{ col: number; row: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ col: number; row: number } | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const selectedZone = useMemo(
    () => tank.substrates.find((z) => z.id === selectedZoneId) ?? null,
    [tank.substrates, selectedZoneId]
  );

  // 計算每個格子的實際寬高（公分）
  const cellWidthCm = (tank.lengthCm / cols).toFixed(1);
  const cellDepthCm = (tank.widthCm / rows).toFixed(1);

  const getCellFromPointer = (clientX: number, clientY: number) => {
    const el = gridRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height - 1, clientY - rect.top));
    const col = Math.min(cols - 1, Math.floor((x / rect.width) * cols));
    const row = Math.min(rows - 1, Math.floor((y / rect.height) * rows));
    return { col, row };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // 若點擊到分區標籤按鈕，不觸發新框選
    if ((e.target as HTMLElement).dataset.zoneBadge === 'true') return;
    const cell = getCellFromPointer(e.clientX, e.clientY);
    if (!cell) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragStart(cell);
    setDragCurrent(cell);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const cell = getCellFromPointer(e.clientX, e.clientY);
    if (cell) setDragCurrent(cell);
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    const minCol = Math.min(dragStart.col, dragCurrent.col);
    const maxCol = Math.max(dragStart.col, dragCurrent.col);
    const minRow = Math.min(dragStart.row, dragCurrent.row);
    const maxRow = Math.max(dragStart.row, dragCurrent.row);
    const colSpan = maxCol - minCol + 1;
    const rowSpan = maxRow - minRow + 1;

    // 如果是單純點一下（1x1），優先檢查是否點到既有分區來選取編輯
    if (colSpan === 1 && rowSpan === 1) {
      for (let i = tank.substrates.length - 1; i >= 0; i--) {
        const z = tank.substrates[i];
        if (
          minCol >= z.col &&
          minCol < z.col + z.colSpan &&
          minRow >= z.row &&
          minRow < z.row + z.rowSpan
        ) {
          setSelectedZoneId(z.id);
          setDragStart(null);
          setDragCurrent(null);
          return;
        }
      }
    }

    const ratioPercent = Math.round(((colSpan * rowSpan) / (cols * rows)) * 100);
    const meta = SUBSTRATE_META[drawType];
    const newZone: SubstrateZone = {
      id: `sub-${Date.now()}`,
      label: `分區 ${tank.substrates.length + 1}`,
      type: drawType,
      customName: meta.label,
      depthCm: Number((drawDepthMm / 10).toFixed(1)),
      ratioPercent,
      col: minCol,
      row: minRow,
      colSpan,
      rowSpan,
    };

    onChangeSubstrates([...tank.substrates, newZone]);
    setSelectedZoneId(newZone.id);
    setDragStart(null);
    setDragCurrent(null);
  };

  const updateSelectedZone = (patch: Partial<SubstrateZone>) => {
    if (!selectedZoneId) return;
    onChangeSubstrates(
      tank.substrates.map((z) => {
        if (z.id !== selectedZoneId) return z;
        const updated = { ...z, ...patch };
        updated.ratioPercent = Math.round(((updated.colSpan * updated.rowSpan) / (cols * rows)) * 100);
        return updated;
      })
    );
  };

  const deleteZone = (id: string) => {
    const next = tank.substrates.filter((z) => z.id !== id);
    onChangeSubstrates(next);
    if (selectedZoneId === id) {
      setSelectedZoneId(next[0]?.id ?? null);
    }
  };

  const applyQuickSplit = (mode: 'full' | 'left_right_37' | 'left_right_55') => {
    if (mode === 'full') {
      const z: SubstrateZone = {
        id: `sub-${Date.now()}`,
        label: '全缸底砂',
        type: drawType,
        customName: SUBSTRATE_META[drawType].label,
        depthCm: Number((drawDepthMm / 10).toFixed(1)),
        ratioPercent: 100,
        col: 0,
        row: 0,
        colSpan: cols,
        rowSpan: rows,
      };
      onChangeSubstrates([z]);
      setSelectedZoneId(z.id);
    } else {
      const splitCol = mode === 'left_right_37' ? Math.max(1, Math.round(cols * 0.31)) : Math.floor(cols / 2);
      const z1: SubstrateZone = {
        id: `sub-${Date.now()}-l`,
        label: '左區底砂',
        type: 'american_silica',
        customName: '美國矽砂',
        depthCm: 1.0,
        ratioPercent: Math.round((splitCol / cols) * 100),
        col: 0,
        row: 0,
        colSpan: splitCol,
        rowSpan: rows,
      };
      const z2: SubstrateZone = {
        id: `sub-${Date.now()}-r`,
        label: '右區底砂',
        type: 'cory_river_sand',
        customName: 'Suisaku 水作 日本鼠魚專用川砂',
        depthCm: 1.0,
        ratioPercent: Math.round(((cols - splitCol) / cols) * 100),
        col: splitCol,
        row: 0,
        colSpan: cols - splitCol,
        rowSpan: rows,
      };
      onChangeSubstrates([z1, z2]);
      setSelectedZoneId(z1.id);
    }
  };

  // 計算拖曳中的預覽框
  const dragBox = useMemo(() => {
    if (!dragStart || !dragCurrent) return null;
    const minCol = Math.min(dragStart.col, dragCurrent.col);
    const maxCol = Math.max(dragStart.col, dragCurrent.col);
    const minRow = Math.min(dragStart.row, dragCurrent.row);
    const maxRow = Math.max(dragStart.row, dragCurrent.row);
    return {
      col: minCol,
      row: minRow,
      colSpan: maxCol - minCol + 1,
      rowSpan: maxRow - minRow + 1,
    };
  }, [dragStart, dragCurrent]);

  return (
    <div className="space-y-4">
      {/* 頂部資訊與工具條（致敬上視圖方格分區風格） */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-medium text-cyan-200">
            <Grid className="h-3.5 w-3.5" />
            {cols} × {rows} 格｜{tank.lengthCm} × {tank.widthCm} cm
          </span>
          <span className="text-slate-400">
            每格約 {cellWidthCm} × {cellDepthCm} cm・拖曳框選格子建立底砂分區，點分區可編輯
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => applyQuickSplit('left_right_37')}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition"
          >
            套用 3:7 雙底砂
          </button>
          <button
            type="button"
            onClick={() => applyQuickSplit('left_right_55')}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition"
          >
            對半雙底砂
          </button>
          <button
            type="button"
            onClick={() => applyQuickSplit('full')}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition"
          >
            全缸單一底砂
          </button>
        </div>
      </div>

      {/* 繪製預設底砂筆刷選擇列 */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400 flex items-center gap-1">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
          框選新分區預設材質：
        </span>
        {(Object.keys(SUBSTRATE_META) as SubstrateType[]).map((type) => {
          const meta = SUBSTRATE_META[type];
          const active = drawType === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => setDrawType(type)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition ${
                active
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-slate-500'
              }`}
            >
              <span
                className="h-3 w-3 rounded-sm border border-white/25"
                style={{ backgroundColor: meta.color }}
              />
              {meta.label}
            </button>
          );
        })}

        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-slate-400">預設厚度</span>
          <input
            type="number"
            min={0}
            max={120}
            step={5}
            value={drawDepthMm}
            onChange={(e) => setDrawDepthMm(Math.max(0, Number(e.target.value)))}
            className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center text-slate-100"
          />
          <span className="text-slate-400">mm</span>
        </div>
      </div>

      {/* 上視圖方格畫布本體 */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3 sm:p-4">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>▲ 魚缸背面（後景／過濾器側）</span>
          <span>長度 {tank.lengthCm} cm</span>
        </div>

        <div
          ref={gridRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="relative mx-auto w-full select-none touch-none overflow-hidden rounded-xl border-2 border-cyan-400/50 bg-[#0d1828]"
          style={{
            aspectRatio: `${tank.lengthCm} / ${tank.widthCm}`,
            maxHeight: '340px',
          }}
        >
          {/* 底層方格線 */}
          <div
            className="pointer-events-none absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: cols * rows }).map((_, idx) => (
              <div key={idx} className="border-[0.5px] border-slate-700/40" />
            ))}
          </div>

          {/* 已建立的底砂分區色塊 */}
          {tank.substrates.map((zone, idx) => {
            const meta = SUBSTRATE_META[zone.type];
            const borderColor = ZONE_BORDER_COLORS[idx % ZONE_BORDER_COLORS.length];
            const isSelected = zone.id === selectedZoneId;

            return (
              <div
                key={zone.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedZoneId(zone.id);
                }}
                className="absolute transition-shadow cursor-pointer"
                style={{
                  left: `${(zone.col / cols) * 100}%`,
                  top: `${(zone.row / rows) * 100}%`,
                  width: `${(zone.colSpan / cols) * 100}%`,
                  height: `${(zone.rowSpan / rows) * 100}%`,
                  backgroundColor: `${meta.color}b8`,
                  border: `2px dashed ${isSelected ? '#22d3ee' : borderColor}`,
                  boxShadow: isSelected ? 'inset 0 0 0 2px rgba(34,211,238,0.45)' : 'none',
                }}
              >
                <div
                  data-zone-badge="true"
                  className="m-1.5 inline-flex max-w-[92%] flex-col rounded-md bg-slate-950/80 px-2 py-1 text-[11px] leading-tight text-slate-100 backdrop-blur border border-white/10"
                >
                  <span className="truncate font-semibold">{zone.customName || meta.label}</span>
                  <span className="text-[10px] text-cyan-300">
                    {zone.type === 'bare' ? '裸缸 0 mm' : `厚度 ${Math.round(zone.depthCm * 10)} mm（${zone.depthCm} cm）`}
                  </span>
                </div>
              </div>
            );
          })}

          {/* 正在拖曳框選的即時預覽框 */}
          {dragBox && (
            <div
              className="pointer-events-none absolute border-2 border-dashed border-cyan-300 bg-cyan-400/25 flex items-center justify-center"
              style={{
                left: `${(dragBox.col / cols) * 100}%`,
                top: `${(dragBox.row / rows) * 100}%`,
                width: `${(dragBox.colSpan / cols) * 100}%`,
                height: `${(dragBox.rowSpan / rows) * 100}%`,
              }}
            >
              <span className="rounded bg-slate-950/85 px-2 py-0.5 text-xs font-medium text-cyan-200">
                {dragBox.colSpan}×{dragBox.rowSpan} 格（約{' '}
                {((dragBox.colSpan / cols) * tank.lengthCm).toFixed(1)} ×{' '}
                {((dragBox.rowSpan / rows) * tank.widthCm).toFixed(1)} cm）
              </span>
            </div>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>▼ 魚缸正面（觀賞面）</span>
          <span>寬度（前後深度）{tank.widthCm} cm</span>
        </div>
      </div>

      {/* 下方分區列表與選中分區編輯面板 */}
      <div className="grid gap-3 md:grid-cols-2">
        {/* 左：已建立分區清單 */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              底砂分區清單（後層覆蓋前層，共 {tank.substrates.length} 區）
            </span>
          </div>
          {tank.substrates.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              尚未建立分區，請在上方方格中直接拖曳框選範圍
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {tank.substrates.map((z) => {
                const meta = SUBSTRATE_META[z.type];
                const isSel = z.id === selectedZoneId;
                return (
                  <div
                    key={z.id}
                    onClick={() => setSelectedZoneId(z.id)}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                      isSel
                        ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded border border-white/25"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="truncate">
                        <div className="font-medium truncate">{z.customName || meta.label}</div>
                        <div className="text-[11px] text-slate-400">
                          範圍 {z.colSpan}×{z.rowSpan} 格・高度 {Math.round(z.depthCm * 10)} mm
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteZone(z.id);
                      }}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                      title="刪除此分區"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 右：編輯選中分區 */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          {selectedZone ? (
            <div className="space-y-2.5 text-xs">
              <div className="font-semibold text-cyan-200">編輯選中分區</div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">底砂材質</span>
                  <select
                    value={selectedZone.type}
                    onChange={(e) => {
                      const nextType = e.target.value as SubstrateType;
                      updateSelectedZone({
                        type: nextType,
                        customName: SUBSTRATE_META[nextType].label,
                        depthCm: nextType === 'bare' ? 0 : selectedZone.depthCm || 1.0,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                  >
                    {(Object.keys(SUBSTRATE_META) as SubstrateType[]).map((t) => (
                      <option key={t} value={t}>
                        {SUBSTRATE_META[t].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">厚度（mm / 公分）</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={150}
                      step={1}
                      value={Math.round(selectedZone.depthCm * 10)}
                      onChange={(e) =>
                        updateSelectedZone({
                          depthCm: Number((Math.max(0, Number(e.target.value)) / 10).toFixed(1)),
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                    />
                    <span className="shrink-0 text-slate-400">mm</span>
                  </div>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-slate-400">品牌／自訂名稱（例：Suisaku 水作 日本鼠魚專用川砂）</span>
                <input
                  type="text"
                  value={selectedZone.customName}
                  onChange={(e) => updateSelectedZone({ customName: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                />
              </label>

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">起點欄</span>
                  <input
                    type="number"
                    min={0}
                    max={cols - 1}
                    value={selectedZone.col}
                    onChange={(e) => {
                      const col = Math.max(0, Math.min(cols - 1, Number(e.target.value)));
                      updateSelectedZone({ col, colSpan: Math.min(selectedZone.colSpan, cols - col) });
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-center"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">佔幾欄</span>
                  <input
                    type="number"
                    min={1}
                    max={cols - selectedZone.col}
                    value={selectedZone.colSpan}
                    onChange={(e) =>
                      updateSelectedZone({
                        colSpan: Math.max(1, Math.min(cols - selectedZone.col, Number(e.target.value))),
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-center"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">起點列</span>
                  <input
                    type="number"
                    min={0}
                    max={rows - 1}
                    value={selectedZone.row}
                    onChange={(e) => {
                      const row = Math.max(0, Math.min(rows - 1, Number(e.target.value)));
                      updateSelectedZone({ row, rowSpan: Math.min(selectedZone.rowSpan, rows - row) });
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-center"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">佔幾列</span>
                  <input
                    type="number"
                    min={1}
                    max={rows - selectedZone.row}
                    value={selectedZone.rowSpan}
                    onChange={(e) =>
                      updateSelectedZone({
                        rowSpan: Math.max(1, Math.min(rows - selectedZone.row, Number(e.target.value))),
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-center"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center py-8 text-xs text-slate-500">
              點選任一底砂分區，或於上方畫布拖曳框選建立新分區
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
