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
    // 美國矽砂：明顯的多色粗礫石（白、米、棕、深灰、黑、琥珀），帶邊緣立體明暗
    ctx.fillStyle = '#5e5346';
    ctx.fillRect(0, 0, size, size);
    const palette = ['#ebe3d5', '#c8b89f', '#8f775c', '#453c35', '#d4a66a', '#6d6a66', '#f5f0e6', '#a87d52'];
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rx = 4 + Math.random() * 7;
      const ry = 3 + Math.random() * 5.5;
      const rot = Math.random() * Math.PI;
      const col = palette[Math.floor(Math.random() * palette.length)];

      // 礫石暗底邊
      ctx.fillStyle = 'rgba(20,16,12,0.45)';
      ctx.beginPath();
      ctx.ellipse(x + 1.2, y + 1.2, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();

      // 礫石本體
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();

      // 礫石高光點
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(x - rx * 0.25, y - ry * 0.25, rx * 0.4, ry * 0.35, rot, 0, Math.PI * 2);
      ctx.fill();

      const h = 140 + Math.floor(Math.random() * 115);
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
