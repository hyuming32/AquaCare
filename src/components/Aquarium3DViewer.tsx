import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Copy,
  Eye,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  EquipmentItem,
  EquipmentPlacement,
  LivestockItem,
  PlantItem,
  PlantVisualStyle,
  PlantZone,
  SubstrateType,
  TankProject,
} from '../types/aquarium';
import { SUBSTRATE_META, calculateTankVolumes } from '../utils/calculations';

export interface CompanionTankScene {
  tank: TankProject;
  equipment: EquipmentItem[];
  plants: PlantItem[];
  livestock: LivestockItem[];
  side: 'left' | 'right'; // 旁缸放在目前主控魚缸的左側或右側
}

interface Aquarium3DViewerProps {
  tank: TankProject;
  equipment: EquipmentItem[];
  plants: PlantItem[];
  livestock: LivestockItem[];
  companion?: CompanionTankScene | null;
  previewWaterDropCm?: number;
  compact?: boolean;
  onUpdatePlantLayout?: (id: string, patch: Partial<PlantItem>) => void;
  onUpdateEquipmentPlacement?: (id: string, placement: EquipmentPlacement) => void;
  onQuickAddPlant?: (item: PlantItem) => void;
  onDeletePlant?: (id: string) => void;
}

interface AnimatedSwimmer {
  group: THREE.Group;
  tail?: THREE.Object3D;
  kind: 'fish' | 'bottom' | 'shrimp' | 'snail';
  radius: number; // 碰撞避讓安全半徑
  speed: number;
  phase: number;
  baseY: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  dirX: number;
  dirY: number;
  dirZ: number;
  currentYaw: number;
  // 米蝦專屬「直升機」狀態機：停頓 ↔ 3D 任意角度飛行
  shrimpState?: 'resting' | 'flying';
  shrimpTimer?: number;
  shrimpTarget?: THREE.Vector3;
  // 蜜蜂角螺專屬：緊貼前後左右四面玻璃缸壁爬行
  snailWall?: 'front' | 'back' | 'left' | 'right';
  snailU?: number; // 沿該面玻璃的水平座標
  snailDu?: number;
  snailDy?: number;
}

interface InteractiveHandle {
  kind: 'plant' | 'equipment';
  id: string;
  label: string;
  group: THREE.Group;
  dragMode: 'xz' | 'xy'; // 一般物件沿底面 XZ 拖曳，加溫棒沿缸背 XY 上下左右拖曳
  baseY: number;
}

const QUICK_PALETTE: Array<{
  style: PlantVisualStyle;
  zone: PlantZone;
  label: string;
  defaultName: string;
}> = [
  { style: 'driftwood', zone: 'midground', label: '自然流木', defaultName: '自然流木' },
  { style: 'rock', zone: 'midground', label: '青龍石', defaultName: '造景青龍石' },
  { style: 'cave', zone: 'foreground', label: '三孔蝦屋', defaultName: '三孔躲避蝦屋' },
  { style: 'floating', zone: 'floating', label: '金魚藻', defaultName: '金魚藻' },
  { style: 'stem', zone: 'background', label: '水羅蘭', defaultName: '水羅蘭' },
  { style: 'rosette', zone: 'midground', label: '小榕', defaultName: '沉木小榕' },
  { style: 'moss', zone: 'foreground', label: '莫絲叢', defaultName: '莫絲球' },
  { style: 'carpet', zone: 'foreground', label: '矮草皮', defaultName: '迷你矮珍珠' },
];

function createSubstrateTexture(type: SubstrateType): THREE.CanvasTexture {
  const meta = SUBSTRATE_META[type];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = meta.color;
  ctx.fillRect(0, 0, 256, 256);

  const count = type === 'cory_river_sand' || type === 'white_sand' ? 2800 : 1400;
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = (0.55 + Math.random() * 1.7) * Math.max(0.5, meta.grainScale);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);

    if (type === 'american_silica') {
      const palette = ['#d8ccb7', '#8e7c67', '#4f463d', '#c79f6b', '#ece5da'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'cory_river_sand') {
      const palette = ['#f1e7d2', '#e0d1b1', '#ccb78f', '#f8f2e4'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'aqua_soil') {
      const palette = ['#262320', '#38332e', '#1a1816'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else {
      ctx.fillStyle = Math.random() > 0.5 ? meta.secondaryColor : meta.color;
    }
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.35, 0.35);
  return texture;
}

function createWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4c3422';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = i % 2 === 0 ? '#362315' : '#61442e';
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    const y = Math.random() * 128;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(40, y + (Math.random() - 0.5) * 14, 90, y + (Math.random() - 0.5) * 14, 128, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCausticsTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  for (let i = 0; i < 36; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rx = 18 + Math.random() * 34;
    const ry = 10 + Math.random() * 24;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.4);
  return tex;
}

function buildOrganicPlantMesh(
  plant: PlantItem,
  innerH: number,
  woodTex: THREE.CanvasTexture
): { group: THREE.Group; swayable: boolean } {
  const g = new THREE.Group();

  if (plant.style === 'floating') {
    // 金魚藻：優雅彎曲枝條＋密集針葉輪生
    const stemMat = new THREE.MeshStandardMaterial({ color: '#3f8f2f', roughness: 0.7 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#6fd14b', roughness: 0.65 });
    for (let b = 0; b < 5; b++) {
      const zOff = (b - 2) * 0.13;
      const spreadX = (b - 2) * 0.12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.32 + spreadX * 0.4, 0, zOff),
        new THREE.Vector3(-0.08 + spreadX * 0.6, -innerH * 0.22, zOff * 1.1),
        new THREE.Vector3(0.24 + spreadX * 0.5, -innerH * 0.36 - (b % 2) * 0.14, zOff * 0.7),
        new THREE.Vector3(0.54 + spreadX * 0.3, -innerH * 0.14, zOff * 0.5),
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.018, 5, false), stemMat);
      g.add(tube);

      const pts = curve.getPoints(14);
      for (let i = 1; i < pts.length; i++) {
        const whorl = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.13, 7), leafMat);
        whorl.position.copy(pts[i]);
        whorl.rotation.z = Math.PI * 0.75;
        whorl.rotation.y = i * 0.9;
        g.add(whorl);
      }
    }
    return { group: g, swayable: true };
  }

  if (plant.style === 'stem') {
    // 水羅蘭／有莖水草：自然弧形多株羽狀葉
    const stemMat = new THREE.MeshStandardMaterial({ color: '#469e35', roughness: 0.65 });
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#67cc48',
      roughness: 0.55,
      side: THREE.DoubleSide,
    });
    const stems = 6;
    for (let i = 0; i < stems; i++) {
      const angle = (i / stems) * Math.PI * 2;
      const r = 0.08 + (i % 2) * 0.12;
      const sx = Math.cos(angle) * r;
      const sz = Math.sin(angle) * r;
      const h = innerH * (0.34 + (i % 3) * 0.09);

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 0, sz),
        new THREE.Vector3(sx * 1.25, h * 0.55, sz * 1.25),
        new THREE.Vector3(sx * 1.45, h, sz * 1.45),
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.015, 5, false), stemMat);
      g.add(stem);

      const pts = curve.getPoints(5);
      for (let lv = 1; lv < pts.length; lv++) {
        for (let side = 0; side < 2; side++) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.095, 6, 5), leafMat);
          leaf.scale.set(1.65, 0.22, 0.78);
          const yaw = angle + lv * 1.3 + side * Math.PI;
          leaf.position.set(
            pts[lv].x + Math.cos(yaw) * 0.08,
            pts[lv].y,
            pts[lv].z + Math.sin(yaw) * 0.08
          );
          leaf.rotation.y = -yaw;
          leaf.rotation.z = 0.25;
          g.add(leaf);
        }
      }
    }
    return { group: g, swayable: true };
  }

  if (plant.style === 'rosette') {
    // 小榕／闊葉叢生：深綠有光澤的寬大葉片
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#1f6e33',
      roughness: 0.35,
      metalness: 0.05,
    });
    const petioleMat = new THREE.MeshStandardMaterial({ color: '#1b4d27', roughness: 0.7 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
      const tilt = 0.35 + (i % 3) * 0.22;
      const stemLen = 0.24 + (i % 3) * 0.08;

      const petiole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, stemLen, 5), petioleMat);
      petiole.position.set(Math.cos(a) * 0.08, stemLen * 0.45, Math.sin(a) * 0.08);
      petiole.rotation.z = -Math.cos(a) * tilt;
      petiole.rotation.x = Math.sin(a) * tilt;
      g.add(petiole);

      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), leafMat);
      blade.scale.set(1.3, 0.14, 0.85);
      blade.position.set(Math.cos(a) * (0.16 + tilt * 0.14), stemLen * 0.88, Math.sin(a) * (0.16 + tilt * 0.14));
      blade.rotation.y = -a;
      blade.rotation.z = -0.35;
      g.add(blade);
    }
    return { group: g, swayable: true };
  }

  if (plant.style === 'moss') {
    // 莫絲球／莫絲叢：多層次深淺翠綠絨團
    const matDark = new THREE.MeshStandardMaterial({ color: '#245c20', roughness: 0.96 });
    const matLight = new THREE.MeshStandardMaterial({ color: '#3b8732', roughness: 0.92 });
    const blobs = [
      [0, 0.16, 0, 0.22, matDark],
      [-0.16, 0.12, 0.09, 0.16, matLight],
      [0.17, 0.11, -0.06, 0.15, matLight],
      [0.05, 0.14, 0.15, 0.14, matDark],
      [-0.08, 0.22, -0.05, 0.13, matLight],
    ] as const;
    for (const [bx, by, bz, br, bmat] of blobs) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), bmat);
      m.scale.set(1.15, 0.82, 1.05);
      m.position.set(bx, by, bz);
      g.add(m);
    }
    return { group: g, swayable: false };
  }

  if (plant.style === 'carpet') {
    const mat = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.88 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.18;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat);
      tuft.scale.set(1.25, 0.25, 1.25);
      tuft.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      g.add(tuft);
    }
    return { group: g, swayable: false };
  }

  if (plant.style === 'driftwood') {
    // 有機曲線自然流木（主枝幹＋雙分枝＋樹皮紋理）
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: '#6b4c35',
      roughness: 0.9,
    });

    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 0.1, 0.08),
      new THREE.Vector3(-0.22, 0.16, -0.04),
      new THREE.Vector3(0.24, 0.22, 0.05),
      new THREE.Vector3(0.62, 0.14, -0.06),
    ]);
    const mainTrunk = new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 20, 0.11, 9, false), woodMat);
    g.add(mainTrunk);

    const branch1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.18, -0.02),
      new THREE.Vector3(0.12, 0.36, -0.08),
      new THREE.Vector3(0.32, 0.52, -0.12),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(branch1, 12, 0.055, 7, false), woodMat));

    const branch2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, 0.2, 0.04),
      new THREE.Vector3(0.36, 0.34, 0.16),
      new THREE.Vector3(0.5, 0.42, 0.2),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(branch2, 10, 0.042, 7, false), woodMat));

    return { group: g, swayable: false };
  }

  if (plant.style === 'rock') {
    // 造景青龍石：確定性多頻雜訊稜角岩塊
    const rockGeo = new THREE.IcosahedronGeometry(0.34, 2);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        1 +
        0.18 * Math.sin(vx * 7 + vy * 5) +
        0.12 * Math.cos(vz * 8 - vx * 4) +
        (vy < 0 ? -0.22 : 0.12);
      pos.setXYZ(i, vx * n * 1.25, Math.max(-0.02, vy * n * 0.92), vz * n * 0.95);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.88,
      flatShading: true,
    });
    const mainRock = new THREE.Mesh(rockGeo, rockMat);
    mainRock.position.set(0, 0.22, 0);
    g.add(mainRock);

    const subRock = new THREE.Mesh(rockGeo.clone(), rockMat);
    subRock.scale.set(0.55, 0.5, 0.6);
    subRock.rotation.y = 1.4;
    subRock.position.set(0.28, 0.1, 0.14);
    g.add(subRock);
    return { group: g, swayable: false };
  }

  // 三孔躲避蝦屋：真實中空厚壁灰陶管
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 0.105, 0, Math.PI * 2, false);
  const holePath = new THREE.Path();
  holePath.absarc(0, 0, 0.075, 0, Math.PI * 2, true);
  ringShape.holes.push(holePath);

  const tubeGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 16,
  });
  tubeGeo.translate(0, 0, -0.22);

  const ceramicMat = new THREE.MeshStandardMaterial({ color: '#646d78', roughness: 0.82 });
  const positions = [
    [-0.105, 0.105, 0],
    [0.105, 0.105, 0],
    [0, 0.285, 0],
  ];
  for (const [tx, ty, tz] of positions) {
    const t = new THREE.Mesh(tubeGeo, ceramicMat);
    t.position.set(tx, ty, tz);
    g.add(t);
  }
  return { group: g, swayable: false };
}

function buildLivestockMesh(item: LivestockItem): { group: THREE.Group; tail?: THREE.Object3D } {
  const g = new THREE.Group();
  const baseColor = new THREE.Color(item.colorHex || '#38bdf8');
  const bodyMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.35, metalness: 0.12 });

  if (item.category === 'cory') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bodyMat);
    body.scale.set(1.65, 0.85, 0.72);
    g.add(body);

    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e1b18', roughness: 0.6 });
    const eyeBand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.17), darkMat);
    eyeBand.position.set(0.1, 0.01, 0);
    g.add(eyeBand);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 4), darkMat);
    dorsal.position.set(0.01, 0.11, 0);
    g.add(dorsal);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), bodyMat);
    tail.rotation.z = -Math.PI / 2;
    tail.position.set(-0.2, 0, 0);
    g.add(tail);
    return { group: g, tail };
  }

  if (item.category === 'shrimp') {
    // 細緻米蝦造型：微拱蝦身＋尾扇＋兩根細長前觸鬚
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), bodyMat);
    head.scale.set(1.4, 0.9, 0.85);
    head.position.set(0.04, 0.008, 0);
    g.add(head);

    const mid = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), bodyMat);
    mid.scale.set(1.3, 0.85, 0.8);
    mid.position.set(-0.015, 0.012, 0);
    g.add(mid);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.075, 5), bodyMat);
    tail.rotation.z = -Math.PI / 2 - 0.25;
    tail.position.set(-0.075, -0.002, 0);
    g.add(tail);

    const antMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.7 });
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.002, 0.11, 4), antMat);
      ant.rotation.z = Math.PI / 2 - 0.25;
      ant.rotation.y = side * 0.35;
      ant.position.set(0.11, 0.015, side * 0.022);
      g.add(ant);
    }
    return { group: g };
  }

  if (item.category === 'snail') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), bodyMat);
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.7 });
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 6, 12), stripeMat);
    g.add(shell, stripe);
    return { group: g };
  }

  const isRound = item.category === 'round_fish';
  const body = new THREE.Mesh(new THREE.SphereGeometry(isRound ? 0.1 : 0.075, 10, 8), bodyMat);
  body.scale.set(isRound ? 1.3 : 2.1, isRound ? 1.2 : 0.72, 0.45);
  g.add(body);

  if (item.category === 'tetra') {
    const neonMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.65,
    });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.075), neonMat);
    stripe.position.set(0.02, 0.02, 0);
    g.add(stripe);
  }

  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.14, 0, 0);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), bodyMat);
  tail.rotation.z = -Math.PI / 2;
  tail.position.set(-0.04, 0, 0);
  tailPivot.add(tail);
  g.add(tailPivot);
  return { group: g, tail: tailPivot };
}

function buildEquipmentMesh(
  eq: EquipmentItem,
  tankH: number,
  waterTopY: number,
  maxSubH: number,
  sideHint: 'left' | 'right' | 'back'
): { group: THREE.Group; bubbleOriginLocal?: THREE.Vector3 } {
  const g = new THREE.Group();
  const placement = eq.placement;
  if (!placement || !placement.showIn3D || placement.visualType === 'none') {
    return { group: g };
  }

  const darkPlastic = new THREE.MeshStandardMaterial({ color: '#1b2028', roughness: 0.55 });
  const spongeMat = new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.96 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.45 });

  if (placement.visualType === 'sponge_filter') {
    const spongeH = Math.min(0.85, (waterTopY - maxSubH) * 0.48);
    const sponge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, spongeH, 14), spongeMat);
    sponge.position.set(0, spongeH / 2 + 0.04, 0);
    g.add(sponge);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.05, 14), darkPlastic);
    base.position.set(0, 0.025, 0);
    g.add(base);

    const pipeH = Math.max(0.35, waterTopY - maxSubH - spongeH - 0.15);
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, pipeH, 10), pipeMat);
    riser.position.set(0, spongeH + 0.04 + pipeH / 2, 0);
    g.add(riser);

    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.09), darkPlastic);
    nozzle.position.set(0.05, spongeH + pipeH + 0.04, 0);
    g.add(nozzle);

    const airTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, tankH - maxSubH + 0.25, 6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.6 })
    );
    airTube.position.set(-0.1, (tankH - maxSubH) / 2 + 0.08, -0.04);
    g.add(airTube);

    return {
      group: g,
      bubbleOriginLocal: new THREE.Vector3(0.1, spongeH + pipeH + 0.06, 0),
    };
  }

  if (placement.visualType === 'hob_filter') {
    const tubeTopY = tankH + 0.06;
    const intakeBottomY = maxSubH + 0.28;
    const intakeH = Math.max(0.5, tubeTopY - intakeBottomY);

    const intakeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, intakeH, 10), pipeMat);
    intakeTube.position.set(0, intakeBottomY + intakeH / 2, 0);
    g.add(intakeTube);

    const guardSponge = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.42, 12), spongeMat);
    guardSponge.position.set(0, intakeBottomY + 0.16, 0);
    g.add(guardSponge);

    const boxOffset =
      sideHint === 'right'
        ? new THREE.Vector3(0.46, 0, 0)
        : sideHint === 'left'
          ? new THREE.Vector3(-0.46, 0, 0)
          : new THREE.Vector3(0, 0, -0.46);

    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(
        sideHint === 'back' ? 0.22 : 0.48,
        0.09,
        sideHint === 'back' ? 0.48 : 0.22
      ),
      darkPlastic
    );
    bridge.position.set(boxOffset.x * 0.5, tubeTopY, boxOffset.z * 0.5);
    g.add(bridge);

    const bodyH = Math.min(1.45, tankH * 0.62);
    const filterBox = new THREE.Mesh(
      new THREE.BoxGeometry(
        sideHint === 'back' ? 0.85 : 0.44,
        bodyH,
        sideHint === 'back' ? 0.44 : 0.82
      ),
      new THREE.MeshStandardMaterial({ color: '#141921', roughness: 0.42, metalness: 0.2 })
    );
    filterBox.position.set(boxOffset.x, tubeTopY - bodyH * 0.46, boxOffset.z);
    g.add(filterBox);

    return { group: g };
  }

  if (placement.visualType === 'heater') {
    const heaterLen = 1.25;
    const glassTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, heaterLen, 12),
      new THREE.MeshPhysicalMaterial({
        color: '#e2e8f0',
        transparent: true,
        opacity: 0.45,
        roughness: 0.12,
        metalness: 0.1,
      })
    );
    glassTube.rotation.z = Math.PI / 2;
    g.add(glassTube);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, heaterLen * 0.72, 8),
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        emissive: '#f97316',
        emissiveIntensity: 0.38,
      })
    );
    core.rotation.z = Math.PI / 2;
    g.add(core);

    const capLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.16, 12), darkPlastic);
    capLeft.rotation.z = Math.PI / 2;
    capLeft.position.set(-heaterLen / 2 - 0.04, 0, 0);
    g.add(capLeft);

    const capRight = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.082, 0.22, 12), darkPlastic);
    capRight.rotation.z = Math.PI / 2;
    capRight.position.set(heaterLen / 2 + 0.06, 0, 0);
    g.add(capRight);

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    led.position.set(heaterLen * 0.25, 0, 0.065);
    g.add(led);

    const tiltRad = ((placement.tiltDeg ?? 25) * Math.PI) / 180;
    g.rotation.z = tiltRad;

    return { group: g };
  }

  return { group: g };
}

export const Aquarium3DViewer: React.FC<Aquarium3DViewerProps> = ({
  tank,
  equipment,
  plants,
  livestock,
  companion = null,
  previewWaterDropCm = 0,
  compact = false,
  onUpdatePlantLayout,
  onUpdateEquipmentPlacement,
  onQuickAddPlant,
  onDeletePlant,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  // 預設為「純觀賞」模式（不誤觸造景），需要擺設時可切換為「自由造景」
  const [sculptMode, setSculptMode] = useState(false);
  const [selectedRef, setSelectedRef] = useState<{ kind: 'plant' | 'equipment'; id: string } | null>(
    null
  );

  // 用 ref 保持最新狀態供 Three.js pointer event 讀取，避免重建整個 WebGL 場景
  const sculptModeRef = useRef(sculptMode);
  sculptModeRef.current = sculptMode;
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedRef?.id ?? null;

  const callbacksRef = useRef({
    onUpdatePlantLayout,
    onUpdateEquipmentPlacement,
    equipment,
    plants,
  });
  callbacksRef.current = {
    onUpdatePlantLayout,
    onUpdateEquipmentPlacement,
    equipment,
    plants,
  };

  const volumes = calculateTankVolumes(tank);

  const selectedPlant = useMemo(
    () => (selectedRef?.kind === 'plant' ? plants.find((p) => p.id === selectedRef.id) ?? null : null),
    [selectedRef, plants]
  );
  const selectedEq = useMemo(
    () =>
      selectedRef?.kind === 'equipment'
        ? equipment.find((e) => e.id === selectedRef.id) ?? null
        : null,
    [selectedRef, equipment]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060f1c');

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.0;
    controls.maxDistance = 16;
    controlsRef.current = controls;

    // 燈光設置（真實水草跨燈＋暖白主光＋水波青光補光）
    scene.add(new THREE.AmbientLight('#cde7ff', 0.85));

    const topLight = new THREE.DirectionalLight('#fffaf0', 1.75);
    topLight.position.set(1.2, 6.5, 2.2);
    scene.add(topLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.6);
    rimLight.position.set(-4, 2.5, -3.5);
    scene.add(rimLight);

    // 尺寸縮放：10 cm = 1.0 unit
    const S = 0.1;
    const L = Math.max(1.2, tank.lengthCm * S);
    const W = Math.max(0.8, tank.widthCm * S);
    const H = Math.max(1.0, tank.heightCm * S);
    const innerL = L - 0.06;
    const innerW = W - 0.06;

    // 雙缸並排座標計算（主缸與旁缸共用同一張桌面）
    const compL = companion ? Math.max(1.2, companion.tank.lengthCm * S) : 0;
    const compW = companion ? Math.max(0.8, companion.tank.widthCm * S) : 0;
    const compH = companion ? Math.max(1.0, companion.tank.heightCm * S) : 0;
    const tankGap = 0.36; // 兩缸間距約 3.6 cm
    const totalL = companion ? L + tankGap + compL : L;
    const maxW = companion ? Math.max(W, compW) : W;
    const maxH = companion ? Math.max(H, compH) : H;

    let mainOffsetX = 0;
    let compOffsetX = 0;
    if (companion) {
      if (companion.side === 'left') {
        // 副缸在左、主缸在右
        compOffsetX = -totalL / 2 + compL / 2;
        mainOffsetX = totalL / 2 - L / 2;
      } else {
        // 主缸在左、副缸在右
        mainOffsetX = -totalL / 2 + L / 2;
        compOffsetX = totalL / 2 - compL / 2;
      }
    }

    const fitDim = Math.max(totalL * (companion ? 0.92 : 1.08), maxW, maxH * 1.45);
    camera.position.set(
      companion ? fitDim * 0.18 : fitDim * 0.38,
      maxH * 0.92 + fitDim * 0.16,
      fitDim * 1.42
    );
    controls.target.set(0, maxH * 0.46, 0);
    controls.update();

    // 共用木紋桌面
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(totalL + 1.8, 0.14, maxW + 1.2),
      new THREE.MeshStandardMaterial({ color: '#3b2e24', roughness: 0.85 })
    );
    table.position.set(0, -0.09, 0);
    scene.add(table);

    // 主控魚缸容器（所有主缸內部元素放入此群組並水平偏移至 mainOffsetX）
    const mainRoot = new THREE.Group();
    mainRoot.position.set(mainOffsetX, 0, 0);
    scene.add(mainRoot);

    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(L + 0.04, 0.03, W + 0.04),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.95 })
    );
    matMesh.position.set(0, -0.005, 0);
    mainRoot.add(matMesh);

    // 魚缸黑色背卡（提升水草與魚隻對比質感）
    const backCard = new THREE.Mesh(
      new THREE.PlaneGeometry(L - 0.02, H - 0.02),
      new THREE.MeshStandardMaterial({ color: '#09131f', roughness: 0.95 })
    );
    backCard.position.set(0, H / 2, -W / 2 - 0.006);
    mainRoot.add(backCard);

    // 上方 LED 跨燈架
    const lampBar = new THREE.Mesh(
      new THREE.BoxGeometry(L * 0.96, 0.08, 0.36),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5, metalness: 0.4 })
    );
    lampBar.position.set(0, H + 0.12, 0);
    mainRoot.add(lampBar);

    const lampGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(L * 0.9, 0.22),
      new THREE.MeshBasicMaterial({ color: '#f0f9ff', side: THREE.DoubleSide })
    );
    lampGlow.rotation.x = Math.PI / 2;
    lampGlow.position.set(0, H + 0.075, 0);
    mainRoot.add(lampGlow);

    // 玻璃缸體（直角 / 前方圓弧彎角）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.13,
      roughness: 0.06,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const tankGeo =
      tank.shape === 'curved'
        ? createCurvedTankGeometry(L, H, W, Math.min(L, W) * 0.16)
        : new THREE.BoxGeometry(L, H, W);
    const glassMesh = new THREE.Mesh(tankGeo, glassMat);
    glassMesh.position.set(0, H / 2, 0);
    mainRoot.add(glassMesh);

    const edgeLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(tankGeo, 20),
      new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.6 })
    );
    edgeLines.position.copy(glassMesh.position);
    mainRoot.add(edgeLines);

    // 分區底砂
    const texturesToDispose: THREE.Texture[] = [];
    const woodTex = createWoodTexture();
    const causticsTex = createCausticsTexture();
    texturesToDispose.push(woodTex, causticsTex);

    const gridCols = tank.substrateGridCols || 16;
    const gridRows = tank.substrateGridRows || 10;
    const cellW = innerL / gridCols;
    const cellD = innerW / gridRows;

    const cellGrid: Array<{ type: SubstrateType; depthCm: number } | null> = new Array(
      gridCols * gridRows
    ).fill(null);

    for (const z of tank.substrates) {
      const rStart = Math.max(0, Math.min(gridRows, z.row ?? 0));
      const rEnd = Math.max(rStart, Math.min(gridRows, (z.row ?? 0) + (z.rowSpan ?? gridRows)));
      const cStart = Math.max(0, Math.min(gridCols, z.col ?? 0));
      const cEnd = Math.max(cStart, Math.min(gridCols, (z.col ?? 0) + (z.colSpan ?? gridCols)));
      for (let r = rStart; r < rEnd; r++) {
        for (let c = cStart; c < cEnd; c++) {
          cellGrid[r * gridCols + c] =
            z.type === 'bare' || z.depthCm <= 0 ? null : { type: z.type, depthCm: z.depthCm };
        }
      }
    }

    const materialCache = new Map<SubstrateType, THREE.MeshStandardMaterial>();
    const getSubMat = (type: SubstrateType) => {
      if (!materialCache.has(type)) {
        const tex = createSubstrateTexture(type);
        texturesToDispose.push(tex);
        materialCache.set(type, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
      }
      return materialCache.get(type)!;
    };

    let maxSubH = 0.02;
    for (let r = 0; r < gridRows; r++) {
      let c = 0;
      while (c < gridCols) {
        const cell = cellGrid[r * gridCols + c];
        if (!cell) {
          c++;
          continue;
        }
        let span = 1;
        while (c + span < gridCols) {
          const next = cellGrid[r * gridCols + (c + span)];
          if (next && next.type === cell.type && Math.abs(next.depthCm - cell.depthCm) < 0.01) {
            span++;
          } else {
            break;
          }
        }
        const subH = Math.max(0.05, Math.min(H * 0.45, cell.depthCm * S));
        maxSubH = Math.max(maxSubH, subH);
        const segL = cellW * span;
        const posX = -innerL / 2 + cellW * c + segL / 2;
        const posZ = -innerW / 2 + cellD * r + cellD / 2;

        const subMesh = new THREE.Mesh(
          new THREE.BoxGeometry(segL + 0.002, subH, cellD + 0.002),
          getSubMat(cell.type)
        );
        subMesh.position.set(posX, subH / 2 + 0.01, posZ);
        mainRoot.add(subMesh);
        c += span;
      }
    }

    // 水底焦散光影層（模擬水流波光粼粼）
    const causticsPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.04, innerW - 0.04),
      new THREE.MeshBasicMaterial({
        map: causticsTex,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    causticsPlane.rotation.x = -Math.PI / 2;
    causticsPlane.position.set(0, maxSubH + 0.02, 0);
    mainRoot.add(causticsPlane);

    // 水體與水面
    const marginUnits = (tank.waterMarginCm ?? 2) * S;
    const dropUnits = Math.max(0, previewWaterDropCm * S);
    const waterTopY = Math.max(maxSubH + 0.15, H - marginUnits - dropUnits);
    const waterHeight = Math.max(0.1, waterTopY - maxSubH);

    const waterBody = new THREE.Mesh(
      new THREE.BoxGeometry(innerL - 0.01, waterHeight, innerW - 0.01),
      new THREE.MeshPhysicalMaterial({
        color: '#0ea5e9',
        transparent: true,
        opacity: 0.11,
        roughness: 0.15,
        depthWrite: false,
      })
    );
    waterBody.position.set(0, maxSubH + waterHeight / 2, 0);
    mainRoot.add(waterBody);

    const waterSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.01, innerW - 0.01),
      new THREE.MeshPhysicalMaterial({
        color: '#7dd3fc',
        transparent: true,
        opacity: 0.3,
        roughness: 0.08,
        side: THREE.DoubleSide,
      })
    );
    waterSurface.rotation.x = -Math.PI / 2;
    waterSurface.position.set(0, waterTopY, 0);
    mainRoot.add(waterSurface);

    // 選取發光光環
    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.35, 32),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.visible = false;
    mainRoot.add(selectionRing);

    // 可互動拖曳物件清單與實體障礙物（硬體設備＋非植物硬造景，魚蝦不可穿過）
    const interactiveHandles: InteractiveHandle[] = [];
    const swayObjects: Array<{ group: THREE.Group; baseRotZ: number; phase: number }> = [];
    const solidObstacles: THREE.Box3[] = [];
    const tankInnerBox = new THREE.Box3(
      new THREE.Vector3(-innerL / 2, maxSubH, -innerW / 2),
      new THREE.Vector3(innerL / 2, waterTopY, innerW / 2)
    );

    const registerObstacleFromObject = (obj: THREE.Object3D) => {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      // 轉回 mainRoot 局部座標並裁切在魚缸內部（排除掛在缸外的外掛盒）
      box.translate(new THREE.Vector3(-mainRoot.position.x, -mainRoot.position.y, -mainRoot.position.z));
      box.intersect(tankInnerBox);
      if (!box.isEmpty()) {
        solidObstacles.push(box);
      }
    };

    // 擺放硬體設備（水妖精、外掛過濾、加溫棒）
    const bubbleOrigins: THREE.Vector3[] = [];
    for (const eq of equipment) {
      const p = eq.placement;
      if (!p || !p.showIn3D || p.visualType === 'none') continue;

      const sideHint: 'left' | 'right' | 'back' =
        p.positionX > 0.78 ? 'right' : p.positionX < 0.22 ? 'left' : 'back';
      const { group: eqMesh, bubbleOriginLocal } = buildEquipmentMesh(
        eq,
        H,
        waterTopY,
        maxSubH,
        sideHint
      );

      const scaleVal = p.scale ?? 1.0;
      eqMesh.scale.setScalar(scaleVal);

      const px = -innerL / 2 + 0.16 + p.positionX * (innerL - 0.32);
      const pz = -innerW / 2 + 0.16 + p.positionZ * (innerW - 0.32);

      let baseY = maxSubH;
      if (p.visualType === 'heater') {
        baseY = maxSubH + 0.2 + (p.positionY ?? 0.48) * Math.max(0.3, waterHeight - 0.4);
        eqMesh.position.set(px, baseY, pz);
      } else if (p.visualType === 'sponge_filter') {
        baseY = maxSubH;
        eqMesh.position.set(px, baseY, pz);
        if (bubbleOriginLocal) {
          bubbleOrigins.push(bubbleOriginLocal.clone().multiplyScalar(scaleVal).add(eqMesh.position));
        }
      } else if (p.visualType === 'hob_filter') {
        baseY = 0;
        const clampedX =
          sideHint === 'right' ? innerL / 2 - 0.18 : sideHint === 'left' ? -innerL / 2 + 0.18 : px;
        const clampedZ = sideHint === 'back' ? -innerW / 2 + 0.18 : pz;
        eqMesh.position.set(clampedX, 0, clampedZ);
      }

      eqMesh.userData.interactiveId = eq.id;
      eqMesh.userData.interactiveKind = 'equipment';
      mainRoot.add(eqMesh);
      // 註冊所有硬體設備為不可穿透障礙物
      registerObstacleFromObject(eqMesh);

      interactiveHandles.push({
        kind: 'equipment',
        id: eq.id,
        label: eq.name,
        group: eqMesh,
        dragMode: p.visualType === 'heater' ? 'xy' : 'xz',
        baseY,
      });
    }

    // 擺放水草與造景（植物允許穿梭；沉木／青龍石／蝦屋註冊為不可撞穿障礙物）
    const SOLID_DECOR_STYLES: PlantVisualStyle[] = ['driftwood', 'rock', 'cave'];
    for (const plant of plants) {
      const { group: mesh, swayable } = buildOrganicPlantMesh(plant, H, woodTex);
      const scaleVal = plant.scale ?? 1.0;
      mesh.scale.setScalar(scaleVal);
      mesh.rotation.y = ((plant.rotationDeg ?? 0) * Math.PI) / 180;

      const px = -innerL / 2 + 0.22 + plant.positionX * (innerL - 0.44);
      const fallbackZ =
        plant.zone === 'foreground' ? 0.72 : plant.zone === 'background' ? 0.25 : 0.48;
      const zNorm = plant.positionZ ?? fallbackZ;
      const pz = -innerW / 2 + 0.18 + zNorm * (innerW - 0.36);
      const py = plant.zone === 'floating' ? waterTopY - 0.06 : maxSubH;

      mesh.position.set(px, py, pz);
      mesh.userData.interactiveId = plant.id;
      mesh.userData.interactiveKind = 'plant';
      mainRoot.add(mesh);

      if (SOLID_DECOR_STYLES.includes(plant.style)) {
        registerObstacleFromObject(mesh);
      }

      if (swayable) {
        swayObjects.push({ group: mesh, baseRotZ: mesh.rotation.z, phase: Math.random() * 6 });
      }

      interactiveHandles.push({
        kind: 'plant',
        id: plant.id,
        label: plant.name,
        group: mesh,
        dragMode: 'xz',
        baseY: py,
      });
    }

    // 輔助函式：檢查某個 3D 座標是否與硬體／硬造景障礙物重疊
    const tmpClosest = new THREE.Vector3();
    const isInsideObstacle = (x: number, y: number, z: number, pad: number) => {
      const pt = new THREE.Vector3(x, y, z);
      for (const box of solidObstacles) {
        box.clampPoint(pt, tmpClosest);
        if (pt.distanceTo(tmpClosest) < pad) return true;
      }
      return false;
    };

    // 輔助函式：將蜜蜂角螺的 (wall, u, y) 精準貼齊對應的內側玻璃壁
    const wallInset = 0.055;
    const placeSnailOnWall = (
      mesh: THREE.Group,
      wall: 'front' | 'back' | 'left' | 'right',
      u: number,
      y: number
    ) => {
      if (wall === 'front') {
        mesh.position.set(u, y, innerW / 2 - wallInset);
        mesh.rotation.set(Math.PI / 2, 0, 0);
      } else if (wall === 'back') {
        mesh.position.set(u, y, -innerW / 2 + wallInset);
        mesh.rotation.set(-Math.PI / 2, 0, 0);
      } else if (wall === 'left') {
        mesh.position.set(-innerL / 2 + wallInset, y, u);
        mesh.rotation.set(0, 0, -Math.PI / 2);
      } else {
        mesh.position.set(innerL / 2 - wallInset, y, u);
        mesh.rotation.set(0, 0, Math.PI / 2);
      }
    };

    // 擺放活體與建立平滑游動＋避撞動畫
    const swimmers: AnimatedSwimmer[] = [];
    const activeLivestock = livestock.filter((l) => l.status !== 'deceased' && l.count > 0);
    for (const item of activeLivestock) {
      const visualCount = Math.min(item.count, item.category === 'shrimp' ? 6 : 5);
      for (let i = 0; i < visualCount; i++) {
        const { group: mesh, tail } = buildLivestockMesh(item);
        const isBottom = item.category === 'cory';
        const isShrimp = item.category === 'shrimp';
        const isSnail = item.category === 'snail';
        const isTop = item.category === 'top_fish';

        const minX = isBottom ? -innerL * 0.05 : -innerL * 0.42;
        const maxX = innerL * 0.42;
        const minZ = -innerW * 0.38;
        const maxZ = innerW * 0.38;
        const minY = maxSubH + 0.08;
        const maxY = waterTopY - 0.14;
        const radius = isBottom ? 0.24 : isShrimp ? 0.16 : isSnail ? 0.14 : 0.22;

        // 蜜蜂角螺專屬：直接吸附在玻璃缸壁上
        if (isSnail) {
          const walls: Array<'front' | 'back' | 'left' | 'right'> = ['front', 'right', 'left', 'back'];
          const startWall = walls[i % walls.length];
          const halfSpan = startWall === 'front' || startWall === 'back' ? innerL / 2 - 0.2 : innerW / 2 - 0.2;
          const startU = (Math.random() - 0.5) * halfSpan * 1.4;
          const startY = minY + 0.18 + Math.random() * Math.max(0.2, (maxY - minY) * 0.55);
          placeSnailOnWall(mesh, startWall, startU, startY);
          mainRoot.add(mesh);

          swimmers.push({
            group: mesh,
            kind: 'snail',
            radius,
            speed: 0.065,
            phase: Math.random() * Math.PI * 2,
            baseY: startY,
            bounds: { minX, maxX, minY: minY + 0.06, maxY: maxY - 0.04, minZ, maxZ },
            dirX: 0,
            dirY: 0,
            dirZ: 0,
            currentYaw: 0,
            snailWall: startWall,
            snailU: startU,
            snailDu: (Math.random() > 0.5 ? 1 : -1) * 0.85,
            snailDy: (Math.random() - 0.5) * 0.45,
          });
          continue;
        }

        let baseY = maxSubH + waterHeight * 0.5;
        if (isBottom) baseY = maxSubH + 0.14;
        else if (isShrimp) baseY = minY + Math.random() * Math.max(0.15, (maxY - minY) * 0.55);
        else if (isTop) baseY = waterTopY - 0.2;
        else baseY = maxSubH + waterHeight * (0.38 + (i % 3) * 0.16);

        // 初始位置避開其他活體以及所有硬體／硬造景障礙物
        let spawnX = minX + Math.random() * (maxX - minX);
        let spawnZ = minZ + Math.random() * (maxZ - minZ);
        for (let attempt = 0; attempt < 24; attempt++) {
          const hitOther = swimmers.some((other) => {
            const dx = other.group.position.x - spawnX;
            const dy = other.group.position.y - baseY;
            const dz = other.group.position.z - spawnZ;
            return Math.hypot(dx, dy, dz) < radius + other.radius + 0.12;
          });
          const hitObs = isInsideObstacle(spawnX, baseY, spawnZ, radius + 0.08);
          if (!hitOther && !hitObs) break;
          spawnX = minX + Math.random() * (maxX - minX);
          spawnZ = minZ + Math.random() * (maxZ - minZ);
        }

        mesh.position.set(spawnX, baseY, spawnZ);
        mainRoot.add(mesh);

        const dirX = (Math.random() > 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.4);
        const dirZ = (Math.random() - 0.5) * 0.6;
        swimmers.push({
          group: mesh,
          tail,
          kind: isBottom ? 'bottom' : isShrimp ? 'shrimp' : 'fish',
          radius,
          speed: isShrimp ? 0.42 : isBottom ? 0.28 : 0.38 + Math.random() * 0.2,
          phase: Math.random() * Math.PI * 2,
          baseY,
          bounds: { minX, maxX, minY, maxY, minZ, maxZ },
          dirX,
          dirY: 0,
          dirZ,
          currentYaw: Math.atan2(-dirZ, dirX),
          shrimpState: isShrimp ? (Math.random() > 0.4 ? 'resting' : 'flying') : undefined,
          shrimpTimer: isShrimp ? 1.2 + Math.random() * 3.5 : undefined,
          shrimpTarget: isShrimp
            ? new THREE.Vector3(
                minX + Math.random() * (maxX - minX),
                minY + Math.random() * Math.max(0.2, maxY - minY),
                minZ + Math.random() * (maxZ - minZ)
              )
            : undefined,
        });
      }
    }

    // 水妖精氣泡
    const bubbles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3 }> = [];
    if (bubbleOrigins.length > 0) {
      const bubbleGeo = new THREE.SphereGeometry(0.022, 6, 6);
      const bubbleMat = new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.65,
      });
      for (const origin of bubbleOrigins) {
        for (let i = 0; i < 8; i++) {
          const b = new THREE.Mesh(bubbleGeo, bubbleMat);
          b.position.set(
            origin.x + (Math.random() - 0.5) * 0.08,
            origin.y + Math.random() * Math.max(0.2, waterTopY - origin.y),
            origin.z + (Math.random() - 0.5) * 0.08
          );
          mainRoot.add(b);
          bubbles.push({ mesh: b, origin });
        }
      }
    }

    // 雙缸並排：建立旁缸（如副缸在左、主缸在右）
    if (companion) {
      const cTank = companion.tank;
      const cInnerL = compL - 0.06;
      const cInnerW = compW - 0.06;
      const compRoot = new THREE.Group();
      // 前緣與主缸齊平，貼近真實桌面並排效果
      compRoot.position.set(compOffsetX, 0, (W - compW) / 2);
      scene.add(compRoot);

      const cMat = new THREE.Mesh(
        new THREE.BoxGeometry(compL + 0.04, 0.03, compW + 0.04),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.95 })
      );
      cMat.position.set(0, -0.005, 0);
      compRoot.add(cMat);

      const cBack = new THREE.Mesh(
        new THREE.PlaneGeometry(compL - 0.02, compH - 0.02),
        new THREE.MeshStandardMaterial({ color: '#09131f', roughness: 0.95 })
      );
      cBack.position.set(0, compH / 2, -compW / 2 - 0.006);
      compRoot.add(cBack);

      const cGeo =
        cTank.shape === 'curved'
          ? createCurvedTankGeometry(compL, compH, compW, Math.min(compL, compW) * 0.16)
          : new THREE.BoxGeometry(compL, compH, compW);
      const cGlass = new THREE.Mesh(cGeo, glassMat);
      cGlass.position.set(0, compH / 2, 0);
      compRoot.add(cGlass);

      const cEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(cGeo, 20),
        new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.55 })
      );
      cEdges.position.copy(cGlass.position);
      compRoot.add(cEdges);

      // 旁缸底砂
      const cCols = cTank.substrateGridCols || 12;
      const cRows = cTank.substrateGridRows || 8;
      const cCellW = cInnerL / cCols;
      const cCellD = cInnerW / cRows;
      let cMaxSubH = 0.02;
      for (const z of cTank.substrates) {
        if (z.type === 'bare' || z.depthCm <= 0) continue;
        const subH = Math.max(0.05, Math.min(compH * 0.45, z.depthCm * S));
        cMaxSubH = Math.max(cMaxSubH, subH);
        const segL = cCellW * (z.colSpan ?? cCols);
        const segD = cCellD * (z.rowSpan ?? cRows);
        const px = -cInnerL / 2 + cCellW * (z.col ?? 0) + segL / 2;
        const pz = -cInnerW / 2 + cCellD * (z.row ?? 0) + segD / 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(segL, subH, segD), getSubMat(z.type));
        m.position.set(px, subH / 2 + 0.01, pz);
        compRoot.add(m);
      }

      const cWaterTopY = Math.max(cMaxSubH + 0.15, compH - (cTank.waterMarginCm ?? 2) * S);
      const cWaterH = Math.max(0.1, cWaterTopY - cMaxSubH);

      const cWater = new THREE.Mesh(
        new THREE.BoxGeometry(cInnerL - 0.01, cWaterH, cInnerW - 0.01),
        new THREE.MeshPhysicalMaterial({
          color: '#0ea5e9',
          transparent: true,
          opacity: 0.11,
          roughness: 0.15,
          depthWrite: false,
        })
      );
      cWater.position.set(0, cMaxSubH + cWaterH / 2, 0);
      compRoot.add(cWater);

      const cSurface = new THREE.Mesh(
        new THREE.PlaneGeometry(cInnerL - 0.01, cInnerW - 0.01),
        new THREE.MeshPhysicalMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.28,
          roughness: 0.08,
          side: THREE.DoubleSide,
        })
      );
      cSurface.rotation.x = -Math.PI / 2;
      cSurface.position.set(0, cWaterTopY, 0);
      compRoot.add(cSurface);

      // 旁缸設備（外掛過濾、加溫棒、水妖精）
      for (const eq of companion.equipment) {
        const p = eq.placement;
        if (!p || !p.showIn3D || p.visualType === 'none') continue;
        // 避免旁缸外掛往主缸內側突出撞缸，自動偏外側或後側
        let sideHint: 'left' | 'right' | 'back' =
          p.positionX > 0.78 ? 'right' : p.positionX < 0.22 ? 'left' : 'back';
        if (companion.side === 'left' && sideHint === 'right') sideHint = 'back';
        if (companion.side === 'right' && sideHint === 'left') sideHint = 'back';

        const { group: eqMesh } = buildEquipmentMesh(eq, compH, cWaterTopY, cMaxSubH, sideHint);
        eqMesh.scale.setScalar(p.scale ?? 0.9);
        const px = -cInnerL / 2 + 0.16 + p.positionX * (cInnerL - 0.32);
        const pz = -cInnerW / 2 + 0.16 + p.positionZ * (cInnerW - 0.32);
        if (p.visualType === 'heater') {
          eqMesh.position.set(
            px,
            cMaxSubH + 0.18 + (p.positionY ?? 0.45) * Math.max(0.25, cWaterH - 0.35),
            pz
          );
        } else if (p.visualType === 'hob_filter') {
          const cx =
            sideHint === 'right' ? cInnerL / 2 - 0.16 : sideHint === 'left' ? -cInnerL / 2 + 0.16 : px;
          const cz = sideHint === 'back' ? -cInnerW / 2 + 0.16 : pz;
          eqMesh.position.set(cx, 0, cz);
        } else {
          eqMesh.position.set(px, cMaxSubH, pz);
        }
        compRoot.add(eqMesh);
      }

      // 旁缸水草與造景
      for (const pl of companion.plants) {
        const { group: pm, swayable } = buildOrganicPlantMesh(pl, compH, woodTex);
        pm.scale.setScalar(pl.scale ?? 0.9);
        pm.rotation.y = ((pl.rotationDeg ?? 0) * Math.PI) / 180;
        const px = -cInnerL / 2 + 0.2 + pl.positionX * (cInnerL - 0.4);
        const pz = -cInnerW / 2 + 0.16 + (pl.positionZ ?? 0.5) * (cInnerW - 0.32);
        const py = pl.zone === 'floating' ? cWaterTopY - 0.05 : cMaxSubH;
        pm.position.set(px, py, pz);
        compRoot.add(pm);
        if (swayable) swayObjects.push({ group: pm, baseRotZ: pm.rotation.z, phase: Math.random() * 6 });
      }
    }

    // 3D Raycasting 拖曳互動系統
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const dragPlane = new THREE.Plane();
    const hitPoint = new THREE.Vector3();
    const dragOffset = new THREE.Vector3();
    let draggingHandle: InteractiveHandle | null = null;
    let movedDuringDrag = false;

    const getNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const findInteractiveHandle = (obj: THREE.Object3D | null): InteractiveHandle | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur.userData.interactiveId) {
          return interactiveHandles.find((h) => h.id === cur!.userData.interactiveId) || null;
        }
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!sculptModeRef.current || e.button !== 0) return;
      getNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);

      const roots = interactiveHandles.map((h) => h.group);
      const hits = raycaster.intersectObjects(roots, true);
      if (hits.length === 0) {
        setSelectedRef(null);
        return;
      }

      const handle = findInteractiveHandle(hits[0].object);
      if (!handle) return;

      draggingHandle = handle;
      movedDuringDrag = false;
      setSelectedRef({ kind: handle.kind, id: handle.id });
      controls.enabled = false;
      renderer.domElement.style.cursor = 'grabbing';

      const worldPos = handle.group.position.clone().add(mainRoot.position);
      if (handle.dragMode === 'xy') {
        dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), worldPos);
      } else {
        dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), worldPos);
      }

      if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
        dragOffset.copy(worldPos).sub(hitPoint);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!sculptModeRef.current) return;
      getNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);

      if (draggingHandle) {
        if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
          movedDuringDrag = true;
          const localTarget = hitPoint.add(dragOffset).sub(mainRoot.position);
          const minX = -innerL / 2 + 0.16;
          const maxX = innerL / 2 - 0.16;
          const minZ = -innerW / 2 + 0.16;
          const maxZ = innerW / 2 - 0.16;

          draggingHandle.group.position.x = THREE.MathUtils.clamp(localTarget.x, minX, maxX);
          if (draggingHandle.dragMode === 'xy') {
            const minY = maxSubH + 0.2;
            const maxY = waterTopY - 0.18;
            draggingHandle.group.position.y = THREE.MathUtils.clamp(localTarget.y, minY, maxY);
          } else {
            draggingHandle.group.position.z = THREE.MathUtils.clamp(localTarget.z, minZ, maxZ);
          }
        }
        return;
      }

      // 懸停提示手勢
      const hits = raycaster.intersectObjects(
        interactiveHandles.map((h) => h.group),
        true
      );
      renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : 'default';
    };

    const onPointerUp = () => {
      if (!draggingHandle) return;
      const finished = draggingHandle;
      draggingHandle = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = 'grab';

      if (!movedDuringDrag) return;

      const normX = THREE.MathUtils.clamp(
        (finished.group.position.x - (-innerL / 2 + 0.22)) / Math.max(0.1, innerL - 0.44),
        0.04,
        0.96
      );
      const normZ = THREE.MathUtils.clamp(
        (finished.group.position.z - (-innerW / 2 + 0.18)) / Math.max(0.1, innerW - 0.36),
        0.08,
        0.92
      );

      if (finished.kind === 'plant') {
        callbacksRef.current.onUpdatePlantLayout?.(finished.id, {
          positionX: Number(normX.toFixed(3)),
          positionZ: Number(normZ.toFixed(3)),
        });
      } else {
        const eq = callbacksRef.current.equipment.find((x) => x.id === finished.id);
        if (eq?.placement) {
          const nextPlacement: EquipmentPlacement = {
            ...eq.placement,
            positionX: Number(normX.toFixed(3)),
            positionZ: Number(normZ.toFixed(3)),
          };
          if (finished.dragMode === 'xy') {
            const normY = THREE.MathUtils.clamp(
              (finished.group.position.y - (maxSubH + 0.2)) / Math.max(0.2, waterHeight - 0.4),
              0.05,
              0.95
            );
            nextPlacement.positionY = Number(normY.toFixed(3));
          }
          callbacksRef.current.onUpdateEquipmentPlacement?.(finished.id, nextPlacement);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // 動畫迴圈
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // 水面波動＋焦散漂移
      waterSurface.position.y = waterTopY + Math.sin(elapsed * 2.1) * 0.009;
      causticsTex.offset.x = Math.sin(elapsed * 0.25) * 0.15;
      causticsTex.offset.y = Math.cos(elapsed * 0.2) * 0.12;

      // 水草隨水流輕輕搖曳
      for (const sw of swayObjects) {
        sw.group.rotation.z = sw.baseRotZ + Math.sin(elapsed * 1.4 + sw.phase) * 0.045;
      }

      // 選取光環跟隨選中物件
      const activeHandle = selectedIdRef.current
        ? interactiveHandles.find((h) => h.id === selectedIdRef.current)
        : null;
      if (activeHandle && sculptModeRef.current) {
        selectionRing.visible = true;
        selectionRing.position.set(
          activeHandle.group.position.x,
          Math.max(maxSubH + 0.03, activeHandle.group.position.y + 0.02),
          activeHandle.group.position.z
        );
        const pulse = 1 + Math.sin(elapsed * 5) * 0.08;
        selectionRing.scale.setScalar(pulse);
      } else {
        selectionRing.visible = false;
      }

      // 氣泡上升
      for (const b of bubbles) {
        b.mesh.position.y += dt * 0.55;
        if (b.mesh.position.y >= waterTopY) {
          b.mesh.position.y = b.origin.y;
        }
      }

      // 1. 全活體 3D 避撞分離系統（魚、鼠魚、蝦、螺互不相撞）
      for (let i = 0; i < swimmers.length; i++) {
        const a = swimmers[i];
        for (let j = i + 1; j < swimmers.length; j++) {
          const b = swimmers[j];
          const dx = a.group.position.x - b.group.position.x;
          const dy = a.group.position.y - b.group.position.y;
          const dz = a.group.position.z - b.group.position.z;
          const dist = Math.hypot(dx, dy, dz) || 0.001;
          const minSep = a.radius + b.radius;
          const senseRange = minSep * 1.65;

          if (dist < senseRange) {
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            const strength = ((senseRange - dist) / senseRange) * 2.6 * dt;

            // 平滑轉向避讓
            if (a.kind !== 'shrimp' || a.shrimpState === 'flying') {
              a.dirX += nx * strength;
              a.dirZ += nz * strength;
              if (a.kind === 'fish') a.dirY += ny * strength * 0.6;
            }
            if (b.kind !== 'shrimp' || b.shrimpState === 'flying') {
              b.dirX -= nx * strength;
              b.dirZ -= nz * strength;
              if (b.kind === 'fish') b.dirY -= ny * strength * 0.6;
            }

            // 正在停頓的米蝦若遇魚或鼠魚靠近，立即像直升機般受驚起飛閃避
            const triggerShrimpTakeoff = (shrimp: AnimatedSwimmer, awayX: number, awayZ: number) => {
              if (shrimp.kind !== 'shrimp' || shrimp.shrimpState !== 'resting') return;
              shrimp.shrimpState = 'flying';
              shrimp.shrimpTimer = 2.0;
              shrimp.shrimpTarget = new THREE.Vector3(
                THREE.MathUtils.clamp(
                  shrimp.group.position.x + awayX * 0.65 + (Math.random() - 0.5) * 0.4,
                  shrimp.bounds.minX,
                  shrimp.bounds.maxX
                ),
                THREE.MathUtils.clamp(
                  shrimp.group.position.y + 0.25 + Math.random() * 0.45,
                  shrimp.bounds.minY,
                  shrimp.bounds.maxY
                ),
                THREE.MathUtils.clamp(
                  shrimp.group.position.z + awayZ * 0.65 + (Math.random() - 0.5) * 0.4,
                  shrimp.bounds.minZ,
                  shrimp.bounds.maxZ
                )
              );
            };
            if (dist < minSep * 1.25) {
              triggerShrimpTakeoff(a, nx, nz);
              triggerShrimpTakeoff(b, -nx, -nz);
            }

            // 硬防撞保護：絕對不穿模疊在一起（角螺保持緊貼玻璃壁，由魚蝦讓開）
            if (dist < minSep) {
              const push = (minSep - dist) * 0.55;
              if (a.kind !== 'snail') {
                const factor = b.kind === 'snail' ? 1.8 : 1.0;
                a.group.position.x = THREE.MathUtils.clamp(
                  a.group.position.x + nx * push * factor,
                  a.bounds.minX,
                  a.bounds.maxX
                );
                a.group.position.z = THREE.MathUtils.clamp(
                  a.group.position.z + nz * push * factor,
                  a.bounds.minZ,
                  a.bounds.maxZ
                );
                if (a.kind === 'fish' || a.kind === 'shrimp') {
                  a.group.position.y = THREE.MathUtils.clamp(
                    a.group.position.y + ny * push * 0.6,
                    a.bounds.minY,
                    a.bounds.maxY
                  );
                }
              }
              if (b.kind !== 'snail') {
                const factor = a.kind === 'snail' ? 1.8 : 1.0;
                b.group.position.x = THREE.MathUtils.clamp(
                  b.group.position.x - nx * push * factor,
                  b.bounds.minX,
                  b.bounds.maxX
                );
                b.group.position.z = THREE.MathUtils.clamp(
                  b.group.position.z - nz * push * factor,
                  b.bounds.minZ,
                  b.bounds.maxZ
                );
                if (b.kind === 'fish' || b.kind === 'shrimp') {
                  b.group.position.y = THREE.MathUtils.clamp(
                    b.group.position.y - ny * push * 0.6,
                    b.bounds.minY,
                    b.bounds.maxY
                  );
                }
              }
            }
          }
        }
      }

      // 1.5 硬體設備與非植物造景避障系統（過濾器／水妖精／加溫棒／流木／青龍石／蝦屋皆不可撞穿）
      const obsCenter = new THREE.Vector3();
      for (const s of swimmers) {
        if (s.kind === 'snail') continue;
        for (const box of solidObstacles) {
          box.clampPoint(s.group.position, tmpClosest);
          const dx = s.group.position.x - tmpClosest.x;
          const dy = s.group.position.y - tmpClosest.y;
          const dz = s.group.position.z - tmpClosest.z;
          const dist = Math.hypot(dx, dy, dz);
          const pad = s.radius + 0.04;
          const sense = pad + 0.16;

          if (dist < sense) {
            let nx = 0;
            let ny = 0;
            let nz = 0;
            if (dist > 0.0005) {
              nx = dx / dist;
              ny = dy / dist;
              nz = dz / dist;
            } else {
              // 若剛好在包圍盒內，沿離包圍盒中心的方向推出
              box.getCenter(obsCenter);
              const cx = s.group.position.x - obsCenter.x;
              const cy = s.group.position.y - obsCenter.y;
              const cz = s.group.position.z - obsCenter.z;
              const cl = Math.hypot(cx, cy, cz) || 1;
              nx = cx / cl;
              ny = cy / cl;
              nz = cz / cl;
            }

            const steer = ((sense - dist) / sense) * 4.5 * dt;
            s.dirX += nx * steer;
            s.dirZ += nz * steer;
            if (s.kind === 'fish' || s.kind === 'shrimp') {
              s.dirY += ny * steer * 0.85;
            }

            // 硬防穿模：推回障礙物外部
            if (dist < pad) {
              const push = pad - dist + 0.01;
              s.group.position.x = THREE.MathUtils.clamp(
                s.group.position.x + nx * push,
                s.bounds.minX,
                s.bounds.maxX
              );
              s.group.position.z = THREE.MathUtils.clamp(
                s.group.position.z + nz * push,
                s.bounds.minZ,
                s.bounds.maxZ
              );
              if (s.kind === 'fish' || s.kind === 'shrimp') {
                s.group.position.y = THREE.MathUtils.clamp(
                  s.group.position.y + ny * push,
                  s.bounds.minY,
                  s.bounds.maxY
                );
                if (s.kind === 'fish') s.baseY = s.group.position.y;
              }
            }
          }
        }
      }

      // 2. 個別活體移動行為更新
      for (const s of swimmers) {
        if (s.kind === 'snail' && s.snailWall) {
          // 蜜蜂角螺：緊貼前／後／左／右四面玻璃缸壁緩慢爬行，遇轉角自然換壁
          const wall = s.snailWall;
          const halfSpan = wall === 'front' || wall === 'back' ? innerL / 2 - 0.1 : innerW / 2 - 0.1;
          let u = (s.snailU ?? 0) + (s.snailDu ?? 0.8) * s.speed * dt;
          let y = s.baseY + (s.snailDy ?? 0.2) * s.speed * dt;

          // 上下邊界反彈（底砂上方至水面下）
          if (y > s.bounds.maxY || y < s.bounds.minY) {
            s.snailDy = -(s.snailDy ?? 0.2);
            y = THREE.MathUtils.clamp(y, s.bounds.minY, s.bounds.maxY);
          }

          // 爬到玻璃轉角時順著換到相鄰玻璃壁
          let nextWall = wall;
          if (u > halfSpan) {
            if (wall === 'front') {
              nextWall = 'right';
              u = innerW / 2 - 0.12;
              s.snailDu = -Math.abs(s.snailDu ?? 0.8);
            } else if (wall === 'right') {
              nextWall = 'front';
              u = innerL / 2 - 0.12;
              s.snailDu = -Math.abs(s.snailDu ?? 0.8);
            } else if (wall === 'back') {
              nextWall = 'right';
              u = -innerW / 2 + 0.12;
              s.snailDu = Math.abs(s.snailDu ?? 0.8);
            } else {
              nextWall = 'front';
              u = -innerL / 2 + 0.12;
              s.snailDu = Math.abs(s.snailDu ?? 0.8);
            }
          } else if (u < -halfSpan) {
            if (wall === 'front') {
              nextWall = 'left';
              u = innerW / 2 - 0.12;
              s.snailDu = -Math.abs(s.snailDu ?? 0.8);
            } else if (wall === 'left') {
              nextWall = 'back';
              u = -innerL / 2 + 0.12;
              s.snailDu = Math.abs(s.snailDu ?? 0.8);
            } else if (wall === 'back') {
              nextWall = 'left';
              u = -innerW / 2 + 0.12;
              s.snailDu = Math.abs(s.snailDu ?? 0.8);
            } else {
              nextWall = 'back';
              u = innerL / 2 - 0.12;
              s.snailDu = -Math.abs(s.snailDu ?? 0.8);
            }
          }

          // 若爬行方向碰到貼壁硬體（如外掛入水管／水妖精／加溫棒），反向繞走
          s.snailWall = nextWall;
          s.snailU = u;
          s.baseY = y;
          placeSnailOnWall(s.group, nextWall, u, y);
          if (isInsideObstacle(s.group.position.x, s.group.position.y, s.group.position.z, s.radius + 0.04)) {
            s.snailDu = -(s.snailDu ?? 0.8);
            s.snailDy = -(s.snailDy ?? 0.25);
          }
          continue;
        }

        if (s.kind === 'shrimp') {
          // 米蝦「直升機式」三維停頓與飛行
          s.shrimpTimer = (s.shrimpTimer ?? 2) - dt;
          if (s.shrimpState === 'resting') {
            // 停留覓食：微幅呼吸抖動、姿態平穩
            s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, 0, Math.min(1, dt * 6));
            if (s.shrimpTimer <= 0) {
              // 切換為直升機起飛，挑選魚缸內避開硬體與硬造景的任意 3D 位置
              s.shrimpState = 'flying';
              s.shrimpTimer = 3.5;
              let tx = s.group.position.x;
              let ty = s.group.position.y;
              let tz = s.group.position.z;
              for (let attempt = 0; attempt < 15; attempt++) {
                const landOnBottom = Math.random() < 0.55;
                ty = landOnBottom
                  ? s.bounds.minY + Math.random() * 0.08
                  : s.bounds.minY + Math.random() * Math.max(0.2, s.bounds.maxY - s.bounds.minY);
                tx = s.bounds.minX + Math.random() * (s.bounds.maxX - s.bounds.minX);
                tz = s.bounds.minZ + Math.random() * (s.bounds.maxZ - s.bounds.minZ);
                if (!isInsideObstacle(tx, ty, tz, s.radius + 0.08)) break;
              }
              s.shrimpTarget = new THREE.Vector3(tx, ty, tz);
            }
          } else {
            // 直升機三維飛行：斜向升降＋懸停轉向
            const target = s.shrimpTarget ?? s.group.position;
            const toX = target.x - s.group.position.x;
            const toY = target.y - s.group.position.y;
            const toZ = target.z - s.group.position.z;
            const distToTarget = Math.hypot(toX, toY, toZ);

            if (distToTarget < 0.08 || (s.shrimpTimer ?? 0) <= 0) {
              // 抵達目標降落停頓（1.8 ~ 5.2 秒）
              s.shrimpState = 'resting';
              s.shrimpTimer = 1.8 + Math.random() * 3.4;
              s.dirX = 0;
              s.dirY = 0;
              s.dirZ = 0;
            } else {
              const inv = 1 / distToTarget;
              const desiredX = toX * inv;
              const desiredY = toY * inv;
              const desiredZ = toZ * inv;
              s.dirX = THREE.MathUtils.lerp(s.dirX, desiredX, Math.min(1, dt * 4));
              s.dirY = THREE.MathUtils.lerp(s.dirY, desiredY, Math.min(1, dt * 4));
              s.dirZ = THREE.MathUtils.lerp(s.dirZ, desiredZ, Math.min(1, dt * 4));

              // 接近目標時像直升機般減速懸停降落
              const cruiseSpeed = s.speed * Math.min(1, distToTarget * 2.2 + 0.25);
              s.group.position.x = THREE.MathUtils.clamp(
                s.group.position.x + s.dirX * cruiseSpeed * dt,
                s.bounds.minX,
                s.bounds.maxX
              );
              s.group.position.y = THREE.MathUtils.clamp(
                s.group.position.y + s.dirY * cruiseSpeed * dt,
                s.bounds.minY,
                s.bounds.maxY
              );
              s.group.position.z = THREE.MathUtils.clamp(
                s.group.position.z + s.dirZ * cruiseSpeed * dt,
                s.bounds.minZ,
                s.bounds.maxZ
              );

              // 飛行時的水平朝向與爬升俯仰角
              if (Math.hypot(s.dirX, s.dirZ) > 0.05) {
                const targetYaw = Math.atan2(-s.dirZ, s.dirX);
                let diff = targetYaw - s.currentYaw;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                s.currentYaw += diff * Math.min(1, dt * 7);
                s.group.rotation.y = s.currentYaw;
              }
              const targetPitch = THREE.MathUtils.clamp(s.dirY * 0.45, -0.35, 0.45);
              s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, targetPitch, Math.min(1, dt * 6));
            }
          }
          continue;
        }

        // 魚、鼠魚、螺：方向正規化，維持穩定游速
        const horizLen = Math.hypot(s.dirX, s.dirZ) || 1;
        s.dirX /= horizLen;
        s.dirZ /= horizLen;

        const move = s.speed * dt;
        s.group.position.x += s.dirX * move;
        s.group.position.z += s.dirZ * move;

        if (s.group.position.x > s.bounds.maxX || s.group.position.x < s.bounds.minX) {
          s.dirX *= -1;
          s.group.position.x = THREE.MathUtils.clamp(s.group.position.x, s.bounds.minX, s.bounds.maxX);
        }
        if (s.group.position.z > s.bounds.maxZ || s.group.position.z < s.bounds.minZ) {
          s.dirZ *= -1;
          s.group.position.z = THREE.MathUtils.clamp(s.group.position.z, s.bounds.minZ, s.bounds.maxZ);
        }

        if (s.kind === 'fish') {
          s.baseY = THREE.MathUtils.clamp(
            s.baseY + s.dirY * dt * 0.35,
            s.bounds.minY + 0.2,
            s.bounds.maxY
          );
          s.dirY *= Math.max(0, 1 - dt * 2.5);
          s.group.position.y = s.baseY + Math.sin(elapsed * 2.4 + s.phase) * 0.04;
        } else if (s.kind === 'bottom') {
          s.group.position.y = s.baseY + Math.abs(Math.sin(elapsed * 3.0 + s.phase)) * 0.025;
        }

        // 平滑插值朝向
        const targetYaw = Math.atan2(-s.dirZ, s.dirX);
        let diff = targetYaw - s.currentYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.currentYaw += diff * Math.min(1, dt * 6);
        s.group.rotation.y = s.currentYaw;

        if (s.tail) {
          s.tail.rotation.y = Math.sin(elapsed * 12 + s.phase) * 0.35;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      texturesToDispose.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [tank, equipment, plants, livestock, companion, previewWaterDropCm]);

  const setPresetView = (mode: 'front' | 'angle' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const totalLen = companion
      ? (tank.lengthCm + companion.tank.lengthCm) * 0.1 + 0.36
      : tank.lengthCm * 0.1;
    const maxH = Math.max(tank.heightCm, companion?.tank.heightCm || 0) * 0.1;
    const fitDim = Math.max(totalLen * (companion ? 0.92 : 1.08), maxH * 1.45);
    const centerY = maxH * 0.46;
    if (mode === 'front') {
      cam.position.set(0, centerY + 0.16, fitDim * 1.48);
    } else if (mode === 'top') {
      cam.position.set(0, fitDim * 1.65, 0.35);
    } else {
      cam.position.set(
        companion ? fitDim * 0.18 : fitDim * 0.38,
        maxH * 0.92 + fitDim * 0.16,
        fitDim * 1.42
      );
    }
    ctrl.target.set(0, centerY, 0);
    ctrl.update();
  };

  const handleQuickSpawn = (item: (typeof QUICK_PALETTE)[number]) => {
    if (!onQuickAddPlant) return;
    const created: PlantItem = {
      id: `pl-${Date.now()}`,
      tankId: tank.id,
      name: item.defaultName,
      style: item.style,
      zone: item.zone,
      positionX: 0.45 + (Math.random() - 0.5) * 0.2,
      positionZ: item.zone === 'foreground' ? 0.7 : item.zone === 'background' ? 0.28 : 0.5,
      scale: 1.0,
      rotationDeg: Math.round(Math.random() * 360),
      count: 1,
      status: 'thriving',
      addedDate: new Date().toISOString().slice(0, 10),
    };
    onQuickAddPlant(created);
    setSelectedRef({ kind: 'plant', id: created.id });
  };

  return (
    <div className="space-y-2.5">
      <div className="relative w-full overflow-hidden rounded-2xl border border-cyan-500/25 bg-slate-950 shadow-2xl">
        <div
          ref={containerRef}
          className={`w-full ${compact ? 'h-72' : 'h-[384px] sm:h-[504px]'}`}
        />

        {/* 左上角尺寸與淨水量浮標 */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-cyan-200 backdrop-blur border border-cyan-400/20">
            {tank.lengthCm} × {tank.widthCm} × {tank.heightCm} cm（{tank.shape === 'curved' ? '彎角缸' : '直角缸'}）
          </span>
          <span className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-emerald-300 backdrop-blur border border-emerald-400/20">
            淨水量約 {volumes.netLiters} L
          </span>
          {companion && (
            <span className="rounded-lg bg-indigo-500/25 px-2.5 py-1 text-xs font-medium text-indigo-200 backdrop-blur border border-indigo-400/35">
              雙缸並排：{companion.side === 'left' ? `左「${companion.tank.name.split('—')[0].trim()}」｜右「${tank.name.split('—')[0].trim()}」` : `左「${tank.name.split('—')[0].trim()}」｜右「${companion.tank.name.split('—')[0].trim()}」`}
            </span>
          )}
        </div>

        {/* 右上角：自由造景模式 vs 觀賞模式切換 */}
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 text-xs backdrop-blur">
          <button
            type="button"
            onClick={() => setSculptMode(true)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              sculptMode ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            自由造景
          </button>
          <button
            type="button"
            onClick={() => {
              setSculptMode(false);
              setSelectedRef(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              !sculptMode ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            純觀賞
          </button>
        </div>

        {/* 選中物件的懸浮快調工具列 */}
        {sculptMode && (selectedPlant || selectedEq) && (
          <div className="absolute bottom-12 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 shadow-xl backdrop-blur">
            <span className="font-bold text-cyan-300 pr-1 border-r border-slate-700">
              {selectedPlant ? selectedPlant.name : selectedEq?.name}
            </span>

            {selectedPlant && onUpdatePlantLayout && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlantLayout(selectedPlant.id, {
                      rotationDeg: ((selectedPlant.rotationDeg ?? 0) - 20 + 360) % 360,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="向左旋轉"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlantLayout(selectedPlant.id, {
                      rotationDeg: ((selectedPlant.rotationDeg ?? 0) + 20) % 360,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="向右旋轉"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlantLayout(selectedPlant.id, {
                      scale: Math.max(0.5, Number(((selectedPlant.scale ?? 1) - 0.1).toFixed(2))),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="縮小"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlantLayout(selectedPlant.id, {
                      scale: Math.min(2.2, Number(((selectedPlant.scale ?? 1) + 0.1).toFixed(2))),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="放大"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                {onQuickAddPlant && (
                  <button
                    type="button"
                    onClick={() => {
                      const dup: PlantItem = {
                        ...selectedPlant,
                        id: `pl-${Date.now()}`,
                        positionX: Math.min(0.92, selectedPlant.positionX + 0.08),
                      };
                      onQuickAddPlant(dup);
                      setSelectedRef({ kind: 'plant', id: dup.id });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-emerald-500/25 text-emerald-300"
                    title="複製一份"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDeletePlant && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlant(selectedPlant.id);
                      setSelectedRef(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-rose-500/30 text-rose-300"
                    title="移除"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}

            {selectedEq && selectedEq.placement && onUpdateEquipmentPlacement && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEquipmentPlacement(selectedEq.id, {
                      ...selectedEq.placement!,
                      scale: Math.max(0.6, Number(((selectedEq.placement!.scale ?? 1) - 0.1).toFixed(2))),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="縮小"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEquipmentPlacement(selectedEq.id, {
                      ...selectedEq.placement!,
                      scale: Math.min(1.6, Number(((selectedEq.placement!.scale ?? 1) + 0.1).toFixed(2))),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                  title="放大"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                {selectedEq.placement.visualType === 'heater' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEquipmentPlacement(selectedEq.id, {
                          ...selectedEq.placement!,
                          tiltDeg: Math.max(-60, (selectedEq.placement!.tiltDeg ?? 25) - 10),
                        })
                      }
                      className="rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                    >
                      角度 -
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEquipmentPlacement(selectedEq.id, {
                          ...selectedEq.placement!,
                          tiltDeg: Math.min(60, (selectedEq.placement!.tiltDeg ?? 25) + 10),
                        })
                      }
                      className="rounded-lg bg-slate-800 px-2 py-1 hover:bg-cyan-500/25"
                    >
                      角度 +
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* 右下角視角切換鈕 */}
        <div className="absolute right-3 bottom-3 flex gap-1.5">
          <button
            type="button"
            onClick={() => setPresetView('angle')}
            className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs text-slate-200 hover:bg-cyan-500/30 border border-slate-700/80 backdrop-blur transition"
          >
            立體角
          </button>
          <button
            type="button"
            onClick={() => setPresetView('front')}
            className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs text-slate-200 hover:bg-cyan-500/30 border border-slate-700/80 backdrop-blur transition"
          >
            正視
          </button>
          <button
            type="button"
            onClick={() => setPresetView('top')}
            className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs text-slate-200 hover:bg-cyan-500/30 border border-slate-700/80 backdrop-blur transition"
          >
            俯視
          </button>
        </div>

        {/* 左下角操作提示 */}
        <div className="pointer-events-none absolute bottom-3 left-3 hidden sm:block rounded-lg bg-slate-900/70 px-2.5 py-1 text-[11px] text-cyan-200/90 backdrop-blur">
          {sculptMode
            ? '直接點選並拖曳流木／石頭／蝦屋／水草／設備擺位・拖曳空白處旋轉視角'
            : '純觀賞模式：拖曳旋轉視角・滾輪縮放'}
        </div>
      </div>

      {/* 自由造景素材庫（點一下直接放到魚缸裡拖曳） */}
      {sculptMode && onQuickAddPlant && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs">
          <span className="text-slate-400 font-semibold mr-1">自由造景素材（點擊放置）：</span>
          {QUICK_PALETTE.map((item) => (
            <button
              key={item.style}
              type="button"
              onClick={() => handleQuickSpawn(item)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1 text-slate-200 hover:border-emerald-400/60 hover:text-emerald-200 transition"
            >
              <Plus className="h-3 w-3 text-emerald-400" />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * 建立前方兩角圓弧的彎角缸幾何體
 */
function createCurvedTankGeometry(length: number, height: number, width: number, radius: number) {
  const halfL = length / 2;
  const halfW = width / 2;
  const r = Math.min(radius, halfL * 0.38, halfW * 0.45);

  const shape = new THREE.Shape();
  shape.moveTo(-halfL, halfW);
  shape.lineTo(halfL, halfW);
  shape.lineTo(halfL, -halfW + r);
  shape.quadraticCurveTo(halfL, -halfW, halfL - r, -halfW);
  shape.lineTo(-halfL + r, -halfW);
  shape.quadraticCurveTo(-halfL, -halfW, -halfL, -halfW + r);
  shape.lineTo(-halfL, halfW);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -height / 2, 0);
  return geo;
}
