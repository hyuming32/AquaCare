import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
import { calculateTankVolumes } from '../utils/calculations';
import {
  createDriftwoodTextures,
  createGodRayTexture,
  createNeriteSnailTexture,
  createRealisticCausticsTexture,
  createRealisticSubstrateTextures,
  createRockTexture,
  createWalnutDeskTexture,
} from '../three/proceduralTextures';
import {
  buildRealisticEquipmentMesh,
  buildRealisticLivestockMesh,
  buildRealisticPlantMesh,
  type RealisticAssetContext,
} from '../three/realisticModels';

export interface CompanionTankScene {
  tank: TankProject;
  equipment: EquipmentItem[];
  plants: PlantItem[];
  livestock: LivestockItem[];
  side: 'left' | 'right';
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
  radius: number;
  speed: number;
  phase: number;
  baseY: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  dirX: number;
  dirY: number;
  dirZ: number;
  currentYaw: number;
  shrimpState?: 'resting' | 'flying';
  shrimpTimer?: number;
  shrimpTarget?: THREE.Vector3;
  snailWall?: 'front' | 'back' | 'left' | 'right';
  snailU?: number;
  snailDu?: number;
  snailDy?: number;
}

interface InteractiveHandle {
  kind: 'plant' | 'equipment';
  id: string;
  label: string;
  group: THREE.Group;
  dragMode: 'xz' | 'xy';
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

  // 預設為「純觀賞」模式，需要擺設時切換為「自由造景」
  const [sculptMode, setSculptMode] = useState(false);
  const [selectedRef, setSelectedRef] = useState<{ kind: 'plant' | 'equipment'; id: string } | null>(
    null
  );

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
    const height = container.clientHeight || 504;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050c17');
    scene.fog = new THREE.FogExp2('#050c17', 0.032);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 室內物理環境反射（讓玻璃、水面、濕潤流木、魚鱗擁有真實高光）
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.45;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.0;
    controls.maxDistance = 18;
    controlsRef.current = controls;

    // 尺寸縮放：10 cm = 1.0 unit
    const S = 0.1;
    const L = Math.max(1.2, tank.lengthCm * S);
    const W = Math.max(0.8, tank.widthCm * S);
    const H = Math.max(1.0, tank.heightCm * S);
    const innerL = L - 0.06;
    const innerW = W - 0.06;

    const compL = companion ? Math.max(1.2, companion.tank.lengthCm * S) : 0;
    const compW = companion ? Math.max(0.8, companion.tank.widthCm * S) : 0;
    const compH = companion ? Math.max(1.0, companion.tank.heightCm * S) : 0;
    const tankGap = 0.36;
    const totalL = companion ? L + tankGap + compL : L;
    const maxW = companion ? Math.max(W, compW) : W;
    const maxH = companion ? Math.max(H, compH) : H;

    let mainOffsetX = 0;
    let compOffsetX = 0;
    if (companion) {
      if (companion.side === 'left') {
        compOffsetX = -totalL / 2 + compL / 2;
        mainOffsetX = totalL / 2 - L / 2;
      } else {
        mainOffsetX = -totalL / 2 + L / 2;
        compOffsetX = totalL / 2 - compL / 2;
      }
    }

    const fitDim = Math.max(totalL * (companion ? 0.92 : 1.08), maxW, maxH * 1.45);
    camera.position.set(
      companion ? fitDim * 0.16 : fitDim * 0.36,
      maxH * 0.92 + fitDim * 0.15,
      fitDim * 1.44
    );
    controls.target.set(0, maxH * 0.46, 0);
    controls.update();

    // 寫實多層燈光（柔和主陰影跨燈＋水波環境補光＋輪廓背光）
    scene.add(new THREE.HemisphereLight('#d6eeff', '#1e293b', 0.65));

    const keyLight = new THREE.DirectionalLight('#fffdf5', 2.0);
    keyLight.position.set(mainOffsetX + 0.8, maxH + 4.8, 1.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const shadowBound = Math.max(totalL * 0.65, 3.2);
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.radius = 3;
    scene.add(keyLight);

    const aquaFill = new THREE.PointLight('#38bdf8', 1.4, 8, 1.5);
    aquaFill.position.set(mainOffsetX, H * 0.85, 0.2);
    scene.add(aquaFill);

    const rimLight = new THREE.DirectionalLight('#7dd3fc', 0.55);
    rimLight.position.set(-4, 2.5, -3.5);
    scene.add(rimLight);

    // 程式化寫實貼圖集合
    const texturesToDispose: THREE.Texture[] = [];
    const deskTex = createWalnutDeskTexture();
    const woodTextures = createDriftwoodTextures();
    const rockTexture = createRockTexture();
    const snailTexture = createNeriteSnailTexture();
    const causticsTex1 = createRealisticCausticsTexture();
    const causticsTex2 = createRealisticCausticsTexture();
    causticsTex2.repeat.set(1.4, 1.0);
    const godRayTex = createGodRayTexture();

    texturesToDispose.push(
      deskTex,
      woodTextures.map,
      woodTextures.bumpMap,
      rockTexture,
      snailTexture,
      causticsTex1,
      causticsTex2,
      godRayTex
    );

    const assetCtx: RealisticAssetContext = {
      woodTextures,
      rockTexture,
      snailTexture,
    };

    // 胡桃木紋理桌面（接收魚缸柔和陰影）
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(totalL + 2.2, 0.16, maxW + 1.5),
      new THREE.MeshStandardMaterial({
        map: deskTex,
        roughness: 0.58,
        metalness: 0.04,
      })
    );
    table.position.set(0, -0.1, 0);
    table.receiveShadow = true;
    scene.add(table);

    // 共用高擬真透明玻璃材質
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#d8f3ff',
      transparent: true,
      opacity: 0.14,
      roughness: 0.05,
      metalness: 0.04,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const materialCache = new Map<SubstrateType, THREE.MeshStandardMaterial>();
    const getSubMat = (type: SubstrateType) => {
      if (!materialCache.has(type)) {
        const pair = createRealisticSubstrateTextures(type);
        texturesToDispose.push(pair.map, pair.bumpMap);
        materialCache.set(
          type,
          new THREE.MeshStandardMaterial({
            map: pair.map,
            bumpMap: pair.bumpMap,
            bumpScale: type === 'cory_river_sand' ? 0.022 : 0.045,
            roughness: 0.88,
            metalness: 0.02,
          })
        );
      }
      return materialCache.get(type)!;
    };

    // 主控魚缸容器
    const mainRoot = new THREE.Group();
    mainRoot.position.set(mainOffsetX, 0, 0);
    scene.add(mainRoot);

    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(L + 0.04, 0.03, W + 0.04),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.92 })
    );
    matMesh.position.set(0, -0.005, 0);
    matMesh.receiveShadow = true;
    mainRoot.add(matMesh);

    const backCard = new THREE.Mesh(
      new THREE.PlaneGeometry(L - 0.02, H - 0.02),
      new THREE.MeshStandardMaterial({ color: '#07111e', roughness: 0.95 })
    );
    backCard.position.set(0, H / 2, -W / 2 - 0.006);
    mainRoot.add(backCard);

    // 纖薄霧黑 LED 跨燈＋柔和發光燈條
    const lampBar = new THREE.Mesh(
      new THREE.BoxGeometry(L * 0.96, 0.075, 0.34),
      new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.38, metalness: 0.55 })
    );
    lampBar.position.set(0, H + 0.14, 0);
    mainRoot.add(lampBar);

    // 跨燈腳架
    const legMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 });
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.24), legMat);
      leg.position.set(side * (L * 0.47), H + 0.06, 0);
      mainRoot.add(leg);
    }

    const lampGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(L * 0.9, 0.22),
      new THREE.MeshBasicMaterial({ color: '#f8fdff', side: THREE.DoubleSide })
    );
    lampGlow.rotation.x = Math.PI / 2;
    lampGlow.position.set(0, H + 0.098, 0);
    mainRoot.add(lampGlow);

    const tankGeo =
      tank.shape === 'curved'
        ? createCurvedTankGeometry(L, H, W, Math.min(L, W) * 0.16)
        : new THREE.BoxGeometry(L, H, W);
    const glassMesh = new THREE.Mesh(tankGeo, glassMat);
    glassMesh.position.set(0, H / 2, 0);
    mainRoot.add(glassMesh);

    const edgeLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(tankGeo, 20),
      new THREE.LineBasicMaterial({ color: '#a5e8ff', transparent: true, opacity: 0.68 })
    );
    edgeLines.position.copy(glassMesh.position);
    mainRoot.add(edgeLines);

    // 分區底砂鋪設（接收即時陰影）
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
        subMesh.receiveShadow = true;
        mainRoot.add(subMesh);
        c += span;
      }
    }

    // 雙層動態水底焦散光網
    const causticsPlane1 = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.04, innerW - 0.04),
      new THREE.MeshBasicMaterial({
        map: causticsTex1,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    causticsPlane1.rotation.x = -Math.PI / 2;
    causticsPlane1.position.set(0, maxSubH + 0.018, 0);
    mainRoot.add(causticsPlane1);

    const causticsPlane2 = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.04, innerW - 0.04),
      new THREE.MeshBasicMaterial({
        map: causticsTex2,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    causticsPlane2.rotation.x = -Math.PI / 2;
    causticsPlane2.position.set(0, maxSubH + 0.024, 0);
    mainRoot.add(causticsPlane2);

    // 水體、水面與水面彎月反光線
    const marginUnits = (tank.waterMarginCm ?? 2) * S;
    const dropUnits = Math.max(0, previewWaterDropCm * S);
    const waterTopY = Math.max(maxSubH + 0.15, H - marginUnits - dropUnits);
    const waterHeight = Math.max(0.1, waterTopY - maxSubH);

    const waterBody = new THREE.Mesh(
      new THREE.BoxGeometry(innerL - 0.01, waterHeight, innerW - 0.01),
      new THREE.MeshPhysicalMaterial({
        color: '#0ea5e9',
        transparent: true,
        opacity: 0.08,
        roughness: 0.12,
        depthWrite: false,
      })
    );
    waterBody.position.set(0, maxSubH + waterHeight / 2, 0);
    mainRoot.add(waterBody);

    const waterSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(innerL - 0.01, innerW - 0.01, 16, 10),
      new THREE.MeshPhysicalMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.32,
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        side: THREE.DoubleSide,
      })
    );
    waterSurface.rotation.x = -Math.PI / 2;
    waterSurface.position.set(0, waterTopY, 0);
    mainRoot.add(waterSurface);

    // 玻璃內壁水面彎月反光邊緣
    const meniscus = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-innerL / 2, waterTopY, -innerW / 2),
        new THREE.Vector3(innerL / 2, waterTopY, -innerW / 2),
        new THREE.Vector3(innerL / 2, waterTopY, innerW / 2),
        new THREE.Vector3(-innerL / 2, waterTopY, innerW / 2),
      ]),
      new THREE.LineBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.72 })
    );
    mainRoot.add(meniscus);

    // 水中體積光束（耶穌光）
    const godRayPlanes: THREE.Mesh[] = [];
    const rayCount = 4;
    for (let i = 0; i < rayCount; i++) {
      const rayMat = new THREE.MeshBasicMaterial({
        map: godRayTex,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ray = new THREE.Mesh(
        new THREE.PlaneGeometry(innerL * 0.26, waterHeight * 0.92),
        rayMat
      );
      ray.position.set(
        -innerL * 0.32 + (i / (rayCount - 1)) * (innerL * 0.64),
        maxSubH + waterHeight * 0.52,
        (i % 2 === 0 ? -1 : 1) * innerW * 0.14
      );
      ray.rotation.z = -0.14 + (i % 2) * 0.05;
      ray.rotation.y = (i - 1.5) * 0.12;
      mainRoot.add(ray);
      godRayPlanes.push(ray);
    }

    // 水中微小懸浮光塵（增添水體立體通透感）
    const dustCount = 45;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * (innerL - 0.15);
      dustPositions[i * 3 + 1] = maxSubH + 0.12 + Math.random() * (waterHeight - 0.2);
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * (innerW - 0.15);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: '#e0f2fe',
        size: 0.022,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    mainRoot.add(dustPoints);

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

    // 可互動拖曳物件與實體避障包圍盒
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
      box.translate(new THREE.Vector3(-mainRoot.position.x, -mainRoot.position.y, -mainRoot.position.z));
      box.intersect(tankInnerBox);
      if (!box.isEmpty()) solidObstacles.push(box);
    };

    // 擺放硬體設備（不可穿透）
    const bubbleOrigins: THREE.Vector3[] = [];
    for (const eq of equipment) {
      const p = eq.placement;
      if (!p || !p.showIn3D || p.visualType === 'none') continue;

      const sideHint: 'left' | 'right' | 'back' =
        p.positionX > 0.78 ? 'right' : p.positionX < 0.22 ? 'left' : 'back';
      const { group: eqMesh, bubbleOriginLocal } = buildRealisticEquipmentMesh(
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

    // 擺放水草與硬造景
    const SOLID_DECOR_STYLES: PlantVisualStyle[] = ['driftwood', 'rock', 'cave'];
    for (const plant of plants) {
      const { group: mesh, swayable } = buildRealisticPlantMesh(plant, H, assetCtx);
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

    // 障礙物偵測與角螺貼壁輔助函式
    const tmpClosest = new THREE.Vector3();
    const isInsideObstacle = (x: number, y: number, z: number, pad: number) => {
      const pt = new THREE.Vector3(x, y, z);
      for (const box of solidObstacles) {
        box.clampPoint(pt, tmpClosest);
        if (pt.distanceTo(tmpClosest) < pad) return true;
      }
      return false;
    };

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

    // 擺放高擬真活體
    const swimmers: AnimatedSwimmer[] = [];
    const activeLivestock = livestock.filter((l) => l.status !== 'deceased' && l.count > 0);
    for (const item of activeLivestock) {
      const visualCount = Math.min(item.count, item.category === 'shrimp' ? 6 : 5);
      for (let i = 0; i < visualCount; i++) {
        const { group: mesh, tail } = buildRealisticLivestockMesh(item, assetCtx);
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

    // 珍珠微亮水妖精氣泡
    const bubbles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3 }> = [];
    if (bubbleOrigins.length > 0) {
      const bubbleGeo = new THREE.SphereGeometry(0.022, 8, 8);
      const bubbleMat = new THREE.MeshPhysicalMaterial({
        color: '#f0f9ff',
        transparent: true,
        opacity: 0.72,
        roughness: 0.05,
        clearcoat: 1.0,
      });
      for (const origin of bubbleOrigins) {
        for (let i = 0; i < 10; i++) {
          const b = new THREE.Mesh(bubbleGeo, bubbleMat);
          b.scale.setScalar(0.65 + Math.random() * 0.75);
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

    // 雙缸同桌並排：建立旁缸
    if (companion) {
      const cTank = companion.tank;
      const cInnerL = compL - 0.06;
      const cInnerW = compW - 0.06;
      const compRoot = new THREE.Group();
      compRoot.position.set(compOffsetX, 0, (W - compW) / 2);
      scene.add(compRoot);

      const cMat = new THREE.Mesh(
        new THREE.BoxGeometry(compL + 0.04, 0.03, compW + 0.04),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.92 })
      );
      cMat.position.set(0, -0.005, 0);
      cMat.receiveShadow = true;
      compRoot.add(cMat);

      const cBack = new THREE.Mesh(
        new THREE.PlaneGeometry(compL - 0.02, compH - 0.02),
        new THREE.MeshStandardMaterial({ color: '#07111e', roughness: 0.95 })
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
        new THREE.LineBasicMaterial({ color: '#a5e8ff', transparent: true, opacity: 0.6 })
      );
      cEdges.position.copy(cGlass.position);
      compRoot.add(cEdges);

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
        m.receiveShadow = true;
        compRoot.add(m);
      }

      const cWaterTopY = Math.max(cMaxSubH + 0.15, compH - (cTank.waterMarginCm ?? 2) * S);
      const cWaterH = Math.max(0.1, cWaterTopY - cMaxSubH);

      const cWater = new THREE.Mesh(
        new THREE.BoxGeometry(cInnerL - 0.01, cWaterH, cInnerW - 0.01),
        new THREE.MeshPhysicalMaterial({
          color: '#0ea5e9',
          transparent: true,
          opacity: 0.08,
          roughness: 0.12,
          depthWrite: false,
        })
      );
      cWater.position.set(0, cMaxSubH + cWaterH / 2, 0);
      compRoot.add(cWater);

      const cSurface = new THREE.Mesh(
        new THREE.PlaneGeometry(cInnerL - 0.01, cInnerW - 0.01),
        new THREE.MeshPhysicalMaterial({
          color: '#bae6fd',
          transparent: true,
          opacity: 0.28,
          roughness: 0.06,
          clearcoat: 1.0,
          side: THREE.DoubleSide,
        })
      );
      cSurface.rotation.x = -Math.PI / 2;
      cSurface.position.set(0, cWaterTopY, 0);
      compRoot.add(cSurface);

      for (const eq of companion.equipment) {
        const p = eq.placement;
        if (!p || !p.showIn3D || p.visualType === 'none') continue;
        let sideHint: 'left' | 'right' | 'back' =
          p.positionX > 0.78 ? 'right' : p.positionX < 0.22 ? 'left' : 'back';
        if (companion.side === 'left' && sideHint === 'right') sideHint = 'back';
        if (companion.side === 'right' && sideHint === 'left') sideHint = 'back';

        const { group: eqMesh } = buildRealisticEquipmentMesh(
          eq,
          compH,
          cWaterTopY,
          cMaxSubH,
          sideHint
        );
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

      for (const pl of companion.plants) {
        const { group: pm, swayable } = buildRealisticPlantMesh(pl, compH, assetCtx);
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

    // 3D Raycasting 自由造景拖曳互動系統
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

      const hits = raycaster.intersectObjects(
        interactiveHandles.map((h) => h.group),
        true
      );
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
            draggingHandle.group.position.y = THREE.MathUtils.clamp(
              localTarget.y,
              maxSubH + 0.2,
              waterTopY - 0.18
            );
          } else {
            draggingHandle.group.position.z = THREE.MathUtils.clamp(localTarget.z, minZ, maxZ);
          }
        }
        return;
      }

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
    const obsCenter = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // 水面波紋＋雙層逆向焦散流動＋體積光呼吸
      waterSurface.position.y = waterTopY + Math.sin(elapsed * 2.0) * 0.008;
      causticsTex1.offset.x = Math.sin(elapsed * 0.22) * 0.18;
      causticsTex1.offset.y = Math.cos(elapsed * 0.18) * 0.14;
      causticsTex2.offset.x = -Math.cos(elapsed * 0.16) * 0.15;
      causticsTex2.offset.y = Math.sin(elapsed * 0.24) * 0.12;

      for (let i = 0; i < godRayPlanes.length; i++) {
        const mat = godRayPlanes[i].material as THREE.MeshBasicMaterial;
        mat.opacity = 0.16 + Math.sin(elapsed * 0.8 + i * 1.4) * 0.06;
      }

      // 微小光塵緩慢漂流
      const dPos = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        let dy = dPos.getY(i) + Math.sin(elapsed * 0.6 + i) * dt * 0.015;
        if (dy > waterTopY - 0.08) dy = maxSubH + 0.12;
        if (dy < maxSubH + 0.08) dy = waterTopY - 0.12;
        dPos.setY(i, dy);
      }
      dPos.needsUpdate = true;

      // 水草隨水流輕輕搖曳
      for (const sw of swayObjects) {
        sw.group.rotation.z = sw.baseRotZ + Math.sin(elapsed * 1.4 + sw.phase) * 0.042;
      }

      // 選取光環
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
        selectionRing.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.08);
      } else {
        selectionRing.visible = false;
      }

      // 氣泡上升
      for (const b of bubbles) {
        b.mesh.position.y += dt * 0.55;
        b.mesh.position.x += Math.sin(elapsed * 5 + b.mesh.position.y * 6) * dt * 0.04;
        if (b.mesh.position.y >= waterTopY) {
          b.mesh.position.set(
            b.origin.x + (Math.random() - 0.5) * 0.06,
            b.origin.y,
            b.origin.z + (Math.random() - 0.5) * 0.06
          );
        }
      }

      // 1. 全活體 3D 避撞分離系統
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

            if (dist < minSep) {
              const push = (minSep - dist) * 0.55;
              if (a.kind !== 'snail') {
                const factor = b.kind === 'snail' ? 1.8 : 1.0;
                a.group.position.x = THREE.MathUtils.clamp(a.group.position.x + nx * push * factor, a.bounds.minX, a.bounds.maxX);
                a.group.position.z = THREE.MathUtils.clamp(a.group.position.z + nz * push * factor, a.bounds.minZ, a.bounds.maxZ);
                if (a.kind === 'fish' || a.kind === 'shrimp') {
                  a.group.position.y = THREE.MathUtils.clamp(a.group.position.y + ny * push * 0.6, a.bounds.minY, a.bounds.maxY);
                }
              }
              if (b.kind !== 'snail') {
                const factor = a.kind === 'snail' ? 1.8 : 1.0;
                b.group.position.x = THREE.MathUtils.clamp(b.group.position.x - nx * push * factor, b.bounds.minX, b.bounds.maxX);
                b.group.position.z = THREE.MathUtils.clamp(b.group.position.z - nz * push * factor, b.bounds.minZ, b.bounds.maxZ);
                if (b.kind === 'fish' || b.kind === 'shrimp') {
                  b.group.position.y = THREE.MathUtils.clamp(b.group.position.y - ny * push * 0.6, b.bounds.minY, b.bounds.maxY);
                }
              }
            }
          }
        }
      }

      // 1.5 硬體設備與非植物硬造景避障系統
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

            if (dist < pad) {
              const push = pad - dist + 0.01;
              s.group.position.x = THREE.MathUtils.clamp(s.group.position.x + nx * push, s.bounds.minX, s.bounds.maxX);
              s.group.position.z = THREE.MathUtils.clamp(s.group.position.z + nz * push, s.bounds.minZ, s.bounds.maxZ);
              if (s.kind === 'fish' || s.kind === 'shrimp') {
                s.group.position.y = THREE.MathUtils.clamp(s.group.position.y + ny * push, s.bounds.minY, s.bounds.maxY);
                if (s.kind === 'fish') s.baseY = s.group.position.y;
              }
            }
          }
        }
      }

      // 2. 個別活體移動行為更新
      for (const s of swimmers) {
        if (s.kind === 'snail' && s.snailWall) {
          const wall = s.snailWall;
          const halfSpan = wall === 'front' || wall === 'back' ? innerL / 2 - 0.1 : innerW / 2 - 0.1;
          let u = (s.snailU ?? 0) + (s.snailDu ?? 0.8) * s.speed * dt;
          let y = s.baseY + (s.snailDy ?? 0.2) * s.speed * dt;

          if (y > s.bounds.maxY || y < s.bounds.minY) {
            s.snailDy = -(s.snailDy ?? 0.2);
            y = THREE.MathUtils.clamp(y, s.bounds.minY, s.bounds.maxY);
          }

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
          s.shrimpTimer = (s.shrimpTimer ?? 2) - dt;
          if (s.shrimpState === 'resting') {
            s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, 0, Math.min(1, dt * 6));
            if (s.shrimpTimer <= 0) {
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
            const target = s.shrimpTarget ?? s.group.position;
            const toX = target.x - s.group.position.x;
            const toY = target.y - s.group.position.y;
            const toZ = target.z - s.group.position.z;
            const distToTarget = Math.hypot(toX, toY, toZ);

            if (distToTarget < 0.08 || (s.shrimpTimer ?? 0) <= 0) {
              s.shrimpState = 'resting';
              s.shrimpTimer = 1.8 + Math.random() * 3.4;
              s.dirX = 0;
              s.dirY = 0;
              s.dirZ = 0;
            } else {
              const inv = 1 / distToTarget;
              s.dirX = THREE.MathUtils.lerp(s.dirX, toX * inv, Math.min(1, dt * 4));
              s.dirY = THREE.MathUtils.lerp(s.dirY, toY * inv, Math.min(1, dt * 4));
              s.dirZ = THREE.MathUtils.lerp(s.dirZ, toZ * inv, Math.min(1, dt * 4));

              const cruiseSpeed = s.speed * Math.min(1, distToTarget * 2.2 + 0.25);
              s.group.position.x = THREE.MathUtils.clamp(s.group.position.x + s.dirX * cruiseSpeed * dt, s.bounds.minX, s.bounds.maxX);
              s.group.position.y = THREE.MathUtils.clamp(s.group.position.y + s.dirY * cruiseSpeed * dt, s.bounds.minY, s.bounds.maxY);
              s.group.position.z = THREE.MathUtils.clamp(s.group.position.z + s.dirZ * cruiseSpeed * dt, s.bounds.minZ, s.bounds.maxZ);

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

        // 魚與熊貓鼠魚游動（含身體微幅 S 型擺動與尾鰭擺動）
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
          s.baseY = THREE.MathUtils.clamp(s.baseY + s.dirY * dt * 0.35, s.bounds.minY + 0.2, s.bounds.maxY);
          s.dirY *= Math.max(0, 1 - dt * 2.5);
          s.group.position.y = s.baseY + Math.sin(elapsed * 2.4 + s.phase) * 0.04;
        } else if (s.kind === 'bottom') {
          s.group.position.y = s.baseY + Math.abs(Math.sin(elapsed * 3.0 + s.phase)) * 0.025;
        }

        const targetYaw = Math.atan2(-s.dirZ, s.dirX);
        let diff = targetYaw - s.currentYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.currentYaw += diff * Math.min(1, dt * 6);
        // 加上極輕微的 S 型身體游動搖擺
        s.group.rotation.y = s.currentYaw + Math.sin(elapsed * 9 + s.phase) * 0.04;

        if (s.tail) {
          s.tail.rotation.y = Math.sin(elapsed * 13 + s.phase) * 0.42;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 504;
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
      envRT.dispose();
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
        companion ? fitDim * 0.16 : fitDim * 0.36,
        maxH * 0.92 + fitDim * 0.15,
        fitDim * 1.44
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
              雙缸並排：
              {companion.side === 'left'
                ? `左「${companion.tank.name.split('—')[0].trim()}」｜右「${tank.name.split('—')[0].trim()}」`
                : `左「${tank.name.split('—')[0].trim()}」｜右「${companion.tank.name.split('—')[0].trim()}」`}
            </span>
          )}
        </div>

        {/* 右上角：純觀賞 vs 自由造景 */}
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 text-xs backdrop-blur">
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
        </div>

        {/* 選中物件懸浮快調工具列 */}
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
            ? '自由造景：點選並拖曳流木／石頭／蝦屋／水草／設備・拖曳空白處旋轉視角'
            : '純觀賞模式：拖曳旋轉視角・滾輪縮放'}
        </div>
      </div>

      {/* 自由造景素材庫（僅自由造景模式顯示） */}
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
