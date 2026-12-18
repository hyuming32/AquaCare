import React, { useState } from 'react';
import {
  Camera,
  Droplets,
  Filter,
  FlaskConical,
  Lightbulb,
  Sparkles,
  Trash2,
  Utensils,
  Waves,
} from 'lucide-react';
import type { CareLog, LogType, PhotoRecord } from '../types/aquarium';
import { formatDateTime } from '../utils/calculations';

interface TimelinePanelProps {
  logs: CareLog[];
  photos: PhotoRecord[];
  onDeleteLog: (id: string) => void;
}

const LOG_META: Record<LogType, { label: string; color: string; icon: React.ReactNode }> = {
  feeding: { label: '餵食', color: 'text-amber-300 bg-amber-500/15 border-amber-400/30', icon: <Utensils className="h-3.5 w-3.5" /> },
  water_change: { label: '換水', color: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/30', icon: <Droplets className="h-3.5 w-3.5" /> },
  gravel_vac: { label: '抽底砂', color: 'text-sky-300 bg-sky-500/15 border-sky-400/30', icon: <Waves className="h-3.5 w-3.5" /> },
  filter_maintenance: { label: '過濾維護', color: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30', icon: <Filter className="h-3.5 w-3.5" /> },
  algae: { label: '玻璃水藻', color: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30', icon: <Sparkles className="h-3.5 w-3.5" /> },
  water_test: { label: '水質檢測', color: 'text-violet-300 bg-violet-500/15 border-violet-400/30', icon: <FlaskConical className="h-3.5 w-3.5" /> },
  lighting_change: { label: '燈光調整', color: 'text-yellow-300 bg-yellow-500/15 border-yellow-400/30', icon: <Lightbulb className="h-3.5 w-3.5" /> },
  livestock_event: { label: '活體狀態', color: 'text-rose-300 bg-rose-500/15 border-rose-400/30', icon: <Sparkles className="h-3.5 w-3.5" /> },
  photo_note: { label: '拍照紀錄', color: 'text-teal-300 bg-teal-500/15 border-teal-400/30', icon: <Camera className="h-3.5 w-3.5" /> },
};

const FILTER_ACTION_LABELS: Record<string, string> = {
  rinse_sponge: '清洗過濾棉（原棉洗淨）',
  replace_sponge: '更換全新過濾棉',
  rinse_media: '沖洗培菌濾材',
  clean_impeller: '清潔馬達與管路',
};

const ALGAE_SEVERITY_LABELS: Record<string, string> = {
  none: '無藻清澈',
  mild: '輕微薄藻',
  moderate: '中等明顯',
  severe: '嚴重爆藻',
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({ logs, photos, onDeleteLog }) => {
  const [filterType, setFilterType] = useState<'all' | LogType>('all');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const sortedLogs = [...logs]
    .filter((l) => filterType === 'all' || l.type === filterType)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const photoMap = new Map(photos.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      {/* 篩選列 */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFilterType('all')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            filterType === 'all'
              ? 'bg-cyan-500 text-slate-950'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
          }`}
        >
          全部紀錄 ({logs.length})
        </button>
        {(
          ['feeding', 'water_change', 'gravel_vac', 'filter_maintenance', 'algae', 'water_test', 'photo_note'] as LogType[]
        ).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilterType(t)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filterType === t
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {LOG_META[t].label}
          </button>
        ))}
      </div>

      {/* 紀錄清單 */}
      {sortedLogs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 py-12 text-center text-sm text-slate-500">
          目前還沒有符合條件的紀錄，點選上方快捷按鈕馬上新增第一筆！
        </div>
      ) : (
        <div className="space-y-3">
          {sortedLogs.map((log) => {
            const meta = LOG_META[log.type];
            const attachedPhotos = (log.photoIds || [])
              .map((pid) => photoMap.get(pid))
              .filter((p): p is PhotoRecord => Boolean(p));

            return (
              <div
                key={log.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.color}`}
                    >
                      {meta.icon}
                      {meta.label}
                    </span>
                    <span className="text-xs text-slate-400">{formatDateTime(log.timestamp)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteLog(log.id)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                    title="刪除此筆紀錄"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* 結構化細節 */}
                <div className="mt-2.5 space-y-1 text-sm text-slate-200">
                  {log.type === 'feeding' && (
                    <p>
                      飼料：<strong className="text-amber-200">{log.feedName}</strong>
                      {log.feedAmount && <span className="text-slate-400">（{log.feedAmount}）</span>}
                    </p>
                  )}

                  {log.type === 'water_change' && (
                    <p>
                      換水 <strong className="text-cyan-300">{log.waterChangeLiters} 公升</strong>
                      （約 {log.waterChangePercent}%，水位下降 {log.waterDropCm} cm）
                      {log.addedConditioner && (
                        <span className="ml-2 rounded bg-cyan-500/15 px-1.5 py-0.5 text-xs text-cyan-200">
                          ＋水穩
                        </span>
                      )}
                      {log.addedBacteria && (
                        <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-200">
                          ＋硝化菌
                        </span>
                      )}
                    </p>
                  )}

                  {log.type === 'gravel_vac' && (
                    <p>
                      執行範圍：<strong>{log.gravelVacScope === 'full' ? '全缸抽底砂' : '局部抽底砂'}</strong>
                    </p>
                  )}

                  {log.type === 'filter_maintenance' && (
                    <p>
                      設備：<strong className="text-indigo-200">{log.equipmentName}</strong>・
                      {FILTER_ACTION_LABELS[log.filterAction || 'rinse_sponge']}
                    </p>
                  )}

                  {log.type === 'algae' && (
                    <div className="space-y-1">
                      <p>
                        狀態：<strong className="text-emerald-300">{ALGAE_SEVERITY_LABELS[log.algaeSeverity || 'mild']}</strong>
                        {log.scrapedGlass && (
                          <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-200">
                            已刮除缸壁
                          </span>
                        )}
                        {log.lightingHoursAtTime !== undefined && (
                          <span className="ml-2 text-xs text-amber-300">
                            （當時開燈 {log.lightingHoursAtTime} hr/日）
                          </span>
                        )}
                      </p>
                      {log.algaeTypes && log.algaeTypes.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {log.algaeTypes.map((at) => (
                            <span
                              key={at}
                              className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300"
                            >
                              {at}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {log.type === 'water_test' && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {log.temperatureC !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">水溫 {log.temperatureC}℃</span>
                      )}
                      {log.ph !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">pH {log.ph}</span>
                      )}
                      {log.ammonia !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">NH3 {log.ammonia} ppm</span>
                      )}
                      {log.nitrite !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">NO2 {log.nitrite} ppm</span>
                      )}
                      {log.nitrate !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">NO3 {log.nitrate} ppm</span>
                      )}
                      {log.tds !== undefined && (
                        <span className="rounded-lg bg-slate-800 px-2.5 py-1">TDS {log.tds} ppm</span>
                      )}
                    </div>
                  )}

                  {log.type === 'lighting_change' && (
                    <p>
                      開燈時段調整為 <strong className="text-yellow-200">{log.lightingSummary}</strong>
                      （每日共 {log.lightingTotalHours} 小時）
                    </p>
                  )}

                  {log.notes && <p className="text-slate-300 leading-relaxed">{log.notes}</p>}
                </div>

                {/* 附加照片縮圖 */}
                {attachedPhotos.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {attachedPhotos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setLightboxUrl(p.dataUrl)}
                        className="group relative h-24 w-32 overflow-hidden rounded-xl border border-slate-700"
                      >
                        <img
                          src={p.dataUrl}
                          alt={p.caption}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 大圖檢視 */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur"
        >
          <img
            src={lightboxUrl}
            alt="放大檢視"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl border border-slate-700 object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
