import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  Camera,
  Clock,
  Columns2,
  Cpu,
  Download,
  Droplets,
  Filter,
  Fish,
  FlaskConical,
  Grid,
  History,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  Upload,
  Utensils,
  Wallet,
  Waves,
} from 'lucide-react';
import type {
  AquariumDatabaseSnapshot,
  CareLog,
  EquipmentItem,
  ExpenseItem,
  LightingSlot,
  LivestockItem,
  LogType,
  PhotoRecord,
  PlantItem,
  SubstrateGrid,
  TankProject,
} from './types/aquarium';
import { loadSnapshot, resetToSeedData, saveSnapshot } from './db/aquariumDb';
import {
  calculateLightingHours,
  calculateTankVolumes,
  daysSince,
  formatCurrency,
  formatLightingSummary,
} from './utils/calculations';
import { Aquarium3DViewer, type CompanionTankScene } from './components/Aquarium3DViewer';
import { SceneLayoutControls } from './components/SceneLayoutControls';
import { SubstrateGridEditor } from './components/SubstrateGridEditor';
import { QuickLogModal } from './components/QuickLogModal';
import { TimelinePanel } from './components/TimelinePanel';
import { BiotaPanel } from './components/BiotaPanel';
import { HardwareLightingPanel } from './components/HardwareLightingPanel';
import { FinancePanel } from './components/FinancePanel';
import { TankEditorModal } from './components/TankEditorModal';

type StageMode = '3d' | 'top_grid' | 'photo';
type MainTab = 'timeline' | 'substrate' | 'biota' | 'hardware' | 'finance';

export default function App() {
  const [db, setDb] = useState<AquariumDatabaseSnapshot | null>(null);
  const [activeTankId, setActiveTankId] = useState<string>('');
  const [stageMode, setStageMode] = useState<StageMode>('3d');
  const [activeTab, setActiveTab] = useState<MainTab>('timeline');
  const [showDualTanks, setShowDualTanks] = useState<boolean>(true);
  const [companionSide, setCompanionSide] = useState<'left' | 'right'>('left');

  const [quickLogType, setQuickLogType] = useState<LogType | null>(null);
  const [editingTank, setEditingTank] = useState<TankProject | 'new' | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    loadSnapshot().then((data) => {
      setDb(data);
      setActiveTankId(data.tanks[0]?.id || '');
    });
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const commitDb = (updater: (prev: AquariumDatabaseSnapshot) => AquariumDatabaseSnapshot) => {
    setDb((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveSnapshot(next);
      return next;
    });
  };

  const currentTank = useMemo(
    () => db?.tanks.find((t) => t.id === activeTankId) || db?.tanks[0] || null,
    [db, activeTankId]
  );

  const tankEquipment = useMemo(
    () => (db && currentTank ? db.equipment.filter((e) => e.tankId === currentTank.id) : []),
    [db, currentTank]
  );

  const tankPlants = useMemo(
    () => (db && currentTank ? db.plants.filter((p) => p.tankId === currentTank.id) : []),
    [db, currentTank]
  );

  const tankLivestock = useMemo(
    () => (db && currentTank ? db.livestock.filter((l) => l.tankId === currentTank.id) : []),
    [db, currentTank]
  );

  const tankLogs = useMemo(
    () => (db && currentTank ? db.logs.filter((l) => l.tankId === currentTank.id) : []),
    [db, currentTank]
  );

  const tankExpenses = useMemo(
    () => (db && currentTank ? db.expenses.filter((e) => e.tankId === currentTank.id) : []),
    [db, currentTank]
  );

  const tankPhotos = useMemo(
    () =>
      db && currentTank
        ? db.photos
            .filter((p) => p.tankId === currentTank.id)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        : [],
    [db, currentTank]
  );

  // 雙缸並排設定：找出另一缸作為旁缸（預設副缸在左、主缸在右）
  const companionScene = useMemo<CompanionTankScene | null>(() => {
    if (!db || !currentTank || !showDualTanks || db.tanks.length < 2) return null;
    const otherTank = db.tanks.find((t) => t.id !== currentTank.id);
    if (!otherTank) return null;
    return {
      tank: otherTank,
      equipment: db.equipment.filter((e) => e.tankId === otherTank.id),
      plants: db.plants.filter((p) => p.tankId === otherTank.id),
      livestock: db.livestock.filter((l) => l.tankId === otherTank.id),
      side: companionSide,
    };
  }, [db, currentTank, showDualTanks, companionSide]);

  if (!db || !currentTank) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-cyan-300">
        載入本機魚缸資料庫中...
      </div>
    );
  }

  const volumes = calculateTankVolumes(currentTank);
  const lightingHours = calculateLightingHours(currentTank.lightingSchedule);
  const tankSpend = tankExpenses.reduce((sum, e) => sum + e.amount, 0);
  const totalSpendAll = db.expenses.reduce((sum, e) => sum + e.amount, 0);
  const setupDays = daysSince(currentTank.setupDate);

  const lastWaterChange = [...tankLogs]
    .filter((l) => l.type === 'water_change')
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
  const lastFilterClean = [...tankLogs]
    .filter((l) => l.type === 'filter_maintenance')
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];

  const wcDays = daysSince(lastWaterChange?.timestamp);
  const filterDays = daysSince(lastFilterClean?.timestamp);

  // 更新新版 16×10 底砂格子地圖
  const handleSubstrateGridChange = (grid: SubstrateGrid) => {
    commitDb((prev) => ({
      ...prev,
      tanks: prev.tanks.map((t) => (t.id === currentTank.id ? { ...t, substrateGrid: grid } : t)),
    }));
  };

  // 更新燈光時段並留下歷史紀錄
  const handleLightingUpdate = (slots: LightingSlot[]) => {
    const hrs = calculateLightingHours(slots);
    const summary = formatLightingSummary(slots);
    const log: CareLog = {
      id: `log-${Date.now()}`,
      tankId: currentTank.id,
      type: 'lighting_change',
      timestamp: new Date().toISOString(),
      lightingSummary: summary,
      lightingTotalHours: hrs,
      notes: `更新每日開燈時段為 ${summary}（共 ${hrs} 小時）`,
    };
    commitDb((prev) => ({
      ...prev,
      tanks: prev.tanks.map((t) =>
        t.id === currentTank.id ? { ...t, lightingSchedule: slots } : t
      ),
      logs: [log, ...prev.logs],
    }));
    showToast(`已儲存燈光排程（每日 ${hrs} 小時）`);
  };

  // 儲存日常紀錄與照片
  const handleSaveLog = (log: CareLog, newPhotos: PhotoRecord[]) => {
    commitDb((prev) => ({
      ...prev,
      logs: [log, ...prev.logs],
      photos: [...newPhotos, ...prev.photos],
    }));
    setQuickLogType(null);
    showToast('已儲存日常紀錄至本機資料庫');
  };

  // 新增／編輯魚缸
  const handleSaveTank = (savedTank: TankProject) => {
    commitDb((prev) => {
      const exists = prev.tanks.some((t) => t.id === savedTank.id);
      return {
        ...prev,
        tanks: exists
          ? prev.tanks.map((t) => (t.id === savedTank.id ? savedTank : t))
          : [...prev.tanks, savedTank],
      };
    });
    setActiveTankId(savedTank.id);
    setEditingTank(null);
    showToast('魚缸專案已更新');
  };

  // 新增硬體設備並同步記帳
  const handleAddEquipment = (item: EquipmentItem) => {
    const exp: ExpenseItem | null =
      item.price > 0
        ? {
            id: `exp-${Date.now()}`,
            tankId: item.tankId,
            date: item.purchaseDate,
            category: 'hardware',
            title: `${item.brandModel}（${item.name}）`,
            amount: item.price,
            linkedEquipmentId: item.id,
          }
        : null;
    commitDb((prev) => ({
      ...prev,
      equipment: [...prev.equipment, item],
      expenses: exp ? [exp, ...prev.expenses] : prev.expenses,
    }));
    showToast('已新增硬體設備並同步寫入花費帳本');
  };

  // 匯出 JSON 本機備份
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aquarium-care-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下載本機 JSON 備份檔');
  };

  // 匯入 JSON 備份還原
  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AquariumDatabaseSnapshot;
      if (!parsed.tanks || !Array.isArray(parsed.tanks)) {
        alert('備份檔案格式不正確');
        return;
      }
      await saveSnapshot(parsed);
      setDb(parsed);
      setActiveTankId(parsed.tanks[0]?.id || '');
      showToast('已成功還原備份資料');
    } catch {
      alert('無法解析備份檔案');
    }
  };

  const handleResetDemo = async () => {
    if (!confirm('確定要恢復成初期雙缸預設資料嗎？（目前未備份的新增紀錄會被覆蓋）')) return;
    const fresh = await resetToSeedData();
    setDb(fresh);
    setActiveTankId(fresh.tanks[0]?.id || '');
    showToast('已恢復為初期雙缸預設資料');
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-[#071423] to-slate-950 text-slate-100 pb-16">
      {/* 頂部導覽列 */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-teal-500 text-slate-950 shadow-lg shadow-cyan-500/20">
              <Fish className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-100">
                水境日誌 <span className="text-cyan-400 font-semibold text-xs">Aquarium Care</span>
              </h1>
              <p className="text-[11px] text-slate-400">
                3D 立體魚缸・底砂上視圖分區・本機離線資料庫
              </p>
            </div>
          </div>

          {/* 備份與重置操作 */}
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200 transition"
              title="下載 JSON 備份（第三階段將支援自動同步至 Google 雲端硬碟）"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">匯出備份</span>
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200 transition">
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">匯入還原</span>
              <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1.5 text-slate-400 hover:text-amber-300 transition"
              title="重設為初期雙缸預設資料"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 多缸專案切換列 */}
        <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 pb-3">
          {db.tanks.map((t) => {
            const isSel = t.id === currentTank.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTankId(t.id)}
                className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                  isSel
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 shadow shadow-cyan-500/10'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {t.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setEditingTank('new')}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-dashed border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:border-cyan-400 hover:text-cyan-200 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            新增魚缸專案
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-5">
        {/* 主舞台：3D 立體魚缸 / 2D 底砂上視圖 / 最新實拍切換 */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-100">{currentTank.name}</h2>
                <button
                  type="button"
                  onClick={() => setEditingTank(currentTank)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  <Settings2 className="h-3 w-3" />
                  編輯尺寸
                </button>
              </div>
              <p className="text-xs text-slate-400">
                {currentTank.brandModel}・開缸日 {currentTank.setupDate}
                {setupDays !== null ? `（已運行 ${setupDays} 天）` : ''}
              </p>
            </div>

            {/* 視圖切換按鈕與雙缸並排控制 */}
            <div className="flex flex-wrap items-center gap-2">
              {stageMode === '3d' && db.tanks.length >= 2 && (
                <div className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/30 bg-slate-900/90 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowDualTanks((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                      showDualTanks
                        ? 'bg-indigo-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    {showDualTanks ? '雙缸並排中' : '顯示雙缸'}
                  </button>
                  {showDualTanks && (
                    <button
                      type="button"
                      onClick={() =>
                        setCompanionSide((s) => (s === 'left' ? 'right' : 'left'))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-indigo-200 hover:bg-indigo-500/25 transition"
                      title="切換旁缸擺放於左側或右側"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      {companionSide === 'left' ? '旁缸在左' : '旁缸在右'}
                    </button>
                  )}
                </div>
              )}

              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setStageMode('3d')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                    stageMode === '3d'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  3D 立體缸
                </button>
                <button
                  type="button"
                  onClick={() => setStageMode('top_grid')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                    stageMode === 'top_grid'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                  底砂上視圖
                </button>
                <button
                  type="button"
                  onClick={() => setStageMode('photo')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                    stageMode === 'photo'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  最新實拍 ({tankPhotos.length})
                </button>
              </div>
            </div>
          </div>

          {stageMode === '3d' && (
            <div className="space-y-2.5">
              <Aquarium3DViewer
                tank={currentTank}
                equipment={tankEquipment}
                plants={tankPlants}
                livestock={tankLivestock}
                companion={companionScene}
                onUpdatePlantLayout={(plantId, patch) => {
                  commitDb((prev) => ({
                    ...prev,
                    plants: prev.plants.map((p) =>
                      p.id === plantId ? { ...p, ...patch } : p
                    ),
                  }));
                }}
                onUpdateEquipmentPlacement={(eqId, placement) => {
                  commitDb((prev) => ({
                    ...prev,
                    equipment: prev.equipment.map((e) =>
                      e.id === eqId ? { ...e, placement } : e
                    ),
                  }));
                }}
                onQuickAddPlant={(item) => {
                  commitDb((prev) => ({
                    ...prev,
                    plants: [...prev.plants, item],
                  }));
                  showToast(`已放置「${item.name}」，可直接在 3D 缸內拖曳擺位`);
                }}
                onDeletePlant={(plantId) => {
                  commitDb((prev) => ({
                    ...prev,
                    plants: prev.plants.filter((p) => p.id !== plantId),
                  }));
                  showToast('已從魚缸移除該造景');
                }}
              />
              <SceneLayoutControls
                equipment={tankEquipment}
                plants={tankPlants}
                onUpdateEquipmentPlacement={(eqId, placement) => {
                  commitDb((prev) => ({
                    ...prev,
                    equipment: prev.equipment.map((e) =>
                      e.id === eqId ? { ...e, placement } : e
                    ),
                  }));
                }}
                onUpdatePlantLayout={(plantId, patch) => {
                  commitDb((prev) => ({
                    ...prev,
                    plants: prev.plants.map((p) =>
                      p.id === plantId ? { ...p, ...patch } : p
                    ),
                  }));
                }}
              />
            </div>
          )}

          {stageMode === 'top_grid' && (
            <div className="rounded-2xl border border-cyan-500/20 bg-slate-900/50 p-4">
              <SubstrateGridEditor
                tank={currentTank}
                onChangeGrid={handleSubstrateGridChange}
              />
            </div>
          )}

          {stageMode === 'photo' && (
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
              {tankPhotos.length > 0 ? (
                <div className="relative">
                  <img
                    src={tankPhotos[0].dataUrl}
                    alt={tankPhotos[0].caption}
                    className="h-72 sm:h-88 w-full object-contain bg-black"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/90 px-4 py-2.5 text-xs">
                    <span className="text-slate-200">{tankPhotos[0].caption}</span>
                    <button
                      type="button"
                      onClick={() => setQuickLogType('photo_note')}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/30"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      拍新照片
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-400 text-sm">
                  <p>本缸尚未上傳實拍照片</p>
                  <button
                    type="button"
                    onClick={() => setQuickLogType('photo_note')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950"
                  >
                    <Camera className="h-4 w-4" />
                    立即拍照／上傳現況
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 關鍵指標卡片（4 格） */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Droplets className="h-3.5 w-3.5 text-cyan-400" />
              水量與底砂
            </div>
            <div className="mt-1 text-lg font-extrabold text-cyan-300">
              淨水 {volumes.netLiters} L
            </div>
            <div className="text-[11px] text-slate-400">
              滿水 {volumes.grossLiters}L・平均底砂 {Math.round(volumes.avgSubstrateDepthCm * 10)} mm
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              每日燈光排程
            </div>
            <div className="mt-1 text-lg font-extrabold text-amber-300">
              {lightingHours} 小時 / 日
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {formatLightingSummary(currentTank.lightingSchedule)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Clock className="h-3.5 w-3.5 text-indigo-400" />
              換水與洗濾棉追蹤
            </div>
            <div className="mt-1 text-sm font-bold text-slate-100">
              換水：{wcDays !== null ? `${wcDays} 天前` : '尚未紀錄'}
            </div>
            <div className="text-[11px] text-slate-400">
              洗濾棉：{filterDays !== null ? `${filterDays} 天前` : '尚未紀錄'}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              本缸累計花費
            </div>
            <div className="mt-1 text-lg font-extrabold text-emerald-300">
              {formatCurrency(tankSpend)}
            </div>
            <div className="text-[11px] text-slate-400">
              全專案合計 {formatCurrency(totalSpendAll)}
            </div>
          </div>
        </section>

        {/* 快速日常養護動作列 */}
        <section className="rounded-2xl border border-cyan-500/20 bg-slate-900/70 p-3.5">
          <div className="mb-2.5 text-xs font-semibold text-slate-400">快速日常紀錄</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              { type: 'feeding' as LogType, label: '餵食紀錄', icon: <Utensils className="h-4 w-4 text-amber-300" /> },
              { type: 'water_change' as LogType, label: '換水計算', icon: <Droplets className="h-4 w-4 text-cyan-300" /> },
              { type: 'gravel_vac' as LogType, label: '抽底砂', icon: <Waves className="h-4 w-4 text-sky-300" /> },
              { type: 'filter_maintenance' as LogType, label: '洗濾棉', icon: <Filter className="h-4 w-4 text-indigo-300" /> },
              { type: 'algae' as LogType, label: '水藻／刮缸', icon: <Sparkles className="h-4 w-4 text-emerald-300" /> },
              { type: 'water_test' as LogType, label: '水質檢測', icon: <FlaskConical className="h-4 w-4 text-violet-300" /> },
              { type: 'photo_note' as LogType, label: '拍照紀錄', icon: <Camera className="h-4 w-4 text-teal-300" /> },
            ].map((btn) => (
              <button
                key={btn.type}
                type="button"
                onClick={() => setQuickLogType(btn.type)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:border-cyan-400/60 hover:bg-cyan-500/10 transition"
              >
                {btn.icon}
                {btn.label}
              </button>
            ))}
          </div>
        </section>

        {/* 主分頁切換列 */}
        <section className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800 pb-2">
            {[
              { id: 'timeline' as MainTab, label: '日常時間軸', icon: <History className="h-4 w-4" /> },
              { id: 'substrate' as MainTab, label: '底砂上視圖分區', icon: <Grid className="h-4 w-4" /> },
              { id: 'biota' as MainTab, label: '活體與水草', icon: <Fish className="h-4 w-4" /> },
              { id: 'hardware' as MainTab, label: '硬體與燈光排程', icon: <Cpu className="h-4 w-4" /> },
              { id: 'finance' as MainTab, label: '花費記帳', icon: <Wallet className="h-4 w-4" /> },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'timeline' && (
            <TimelinePanel
              logs={tankLogs}
              photos={tankPhotos}
              onDeleteLog={(id) => {
                commitDb((prev) => ({
                  ...prev,
                  logs: prev.logs.filter((l) => l.id !== id),
                }));
                showToast('已刪除該筆紀錄');
              }}
            />
          )}

          {activeTab === 'substrate' && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              <SubstrateGridEditor
                tank={currentTank}
                onChangeGrid={handleSubstrateGridChange}
              />
            </div>
          )}

          {activeTab === 'biota' && (
            <BiotaPanel
              tankId={currentTank.id}
              livestock={tankLivestock}
              plants={tankPlants}
              onAddLivestock={(item, price) => {
                const exp: ExpenseItem | null =
                  price && price > 0
                    ? {
                        id: `exp-${Date.now()}`,
                        tankId: item.tankId,
                        date: item.addedDate,
                        category: 'livestock',
                        title: `${item.species} × ${item.count}`,
                        amount: price,
                      }
                    : null;
                commitDb((prev) => ({
                  ...prev,
                  livestock: [...prev.livestock, item],
                  expenses: exp ? [exp, ...prev.expenses] : prev.expenses,
                }));
                showToast(`已加入 ${item.species}（同步更新 3D 魚缸）`);
              }}
              onUpdateLivestock={(id, patch) => {
                commitDb((prev) => ({
                  ...prev,
                  livestock: prev.livestock.map((l) => (l.id === id ? { ...l, ...patch } : l)),
                }));
              }}
              onDeleteLivestock={(id) => {
                commitDb((prev) => ({
                  ...prev,
                  livestock: prev.livestock.filter((l) => l.id !== id),
                }));
              }}
              onAddPlant={(item, price) => {
                const exp: ExpenseItem | null =
                  price && price > 0
                    ? {
                        id: `exp-${Date.now()}`,
                        tankId: item.tankId,
                        date: item.addedDate,
                        category: 'plants',
                        title: item.name,
                        amount: price,
                      }
                    : null;
                commitDb((prev) => ({
                  ...prev,
                  plants: [...prev.plants, item],
                  expenses: exp ? [exp, ...prev.expenses] : prev.expenses,
                }));
                showToast(`已加入 ${item.name}（同步更新 3D 魚缸）`);
              }}
              onDeletePlant={(id) => {
                commitDb((prev) => ({
                  ...prev,
                  plants: prev.plants.filter((p) => p.id !== id),
                }));
              }}
            />
          )}

          {activeTab === 'hardware' && (
            <HardwareLightingPanel
              key={currentTank.id}
              tank={currentTank}
              equipment={tankEquipment}
              onUpdateLighting={handleLightingUpdate}
              onAddEquipment={handleAddEquipment}
              onDeleteEquipment={(id) => {
                commitDb((prev) => ({
                  ...prev,
                  equipment: prev.equipment.filter((e) => e.id !== id),
                }));
              }}
            />
          )}

          {activeTab === 'finance' && (
            <FinancePanel
              currentTank={currentTank}
              allTanks={db.tanks}
              tankExpenses={tankExpenses}
              allExpenses={db.expenses}
              onAddExpense={(item) => {
                commitDb((prev) => ({
                  ...prev,
                  expenses: [item, ...prev.expenses],
                }));
                showToast('已新增花費紀錄');
              }}
              onDeleteExpense={(id) => {
                commitDb((prev) => ({
                  ...prev,
                  expenses: prev.expenses.filter((e) => e.id !== id),
                }));
              }}
            />
          )}
        </section>
      </main>

      {/* 快速新增紀錄彈窗 */}
      {quickLogType && (
        <QuickLogModal
          tank={currentTank}
          equipment={tankEquipment}
          initialType={quickLogType}
          onClose={() => setQuickLogType(null)}
          onSave={handleSaveLog}
        />
      )}

      {/* 新建／編輯魚缸彈窗 */}
      {editingTank && (
        <TankEditorModal
          initialTank={editingTank === 'new' ? undefined : editingTank}
          onClose={() => setEditingTank(null)}
          onSave={handleSaveTank}
        />
      )}

      {/* 輕量提示吐司 */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-cyan-400/40 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-cyan-200 shadow-xl backdrop-blur">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
