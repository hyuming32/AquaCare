import * as THREE from 'three';
import type { SubstrateType } from '../types/aquarium';
import { SUBSTRATE_META } from '../utils/calculations';

export interface SubstrateTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * 產生高解析度底砂彩圖與對應的凹凸貼圖（Bump Map）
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
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  // 細砂表面先加上柔和波紋起伏
  if (type === 'cory_river_sand' || type === 'white_sand') {
    for (let y = 0; y < size; y += 6) {
      const wave = Math.sin((y / size) * Math.PI * 10) * 14;
      const shade = Math.round(128 + wave);
      bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bctx.fillRect(0, y, size, 6);
    }
  }

  const count = type === 'cory_river_sand' || type === 'white_sand' ? 9000 : 4200;
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = (0.7 + Math.random() * 2.4) * Math.max(0.55, meta.grainScale);

    if (type === 'american_silica') {
      const palette = ['#ded3be', '#9c8870', '#584d43', '#c89b63', '#f0e9de', '#7c766e', '#b59271'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'cory_river_sand') {
      const palette = ['#f3e9d4', '#e5d6b7', '#d2be97', '#faf4e6', '#cbb48a'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'aqua_soil') {
      const palette = ['#2a2623', '#3b3630', '#1d1a18', '#46403a'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else {
      ctx.fillStyle = Math.random() > 0.5 ? meta.secondaryColor : meta.color;
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // 凹凸高度點
    const h = 100 + Math.floor(Math.random() * 145);
    bctx.fillStyle = `rgb(${h},${h},${h})`;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.95, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.45, 0.45);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.45, 0.45);

  return { map, bumpMap };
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
 * 產生柔和動態水底焦散光網貼圖
 */
export function createRealisticCausticsTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  for (let i = 0; i < 65; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = 24 + Math.random() * 52;
    const ry = 14 + Math.random() * 34;
    const rot = Math.random() * Math.PI;

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 249, 255, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.92, ry * 0.92, rot, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.8, 1.2);
  return tex;
}

/**
 * 產生水中體積光束（耶穌光）漸層貼圖
 */
export function createGodRayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0.34)');
  grad.addColorStop(0.45, 'rgba(125, 211, 252, 0.14)');
  grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // 左右柔邊遮罩
  ctx.globalCompositeOperation = 'destination-in';
  const sideGrad = ctx.createLinearGradient(0, 0, 256, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.25, 'rgba(0,0,0,1)');
  sideGrad.addColorStop(0.5, 'rgba(0,0,0,0.85)');
  sideGrad.addColorStop(0.75, 'rgba(0,0,0,1)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 256, 256);

  return new THREE.CanvasTexture(canvas);
}
