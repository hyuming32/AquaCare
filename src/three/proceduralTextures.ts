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
export interface DriftwoodTextureSet extends SubstrateTexturePair {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createDriftwoodTextures(): DriftwoodTextureSet {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nctx = nCanvas.getContext('2d')!;

  // 確定性雜訊，讓縱向木紋、深裂縫與風化凹痕連貫無縫
  const hash = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vNoise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x: number, y: number) =>
    vNoise(x, y) * 0.55 + vNoise(x * 2.1, y * 2.1) * 0.28 + vNoise(x * 4.3, y * 4.3) * 0.17;

  const cImg = ctx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  // U 軸沿木頭長度方向，V 軸繞截面一圈
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 沿木頭方向的纖維扭曲
      const warp = fbm(u * 4.0, v * 10.0) * 1.6;
      const grain = fbm(u * 3.5, v * 36.0 + warp);
      const fineFiber = vNoise(u * 12.0, v * 92.0 + warp * 2.2);

      // 深淺不一的縱向裂縫（ridged crack）
      const crackRaw = Math.abs(vNoise(u * 3.0, v * 22.0 + warp * 1.1) - 0.5) * 2.0;
      const crack = Math.pow(Math.min(1, crackRaw * 2.8), 0.55); // 0 = 深裂縫，1 = 平木面

      // 風化剝落凹痕
      const peelRaw = fbm(u * 6.5 + 9.2, v * 14.0 + 3.7);
      const peel = peelRaw < 0.34 ? (0.34 - peelRaw) * 1.65 : 0;

      const h = Math.max(0, Math.min(1, (grain * 0.62 + fineFiber * 0.22 + 0.16) * crack - peel * 0.45));
      heights[y * size + x] = h;

      // 顏色：凹縫近黑、主體深咖啡、凸起稜脊偏淺灰褐
      let r: number;
      let g: number;
      let b: number;
      if (h < 0.28) {
        // 深裂縫與凹處接近黑色
        const k = h / 0.28;
        r = 18 + k * 34;
        g = 12 + k * 22;
        b = 9 + k * 14;
      } else if (h < 0.72) {
        // 主體深咖啡沼澤木
        const k = (h - 0.28) / 0.44;
        r = 52 + k * 48;
        g = 34 + k * 34;
        b = 23 + k * 24;
      } else {
        // 凸起處偏淺灰褐色
        const k = (h - 0.72) / 0.28;
        r = 100 + k * 44;
        g = 68 + k * 42;
        b = 47 + k * 40;
      }

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(r);
      cImg.data[idx + 1] = Math.round(g);
      cImg.data[idx + 2] = Math.round(b);
      cImg.data[idx + 3] = 255;

      const bVal = Math.round(h * 255);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      // roughness 落在 0.85–0.96（217–246），幾乎無高光
      const roughVal = Math.round(218 + (1 - h) * 28);
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(cImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // 由高度圖生成切線空間 Normal Map（強化縱向木紋與裂縫立體感）
  const nImg = nctx.createImageData(size, size);
  const strength = 3.8;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 1.4);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 1.4);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2.2, 1.4);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.2, 1.4);

  return { map, bumpMap, normalMap, roughnessMap };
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

  const smoothstep01 = (t: number) => {
    const k = Math.max(0, Math.min(1, t));
    return k * k * (3 - 2 * k);
  };

  // 預先為每種出現的材質準備顏色與凹凸查表
  const sampleMaterialPixel = (
    matType: SubstrateType | null,
    u: number,
    v: number
  ): [number, number, number, number] => {
    if (!matType) {
      // 裸缸深色玻璃底面
      return [18, 32, 43, 128];
    }
    const density = matType === 'cory_river_sand' || matType === 'white_sand' ? 2.1 : 1.7;
    const tx = Math.floor((((u * density) % 1) + 1) % 1 * tileSize) % tileSize;
    const ty = Math.floor((((v * density) % 1) + 1) % 1 * tileSize) % tileSize;
    const tIdx = (ty * tileSize + tx) * 4;
    const cData = sourceColor.get(matType);
    const bData = sourceBump.get(matType);
    if (!cData || !bData) return [18, 32, 43, 128];
    return [cData[tIdx], cData[tIdx + 1], cData[tIdx + 2], bData[tIdx]];
  };

  for (let py = 0; py < height; py++) {
    const v = py / height;
    for (let px = 0; px < width; px++) {
      const u = px / width;

      // 多頻雜訊擾動（±0.45 格寬的有機波浪＋微細砂粒飛散），消除生硬直線接縫
      const warpCol =
        (fbm(u * 10, v * 8) - 0.5) * 0.92 + (hash2(px * 0.6, py * 0.6) - 0.5) * 0.28;
      const warpRow =
        (fbm(u * 9 + 5.2, v * 11 + 3.4) - 0.5) * 0.82 +
        (hash2(px * 0.6 + 9, py * 0.6 + 4) - 0.5) * 0.24;

      // 連續格子中心座標，對周圍 2×2 鄰格做 1 格寬平滑雙線性混合過渡
      const gx = u * gridCols - 0.5 + warpCol;
      const gy = v * gridRows - 0.5 + warpRow;

      const c0 = Math.max(0, Math.min(gridCols - 1, Math.floor(gx)));
      const c1 = Math.max(0, Math.min(gridCols - 1, c0 + 1));
      const r0 = Math.max(0, Math.min(gridRows - 1, Math.floor(gy)));
      const r1 = Math.max(0, Math.min(gridRows - 1, r0 + 1));

      const fx = smoothstep01(gx - Math.floor(gx));
      const fy = smoothstep01(gy - Math.floor(gy));

      const t00 = cellGrid[r0 * gridCols + c0]?.type ?? null;
      const t10 = cellGrid[r0 * gridCols + c1]?.type ?? null;
      const t01 = cellGrid[r1 * gridCols + c0]?.type ?? null;
      const t11 = cellGrid[r1 * gridCols + c1]?.type ?? null;

      const oIdx = (py * width + px) * 4;

      // 若 4 個鄰格同材質則走快速路徑
      if (t00 === t10 && t00 === t01 && t00 === t11) {
        const [r, g, b, bump] = sampleMaterialPixel(t00, u, v);
        outImg.data[oIdx] = r;
        outImg.data[oIdx + 1] = g;
        outImg.data[oIdx + 2] = b;
        outImg.data[oIdx + 3] = 255;
        outBimg.data[oIdx] = bump;
        outBimg.data[oIdx + 1] = bump;
        outBimg.data[oIdx + 2] = bump;
        outBimg.data[oIdx + 3] = 255;
      } else {
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const p00 = sampleMaterialPixel(t00, u, v);
        const p10 = sampleMaterialPixel(t10, u, v);
        const p01 = sampleMaterialPixel(t01, u, v);
        const p11 = sampleMaterialPixel(t11, u, v);

        outImg.data[oIdx] = Math.round(p00[0] * w00 + p10[0] * w10 + p01[0] * w01 + p11[0] * w11);
        outImg.data[oIdx + 1] = Math.round(p00[1] * w00 + p10[1] * w10 + p01[1] * w01 + p11[1] * w11);
        outImg.data[oIdx + 2] = Math.round(p00[2] * w00 + p10[2] * w10 + p01[2] * w01 + p11[2] * w11);
        outImg.data[oIdx + 3] = 255;

        const bump = Math.round(p00[3] * w00 + p10[3] * w10 + p01[3] * w01 + p11[3] * w11);
        outBimg.data[oIdx] = bump;
        outBimg.data[oIdx + 1] = bump;
        outBimg.data[oIdx + 2] = bump;
        outBimg.data[oIdx + 3] = 255;
      }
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
