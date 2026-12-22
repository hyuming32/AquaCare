import type {
  SubstrateCell,
  SubstrateGrid,
  SubstrateType,
  SubstrateZone,
  TankProject,
} from '../types/aquarium';

export type PaintableSubstrateType = Exclude<SubstrateType, 'bare'>;

export interface GridCoord {
  row: number;
  col: number;
}

export interface OutlineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** 即時透過 Flood Fill 計算出來的連通底砂分區 */
export interface ComputedSubstrateRegion {
  id: string;
  materialId: PaintableSubstrateType;
  thickness: number;
  customName: string;
  cells: GridCoord[];
  cellCount: number;
  areaCm2: number;
  ratioPercent: number;
  /** 區域內距離邊界最遠的核心格，供放置標籤（確保落在不規則形狀內部） */
  labelCell: GridCoord;
  /** 沿格子邊緣走的外輪廓線段集合（以格子座標 0..cols, 0..rows 為單位） */
  outlineSegments: OutlineSegment[];
}

export const DEFAULT_GRID_COLS = 16;
export const DEFAULT_GRID_ROWS = 10;

export function createEmptyGrid(rows = DEFAULT_GRID_ROWS, cols = DEFAULT_GRID_COLS): SubstrateGrid {
  return Array.from({ length: rows }, () => Array<SubstrateCell | null>(cols).fill(null));
}

export function cloneSubstrateGrid(grid: SubstrateGrid): SubstrateGrid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

/**
 * 遷移函式：將舊版矩形分區陣列（SubstrateZone[]）轉為二維格子地圖（SubstrateGrid）
 * 後面的矩形覆蓋前面的；裸缸或厚度 <= 0 視為 null，確保既有資料不遺失。
 */
export function migrateZonesToGrid(
  zones: SubstrateZone[] | undefined,
  cols = DEFAULT_GRID_COLS,
  rows = DEFAULT_GRID_ROWS
): SubstrateGrid {
  const grid = createEmptyGrid(rows, cols);
  if (!zones || zones.length === 0) return grid;

  for (const z of zones) {
    const rStart = Math.max(0, Math.min(rows, z.row ?? 0));
    const rEnd = Math.max(rStart, Math.min(rows, (z.row ?? 0) + (z.rowSpan ?? rows)));
    const cStart = Math.max(0, Math.min(cols, z.col ?? 0));
    const cEnd = Math.max(cStart, Math.min(cols, (z.col ?? 0) + (z.colSpan ?? cols)));

    const isBare = z.type === 'bare' || (z.depthCm ?? 0) <= 0;
    const thickness = Number(Math.max(0.1, z.depthCm || 1.0).toFixed(2));

    for (let r = rStart; r < rEnd; r++) {
      for (let c = cStart; c < cEnd; c++) {
        grid[r][c] = isBare
          ? null
          : {
              materialId: z.type as PaintableSubstrateType,
              thickness,
              customName: z.customName || undefined,
            };
      }
    }
  }
  return grid;
}

/**
 * 規範化格子地圖尺寸（確保與魚缸設定的 rows × cols 一致）
 */
export function normalizeSubstrateGrid(
  grid: SubstrateGrid | undefined,
  cols = DEFAULT_GRID_COLS,
  rows = DEFAULT_GRID_ROWS
): SubstrateGrid {
  const out = createEmptyGrid(rows, cols);
  if (!grid) return out;
  for (let r = 0; r < Math.min(rows, grid.length); r++) {
    const srcRow = grid[r];
    if (!srcRow) continue;
    for (let c = 0; c < Math.min(cols, srcRow.length); c++) {
      const cell = srcRow[c];
      if (cell && cell.thickness > 0) {
        out[r][c] = {
          materialId: cell.materialId,
          thickness: Number(cell.thickness.toFixed(2)),
          customName: cell.customName || undefined,
        };
      }
    }
  }
  return out;
}

/** 格線欄列數改變時，依比例重新取樣，讓原本畫好的分區形狀維持不變 */
export function resampleSubstrateGrid(grid: SubstrateGrid, cols: number, rows: number): SubstrateGrid {
  const srcRows = grid.length;
  const srcCols = grid[0]?.length ?? 0;
  if (!srcRows || !srcCols || (srcRows === rows && srcCols === cols)) return grid;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (__, c) => {
      const cell =
        grid[Math.floor(((r + 0.5) * srcRows) / rows)]?.[Math.floor(((c + 0.5) * srcCols) / cols)];
      return cell ? { ...cell } : null;
    })
  );
}

/**
 * 取得魚缸的有效格子地圖（優先使用新版 substrateGrid，否則自動由舊版 substrates 遷移）
 */
export function getTankSubstrateGrid(tank: TankProject): SubstrateGrid {
  const cols = tank.substrateGridCols || DEFAULT_GRID_COLS;
  const rows = tank.substrateGridRows || DEFAULT_GRID_ROWS;
  if (tank.substrateGrid && tank.substrateGrid.length > 0) {
    return normalizeSubstrateGrid(tank.substrateGrid, cols, rows);
  }
  return migrateZonesToGrid(tank.substrates, cols, rows);
}

/** 判斷兩格是否屬於同一分區（相同材質且相同厚度） */
export function isSameRegionCell(a: SubstrateCell | null, b: SubstrateCell | null): boolean {
  if (!a || !b) return false;
  return a.materialId === b.materialId && Math.abs(a.thickness - b.thickness) < 0.001;
}

/**
 * 即時計算所有連通分區（上下左右 4-連通 Flood Fill）：
 * - 相同材質且相同厚度、相連的格子合併成一個分區
 * - 計算每區面積（cm²）、格數、佔比
 * - 計算外輪廓虛線邊段（只畫區域外框，不畫內部格線）
 * - 以多源距離變換找出區域內最寬敞核心格，確保 L 形等凹形標籤一定落在區內
 */
export function computeConnectedRegions(
  grid: SubstrateGrid,
  tankLengthCm: number,
  tankWidthCm: number
): ComputedSubstrateRegion[] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (rows === 0 || cols === 0) return [];

  const totalCells = rows * cols;
  const cellAreaCm2 = (tankLengthCm * tankWidthCm) / Math.max(1, totalCells);
  const visited: boolean[][] = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
  const regions: ComputedSubstrateRegion[] = [];

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startCell = grid[r][c];
      if (!startCell || visited[r][c]) continue;

      // BFS Flood Fill 找出同材質且同厚度的連通區域
      const queue: GridCoord[] = [{ row: r, col: c }];
      visited[r][c] = true;
      const cells: GridCoord[] = [];
      const memberSet = new Set<string>();
      const nameCounts = new Map<string, number>();

      while (queue.length > 0) {
        const cur = queue.shift()!;
        cells.push(cur);
        memberSet.add(`${cur.row},${cur.col}`);

        const cellData = grid[cur.row][cur.col];
        if (cellData?.customName) {
          nameCounts.set(cellData.customName, (nameCounts.get(cellData.customName) || 0) + 1);
        }

        for (const [dr, dc] of dirs) {
          const nr = cur.row + dr;
          const nc = cur.col + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          if (visited[nr][nc]) continue;
          if (isSameRegionCell(startCell, grid[nr][nc])) {
            visited[nr][nc] = true;
            queue.push({ row: nr, col: nc });
          }
        }
      }

      // 挑出該區最常出現的自訂品牌名稱
      let customName = startCell.customName || '';
      let maxCount = 0;
      for (const [name, cnt] of nameCounts.entries()) {
        if (cnt > maxCount) {
          maxCount = cnt;
          customName = name;
        }
      }

      // 1) 收集外輪廓線段（只要鄰格不在本區內，就畫出該側邊緣）
      const outlineSegments: OutlineSegment[] = [];
      for (const { row, col } of cells) {
        // 上邊
        if (!memberSet.has(`${row - 1},${col}`)) {
          outlineSegments.push({ x1: col, y1: row, x2: col + 1, y2: row });
        }
        // 下邊
        if (!memberSet.has(`${row + 1},${col}`)) {
          outlineSegments.push({ x1: col, y1: row + 1, x2: col + 1, y2: row + 1 });
        }
        // 左邊
        if (!memberSet.has(`${row},${col - 1}`)) {
          outlineSegments.push({ x1: col, y1: row, x2: col, y2: row + 1 });
        }
        // 右邊
        if (!memberSet.has(`${row},${col + 1}`)) {
          outlineSegments.push({ x1: col + 1, y1: row, x2: col + 1, y2: row + 1 });
        }
      }

      // 2) 多源 BFS 距離變換：找出該區內最寬敞（距外邊界最遠）的格子放標籤，絕不落在區外
      const distMap = new Map<string, number>();
      const distQueue: GridCoord[] = [];
      for (const cell of cells) {
        const key = `${cell.row},${cell.col}`;
        const isBoundary = dirs.some(([dr, dc]) => !memberSet.has(`${cell.row + dr},${cell.col + dc}`));
        if (isBoundary) {
          distMap.set(key, 1);
          distQueue.push(cell);
        }
      }
      while (distQueue.length > 0) {
        const cur = distQueue.shift()!;
        const curD = distMap.get(`${cur.row},${cur.col}`) || 1;
        for (const [dr, dc] of dirs) {
          const nr = cur.row + dr;
          const nc = cur.col + dc;
          const nKey = `${nr},${nc}`;
          if (!memberSet.has(nKey) || distMap.has(nKey)) continue;
          distMap.set(nKey, curD + 1);
          distQueue.push({ row: nr, col: nc });
        }
      }

      // 計算區域幾何質心作為平手決勝參考
      const avgR = cells.reduce((s, p) => s + p.row, 0) / cells.length;
      const avgC = cells.reduce((s, p) => s + p.col, 0) / cells.length;
      let labelCell = cells[0];
      let bestScore = -Infinity;
      for (const cell of cells) {
        const d = distMap.get(`${cell.row},${cell.col}`) || 1;
        const centerDist = Math.hypot(cell.row - avgR, cell.col - avgC);
        // 優先距邊界最遠，其次越靠近區域質心越好
        const score = d * 100 - centerDist;
        if (score > bestScore) {
          bestScore = score;
          labelCell = cell;
        }
      }

      const cellCount = cells.length;
      const areaCm2 = Math.round(cellCount * cellAreaCm2);
      const ratioPercent = Math.round((cellCount / totalCells) * 100);

      regions.push({
        id: `reg-${r}-${c}`,
        materialId: startCell.materialId,
        thickness: startCell.thickness,
        customName,
        cells,
        cellCount,
        areaCm2,
        ratioPercent,
        labelCell,
        outlineSegments,
      });
    }
  }

  // 依面積由大到小排序，清單更直覺
  regions.sort((a, b) => b.cellCount - a.cellCount);
  return regions;
}

/** 取得筆刷覆蓋的格子座標集合（支援 1×1、2×2、3×3） */
export function getBrushFootprint(
  centerRow: number,
  centerCol: number,
  brushSize: 1 | 2 | 3,
  rows: number,
  cols: number
): GridCoord[] {
  const out: GridCoord[] = [];
  const startOffset = brushSize === 3 ? -1 : 0;
  const endOffset = brushSize === 1 ? 0 : brushSize === 2 ? 1 : 1;
  for (let dr = startOffset; dr <= endOffset; dr++) {
    for (let dc = startOffset; dc <= endOffset; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        out.push({ row: r, col: c });
      }
    }
  }
  return out;
}

/** 取得油漆桶在指定位置會覆蓋的連通區域格子（相同材質、包含裸缸） */
export function getFloodFillCells(
  grid: SubstrateGrid,
  startRow: number,
  startCol: number
): GridCoord[] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (startRow < 0 || startRow >= rows || startCol < 0 || startCol >= cols) return [];

  const target = grid[startRow][startCol];
  const visited: boolean[][] = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
  const queue: GridCoord[] = [{ row: startRow, col: startCol }];
  visited[startRow][startCol] = true;
  const result: GridCoord[] = [];

  const matches = (cell: SubstrateCell | null) => {
    if (!target) return cell === null;
    if (!cell) return false;
    return cell.materialId === target.materialId;
  };

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    result.push(cur);
    for (const [dr, dc] of dirs) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || visited[nr][nc]) continue;
      if (matches(grid[nr][nc])) {
        visited[nr][nc] = true;
        queue.push({ row: nr, col: nc });
      }
    }
  }

  return result;
}

/** 產生快速預設的格子地圖（3:7 雙底砂、對半雙底砂、全缸單一底砂） */
export function createPresetGrid(
  preset: 'ratio37' | 'split50' | 'single',
  cols = DEFAULT_GRID_COLS,
  rows = DEFAULT_GRID_ROWS
): SubstrateGrid {
  const grid = createEmptyGrid(rows, cols);
  if (preset === 'single') {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        grid[r][c] = {
          materialId: 'cory_river_sand',
          thickness: 1.0,
          customName: 'Suisaku 水作 日本鼠魚專用川砂',
        };
      }
    }
    return grid;
  }

  const leftCols = preset === 'ratio37' ? Math.max(1, Math.round(cols * 0.31)) : Math.floor(cols / 2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c < leftCols) {
        grid[r][c] = {
          materialId: 'american_silica',
          thickness: 1.0,
          customName: '美國矽砂（顆粒偏粗）',
        };
      } else {
        grid[r][c] = {
          materialId: 'cory_river_sand',
          thickness: 1.0,
          customName: 'Suisaku 水作 日本鼠魚專用川砂',
        };
      }
    }
  }
  return grid;
}

/** 判斷兩份格子地圖內容是否完全相同（供避免寫入重複 Undo 快照） */
export function isGridEqual(a: SubstrateGrid, b: SubstrateGrid): boolean {
  if (a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    if (a[r].length !== b[r].length) return false;
    for (let c = 0; c < a[r].length; c++) {
      const ca = a[r][c];
      const cb = b[r][c];
      if (ca === null && cb === null) continue;
      if (ca === null || cb === null) return false;
      if (
        ca.materialId !== cb.materialId ||
        Math.abs(ca.thickness - cb.thickness) >= 0.001 ||
        (ca.customName || '') !== (cb.customName || '')
      ) {
        return false;
      }
    }
  }
  return true;
}
