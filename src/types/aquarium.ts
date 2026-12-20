// 魚缸造型：直角缸 / 前彎角缸
export type TankShape = 'rect' | 'curved';

// 底砂種類
export type SubstrateType =
  | 'aqua_soil'
  | 'american_silica'
  | 'cory_river_sand'
  | 'oiso_gravel'
  | 'white_sand'
  | 'bare';

export interface SubstrateZone {
  id: string;
  label: string; // 例如：左區、右區、鼠魚河道
  type: SubstrateType;
  customName: string; // 例如：Suisaku 水作 日本鼠魚專用川砂
  depthCm: number; // 公分（例如 10mm = 1.0cm）
  ratioPercent: number; // 佔總底面積比例 (0-100)，供摘要顯示
  // 舊版矩形上視圖座標（僅供舊資料向後相容遷移使用）
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

/** 單一底砂格子的資料（null 代表裸缸無底砂） */
export interface SubstrateCell {
  materialId: Exclude<SubstrateType, 'bare'>;
  thickness: number; // 底砂厚度（公分，例如 1.0 cm）
  customName?: string; // 品牌或自訂名稱（例如：Suisaku 水作 日本鼠魚專用川砂）
}

/** 16×10 二維格子地圖：[row][col]，null 代表裸缸 */
export type SubstrateGrid = (SubstrateCell | null)[][];

export interface LightingSlot {
  id: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface TankProject {
  id: string;
  name: string;
  brandModel: string;
  shape: TankShape;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  glassThicknessMm: number;
  waterMarginCm: number; // 水位距離缸頂的留白公分數（預設 2.0 cm）
  setupDate: string; // YYYY-MM-DD
  substrateGridCols: number; // 上視圖橫向格數（預設 16）
  substrateGridRows: number; // 上視圖縱向格數（預設 10）
  substrateGrid?: SubstrateGrid; // 新版二維格子地圖（優先使用）
  substrates: SubstrateZone[]; // 舊版矩形分區（保留作資料遷移與向下相容）
  lightingSchedule: LightingSlot[];
  feedPresets: string[]; // 常用飼料名稱
  notes?: string;
}

export type EquipmentCategory =
  | 'tank'
  | 'filter'
  | 'air_pump'
  | 'lighting'
  | 'heater'
  | 'cooling'
  | 'other';

export interface EquipmentPlacement {
  showIn3D: boolean;
  visualType: 'sponge_filter' | 'hob_filter' | 'heater' | 'none';
  positionX: number; // 0 (左) ~ 1 (右)
  positionZ: number; // 0 (後景缸背) ~ 1 (前景觀賞面)
  positionY?: number; // 0 (底部) ~ 1 (水面下)，供加溫棒等使用
  tiltDeg?: number; // 傾斜角度（度），供加溫棒斜放
  scale?: number; // 縮放比例 0.5 ~ 2.0
}

export interface EquipmentItem {
  id: string;
  tankId: string;
  category: EquipmentCategory;
  name: string;
  brandModel: string;
  specs: string;
  dimensions?: string;
  purchaseDate: string; // YYYY-MM-DD
  price: number;
  notes?: string;
  placement?: EquipmentPlacement;
}

export type PlantVisualStyle =
  | 'stem'
  | 'rosette'
  | 'carpet'
  | 'moss'
  | 'floating'
  | 'driftwood'
  | 'rock'
  | 'cave';

export type PlantZone = 'foreground' | 'midground' | 'background' | 'floating';

export interface PlantItem {
  id: string;
  tankId: string;
  name: string;
  style: PlantVisualStyle;
  zone: PlantZone;
  positionX: number; // 0 (最左) ~ 1 (最右)
  positionZ?: number; // 0 (後景缸背) ~ 1 (前景觀賞面)
  scale?: number; // 大小縮放 0.5 ~ 2.0
  rotationDeg?: number; // 水平旋轉角度 0 ~ 360
  count: number;
  status: 'thriving' | 'normal' | 'melting' | 'algae_issue';
  addedDate: string;
  price?: number;
  notes?: string;
}

export type LivestockCategory =
  | 'cory'
  | 'tetra'
  | 'rasbora'
  | 'top_fish'
  | 'round_fish'
  | 'shrimp'
  | 'snail';

export type LivestockStatus =
  | 'healthy'
  | 'sick'
  | 'breeding'
  | 'quarantine'
  | 'deceased';

export interface LivestockItem {
  id: string;
  tankId: string;
  species: string;
  category: LivestockCategory;
  colorHex: string;
  count: number;
  status: LivestockStatus;
  addedDate: string;
  price?: number;
  notes?: string;
}

export type LogType =
  | 'feeding'
  | 'water_change'
  | 'gravel_vac'
  | 'filter_maintenance'
  | 'algae'
  | 'water_test'
  | 'lighting_change'
  | 'livestock_event'
  | 'photo_note';

export type AlgaeSeverity = 'none' | 'mild' | 'moderate' | 'severe';

export interface CareLog {
  id: string;
  tankId: string;
  type: LogType;
  timestamp: string; // ISO string
  notes?: string;
  photoIds?: string[];

  // 餵食紀錄
  feedName?: string;
  feedAmount?: string;

  // 換水紀錄
  waterChangeLiters?: number;
  waterChangePercent?: number;
  waterDropCm?: number;
  addedConditioner?: boolean;
  addedBacteria?: boolean;

  // 抽底砂紀錄
  gravelVacScope?: 'partial' | 'full';

  // 過濾器維護
  equipmentId?: string;
  equipmentName?: string;
  filterAction?: 'rinse_sponge' | 'replace_sponge' | 'rinse_media' | 'clean_impeller';

  // 玻璃與水藻狀態
  algaeSeverity?: AlgaeSeverity;
  algaeTypes?: string[];
  scrapedGlass?: boolean;
  lightingHoursAtTime?: number;

  // 水質檢測
  temperatureC?: number;
  ph?: number;
  ammonia?: number;
  nitrite?: number;
  nitrate?: number;
  gh?: number;
  kh?: number;
  tds?: number;

  // 燈光時數變更
  lightingSummary?: string;
  lightingTotalHours?: number;

  // 生物狀態紀錄
  livestockName?: string;
  livestockStatus?: LivestockStatus;
}

export type ExpenseCategory =
  | 'hardware'
  | 'substrate_hardscape'
  | 'livestock'
  | 'plants'
  | 'consumables';

export interface ExpenseItem {
  id: string;
  tankId: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  title: string;
  amount: number;
  notes?: string;
  linkedEquipmentId?: string;
}

export type PhotoTag = 'full_tank' | 'livestock' | 'plants' | 'algae' | 'equipment' | 'other';

export interface PhotoRecord {
  id: string;
  tankId: string;
  createdAt: string; // ISO string
  caption: string;
  tag: PhotoTag;
  dataUrl: string; // 支援壓縮後的 base64 dataUrl 或靜態路徑
}

export interface AquariumDatabaseSnapshot {
  version: number;
  exportedAt: string;
  tanks: TankProject[];
  equipment: EquipmentItem[];
  plants: PlantItem[];
  livestock: LivestockItem[];
  logs: CareLog[];
  expenses: ExpenseItem[];
  photos: PhotoRecord[];
}
