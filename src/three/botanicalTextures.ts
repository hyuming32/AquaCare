import * as THREE from 'three';

export interface BotanicalTextureSet {
  map: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * 將灰階高度畫布轉換為標準切線空間 Normal Map（RGB 對應 XYZ）
 */
function heightCanvasToNormalTexture(heightCanvas: HTMLCanvasElement, strength = 2.6): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.anisotropy = 8;
  return tex;
}

let cachedStemSet: BotanicalTextureSet | null = null;
let cachedRibbonSet: BotanicalTextureSet | null = null;

/**
 * 有莖水草葉片 PBR 貼圖組（UV.x: 0 葉柄基部 → 1 葉尖；UV.y: 0~1 葉寬）
 * 包含：自然波浪葉緣、基部深橄欖→葉緣嫩黃綠漸層、葉脈法線、老葉微褐邊、細小藻斑
 */
export function getStemLeafTextureSet(): BotanicalTextureSet {
  if (cachedStemSet) return cachedStemSet;

  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = size;
  alphaCanvas.height = size;
  const actx = alphaCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // 預設背景
  ctx.fillStyle = '#3d5e24';
  ctx.fillRect(0, 0, size, size);
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  // 基礎 roughness 約 0.62（158 / 255）
  rctx.fillStyle = 'rgb(158,158,158)';
  rctx.fillRect(0, 0, size, size);

  // 建構自然微鋸齒波浪葉片輪廓路徑
  const traceLeafPath = (c: CanvasRenderingContext2D) => {
    c.beginPath();
    c.moveTo(12, size * 0.5);
    const steps = 40;
    // 上緣
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = 12 + t * (size - 26);
      const baseHalfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * (size * 0.34);
      const serration = t > 0.12 && t < 0.94 ? Math.sin(t * Math.PI * 18) * 5.5 : 0;
      c.lineTo(x, size * 0.5 - Math.max(2, baseHalfW + serration));
    }
    // 葉尖
    c.lineTo(size - 10, size * 0.5);
    // 下緣
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const x = 12 + t * (size - 26);
      const baseHalfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * (size * 0.34);
      const serration = t > 0.12 && t < 0.94 ? Math.sin(t * Math.PI * 18 + 0.6) * 5.5 : 0;
      c.lineTo(x, size * 0.5 + Math.max(2, baseHalfW + serration));
    }
    c.closePath();
  };

  // 1) Alpha 遮罩（柔和抗鋸齒葉緣）
  traceLeafPath(actx);
  actx.fillStyle = '#ffffff';
  actx.fill();

  // 2) 葉色漸層（基部深橄欖綠 → 中段自然草綠 → 葉尖嫩黃綠）
  ctx.save();
  traceLeafPath(ctx);
  ctx.clip();

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#334d1d');
  grad.addColorStop(0.32, '#4c7528');
  grad.addColorStop(0.72, '#6d9b34');
  grad.addColorStop(1.0, '#99c44a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 葉緣略微透亮黃綠＋極細微老葉微褐邊
  traceLeafPath(ctx);
  ctx.strokeStyle = 'rgba(176, 214, 92, 0.36)';
  ctx.lineWidth = 14;
  ctx.stroke();

  traceLeafPath(ctx);
  ctx.strokeStyle = 'rgba(128, 92, 38, 0.42)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // 中央主脈（Midrib）與羽狀側脈（同步繪製 Color / Height / Roughness）
  ctx.strokeStyle = 'rgba(182, 214, 108, 0.68)';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(10, size * 0.5);
  ctx.quadraticCurveTo(size * 0.5, size * 0.495, size - 16, size * 0.5);
  ctx.stroke();

  hctx.strokeStyle = '#d8d8d8';
  hctx.lineWidth = 8;
  hctx.beginPath();
  hctx.moveTo(10, size * 0.5);
  hctx.lineTo(size - 16, size * 0.5);
  hctx.stroke();

  rctx.strokeStyle = 'rgb(126,126,126)';
  rctx.lineWidth = 7;
  rctx.beginPath();
  rctx.moveTo(10, size * 0.5);
  rctx.lineTo(size - 16, size * 0.5);
  rctx.stroke();

  // 羽狀側脈（11 對不對稱自然微彎）
  for (let i = 1; i <= 11; i++) {
    const t = i / 12.2;
    const x0 = 28 + t * (size - 75);
    const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * (size * 0.32);
    for (const side of [-1, 1]) {
      const yEnd = size * 0.5 + side * halfW * 0.92;
      const xEnd = Math.min(size - 18, x0 + halfW * 0.62);
      const cpx = x0 + halfW * 0.34;
      const cpy = size * 0.5 + side * halfW * 0.42;

      ctx.strokeStyle = 'rgba(162, 198, 96, 0.42)';
      ctx.lineWidth = 2.0 - t * 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, size * 0.5);
      ctx.quadraticCurveTo(cpx, cpy, xEnd, yEnd);
      ctx.stroke();

      hctx.strokeStyle = '#b4b4b4';
      hctx.lineWidth = 3.2;
      hctx.beginPath();
      hctx.moveTo(x0, size * 0.5);
      hctx.quadraticCurveTo(cpx, cpy, xEnd, yEnd);
      hctx.stroke();
    }
  }

  // 葉面細微有機雜訊與少量天然綠斑／褐藻點
  let s = 4219;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const ax = 40 + rand() * (size - 80);
    const ay = size * 0.22 + rand() * (size * 0.56);
    const ar = 2.5 + rand() * 7.5;
    const isBrown = rand() < 0.35;
    ctx.fillStyle = isBrown ? 'rgba(110, 82, 34, 0.24)' : 'rgba(34, 66, 22, 0.22)';
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fill();

    // 藻斑處稍微偏霧面粗糙
    rctx.fillStyle = 'rgb(180,180,180)';
    rctx.beginPath();
    rctx.arc(ax, ay, ar, 0, Math.PI * 2);
    rctx.fill();
  }
  ctx.restore();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  alphaMap.anisotropy = 8;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.8);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;

  cachedStemSet = { map, alphaMap, normalMap, roughnessMap };
  return cachedStemSet;
}

/**
 * 垂掛／帶狀水草 PBR 貼圖組（類似鹿角苔／鐵皇冠／細波浪寬帶葉，具真實寬度與分叉，絕非細線）
 */
export function getRibbonPlantTextureSet(): BotanicalTextureSet {
  if (cachedRibbonSet) return cachedRibbonSet;

  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = size;
  alphaCanvas.height = size;
  const actx = alphaCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = '#3b5d22';
  ctx.fillRect(0, 0, size, size);
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(154,154,154)';
  rctx.fillRect(0, 0, size, size);

  // 繪製有寬度的分叉帶狀葉片輪廓（主帶葉＋兩片優雅側分叉裂片，如鹿角苔／鐵皇冠）
  const drawRibbonFrond = (c: CanvasRenderingContext2D) => {
    c.beginPath();
    c.moveTo(8, size * 0.5);
    const steps = 44;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = 8 + t * (size - 20);
      // 具寬度且中段略寬、帶自然波浪起伏
      const baseW = (0.13 + Math.sin(Math.pow(t, 0.78) * Math.PI) * 0.16) * size;
      const wave = Math.sin(t * Math.PI * 9) * 10;
      c.lineTo(x, size * 0.5 - Math.max(8, baseW + wave));
    }
    c.quadraticCurveTo(size - 4, size * 0.5, size - 12, size * 0.5 + 10);
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const x = 8 + t * (size - 20);
      const baseW = (0.13 + Math.sin(Math.pow(t, 0.78) * Math.PI) * 0.16) * size;
      const wave = Math.sin(t * Math.PI * 9 + 1.2) * 10;
      c.lineTo(x, size * 0.5 + Math.max(8, baseW + wave));
    }
    c.closePath();
  };

  drawRibbonFrond(actx);
  actx.fillStyle = '#ffffff';
  actx.fill();

  ctx.save();
  drawRibbonFrond(ctx);
  ctx.clip();

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#2f4d1a');
  grad.addColorStop(0.35, '#4b7a29');
  grad.addColorStop(0.75, '#6fa638');
  grad.addColorStop(1.0, '#a3d455');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 葉緣黃綠透光邊與些微褐邊
  drawRibbonFrond(ctx);
  ctx.strokeStyle = 'rgba(180, 224, 96, 0.35)';
  ctx.lineWidth = 12;
  ctx.stroke();

  // 中央主肋＋縱向波紋葉脈（同時寫入高度圖）
  ctx.strokeStyle = 'rgba(176, 212, 104, 0.55)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(8, size * 0.5);
  ctx.lineTo(size - 18, size * 0.5);
  ctx.stroke();

  hctx.strokeStyle = '#d4d4d4';
  hctx.lineWidth = 7;
  hctx.beginPath();
  hctx.moveTo(8, size * 0.5);
  hctx.lineTo(size - 18, size * 0.5);
  hctx.stroke();

  for (let i = 1; i <= 10; i++) {
    const t = i / 11;
    const x0 = 24 + t * (size - 64);
    for (const side of [-1, 1]) {
      const y1 = size * 0.5 + side * (size * 0.22);
      ctx.strokeStyle = 'rgba(155, 195, 92, 0.34)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x0, size * 0.5);
      ctx.quadraticCurveTo(x0 + 28, size * 0.5 + side * 46, x0 + 58, y1);
      ctx.stroke();

      hctx.strokeStyle = '#aeaeae';
      hctx.lineWidth = 2.8;
      hctx.beginPath();
      hctx.moveTo(x0, size * 0.5);
      hctx.quadraticCurveTo(x0 + 28, size * 0.5 + side * 46, x0 + 58, y1);
      hctx.stroke();
    }
  }

  // 少量細小自然藻斑與老葉褐點
  let s = 9173;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 34; i++) {
    const ax = 30 + rand() * (size - 60);
    const ay = size * 0.25 + rand() * (size * 0.5);
    const ar = 2.5 + rand() * 6.5;
    ctx.fillStyle = rand() < 0.35 ? 'rgba(115, 86, 36, 0.24)' : 'rgba(30, 62, 20, 0.22)';
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  alphaMap.anisotropy = 8;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.5);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;

  cachedRibbonSet = { map, alphaMap, normalMap, roughnessMap };
  return cachedRibbonSet;
}
