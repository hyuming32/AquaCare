import React, { useState } from 'react';
import {
  Camera,
  Droplets,
  Filter,
  FlaskConical,
  Sparkles,
  Utensils,
  Waves,
  X,
} from 'lucide-react';
import type {
  AlgaeSeverity,
  CareLog,
  EquipmentItem,
  LogType,
  PhotoRecord,
  PhotoTag,
  TankProject,
} from '../types/aquarium';
import {
  ALGAE_TYPE_OPTIONS,
  calculateLightingHours,
  calculateTankVolumes,
  compressImageFile,
  waterChangeFromDropCm,
  waterChangeFromLiters,
  waterChangeFromPercent,
} from '../utils/calculations';

interface QuickLogModalProps {
  tank: TankProject;
  equipment: EquipmentItem[];
  initialType: LogType;
  onClose: () => void;
  onSave: (log: CareLog, newPhotos: PhotoRecord[]) => void;
}

const LOG_TABS: Array<{ type: LogType; label: string; icon: React.ReactNode }> = [
  { type: 'feeding', label: '餵食', icon: <Utensils className="h-3.5 w-3.5" /> },
  { type: 'water_change', label: '換水', icon: <Droplets className="h-3.5 w-3.5" /> },
  { type: 'gravel_vac', label: '抽底砂', icon: <Waves className="h-3.5 w-3.5" /> },
  { type: 'filter_maintenance', label: '洗濾棉', icon: <Filter className="h-3.5 w-3.5" /> },
  { type: 'algae', label: '水藻/刮缸', icon: <Sparkles className="h-3.5 w-3.5" /> },
  { type: 'water_test', label: '水質檢測', icon: <FlaskConical className="h-3.5 w-3.5" /> },
  { type: 'photo_note', label: '拍照紀錄', icon: <Camera className="h-3.5 w-3.5" /> },
];

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  tank,
  equipment,
  initialType,
  onClose,
  onSave,
}) => {
  const [logType, setLogType] = useState<LogType>(initialType);
  const [notes, setNotes] = useState('');

  // 餵食
  const [feedName, setFeedName] = useState(tank.feedPresets[0] || '沉底飼料');
  const [feedAmount, setFeedAmount] = useState('適量（2分鐘內吃完）');

  // 換水三向精算
  const volumes = calculateTankVolumes(tank);
  const defaultWc = waterChangeFromPercent(tank, 33.3);
  const [wcPercent, setWcPercent] = useState<number>(defaultWc.percent);
  const [wcLiters, setWcLiters] = useState<number>(defaultWc.liters);
  const [wcDropCm, setWcDropCm] = useState<number>(defaultWc.dropCm);
  const [addedConditioner, setAddedConditioner] = useState(true);
  const [addedBacteria, setAddedBacteria] = useState(false);

  // 抽底砂
  const [gravelScope, setGravelScope] = useState<'partial' | 'full'>('partial');

  // 過濾器維護
  const filterEquipments = equipment.filter(
    (e) => e.category === 'filter' || e.category === 'air_pump'
  );
  const [selectedEqId, setSelectedEqId] = useState(filterEquipments[0]?.id || '');
  const [filterAction, setFilterAction] = useState<
    'rinse_sponge' | 'replace_sponge' | 'rinse_media' | 'clean_impeller'
  >('rinse_sponge');

  // 玻璃水藻
  const [algaeSeverity, setAlgaeSeverity] = useState<AlgaeSeverity>('mild');
  const [algaeTypes, setAlgaeTypes] = useState<string[]>(['玻璃綠塵藻']);
  const [scrapedGlass, setScrapedGlass] = useState(true);
  const lightingHours = calculateLightingHours(tank.lightingSchedule);

  // 水質檢測
  const [tempC, setTempC] = useState('25');
  const [ph, setPh] = useState('');
  const [ammonia, setAmmonia] = useState('');
  const [nitrite, setNitrite] = useState('');
  const [nitrate, setNitrate] = useState('');
  const [tds, setTds] = useState('');

  // 附加照片
  const [photoTag, setPhotoTag] = useState<PhotoTag>(
    initialType === 'algae' ? 'algae' : 'full_tank'
  );
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);

  const handlePercentChange = (val: number) => {
    const res = waterChangeFromPercent(tank, val);
    setWcPercent(res.percent);
    setWcLiters(res.liters);
    setWcDropCm(res.dropCm);
  };

  const handleDropChange = (val: number) => {
    const res = waterChangeFromDropCm(tank, val);
    setWcPercent(res.percent);
    setWcLiters(res.liters);
    setWcDropCm(res.dropCm);
  };

  const handleLitersChange = (val: number) => {
    const res = waterChangeFromLiters(tank, val);
    setWcPercent(res.percent);
    setWcLiters(res.liters);
    setWcDropCm(res.dropCm);
  };

  const toggleAlgaeType = (name: string) => {
    setAlgaeTypes((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setCompressing(true);
    try {
      const results: string[] = [];
      for (const file of Array.from(files)) {
        const dataUrl = await compressImageFile(file);
        results.push(dataUrl);
      }
      setPendingPhotos((prev) => [...prev, ...results]);
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();

    const createdPhotos: PhotoRecord[] = pendingPhotos.map((dataUrl, idx) => ({
      id: `photo-${Date.now()}-${idx}`,
      tankId: tank.id,
      createdAt: nowIso,
      caption: notes || `${LOG_TABS.find((t) => t.type === logType)?.label ?? '紀錄'}照片`,
      tag: photoTag,
      dataUrl,
    }));

    const baseLog: CareLog = {
      id: `log-${Date.now()}`,
      tankId: tank.id,
      type: logType,
      timestamp: nowIso,
      notes: notes.trim() || undefined,
      photoIds: createdPhotos.length ? createdPhotos.map((p) => p.id) : undefined,
    };

    if (logType === 'feeding') {
      baseLog.feedName = feedName;
      baseLog.feedAmount = feedAmount;
    } else if (logType === 'water_change') {
      baseLog.waterChangeLiters = wcLiters;
      baseLog.waterChangePercent = wcPercent;
      baseLog.waterDropCm = wcDropCm;
      baseLog.addedConditioner = addedConditioner;
      baseLog.addedBacteria = addedBacteria;
    } else if (logType === 'gravel_vac') {
      baseLog.gravelVacScope = gravelScope;
    } else if (logType === 'filter_maintenance') {
      const eq = filterEquipments.find((x) => x.id === selectedEqId);
      baseLog.equipmentId = eq?.id;
      baseLog.equipmentName = eq ? `${eq.name}（${eq.brandModel}）` : '過濾設備';
      baseLog.filterAction = filterAction;
    } else if (logType === 'algae') {
      baseLog.algaeSeverity = algaeSeverity;
      baseLog.algaeTypes = algaeTypes;
      baseLog.scrapedGlass = scrapedGlass;
      baseLog.lightingHoursAtTime = lightingHours;
    } else if (logType === 'water_test') {
      if (tempC) baseLog.temperatureC = Number(tempC);
      if (ph) baseLog.ph = Number(ph);
      if (ammonia) baseLog.ammonia = Number(ammonia);
      if (nitrite) baseLog.nitrite = Number(nitrite);
      if (nitrate) baseLog.nitrate = Number(nitrate);
      if (tds) baseLog.tds = Number(tds);
    }

    onSave(baseLog, createdPhotos);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* 標題列 */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-5 py-3.5 backdrop-blur">
          <div>
            <h3 className="text-base font-bold text-slate-100">新增日常養護紀錄</h3>
            <p className="text-xs text-slate-400">{tank.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 紀錄類型切換 */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 px-5 py-3">
          {LOG_TABS.map((tab) => {
            const active = logType === tab.type;
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => setLogType(tab.type)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          {/* 1. 餵食 */}
          {logType === 'feeding' && (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs text-slate-400">常用飼料快選</label>
                <div className="flex flex-wrap gap-1.5">
                  {tank.feedPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFeedName(preset)}
                      className={`rounded-full border px-3 py-1 text-xs transition ${
                        feedName === preset
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">飼料名稱</span>
                  <input
                    type="text"
                    required
                    value={feedName}
                    onChange={(e) => setFeedName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">份量與吃食反應</span>
                  <input
                    type="text"
                    value={feedAmount}
                    onChange={(e) => setFeedAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 2. 換水（含三向公升數計算器） */}
          {logType === 'water_change' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                本缸實際淨水量約 <strong className="text-cyan-300">{volumes.netLiters} 公升</strong>
                （水位每下降 1 公分 ≈ <strong>{volumes.litersPerCmHeight} 公升</strong>）
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '1/5 (20%)', pct: 20 },
                  { label: '1/4 (25%)', pct: 25 },
                  { label: '1/3 (33%)', pct: 33.3 },
                  { label: '1/2 (50%)', pct: 50 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => handlePercentChange(q.pct)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400 hover:text-cyan-200 transition"
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">換水公升數 (L)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={wcLiters}
                    onChange={(e) => handleLitersChange(Number(e.target.value))}
                    className="w-full rounded-xl border border-cyan-500/40 bg-slate-950 px-3 py-2 text-center font-semibold text-cyan-200"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">水位下降 (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={wcDropCm}
                    onChange={(e) => handleDropChange(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center font-semibold text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">換水比例 (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={wcPercent}
                    onChange={(e) => handlePercentChange(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center font-semibold text-slate-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addedConditioner}
                    onChange={(e) => setAddedConditioner(e.target.checked)}
                    className="rounded border-slate-600 accent-cyan-500"
                  />
                  已添加除氯水質穩定劑
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addedBacteria}
                    onChange={(e) => setAddedBacteria(e.target.checked)}
                    className="rounded border-slate-600 accent-cyan-500"
                  />
                  已補充硝化菌
                </label>
              </div>
            </div>
          )}

          {/* 3. 抽底砂 */}
          {logType === 'gravel_vac' && (
            <div className="space-y-2">
              <span className="text-xs text-slate-400">抽底砂範圍</span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'partial', label: '局部抽底砂（保留硝化菌）' },
                  { id: 'full', label: '全缸抽底砂清潔' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGravelScope(opt.id as 'partial' | 'full')}
                    className={`rounded-xl border p-3 text-xs font-medium transition ${
                      gravelScope === opt.id
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4. 過濾器／濾棉維護 */}
          {logType === 'filter_maintenance' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">維護設備（自動帶入本缸過濾硬體）</span>
                <select
                  value={selectedEqId}
                  onChange={(e) => setSelectedEqId(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  {filterEquipments.length === 0 ? (
                    <option value="">一般過濾器</option>
                  ) : (
                    filterEquipments.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.name} — {eq.brandModel}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <div className="space-y-1">
                <span className="text-xs text-slate-400">執行動作</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'rinse_sponge', label: '清洗過濾棉（原缸水揉洗）' },
                    { id: 'replace_sponge', label: '更換全新白棉／過濾棉' },
                    { id: 'rinse_media', label: '沖洗培菌濾材／陶瓷環' },
                    { id: 'clean_impeller', label: '清潔馬達軸心與管路' },
                  ].map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setFilterAction(act.id as typeof filterAction)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                        filterAction === act.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. 玻璃與水藻狀態 */}
          {logType === 'algae' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                目前本缸設定每日開燈 <strong>{lightingHours} 小時</strong>，系統將自動記錄此時數以利追蹤爆藻關聯。
              </div>

              <div>
                <span className="mb-1.5 block text-xs text-slate-400">藻類嚴重程度</span>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'none', label: '無藻清澈' },
                    { id: 'mild', label: '輕微薄藻' },
                    { id: 'moderate', label: '中等明顯' },
                    { id: 'severe', label: '嚴重爆藻' },
                  ].map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setAlgaeSeverity(lvl.id as AlgaeSeverity)}
                      className={`rounded-lg border py-2 text-xs font-medium transition ${
                        algaeSeverity === lvl.id
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs text-slate-400">觀察到的藻類類型（可多選）</span>
                <div className="flex flex-wrap gap-1.5">
                  {ALGAE_TYPE_OPTIONS.map((a) => {
                    const active = algaeTypes.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAlgaeType(a)}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400'
                        }`}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scrapedGlass}
                  onChange={(e) => setScrapedGlass(e.target.checked)}
                  className="rounded border-slate-600 accent-emerald-500"
                />
                本次已同步刮除玻璃缸壁水藻
              </label>
            </div>
          )}

          {/* 6. 水質檢測 */}
          {logType === 'water_test' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { label: '水溫 (℃)', value: tempC, setter: setTempC, placeholder: '25.0' },
                { label: '酸鹼值 (pH)', value: ph, setter: setPh, placeholder: '6.8' },
                { label: '氨 NH3/NH4 (ppm)', value: ammonia, setter: setAmmonia, placeholder: '0' },
                { label: '亞硝酸鹽 NO2 (ppm)', value: nitrite, setter: setNitrite, placeholder: '0' },
                { label: '硝酸鹽 NO3 (ppm)', value: nitrate, setter: setNitrate, placeholder: '10' },
                { label: 'TDS (ppm)', value: tds, setter: setTds, placeholder: '120' },
              ].map((field) => (
                <label key={field.label} className="space-y-1">
                  <span className="text-xs text-slate-400">{field.label}</span>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={field.placeholder}
                    value={field.value}
                    onChange={(e) => field.setter(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
              ))}
            </div>
          )}

          {/* 附加照片區（所有紀錄類型皆可附照） */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-cyan-400" />
                附加現場拍照／相簿照片（自動壓縮存本機）
              </span>
              <select
                value={photoTag}
                onChange={(e) => setPhotoTag(e.target.value as PhotoTag)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300"
              >
                <option value="full_tank">全缸全景</option>
                <option value="livestock">魚蝦特寫</option>
                <option value="plants">水草狀態</option>
                <option value="algae">玻璃水藻</option>
                <option value="equipment">設備濾棉</option>
                <option value="other">其他</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-600 py-3 text-xs text-slate-300 hover:border-cyan-400 hover:text-cyan-200 transition">
              <span>{compressing ? '壓縮處理照片中...' : '點擊開啟相機拍照或選擇圖片'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {pendingPhotos.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {pendingPhotos.map((src, idx) => (
                  <div key={idx} className="relative h-16 w-20 overflow-hidden rounded-lg border border-slate-700">
                    <img src={src} alt="預覽" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPendingPhotos((p) => p.filter((_, i) => i !== idx))}
                      className="absolute top-0.5 right-0.5 rounded-full bg-slate-950/80 p-0.5 text-slate-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 備註 */}
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">觀察備註</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="記錄魚隻反應、底砂髒污程度、或任何觀察細節..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={compressing}
              className="rounded-xl bg-cyan-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition"
            >
              儲存紀錄
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
