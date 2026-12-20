import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  Layers,
  MousePointerClick,
  PaintBucket,
  Redo2,
  Square,
  Undo2,
} from 'lucide-react';
import type { SubstrateGrid, TankProject } from '../types/aquarium';
import { SUBSTRATE_META } from '../utils/calculations';
import {
  cloneSubstrateGrid,
  computeConnectedRegions,
  createPresetGrid,
  getBrushFootprint,
  getFloodFillCells,
  getTankSubstrateGrid,
  isGridEqual,
  type ComputedSubstrateRegion,
  type GridCoord,
  type PaintableSubstrateType,
} from '../utils/substrateGrid';

interface SubstrateGridEditorProps {
  tank: TankProject;
  onChangeGrid: (grid: SubstrateGrid) => void;
}

type EditorTool = 'brush' | 'rect' | 'bucket' | 'eraser' | 'select';
type BrushSize = 1 | 2 | 3;

const PAINTABLE_MATERIALS: PaintableSubstrateType[] = [
  'american_silica',
  'cory_river_sand',
  'aqua_soil',
  'oiso_gravel',
  'white_sand',
];

const DEFAULT_BRAND_BY_MATERIAL: Record<PaintableSubstrateType, string> = {
  american_silica: '美國矽砂（顆粒偏粗）',
  cory_river_sand: 'Suisaku 水作 日本鼠魚專用川砂',
  aqua_soil: 'ADA / 水草黑土',
  oiso_gravel: '天然大磯砂',
  white_sand: '化妝細白砂',
};

const MAX_HISTORY = 40;

export const SubstrateGridEditor: React.FC<SubstrateGridEditorProps> = ({
  tank,
  onChangeGrid,
}) => {
  const cols = tank.substrateGridCols || 16;
  const rows = tank.substrateGridRows || 10;

  // 由 tank 取得目前有效格子地圖（若為舊資料會自動由矩形遷移）
  const persistedGrid = useMemo(() => getTankSubstrateGrid(tank), [tank]);

  // 本機繪圖中草稿（拖曳筆刷／矩形時即時預覽，放開滑鼠才送出持久化，零卡頓）
  const [draftGrid, setDraftGrid] = useState<SubstrateGrid | null>(null);
  const activeGrid = draftGrid ?? persistedGrid;

  // Undo / Redo 歷史堆疊
  const [past, setPast] = useState<SubstrateGrid[]>([]);
  const [future, setFuture] = useState<SubstrateGrid[]>([]);
  const prevTankIdRef = useRef(tank.id);

  useEffect(() => {
    if (prevTankIdRef.current !== tank.id) {
      prevTankIdRef.current = tank.id;
      setPast([]);
      setFuture([]);
      setDraftGrid(null);
      setSelectedRegionId(null);
    }
  }, [tank.id]);

  // 編輯工具狀態
  const [tool, setTool] = useState<EditorTool>('brush');
  const [brushSize, setBrushSize] = useState<BrushSize>(1);
  const [paintMaterial, setPaintMaterial] = useState<PaintableSubstrateType>('american_silica');
  const [paintThickness, setPaintThickness] = useState<number>(1.0);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);

  // 互動狀態：滑鼠懸停格、拖曳起點與目前格
  const [hoverCell, setHoverCell] = useState<GridCoord | null>(null);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [rectStart, setRectStart] = useState<GridCoord | null>(null);
  const [rectEnd, setRectEnd] = useState<GridCoord | null>(null);
  const strokeBeforeRef = useRef<SubstrateGrid | null>(null);
  const draftGridRef = useRef<SubstrateGrid | null>(null);
  draftGridRef.current = draftGrid;

  // 即時透過 Flood Fill 計算連通分區
  const regions = useMemo(
    () => computeConnectedRegions(activeGrid, tank.lengthCm, tank.widthCm),
    [activeGrid, tank.lengthCm, tank.widthCm]
  );

  // 快速反查每個格子屬於哪個分區
  const cellToRegionId = useMemo(() => {
    const map = new Map<string, string>();
    for (const reg of regions) {
      for (const c of reg.cells) {
        map.set(`${c.row},${c.col}`, reg.id);
      }
    }
    return map;
  }, [regions]);

  const selectedRegion: ComputedSubstrateRegion | null = useMemo(
    () => regions.find((r) => r.id === selectedRegionId) ?? null,
    [regions, selectedRegionId]
  );

  // 計算裸缸統計
  const bareStats = useMemo(() => {
    const total = rows * cols;
    const filled = regions.reduce((sum, r) => sum + r.cellCount, 0);
    const bareCells = Math.max(0, total - filled);
    const cellArea = (tank.lengthCm * tank.widthCm) / Math.max(1, total);
    return {
      bareCells,
      bareAreaCm2: Math.round(bareCells * cellArea),
    };
  }, [regions, rows, cols, tank.lengthCm, tank.widthCm]);

  // 提交新格子地圖並推入 Undo 歷史
  const commitGridChange = useCallback(
    (nextGrid: SubstrateGrid, previousOverride?: SubstrateGrid) => {
      const prev = previousOverride ?? persistedGrid;
      if (isGridEqual(prev, nextGrid)) return;
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), cloneSubstrateGrid(prev)]);
      setFuture([]);
      onChangeGrid(nextGrid);
    },
    [persistedGrid, onChangeGrid]
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const target = prevPast[prevPast.length - 1];
      setFuture((f) => [cloneSubstrateGrid(persistedGrid), ...f.slice(0, MAX_HISTORY - 1)]);
      onChangeGrid(target);
      return prevPast.slice(0, -1);
    });
  }, [persistedGrid, onChangeGrid]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const target = prevFuture[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cloneSubstrateGrid(persistedGrid)]);
      onChangeGrid(target);
      return prevFuture.slice(1);
    });
  }, [persistedGrid, onChangeGrid]);

  // 支援 Ctrl/Cmd+Z 復原與 Ctrl/Cmd+Shift+Z / Ctrl+Y 重做
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // 在草稿上套用筆刷或橡皮擦
  const paintBrushAt = (base: SubstrateGrid, row: number, col: number, erase: boolean): SubstrateGrid => {
    const next = cloneSubstrateGrid(base);
    const footprint = getBrushFootprint(row, col, brushSize, rows, cols);
    const val = erase
      ? null
      : {
          materialId: paintMaterial,
          thickness: Number(Math.max(0.1, paintThickness).toFixed(2)),
          customName: DEFAULT_BRAND_BY_MATERIAL[paintMaterial],
        };
    for (const pt of footprint) {
      next[pt.row][pt.col] = val ? { ...val } : null;
    }
    return next;
  };

  // 全域放開滑鼠：結束筆刷或矩形拖曳並提交歷史
  useEffect(() => {
    if (!isPointerDown) return;
    const onWindowPointerUp = () => {
      setIsPointerDown(false);
      if (tool === 'rect' && rectStart && rectEnd) {
        const minR = Math.min(rectStart.row, rectEnd.row);
        const maxR = Math.max(rectStart.row, rectEnd.row);
        const minC = Math.min(rectStart.col, rectEnd.col);
        const maxC = Math.max(rectStart.col, rectEnd.col);
        const next = cloneSubstrateGrid(persistedGrid);
        for (let r = minR; r <= maxR; r++) {
          for (let c = minC; c <= maxC; c++) {
            next[r][c] = {
              materialId: paintMaterial,
              thickness: Number(Math.max(0.1, paintThickness).toFixed(2)),
              customName: DEFAULT_BRAND_BY_MATERIAL[paintMaterial],
            };
          }
        }
        commitGridChange(next);
        setRectStart(null);
        setRectEnd(null);
      } else if ((tool === 'brush' || tool === 'eraser') && draftGridRef.current) {
        const finalGrid = draftGridRef.current;
        const before = strokeBeforeRef.current ?? persistedGrid;
        setDraftGrid(null);
        strokeBeforeRef.current = null;
        commitGridChange(finalGrid, before);
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp);
    return () => window.removeEventListener('pointerup', onWindowPointerUp);
  }, [isPointerDown, tool, rectStart, rectEnd, persistedGrid, paintMaterial, paintThickness, commitGridChange]);

  const handleCellPointerDown = (row: number, col: number, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();

    if (tool === 'select') {
      const regId = cellToRegionId.get(`${row},${col}`) ?? null;
      setSelectedRegionId(regId);
      return;
    }

    if (tool === 'bucket') {
      const targets = getFloodFillCells(persistedGrid, row, col);
      const next = cloneSubstrateGrid(persistedGrid);
      for (const pt of targets) {
        next[pt.row][pt.col] = {
          materialId: paintMaterial,
          thickness: Number(Math.max(0.1, paintThickness).toFixed(2)),
          customName: DEFAULT_BRAND_BY_MATERIAL[paintMaterial],
        };
      }
      commitGridChange(next);
      return;
    }

    if (tool === 'rect') {
      setIsPointerDown(true);
      setRectStart({ row, col });
      setRectEnd({ row, col });
      return;
    }

    // 筆刷或橡皮擦
    setIsPointerDown(true);
    strokeBeforeRef.current = cloneSubstrateGrid(persistedGrid);
    const updated = paintBrushAt(persistedGrid, row, col, tool === 'eraser');
    setDraftGrid(updated);
  };

  const handleCellPointerEnter = (row: number, col: number) => {
    setHoverCell({ row, col });
    if (!isPointerDown) return;

    if (tool === 'rect') {
      setRectEnd({ row, col });
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      setDraftGrid((prev) => paintBrushAt(prev ?? persistedGrid, row, col, tool === 'eraser'));
    }
  };

  // 滑鼠移過格子時的即時預覽範圍（Set of "row,col"）
  const previewCellSet = useMemo(() => {
    const set = new Set<string>();
    if (tool === 'rect' && isPointerDown && rectStart && rectEnd) {
      const minR = Math.min(rectStart.row, rectEnd.row);
      const maxR = Math.max(rectStart.row, rectEnd.row);
      const minC = Math.min(rectStart.col, rectEnd.col);
      const maxC = Math.max(rectStart.col, rectEnd.col);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          set.add(`${r},${c}`);
        }
      }
      return set;
    }
    if (!hoverCell) return set;

    if (tool === 'brush' || tool === 'eraser') {
      for (const pt of getBrushFootprint(hoverCell.row, hoverCell.col, brushSize, rows, cols)) {
        set.add(`${pt.row},${pt.col}`);
      }
    } else if (tool === 'rect') {
      set.add(`${hoverCell.row},${hoverCell.col}`);
    } else if (tool === 'bucket') {
      for (const pt of getFloodFillCells(activeGrid, hoverCell.row, hoverCell.col)) {
        set.add(`${pt.row},${pt.col}`);
      }
    }
    return set;
  }, [tool, isPointerDown, rectStart, rectEnd, hoverCell, brushSize, rows, cols, activeGrid]);

  // 整區修改選中分區的材質、厚度或品牌名稱
  const updateSelectedRegion = (patch: {
    materialId?: PaintableSubstrateType;
    thickness?: number;
    customName?: string;
  }) => {
    if (!selectedRegion) return;
    const next = cloneSubstrateGrid(persistedGrid);
    const nextMat = patch.materialId ?? selectedRegion.materialId;
    const nextThick =
      patch.thickness !== undefined
        ? Number(Math.max(0.1, patch.thickness).toFixed(2))
        : selectedRegion.thickness;
    const nextName = patch.customName !== undefined ? patch.customName : selectedRegion.customName;

    for (const pt of selectedRegion.cells) {
      next[pt.row][pt.col] = {
        materialId: nextMat,
        thickness: nextThick,
        customName: nextName || undefined,
      };
    }
    commitGridChange(next);
  };

  // 清空選中分區為裸缸
  const clearSelectedRegion = () => {
    if (!selectedRegion) return;
    const next = cloneSubstrateGrid(persistedGrid);
    for (const pt of selectedRegion.cells) {
      next[pt.row][pt.col] = null;
    }
    commitGridChange(next);
    setSelectedRegionId(null);
  };

  // 三個快速配置按鈕（直接寫入格子地圖，支援復原）
  const applyPreset = (mode: 'ratio37' | 'split50' | 'single') => {
    const next = createPresetGrid(mode, cols, rows);
    commitGridChange(next);
    setSelectedRegionId(null);
  };

  return (
    <div className="space-y-4">
      {/* 標題與三個快速配置按鈕 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-cyan-200 flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-cyan-400" />
            底砂分布上視圖（{cols}×{rows} 格子地圖・支援任意不規則形狀）
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            相同材質與厚度相連會自動合併分區並繪製外輪廓；可用筆刷、矩形、油漆桶或橡皮擦自由繪製（支援 Ctrl/Cmd+Z 復原）。
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('ratio37')}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-500/20 border border-slate-700 transition"
          >
            套用 3:7 雙底砂
          </button>
          <button
            type="button"
            onClick={() => applyPreset('split50')}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-500/20 border border-slate-700 transition"
          >
            對半雙底砂
          </button>
          <button
            type="button"
            onClick={() => applyPreset('single')}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-500/20 border border-slate-700 transition"
          >
            全缸單一底砂
          </button>
        </div>
      </div>

      {/* 格子上方編輯工具列 */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-2.5 text-xs">
        {/* 繪圖工具按鈕 */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-950/90 p-1 border border-slate-800">
          {(
            [
              { id: 'brush', label: '筆刷', icon: Brush },
              { id: 'rect', label: '矩形', icon: Square },
              { id: 'bucket', label: '油漆桶', icon: PaintBucket },
              { id: 'eraser', label: '橡皮擦', icon: Eraser },
              { id: 'select', label: '選區', icon: MousePointerClick },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  active
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* 筆刷大小（1×1 / 2×2 / 3×3） */}
        {(tool === 'brush' || tool === 'eraser') && (
          <div className="flex items-center gap-1 rounded-xl bg-slate-950/90 px-2 py-1 border border-slate-800">
            <span className="text-[11px] text-slate-400 mr-0.5">大小</span>
            {([1, 2, 3] as BrushSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBrushSize(sz)}
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition ${
                  brushSize === sz
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {sz}×{sz}
              </button>
            ))}
          </div>
        )}

        {/* 材質與厚度選擇（筆刷／矩形／油漆桶模式） */}
        {tool !== 'eraser' && tool !== 'select' && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-950/90 px-2 py-1 border border-slate-800">
            <span className="text-[11px] text-slate-400">材質</span>
            <div className="flex items-center gap-1">
              {PAINTABLE_MATERIALS.map((m) => {
                const meta = SUBSTRATE_META[m];
                const active = paintMaterial === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaintMaterial(m)}
                    title={meta.label}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] border transition ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 font-semibold'
                        : 'border-slate-700/70 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm border border-white/30"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="hidden md:inline">{meta.label.split('（')[0]}</span>
                  </button>
                );
              })}
            </div>
            <label className="inline-flex items-center gap-1 pl-1.5 border-l border-slate-800 text-[11px] text-slate-400">
              厚度
              <input
                type="number"
                min={0.2}
                max={12}
                step={0.1}
                value={paintThickness}
                onChange={(e) => setPaintThickness(Math.max(0.1, Number(e.target.value) || 1.0))}
                className="w-14 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center text-xs text-slate-100"
              />
              cm
            </label>
          </div>
        )}

        {/* 復原 / 重做 */}
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={past.length === 0}
            title="復原 (Ctrl/Cmd+Z)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition"
          >
            <Undo2 className="h-3.5 w-3.5" />
            復原
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="重做 (Ctrl/Cmd+Shift+Z)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition"
          >
            <Redo2 className="h-3.5 w-3.5" />
            重做
          </button>
        </div>
      </div>

      {/* 上視圖互動格線畫布 */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3 select-none">
        <div className="mb-1.5 flex justify-between text-[11px] text-slate-400">
          <span>↑ 後景（缸背・過濾器與水妖精側）</span>
          <span>
            {tank.lengthCm} × {tank.widthCm} cm（每格約{' '}
            {(tank.lengthCm / cols).toFixed(1)} × {(tank.widthCm / rows).toFixed(1)} cm）
          </span>
        </div>

        <div
          className="relative w-full overflow-hidden rounded-xl border border-cyan-500/35 bg-slate-950 touch-none"
          style={{ aspectRatio: `${tank.lengthCm} / ${tank.widthCm}` }}
          onPointerLeave={() => setHoverCell(null)}
        >
          {/* 16×10 格子底層（內部格線極淡化） */}
          <div
            className="grid h-full w-full"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: rows }).map((_, r) =>
              Array.from({ length: cols }).map((__, c) => {
                const cell = activeGrid[r]?.[c] ?? null;
                const meta = cell ? SUBSTRATE_META[cell.materialId] : null;
                const key = `${r},${c}`;
                const isPreview = previewCellSet.has(key);
                const previewBg =
                  tool === 'eraser'
                    ? 'rgba(244, 63, 94, 0.36)'
                    : `${SUBSTRATE_META[paintMaterial].color}aa`;

                return (
                  <div
                    key={key}
                    onPointerDown={(e) => handleCellPointerDown(r, c, e)}
                    onPointerEnter={() => handleCellPointerEnter(r, c)}
                    className={`relative border-[0.5px] border-white/[0.05] ${
                      tool === 'select' ? 'cursor-pointer' : 'cursor-crosshair'
                    }`}
                    style={{
                      backgroundColor: meta ? meta.color : '#0b1420',
                      backgroundImage: meta
                        ? `radial-gradient(${meta.secondaryColor}55 1px, transparent 1px)`
                        : 'radial-gradient(rgba(148,163,184,0.12) 1px, transparent 1px)',
                      backgroundSize: '7px 7px',
                    }}
                  >
                    {isPreview && (
                      <div
                        className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-cyan-300/90"
                        style={{ backgroundColor: previewBg }}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* 外輪廓虛線描邊層（每個連通分區僅繪製最外緣，L 形就畫出 L 形虛線框） */}
          <svg
            viewBox={`0 0 ${cols} ${rows}`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {regions.map((reg) => {
              const isSelected = reg.id === selectedRegionId;
              return (
                <g key={reg.id}>
                  {reg.outlineSegments.map((seg, idx) => (
                    <line
                      key={idx}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={isSelected ? '#22d3ee' : 'rgba(255, 255, 255, 0.78)'}
                      strokeWidth={isSelected ? 0.11 : 0.065}
                      strokeDasharray={isSelected ? '0.24 0.14' : '0.20 0.16'}
                      strokeLinecap="round"
                    />
                  ))}
                </g>
              );
            })}
          </svg>

          {/* 區域標籤層（永遠置於該區面積最寬敞的核心格 labelCell，點標籤可選中整區） */}
          <div className="pointer-events-none absolute inset-0">
            {regions.map((reg) => {
              const meta = SUBSTRATE_META[reg.materialId];
              const isSelected = reg.id === selectedRegionId;
              const leftPct = ((reg.labelCell.col + 0.5) / cols) * 100;
              const topPct = ((reg.labelCell.row + 0.5) / rows) * 100;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRegionId(reg.id);
                  }}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`pointer-events-auto absolute max-w-[140px] truncate rounded-md px-2 py-0.5 text-[11px] font-bold shadow-md backdrop-blur-sm border transition ${
                    isSelected
                      ? 'bg-cyan-500/90 text-slate-950 border-white ring-2 ring-cyan-300/60'
                      : 'bg-slate-950/75 text-white border-white/25 hover:bg-slate-900/95'
                  }`}
                >
                  {meta.label.split('（')[0]} · {Math.round(reg.thickness * 10)}mm
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
          <span>↓ 前景（觀賞面玻璃）</span>
          <span>
            已計算 {regions.length} 個連通分區
            {bareStats.bareCells > 0 ? ` · 裸缸 ${bareStats.bareCells} 格（${bareStats.bareAreaCm2} cm²）` : ''}
          </span>
        </div>
      </div>

      {/* 即時計算出來的分區清單（顯示材質、厚度、格數、面積，無起點欄列） */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-300">
          連通分區清單（點選任一分區可整區修改材質、厚度或品牌名稱）
        </div>
        {regions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-4 py-3 text-xs text-slate-400">
            目前為全裸缸，請使用上方「筆刷」、「矩形」或「油漆桶」工具繪製底砂分區。
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {regions.map((reg, idx) => {
              const meta = SUBSTRATE_META[reg.materialId];
              const isSelected = reg.id === selectedRegionId;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setSelectedRegionId(reg.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left text-xs transition ${
                    isSelected
                      ? 'border-cyan-400 bg-cyan-500/15 shadow-sm shadow-cyan-500/20'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-5 w-5 shrink-0 rounded-md border border-white/25"
                      style={{ backgroundColor: meta.color }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">
                        分區 #{idx + 1} · {meta.label}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {reg.customName || '未填寫品牌'}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-semibold text-cyan-300">
                      {reg.thickness} cm（{Math.round(reg.thickness * 10)} mm）
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {reg.cellCount} 格 · {reg.areaCm2} cm²（{reg.ratioPercent}%）
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 整區屬性編輯面板 */}
      {selectedRegion && (
        <div className="rounded-2xl border border-cyan-500/35 bg-slate-900/90 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-cyan-300">
              整區編輯：{SUBSTRATE_META[selectedRegion.materialId].label}（共 {selectedRegion.cellCount}{' '}
              格 / {selectedRegion.areaCm2} cm²）
            </span>
            <button
              type="button"
              onClick={clearSelectedRegion}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 transition"
            >
              <Eraser className="h-3.5 w-3.5" />
              清回裸缸
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">整區底砂材質</span>
              <select
                value={selectedRegion.materialId}
                onChange={(e) => {
                  const nextMat = e.target.value as PaintableSubstrateType;
                  updateSelectedRegion({
                    materialId: nextMat,
                    customName: DEFAULT_BRAND_BY_MATERIAL[nextMat],
                  });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
              >
                {PAINTABLE_MATERIALS.map((k) => (
                  <option key={k} value={k}>
                    {SUBSTRATE_META[k].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">整區厚度 (cm，10mm = 1.0)</span>
              <input
                type="number"
                min={0.1}
                max={12}
                step={0.1}
                value={selectedRegion.thickness}
                onChange={(e) =>
                  updateSelectedRegion({ thickness: Math.max(0.1, Number(e.target.value) || 0.1) })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">品牌／自訂名稱</span>
              <input
                type="text"
                value={selectedRegion.customName}
                onChange={(e) => updateSelectedRegion({ customName: e.target.value })}
                placeholder="例：Suisaku 日本鼠魚專用川砂"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
