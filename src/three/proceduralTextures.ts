import * as THREE from 'three';
import type { SubstrateType } from '../types/aquarium';
import { SUBSTRATE_META } from '../utils/calculations';

export interface SubstrateTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * 產生高清晰度、粒粒分明的底砂彩圖與凹凸貼圖
 */
export function createRealisticSubstrateTextures(type: SubstrateType): SubstrateTexturePair {
  const meta = SUBSTRATE_META[type];
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = meta.color;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#606060';
  bctx.fillRect(0, 0, size, size);

  if (type === 'american_silica') {
    // 美國矽砂：細緻多色小砂礫（約 1~2.5mm 比例，貼合實拍）
    ctx.fillStyle = '#756656';
    ctx.fillRect(0, 0, size, size);
    const palette = ['#ebe3d5', '#c8b89f', '#8f775c', '#4f463d', '#d4a66a', '#7c7872', '#f2ece1', '#a87d52'];
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rx = 1.6 + Math.random() * 2.5;
      const ry = 1.3 + Math.random() * 2.0;
      const rot = Math.random() * Math.PI;
      const col = palette[Math.floor(Math.random() * palette.length)];

      ctx.fillStyle = 'rgba(20,16,12,0.32)';
      ctx.beginPath();
      ctx.ellipse(x + 0.6, y + 0.6, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();

      const h = 135 + Math.floor(Math.random() * 120);
      bctx.fillStyle = `rgb(${h},${h},${h})`;
      bctx.beginPath();
      bctx.ellipse(x, y, rx * 0.9, ry * 0.9, rot, 0, Math.PI * 2);
      bctx.fill();
    }
  } else if (type === 'cory_river_sand' || type === 'white_sand') {
    // Suisaku 水作鼠魚川砂：細緻溫潤米白／淺金微粒＋細碎深棕石英點
    const base = type === 'white_sand' ? '#eae6dc' : '#e6d8bc';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    const finePalette =
      type === 'white_sand'
        ? ['#f8f6f0', '#dcd8cd', '#cbc5b8', '#ffffff', '#b8b1a4']
        : ['#f5ecda', '#dfcea9', '#cbb388', '#f9f3e6', '#b5996e', '#8c7250'];

    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 0.8 + Math.random() * 1.9;
      ctx.fillStyle = finePalette[Math.floor(Math.random() * finePalette.length)];
      ctx.fillRect(x, y, r, r);

      const h = 100 + Math.floor(Math.random() * 150);
      bctx.fillStyle = `rgb(${h},${h},${h})`;
      bctx.fillRect(x, y, r, r);
    }
  } else if (type === 'aqua_soil') {
    // 黑土：明顯圓粒黑褐顆粒
    ctx.fillStyle = '#181512';
    ctx.fillRect(0, 0, size, size);
    const soilCols = ['#2e2924', '#3d3630', '#24201c', '#4a423a'];
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 3 + Math.random() * 4.2;
      ctx.fillStyle = soilCols[Math.floor(Math.random() * soilCols.length)];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const h = 150 + Math.floor(Math.random() * 105);
      bctx.fillStyle = `rgb(${h},${h},${h})`;
      bctx.beginPath();
      bctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      bctx.fill();
    }
  } else {
    // 大磯砂等
    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 2 + Math.random() * 4.5;
      ctx.fillStyle = Math.random() > 0.5 ? meta.secondaryColor : meta.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

/**
 * 魚體專屬花紋皮膚貼圖（依 X 軸頭→尾與 Y 軸腹→背上色）
 */
export function createFishSkinTexture(
  kind: 'tetra' | 'cory' | 'rasbora' | 'top_fish' | 'generic',
  baseHex = '#38bdf8'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'tetra') {
    // 紅蓮燈：銀白底＋上半貫穿霓虹青藍帶＋後半鮮紅寶石腹
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#475569');
    bg.addColorStop(0.45, '#e2e8f0');
    bg.addColorStop(1, '#f8fafc');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);

    // 後半段鮮紅帶
    const redGrad = ctx.createLinearGradient(85, 0, 256, 0);
    redGrad.addColorStop(0, 'rgba(239,68,68,0)');
    redGrad.addColorStop(0.25, '#ef4444');
    redGrad.addColorStop(1, '#dc2626');
    ctx.fillStyle = redGrad;
    ctx.fillRect(85, 62, 171, 66);

    // 貫穿霓虹電光藍帶
    const neonGrad = ctx.createLinearGradient(0, 34, 0, 62);
    neonGrad.addColorStop(0, '#0284c7');
    neonGrad.addColorStop(0.5, '#38bdf8');
    neonGrad.addColorStop(1, '#0ea5e9');
    ctx.fillStyle = neonGrad;
    ctx.fillRect(18, 36, 200, 24);
  } else if (kind === 'cory') {
    // 熊貓鼠魚：暖米白底＋精準眼罩黑帶＋背脊微粉褐＋尾柄黑環
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#d9c4a3');
    bg.addColorStop(0.5, '#f2e6cf');
    bg.addColorStop(1, '#faf5ea');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);

    // 眼罩黑帶
    ctx.fillStyle = '#181512';
    ctx.fillRect(36, 0, 28, 92);

    // 尾柄黑帶
    ctx.fillStyle = '#181512';
    ctx.fillRect(202, 10, 28, 108);
  } else if (kind === 'rasbora') {
    // 金白雲山：溫潤金橘背＋銀亮側線＋淺白腹
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#d97706');
    bg.addColorStop(0.45, '#fbbf24');
    bg.addColorStop(0.6, '#fef3c7');
    bg.addColorStop(1, '#fffbeb');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
  } else if (kind === 'top_fish') {
    // 女王燈：清透青銀流線
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#94a3b8');
    bg.addColorStop(0.5, '#cbd5e1');
    bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
  } else {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生深胡桃木紋理貼圖（魚缸桌面用）
 */
export function createWalnutDeskTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#473325');
  grad.addColorStop(0.5, '#3b291d');
  grad.addColorStop(1, '#4d3728');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 140; i++) {
    const y = Math.random() * 256;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(28,17,10,0.42)' : 'rgba(110,80,55,0.22)';
    ctx.lineWidth = 0.8 + Math.random() * 2.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      170,
      y + (Math.random() - 0.5) * 18,
      340,
      y + (Math.random() - 0.5) * 18,
      512,
      y + (Math.random() - 0.5) * 8
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生濕潤流木樹皮彩圖與凹凸貼圖
 */
export function createDriftwoodTextures(): SubstrateTexturePair {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bctx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#47301f';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 180; i++) {
    const y = Math.random() * 256;
    const dark = i % 2 === 0;
    ctx.strokeStyle = dark ? '#2a1a10' : '#63452e';
    ctx.lineWidth = 1 + Math.random() * 2.4;
    bctx.strokeStyle = dark ? '#353535' : '#cccccc';
    bctx.lineWidth = ctx.lineWidth;

    const cp1y = y + (Math.random() - 0.5) * 16;
    const cp2y = y + (Math.random() - 0.5) * 16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, cp1y, 170, cp2y, 256, y);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.bezierCurveTo(85, cp1y, 170, cp2y, 256, y);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

/**
 * 產生青龍石層理紋理貼圖
 */
export function createRockTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#52606e';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 120; i++) {
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(226,232,240,0.35)' : 'rgba(30,41,59,0.45)';
    ctx.lineWidth = 1 + Math.random() * 3;
    const y = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + (Math.random() - 0.5) * 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生蜜蜂角螺黃黑斑馬紋理貼圖
 */
export function createNeriteSnailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#18181b';
  for (let x = 0; x < 128; x += 22) {
    ctx.fillRect(x, 0, 10, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 依據整個魚缸的底砂方格配置，生成一張「交界處自然不規則混砂過渡」的無縫高解析度頂面彩圖與凹凸貼圖
 * 徹底消除不同底砂之間的筆直切線
 */
export function createBlendedSubstrateTopTextures(
  cellGrid: Array<{ type: SubstrateType; depthCm: number } | null>,
  gridCols: number,
  gridRows: number
): SubstrateTexturePair {
  const width = 512;
  const height = 320;

  // 先各自準備每個有出現的底砂類型的高清像素來源
  const uniqueTypes = Array.from(
    new Set(cellGrid.filter((c): c is { type: SubstrateType; depthCm: number } => Boolean(c)).map((c) => c.type))
  );
  const sourceColor = new Map<SubstrateType, Uint8ClampedArray>();
  const sourceBump = new Map<SubstrateType, Uint8ClampedArray>();
  const tileSize = 256;

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = tileSize;
  tempCanvas.height = tileSize;
  const tctx = tempCanvas.getContext('2d')!;

  for (const t of uniqueTypes) {
    const pair = createRealisticSubstrateTextures(t);
    tctx.drawImage(pair.map.image as HTMLCanvasElement, 0, 0, tileSize, tileSize);
    sourceColor.set(t, tctx.getImageData(0, 0, tileSize, tileSize).data);
    tctx.drawImage(pair.bumpMap.image as HTMLCanvasElement, 0, 0, tileSize, tileSize);
    sourceBump.set(t, tctx.getImageData(0, 0, tileSize, tileSize).data);
    pair.map.dispose();
    pair.bumpMap.dispose();
  }

  const outColorCanvas = document.createElement('canvas');
  outColorCanvas.width = width;
  outColorCanvas.height = height;
  const outCtx = outColorCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(width, height);

  const outBumpCanvas = document.createElement('canvas');
  outBumpCanvas.width = width;
  outBumpCanvas.height = height;
  const outBctx = outBumpCanvas.getContext('2d')!;
  const outBimg = outBctx.createImageData(width, height);

  // 簡易連續確定性 2D 雜訊，用來扭曲交界線形成不規則自然過渡
  const hash2 = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const smoothNoise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x: number, y: number) =>
    smoothNoise(x, y) * 0.55 +
    smoothNoise(x * 2.1 + 13.7, y * 2.1 + 7.3) * 0.3 +
    smoothNoise(x * 4.7 + 31.1, y * 4.7 + 19.9) * 0.15;

  const fallbackType = uniqueTypes[0] || 'cory_river_sand';

  for (let py = 0; py < height; py++) {
    const v = py / height;
    for (let px = 0; px < width; px++) {
      const u = px / width;

      // 多頻雜訊扭曲取樣座標（大波浪＋中波浪＋細砂粒飛散），製造交界處不均勻互蓋效果
      const warpX = (fbm(u * 10, v * 8) - 0.5) * 0.11 + (hash2(px * 0.5, py * 0.5) - 0.5) * 0.025;
      const warpY = (fbm(u * 9 + 5.2, v * 11 + 3.4) - 0.5) * 0.08 + (hash2(px * 0.5 + 9, py * 0.5 + 4) - 0.5) * 0.02;

      const su = Math.max(0, Math.min(0.999, u + warpX));
      const sv = Math.max(0, Math.min(0.999, v + warpY));
      const col = Math.floor(su * gridCols);
      const row = Math.floor(sv * gridRows);
      const chosen = cellGrid[row * gridCols + col]?.type ?? fallbackType;

      // 從該底砂高解析度貼圖平鋪取樣
      const density = chosen === 'cory_river_sand' || chosen === 'white_sand' ? 2.1 : 1.7;
      const tx = Math.floor(((u * density) % 1) * tileSize);
      const ty = Math.floor(((v * density) % 1) * tileSize);
      const tIdx = (ty * tileSize + tx) * 4;
      const oIdx = (py * width + px) * 4;

      const cData = sourceColor.get(chosen)!;
      const bData = sourceBump.get(chosen)!;

      outImg.data[oIdx] = cData[tIdx];
      outImg.data[oIdx + 1] = cData[tIdx + 1];
      outImg.data[oIdx + 2] = cData[tIdx + 2];
      outImg.data[oIdx + 3] = 255;

      outBimg.data[oIdx] = bData[tIdx];
      outBimg.data[oIdx + 1] = bData[tIdx + 1];
      outBimg.data[oIdx + 2] = bData[tIdx + 2];
      outBimg.data[oIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  outBctx.putImageData(outBimg, 0, 0);

  const map = new THREE.CanvasTexture(outColorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(outBumpCanvas);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

/**
 * 依據底砂外框周長點位，生成「沿周長 1:1 真實比例、絕無垂直拉伸」的底砂側邊剖面貼圖
 */
export function createBlendedSubstrateSkirtTextures(
  perimeterPts: Array<{ x: number; z: number }>,
  cellGrid: Array<{ type: SubstrateType; depthCm: number } | null>,
  gridCols: number,
  gridRows: number,
  innerL: number,
  innerW: number,
  avgHeightUnits: number
): SubstrateTexturePair {
  // 計算整圈累計弧長
  const cumLen: number[] = [0];
  for (let i = 1; i < perimeterPts.length; i++) {
    const dx = perimeterPts[i].x - perimeterPts[i - 1].x;
    const dz = perimeterPts[i].z - perimeterPts[i - 1].z;
    cumLen.push(cumLen[i - 1] + Math.hypot(dx, dz));
  }
  const totalLen = Math.max(0.1, cumLen[cumLen.length - 1]);

  const width = 1024;
  const height = 96;

  const uniqueTypes = Array.from(
    new Set(cellGrid.filter((c): c is { type: SubstrateType; depthCm: number } => Boolean(c)).map((c) => c.type))
  );
  const sourceColor = new Map<SubstrateType, Uint8ClampedArray>();
  const sourceBump = new Map<SubstrateType, Uint8ClampedArray>();
  const tileSize = 256;

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = tileSize;
  tempCanvas.height = tileSize;
  const tctx = tempCanvas.getContext('2d')!;

  for (const t of uniqueTypes) {
    const pair = createRealisticSubstrateTextures(t);
    tctx.drawImage(pair.map.image as HTMLCanvasElement, 0, 0, tileSize, tileSize);
    sourceColor.set(t, tctx.getImageData(0, 0, tileSize, tileSize).data);
    tctx.drawImage(pair.bumpMap.image as HTMLCanvasElement, 0, 0, tileSize, tileSize);
    sourceBump.set(t, tctx.getImageData(0, 0, tileSize, tileSize).data);
    pair.map.dispose();
    pair.bumpMap.dispose();
  }

  const outColorCanvas = document.createElement('canvas');
  outColorCanvas.width = width;
  outColorCanvas.height = height;
  const outCtx = outColorCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(width, height);

  const outBumpCanvas = document.createElement('canvas');
  outBumpCanvas.width = width;
  outBumpCanvas.height = height;
  const outBctx = outBumpCanvas.getContext('2d')!;
  const outBimg = outBctx.createImageData(width, height);

  const hash2 = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const fallbackType = uniqueTypes[0] || 'cory_river_sand';

  // 依周長位置內插出對應的 (wx, wz)
  const samplePerimeter = (dist: number) => {
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= dist) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(0.0001, cumLen[hi] - cumLen[lo]);
    const t = (dist - cumLen[lo]) / segLen;
    return {
      x: perimeterPts[lo].x + (perimeterPts[hi].x - perimeterPts[lo].x) * t,
      z: perimeterPts[lo].z + (perimeterPts[hi].z - perimeterPts[lo].z) * t,
    };
  };

  for (let px = 0; px < width; px++) {
    const dist = (px / width) * totalLen;
    const pt = samplePerimeter(dist);
    const baseU = (pt.x + innerL / 2) / innerL;
    const baseV = (pt.z + innerW / 2) / innerW;

    for (let py = 0; py < height; py++) {
      const vFrac = py / height; // 0 = 頂部, 1 = 缸底
      // 交界處加入細微雜訊混砂過渡
      const warp = (hash2(px * 0.35, py * 0.35) - 0.5) * 0.045 + Math.sin(vFrac * 12 + px * 0.05) * 0.015;
      const su = Math.max(0, Math.min(0.999, baseU + warp));
      const sv = Math.max(0, Math.min(0.999, baseV + warp * 0.5));
      const col = Math.floor(su * gridCols);
      const row = Math.floor(sv * gridRows);
      const chosen = cellGrid[row * gridCols + col]?.type ?? fallbackType;

      // 依真實世界長度（dist, vFrac * avgHeightUnits）1:1 取樣砂礫貼圖，完全不拉伸！
      const density = chosen === 'cory_river_sand' || chosen === 'white_sand' ? 0.65 : 0.55;
      const tx = Math.floor(((dist * density) % 1) * tileSize);
      const ty = Math.floor((((vFrac * avgHeightUnits * density) % 1) + 1) % 1 * tileSize);
      const tIdx = (ty * tileSize + tx) * 4;
      const oIdx = (py * width + px) * 4;

      const cData = sourceColor.get(chosen)!;
      const bData = sourceBump.get(chosen)!;

      // 底部稍微自然壓暗 12% 增加貼底層次感
      const shade = 1.0 - vFrac * 0.14;
      outImg.data[oIdx] = Math.round(cData[tIdx] * shade);
      outImg.data[oIdx + 1] = Math.round(cData[tIdx + 1] * shade);
      outImg.data[oIdx + 2] = Math.round(cData[tIdx + 2] * shade);
      outImg.data[oIdx + 3] = 255;

      outBimg.data[oIdx] = bData[tIdx];
      outBimg.data[oIdx + 1] = bData[tIdx + 1];
      outBimg.data[oIdx + 2] = bData[tIdx + 2];
      outBimg.data[oIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  outBctx.putImageData(outBimg, 0, 0);

  const map = new THREE.CanvasTexture(outColorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(outBumpCanvas);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}
