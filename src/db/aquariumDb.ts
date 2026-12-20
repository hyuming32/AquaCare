import { openDB, type IDBPDatabase } from 'idb';
import type { AquariumDatabaseSnapshot } from '../types/aquarium';
import { SEED_DATA } from '../data/seedData';
import { migrateZonesToGrid } from '../utils/substrateGrid';

const DB_NAME = 'aquarium-care-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const SNAPSHOT_KEY = 'snapshot';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

export async function loadSnapshot(): Promise<AquariumDatabaseSnapshot> {
  const db = await getDb();
  const saved = (await db.get(STORE_NAME, SNAPSHOT_KEY)) as AquariumDatabaseSnapshot | undefined;
  if (!saved || !saved.tanks || saved.tanks.length === 0) {
    await db.put(STORE_NAME, SEED_DATA, SNAPSHOT_KEY);
    return structuredClone(SEED_DATA);
  }

  // 無痛資料升級：為既有資料庫中的設備與造景補上 3D 位置與縮放預設值
  const seedEqMap = new Map(SEED_DATA.equipment.map((e) => [e.id, e]));
  const seedPlantMap = new Map(SEED_DATA.plants.map((p) => [p.id, p]));
  let migrated = false;

  saved.equipment = (saved.equipment || []).map((eq) => {
    if (eq.placement) return eq;
    const seedMatch = seedEqMap.get(eq.id);
    if (seedMatch?.placement) {
      migrated = true;
      return { ...eq, placement: { ...seedMatch.placement } };
    }
    if (eq.category === 'filter') {
      migrated = true;
      const isSponge = eq.name.includes('水妖精') || eq.brandModel.includes('水妖精');
      return {
        ...eq,
        placement: {
          showIn3D: true,
          visualType: isSponge ? 'sponge_filter' : 'hob_filter',
          positionX: isSponge ? 0.15 : 0.88,
          positionZ: 0.25,
          scale: 1.0,
        },
      };
    }
    if (eq.category === 'heater') {
      migrated = true;
      return {
        ...eq,
        placement: {
          showIn3D: true,
          visualType: 'heater',
          positionX: 0.6,
          positionZ: 0.14,
          positionY: 0.48,
          tiltDeg: 25,
          scale: 1.0,
        },
      };
    }
    return eq;
  });

  saved.plants = (saved.plants || []).map((pl) => {
    if (pl.positionZ !== undefined && pl.scale !== undefined) return pl;
    migrated = true;
    const seedMatch = seedPlantMap.get(pl.id);
    const fallbackZ =
      pl.zone === 'foreground' ? 0.72 : pl.zone === 'background' ? 0.28 : 0.48;
    return {
      ...pl,
      positionZ: pl.positionZ ?? seedMatch?.positionZ ?? fallbackZ,
      scale: pl.scale ?? seedMatch?.scale ?? 1.0,
      rotationDeg: pl.rotationDeg ?? seedMatch?.rotationDeg ?? 0,
    };
  });

  saved.photos = (saved.photos || []).map((ph) => {
    if (ph.dataUrl === '/seed-main-tank.jpg' || ph.dataUrl === '/AquaCare/seed-main-tank.jpg') {
      migrated = true;
      return { ...ph, dataUrl: `${import.meta.env.BASE_URL}seed-main-tank.jpg` };
    }
    return ph;
  });

  saved.tanks = (saved.tanks || []).map((tank) => {
    if (tank.substrateGrid && tank.substrateGrid.length > 0) return tank;
    migrated = true;
    const cols = tank.substrateGridCols || 16;
    const rows = tank.substrateGridRows || 10;
    return {
      ...tank,
      substrateGridCols: cols,
      substrateGridRows: rows,
      substrateGrid: migrateZonesToGrid(tank.substrates, cols, rows),
    };
  });

  if (migrated) {
    await db.put(STORE_NAME, saved, SNAPSHOT_KEY);
  }

  return saved;
}

export async function saveSnapshot(snapshot: AquariumDatabaseSnapshot): Promise<void> {
  const db = await getDb();
  await db.put(
    STORE_NAME,
    {
      ...snapshot,
      exportedAt: new Date().toISOString(),
    },
    SNAPSHOT_KEY
  );
}

export async function resetToSeedData(): Promise<AquariumDatabaseSnapshot> {
  const db = await getDb();
  const fresh = structuredClone(SEED_DATA);
  await db.put(STORE_NAME, fresh, SNAPSHOT_KEY);
  return fresh;
}
