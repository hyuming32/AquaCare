import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  EquipmentItem,
  LivestockItem,
  PlantItem,
  SubstrateType,
  TankProject,
} from '../types/aquarium';
import { SUBSTRATE_META, calculateTankVolumes } from '../utils/calculations';

interface Aquarium3DViewerProps {
  tank: TankProject;
  equipment: EquipmentItem[];
  plants: PlantItem[];
  livestock: LivestockItem[];
  previewWaterDropCm?: number;
  compact?: boolean;
}

interface AnimatedSwimmer {
  group: THREE.Group;
  kind: 'fish' | 'bottom' | 'shrimp' | 'snail';
  speed: number;
  phase: number;
  baseY: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  dirX: number;
  dirZ: number;
}

function createSubstrateTexture(type: SubstrateType): THREE.CanvasTexture {
  const meta = SUBSTRATE_META[type];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = meta.color;
  ctx.fillRect(0, 0, 256, 256);

  const count = type === 'cory_river_sand' || type === 'white_sand' ? 2400 : 1200;
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = (0.6 + Math.random() * 1.8) * Math.max(0.5, meta.grainScale);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);

    if (type === 'american_silica') {
      const palette = ['#d6cab5', '#8c7a65', '#4f463d', '#c79f6b', '#ebe4d8'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'cory_river_sand') {
      const palette = ['#efe5cf', '#dfd0b0', '#cbb68e', '#f7f1e3'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else if (type === 'aqua_soil') {
      const palette = ['#262320', '#38332e', '#1c1917'];
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
    } else {
      ctx.fillStyle = Math.random() > 0.5 ? meta.secondaryColor : meta.color;
    }
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

function buildPlantMesh(plant: PlantItem, innerH: number): THREE.Group {
  const g = new THREE.Group();

  if (plant.style === 'floating') {
    // 金魚藻懸垂叢
    const stemMat = new THREE.MeshStandardMaterial({ color: '#4d9a38', roughness: 0.75 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#6fc248', roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const branch = new THREE.Group();
      const len = innerH * (0.42 + (i % 3) * 0.14);
      const curveSegs = 8;
      for (let s = 0; s < curveSegs; s++) {
        const t = s / curveSegs;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, len / curveSegs, 6), stemMat);
        seg.position.set(t * 0.65 - 0.3, -t * len * 0.75, (i - 2.5) * 0.14);
        seg.rotation.z = 0.55 - t * 0.3;
        branch.add(seg);

        // 針葉輪生
        const whorl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 7), leafMat);
        whorl.position.copy(seg.position);
        whorl.rotation.z = Math.PI + (0.55 - t * 0.3);
        branch.add(whorl);
      }
      g.add(branch);
    }
    return g;
  }

  if (plant.style === 'stem') {
    // 水羅蘭／有莖水草
    const mat = new THREE.MeshStandardMaterial({ color: '#5cb844', roughness: 0.65 });
    const stems = Math.max(4, Math.min(9, plant.count * 3));
    for (let i = 0; i < stems; i++) {
      const h = innerH * (0.32 + (i % 3) * 0.1);
      const angle = (i / stems) * Math.PI * 2;
      const radius = 0.18 * (i % 2 === 0 ? 1 : 0.5);
      const sx = Math.cos(angle) * radius;
      const sz = Math.sin(angle) * radius;

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, h, 5), mat);
      stem.position.set(sx, h / 2, sz);
      g.add(stem);

      for (let lv = 1; lv <= 4; lv++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), mat);
        leaf.scale.set(1.5, 0.35, 0.8);
        leaf.position.set(sx + Math.cos(lv * 1.8) * 0.09, (h * lv) / 4.5, sz + Math.sin(lv * 1.8) * 0.09);
        leaf.rotation.y = lv * 1.4;
        g.add(leaf);
      }
    }
    return g;
  }

  if (plant.style === 'moss') {
    // 莫絲球／莫絲叢
    const mat = new THREE.MeshStandardMaterial({ color: '#2f6e28', roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const r = 0.16 + (i === 0 ? 0.08 : 0);
      const ball = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
      ball.scale.set(1.15, 0.85, 1.05);
      ball.position.set((i - 1.5) * 0.12, r * 0.72, (i % 2 === 0 ? 1 : -1) * 0.08);
      g.add(ball);
    }
    return g;
  }

  if (plant.style === 'rosette') {
    // 叢生葉片（如小榕、鐵皇冠）
    const mat = new THREE.MeshStandardMaterial({ color: '#2b7a3d', roughness: 0.6 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), mat);
      blade.scale.set(0.5, 1.8, 0.18);
      blade.position.set(Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12);
      blade.rotation.z = -Math.cos(a) * 0.45;
      blade.rotation.x = Math.sin(a) * 0.45;
      g.add(blade);
    }
    return g;
  }

  if (plant.style === 'carpet') {
    const mat = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.9 });
    const patch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 12), mat);
    patch.position.y = 0.03;
    g.add(patch);
    return g;
  }

  if (plant.style === 'driftwood') {
    // 橫置沉木
    const mat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.9 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.15, 8), mat);
    trunk.rotation.z = Math.PI / 2 - 0.12;
    trunk.position.set(0, 0.14, 0);
    g.add(trunk);

    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.48, 6), mat);
    branch.rotation.z = Math.PI / 3;
    branch.position.set(0.28, 0.28, 0.05);
    g.add(branch);
    return g;
  }

  // 三孔躲避蝦屋
  const tubeMat = new THREE.MeshStandardMaterial({ color: '#5b6470', roughness: 0.8 });
  const positions = [
    [-0.11, 0.09, 0],
    [0.11, 0.09, 0],
    [0, 0.26, 0],
  ];
  for (const [tx, ty, tz] of positions) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.42, 12, 1, true), tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(tx, ty, tz);
    tube.material.side = THREE.DoubleSide;
    g.add(tube);
  }
  return g;
}

function buildLivestockMesh(item: LivestockItem): THREE.Group {
  const g = new THREE.Group();
  const baseColor = new THREE.Color(item.colorHex || '#38bdf8');
  const bodyMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.4, metalness: 0.1 });

  if (item.category === 'cory') {
    // 熊貓鼠魚：米白身軀 + 黑色眼帶與背斑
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
    return g;
  }

  if (item.category === 'shrimp') {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.09, 4, 6), bodyMat);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    return g;
  }

  if (item.category === 'snail') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), bodyMat);
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.7 });
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 6, 12), stripeMat);
    g.add(shell, stripe);
    return g;
  }

  // 小型魚（燈魚／金白雲山／女王燈／圓身魚）
  const isRound = item.category === 'round_fish';
  const body = new THREE.Mesh(new THREE.SphereGeometry(isRound ? 0.1 : 0.075, 10, 8), bodyMat);
  body.scale.set(isRound ? 1.3 : 2.1, isRound ? 1.2 : 0.72, 0.45);
  g.add(body);

  if (item.category === 'tetra') {
    const neonMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.6,
    });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.075), neonMat);
    stripe.position.set(0.02, 0.02, 0);
    g.add(stripe);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 4), bodyMat);
  tail.rotation.z = -Math.PI / 2;
  tail.position.set(-0.18, 0, 0);
  g.add(tail);
  return g;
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
    // 水妖精（單管黑色生化棉＋上方導氣管＋彎頭）
    const spongeH = Math.min(0.85, (waterTopY - maxSubH) * 0.48);
    const sponge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, spongeH, 14), spongeMat);
    sponge.position.set(0, spongeH / 2 + 0.04, 0);
    g.add(sponge);

    // 底部底座
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.05, 14), darkPlastic);
    base.position.set(0, 0.025, 0);
    g.add(base);

    // 垂直升降管（靠近水面）
    const pipeH = Math.max(0.35, waterTopY - maxSubH - spongeH - 0.15);
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, pipeH, 10), pipeMat);
    riser.position.set(0, spongeH + 0.04 + pipeH / 2, 0);
    g.add(riser);

    // 出水彎頭
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.09), darkPlastic);
    nozzle.position.set(0.05, spongeH + pipeH + 0.04, 0);
    g.add(nozzle);

    // 細透明打氣軟管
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
    // 外掛過濾器／外掛圓桶（缸內入水管＋底部黑色防吸蝦棉套＋跨壁 U 管＋缸外黑色主機）
    const tubeTopY = tankH + 0.06;
    const intakeBottomY = maxSubH + 0.28;
    const intakeH = Math.max(0.5, tubeTopY - intakeBottomY);

    // 缸內入水管
    const intakeTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, intakeH, 10),
      pipeMat
    );
    intakeTube.position.set(0, intakeBottomY + intakeH / 2, 0);
    g.add(intakeTube);

    // 底部防吸蝦黑色棉套
    const guardSponge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.42, 12),
      spongeMat
    );
    guardSponge.position.set(0, intakeBottomY + 0.16, 0);
    g.add(guardSponge);

    // 掛在缸壁外側的過濾盒主體（依位置自動掛在右側、左側或後側）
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
    // 加溫棒（透明石英玻璃管＋發熱絲微光＋黑色保護頭與吸盤）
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

    // 內部加熱芯
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, heaterLen * 0.72, 8),
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        emissive: '#f97316',
        emissiveIntensity: 0.35,
      })
    );
    core.rotation.z = Math.PI / 2;
    g.add(core);

    // 兩端黑色橡膠保護套
    const capLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.16, 12), darkPlastic);
    capLeft.rotation.z = Math.PI / 2;
    capLeft.position.set(-heaterLen / 2 - 0.04, 0, 0);
    g.add(capLeft);

    const capRight = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.082, 0.22, 12), darkPlastic);
    capRight.rotation.z = Math.PI / 2;
    capRight.position.set(heaterLen / 2 + 0.06, 0, 0);
    g.add(capRight);

    // 紅色指示燈小點
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    led.position.set(heaterLen * 0.25, 0, 0.065);
    g.add(led);

    // 旋轉成使用者設定的斜放角度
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
  previewWaterDropCm = 0,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const volumes = calculateTankVolumes(tank);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07111f');

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.2;
    controls.maxDistance = 16;
    controlsRef.current = controls;

    // 燈光設置（模擬上方跨燈＋柔和環境光）
    const ambient = new THREE.AmbientLight('#c7e4ff', 0.9);
    scene.add(ambient);

    const topLight = new THREE.DirectionalLight('#fff8eb', 1.6);
    topLight.position.set(1.5, 6, 2.5);
    scene.add(topLight);

    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.55);
    fillLight.position.set(-4, 2, -3);
    scene.add(fillLight);

    // 尺寸縮放：10 cm = 1.0 unit
    const S = 0.1;
    const L = Math.max(1.2, tank.lengthCm * S);
    const W = Math.max(0.8, tank.widthCm * S);
    const H = Math.max(1.0, tank.heightCm * S);

    // 預設相機距離自動配合魚缸大小
    const maxDim = Math.max(L, W, H);
    camera.position.set(maxDim * 0.55, maxDim * 0.65, maxDim * 1.48);
    controls.target.set(0, H * 0.45, 0);
    controls.update();

    // 桌面木紋底座
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(L + 1.4, 0.14, W + 1.1),
      new THREE.MeshStandardMaterial({ color: '#3b2f26', roughness: 0.85 })
    );
    table.position.set(0, -0.09, 0);
    scene.add(table);

    // 黑色防滑墊
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(L + 0.04, 0.03, W + 0.04),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.95 })
    );
    matMesh.position.set(0, -0.005, 0);
    scene.add(matMesh);

    // 上方 LED 跨燈架（示意）
    const lampBar = new THREE.Mesh(
      new THREE.BoxGeometry(L * 0.96, 0.08, 0.36),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5, metalness: 0.4 })
    );
    lampBar.position.set(0, H + 0.12, 0);
    scene.add(lampBar);

    const lampGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(L * 0.9, 0.22),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe', side: THREE.DoubleSide })
    );
    lampGlow.rotation.x = Math.PI / 2;
    lampGlow.position.set(0, H + 0.075, 0);
    scene.add(lampGlow);

    // 玻璃缸體（支援直角缸 / 彎角缸）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const tankGeo =
      tank.shape === 'curved'
        ? createCurvedTankGeometry(L, H, W, Math.min(L, W) * 0.16)
        : new THREE.BoxGeometry(L, H, W);
    const glassMesh = new THREE.Mesh(tankGeo, glassMat);
    glassMesh.position.set(0, H / 2, 0);
    scene.add(glassMesh);

    const edgeLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(tankGeo, 20),
      new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.65 })
    );
    edgeLines.position.copy(glassMesh.position);
    scene.add(edgeLines);

    // 依照上視圖方格逐格鋪設底砂（支援任意多區與重疊覆蓋）
    const texturesToDispose: THREE.Texture[] = [];
    const innerL = L - 0.06;
    const innerW = W - 0.06;
    const gridCols = tank.substrateGridCols || 16;
    const gridRows = tank.substrateGridRows || 10;
    const cellW = innerL / gridCols;
    const cellD = innerW / gridRows;

    // 計算每個格點最終呈現的底砂材質與厚度（後建立的分區覆蓋先建立的）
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
        tex.repeat.set(0.35, 0.35);
        texturesToDispose.push(tex);
        materialCache.set(type, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
      }
      return materialCache.get(type)!;
    };

    let maxSubH = 0.02;
    // 水平合併同列相鄰同材質同厚度的格子以減少 draw calls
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
        scene.add(subMesh);
        c += span;
      }
    }

    // 水體與水面（包含換水預覽高度下降）
    const marginUnits = (tank.waterMarginCm ?? 2) * S;
    const dropUnits = Math.max(0, previewWaterDropCm * S);
    const waterTopY = Math.max(maxSubH + 0.15, H - marginUnits - dropUnits);
    const waterHeight = Math.max(0.1, waterTopY - maxSubH);

    const waterBody = new THREE.Mesh(
      new THREE.BoxGeometry(innerL - 0.01, waterHeight, innerW - 0.01),
      new THREE.MeshPhysicalMaterial({
        color: '#0ea5e9',
        transparent: true,
        opacity: 0.14,
        roughness: 0.15,
        depthWrite: false,
      })
    );
    waterBody.position.set(0, maxSubH + waterHeight / 2, 0);
    scene.add(waterBody);

    const waterSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.01, innerW - 0.01),
      new THREE.MeshPhysicalMaterial({
        color: '#7dd3fc',
        transparent: true,
        opacity: 0.34,
        roughness: 0.1,
        side: THREE.DoubleSide,
      })
    );
    waterSurface.rotation.x = -Math.PI / 2;
    waterSurface.position.set(0, waterTopY, 0);
    scene.add(waterSurface);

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

      if (p.visualType === 'heater') {
        const py = maxSubH + 0.2 + (p.positionY ?? 0.48) * Math.max(0.3, waterHeight - 0.4);
        eqMesh.position.set(px, py, pz);
      } else if (p.visualType === 'sponge_filter') {
        eqMesh.position.set(px, maxSubH, pz);
        if (bubbleOriginLocal) {
          const worldOrigin = bubbleOriginLocal
            .clone()
            .multiplyScalar(scaleVal)
            .add(eqMesh.position);
          bubbleOrigins.push(worldOrigin);
        }
      } else if (p.visualType === 'hob_filter') {
        // 外掛進水管貼近對應缸壁
        const clampedX = sideHint === 'right' ? innerL / 2 - 0.18 : sideHint === 'left' ? -innerL / 2 + 0.18 : px;
        const clampedZ = sideHint === 'back' ? -innerW / 2 + 0.18 : pz;
        eqMesh.position.set(clampedX, 0, clampedZ);
      }

      scene.add(eqMesh);
    }

    // 擺放水草與造景（支援位置 X/Z、大小縮放與旋轉角度）
    for (const plant of plants) {
      const mesh = buildPlantMesh(plant, H);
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
      scene.add(mesh);
    }

    // 擺放活體與建立游動動畫
    const swimmers: AnimatedSwimmer[] = [];
    const activeLivestock = livestock.filter((l) => l.status !== 'deceased' && l.count > 0);
    for (const item of activeLivestock) {
      // 視覺示意最多畫出 6 隻同種（例如 14 隻蝦畫 6 隻代表，保持畫面俐落）
      const visualCount = Math.min(item.count, item.category === 'shrimp' ? 6 : 5);
      for (let i = 0; i < visualCount; i++) {
        const mesh = buildLivestockMesh(item);
        const isBottom = item.category === 'cory';
        const isShrimp = item.category === 'shrimp';
        const isSnail = item.category === 'snail';
        const isTop = item.category === 'top_fish';

        const minX = isBottom ? -innerL * 0.05 : -innerL * 0.42;
        const maxX = innerL * 0.42;
        const minZ = -innerW * 0.38;
        const maxZ = innerW * 0.38;

        let baseY = maxSubH + waterHeight * 0.5;
        if (isBottom) baseY = maxSubH + 0.14;
        else if (isShrimp) baseY = maxSubH + 0.06;
        else if (isSnail) baseY = maxSubH + 0.07;
        else if (isTop) baseY = waterTopY - 0.22;
        else baseY = maxSubH + waterHeight * (0.38 + (i % 3) * 0.16);

        mesh.position.set(
          minX + Math.random() * (maxX - minX),
          baseY,
          minZ + Math.random() * (maxZ - minZ)
        );
        scene.add(mesh);

        swimmers.push({
          group: mesh,
          kind: isBottom ? 'bottom' : isShrimp ? 'shrimp' : isSnail ? 'snail' : 'fish',
          speed: isSnail ? 0.06 : isShrimp ? 0.18 : isBottom ? 0.32 : 0.42 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
          baseY,
          bounds: { minX, maxX, minZ, maxZ },
          dirX: (Math.random() > 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.4),
          dirZ: (Math.random() - 0.5) * 0.6,
        });
      }
    }

    // 氣泡上升效果（自動綁定在水妖精出氣口上方）
    const bubbles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3 }> = [];
    if (bubbleOrigins.length > 0) {
      const bubbleGeo = new THREE.SphereGeometry(0.024, 6, 6);
      const bubbleMat = new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.6,
      });
      for (const origin of bubbleOrigins) {
        for (let i = 0; i < 8; i++) {
          const b = new THREE.Mesh(bubbleGeo, bubbleMat);
          b.position.set(
            origin.x + (Math.random() - 0.5) * 0.1,
            origin.y + Math.random() * Math.max(0.2, waterTopY - origin.y),
            origin.z + (Math.random() - 0.5) * 0.1
          );
          scene.add(b);
          bubbles.push({ mesh: b, origin });
        }
      }
    }

    // 動畫迴圈
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // 水面微幅光影起伏
      waterSurface.position.y = waterTopY + Math.sin(elapsed * 2.2) * 0.008;

      // 氣泡上升
      for (const b of bubbles) {
        b.mesh.position.y += dt * 0.55;
        if (b.mesh.position.y >= waterTopY) {
          b.mesh.position.y = b.origin.y;
        }
      }

      // 活體移動
      for (const s of swimmers) {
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
          s.group.position.y = s.baseY + Math.sin(elapsed * 2.5 + s.phase) * 0.05;
        } else if (s.kind === 'bottom') {
          s.group.position.y = s.baseY + Math.abs(Math.sin(elapsed * 3.0 + s.phase)) * 0.03;
        }

        // 面向移動方向
        const targetYaw = Math.atan2(-s.dirZ, s.dirX);
        s.group.rotation.y = targetYaw;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      texturesToDispose.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [tank, equipment, plants, livestock, previewWaterDropCm]);

  const setPresetView = (mode: 'front' | 'angle' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const maxDim = Math.max(tank.lengthCm, tank.widthCm, tank.heightCm) * 0.1;
    const centerY = tank.heightCm * 0.045;
    if (mode === 'front') {
      cam.position.set(0, centerY + 0.25, maxDim * 1.55);
    } else if (mode === 'top') {
      cam.position.set(0, maxDim * 1.65, 0.35);
    } else {
      cam.position.set(maxDim * 0.55, maxDim * 0.65, maxDim * 1.48);
    }
    ctrl.target.set(0, centerY, 0);
    ctrl.update();
  };

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-cyan-500/20 bg-slate-950">
      <div
        ref={containerRef}
        className={`w-full cursor-grab active:cursor-grabbing ${compact ? 'h-56' : 'h-72 sm:h-88'}`}
      />

      {/* 左上角尺寸與淨水量浮標 */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
        <span className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-cyan-200 backdrop-blur border border-cyan-400/20">
          {tank.lengthCm} × {tank.widthCm} × {tank.heightCm} cm（{tank.shape === 'curved' ? '彎角缸' : '直角缸'}）
        </span>
        <span className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-emerald-300 backdrop-blur border border-emerald-400/20">
          淨水量約 {volumes.netLiters} L
        </span>
        {previewWaterDropCm > 0 && (
          <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 backdrop-blur border border-amber-400/40">
            預覽抽水 -{previewWaterDropCm} cm
          </span>
        )}
      </div>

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
      <div className="pointer-events-none absolute bottom-3 left-3 hidden sm:block rounded-lg bg-slate-900/65 px-2.5 py-1 text-[11px] text-slate-400 backdrop-blur">
        拖曳旋轉視角・滾輪縮放
      </div>
    </div>
  );
};

/**
 * 建立前方兩角圓弧的彎角缸幾何體
 * 注意：2D Shape 經過 rotateX(-Math.PI / 2) 後，(x, y) 會映射到 (x, -y) 的 XZ 平面，
 * 因此將彎角圓弧畫在 y = -halfW，旋轉後即精準位於正視觀賞面 (+Z)。
 */
function createCurvedTankGeometry(length: number, height: number, width: number, radius: number) {
  const halfL = length / 2;
  const halfW = width / 2;
  const r = Math.min(radius, halfL * 0.38, halfW * 0.45);

  const shape = new THREE.Shape();
  // 背面為 y = +halfW（旋轉後為 -Z 後方直角），正面為 y = -halfW（旋轉後為 +Z 前方彎角）
  shape.moveTo(-halfL, halfW); // 左後直角
  shape.lineTo(halfL, halfW); // 右後直角
  shape.lineTo(halfL, -halfW + r);
  shape.quadraticCurveTo(halfL, -halfW, halfL - r, -halfW); // 右前圓弧彎角
  shape.lineTo(-halfL + r, -halfW);
  shape.quadraticCurveTo(-halfL, -halfW, -halfL, -halfW + r); // 左前圓弧彎角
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
