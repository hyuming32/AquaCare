import type { LightingSlot, SubstrateType, TankProject } from '../types/aquarium';

export const SUBSTRATE_META: Record<
  SubstrateType,
  { label: string; color: string; secondaryColor: string; grainScale: number }
> = {
  aqua_soil: {
    label: '黑土（水草泥）',
    color: '#2c2926',
    secondaryColor: '#1d1b19',
    grainScale: 1.2,
  },
  american_silica: {
    label: '美國矽砂',
    color: '#b8a890',
    secondaryColor: '#6f6254',
    grainScale: 1.5,
  },
  cory_river_sand: {
    label: '鼠魚細川砂',
    color: '#e8dcc2',
    secondaryColor: '#d2c09d',
    grainScale: 0.6,
  },
  oiso_gravel: {
    label: '大磯砂',
    color: '#737673',
    secondaryColor: '#4c4f4c',
    grainScale: 1.8,
  },
  white_sand: {
    label: '化妝白細砂',
    color: '#f1efe7',
    secondaryColor: '#dfdcd0',
    grainScale: 0.5,
  },
  bare: {
    label: '裸缸（無底砂）',
    color: '#1e293b',
    secondaryColor: '#0f172a',
    grainScale: 0,
  },
};

export const ALGAE_TYPE_OPTIONS = [
  '玻璃綠塵藻',
  '綠斑藻',
  '褐藻',
  '黑毛藻',
  '絲藻',
  '鹿角藻',
  '藍綠藻',
];

/**
 * 計算魚缸總滿水容積與扣除玻璃、底砂、留白後的實際淨水量（公升）
 */
export function calculateTankVolumes(tank: TankProject) {
  const glassCm = (tank.glassThicknessMm || 0) / 10;
  const innerLength = Math.max(1, tank.lengthCm - glassCm * 2);
  const innerWidth = Math.max(1, tank.widthCm - glassCm * 2);
  const innerHeight = Math.max(1, tank.heightCm - glassCm);

  // 外部尺寸估算滿水容量
  const grossLiters = (tank.lengthCm * tank.widthCm * tank.heightCm) / 1000;

  // 依照上視圖方格精算每一格底砂厚度（後覆蓋前）
  const cols = tank.substrateGridCols || 16;
  const rows = tank.substrateGridRows || 10;
  const cellDepths = new Array<number>(cols * rows).fill(0);

  for (const z of tank.substrates) {
    const depth = z.type === 'bare' ? 0 : Math.max(0, z.depthCm);
    const rStart = Math.max(0, Math.min(rows, z.row ?? 0));
    const rEnd = Math.max(rStart, Math.min(rows, (z.row ?? 0) + (z.rowSpan ?? rows)));
    const cStart = Math.max(0, Math.min(cols, z.col ?? 0));
    const cEnd = Math.max(cStart, Math.min(cols, (z.col ?? 0) + (z.colSpan ?? cols)));
    for (let r = rStart; r < rEnd; r++) {
      for (let c = cStart; c < cEnd; c++) {
        cellDepths[r * cols + c] = depth;
      }
    }
  }

  const totalDepth = cellDepths.reduce((acc, d) => acc + d, 0);
  const avgSubstrateDepthCm = cellDepths.length > 0 ? totalDepth / cellDepths.length : 0;

  const effectiveWaterHeightCm = Math.max(
    1,
    innerHeight - avgSubstrateDepthCm - (tank.waterMarginCm ?? 2)
  );
  const netLiters = (innerLength * innerWidth * effectiveWaterHeightCm) / 1000;
  const litersPerCmHeight = (innerLength * innerWidth) / 1000;

  return {
    grossLiters: round1(grossLiters),
    netLiters: round1(netLiters),
    avgSubstrateDepthCm: round1(avgSubstrateDepthCm),
    effectiveWaterHeightCm: round1(effectiveWaterHeightCm),
    litersPerCmHeight: round2(litersPerCmHeight),
  };
}

/**
 * 換水三向換算：由百分比計算公升與水位下降公分
 */
export function waterChangeFromPercent(tank: TankProject, percent: number) {
  const { netLiters, effectiveWaterHeightCm } = calculateTankVolumes(tank);
  const clamped = Math.max(0, Math.min(100, percent));
  return {
    percent: round1(clamped),
    liters: round1((netLiters * clamped) / 100),
    dropCm: round1((effectiveWaterHeightCm * clamped) / 100),
  };
}

/**
 * 換水三向換算：由水位下降公分計算公升與百分比
 */
export function waterChangeFromDropCm(tank: TankProject, dropCm: number) {
  const { netLiters, effectiveWaterHeightCm, litersPerCmHeight } = calculateTankVolumes(tank);
  const clamped = Math.max(0, Math.min(effectiveWaterHeightCm, dropCm));
  const liters = clamped * litersPerCmHeight;
  const percent = netLiters > 0 ? (liters / netLiters) * 100 : 0;
  return {
    percent: round1(percent),
    liters: round1(liters),
    dropCm: round1(clamped),
  };
}

/**
 * 換水三向換算：由公升數計算百分比與水位下降公分
 */
export function waterChangeFromLiters(tank: TankProject, liters: number) {
  const { netLiters, litersPerCmHeight } = calculateTankVolumes(tank);
  const clamped = Math.max(0, Math.min(netLiters, liters));
  const percent = netLiters > 0 ? (clamped / netLiters) * 100 : 0;
  const dropCm = litersPerCmHeight > 0 ? clamped / litersPerCmHeight : 0;
  return {
    percent: round1(percent),
    liters: round1(clamped),
    dropCm: round1(dropCm),
  };
}

/**
 * 計算每日總開燈時數（小時）
 */
export function calculateLightingHours(slots: LightingSlot[]): number {
  let totalMinutes = 0;
  for (const slot of slots) {
    const [sh, sm] = slot.startTime.split(':').map(Number);
    const [eh, em] = slot.endTime.split(':').map(Number);
    if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(eh) || Number.isNaN(em)) {
      continue;
    }
    let diff = eh * 60 + em - (sh * 60 + sm);
    if (diff < 0) diff += 24 * 60;
    totalMinutes += diff;
  }
  return round1(totalMinutes / 60);
}

export function formatLightingSummary(slots: LightingSlot[]): string {
  if (!slots.length) return '未設定開燈時段';
  return slots.map((s) => `${s.startTime}–${s.endTime}`).join('、');
}

export function daysSince(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = Date.now() - target;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${h}:${min}`;
}

export function formatCurrency(amount: number): string {
  return `NT$ ${Math.round(amount).toLocaleString('zh-TW')}`;
}

/**
 * 壓縮使用者上傳的照片以節省本機 IndexedDB 空間
 */
export async function compressImageFile(file: File, maxDimension = 1400, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
