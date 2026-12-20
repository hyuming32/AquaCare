import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Copy,
  Eye,
  FileBox,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  X,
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
import { getTankSubstrateGrid } from '../utils/substrateGrid';
import {
  createBlendedSubstrateSkirtTextures,
  createBlendedSubstrateTopTextures,
  createDriftwoodTextures,
  createNeriteSnailTexture,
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
import { createGodRayShaderMaterial } from '../three/aquaticShaders';
import {
  instantiateLivestockAsset,
  instantiatePlantAsset,
  loadEquipmentGLB,
  REQUIRED_MODEL_MANIFEST,
  type AssetLoadStatus,
} from '../three/gltfAssetManager';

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
  kind: 'fish' | 'cory' | 'shrimp' | 'snail';
  radius: number;
  speed: number;
  phase: number;
  baseY: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  dirX: number;
  dirY: number;
  dirZ: number;
  currentYaw: number;
  // 鼠魚貼底覓食狀態
  forageTimer?: number;
  isPecking?: boolean;
  // 香吉士蝦步足爬行與偶爾停頓狀態
  crawlState?: 'walking' | 'resting';
  crawlTimer?: number;
  crawlTarget?: THREE.Vector3;
  // 蜂蜜角螺貼玻璃壁狀態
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
  { style: 'stem', zone: 'background', label: '羽毛草/水羅蘭', defaultName: '羽毛草' },
  { style: 'moss', zone: 'foreground', label: '莫絲球', defaultName: '莫絲球' },
];

const SOLID_DECOR_STYLES: PlantVisualStyle[] = ['driftwood', 'rock', 'cave'];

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

  const [viewerMode, setViewerMode] = useState<'view' | 'realistic' | 'edit'>('view');
  const [showManifest, setShowManifest] = useState(false);
  const [assetStatuses, setAssetStatuses] = useState<Record<string, AssetLoadStatus>>({});
  const [selectedRef, setSelectedRef] = useState<{ kind: 'plant' | 'equipment'; id: string } | null>(
    null
  );

  const isRealisticMode = viewerMode === 'realistic';
  const sculptMode = viewerMode === 'edit';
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

  const loadedGlbCount = useMemo(
    () =>
      REQUIRED_MODEL_MANIFEST.filter((m) => assetStatuses[m.filename] === 'loaded').length,
    [assetStatuses]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 504;

    const scene = new THREE.Scene();
    // 貼合實拍深色背景與藍綠色水體霧
    scene.background = new THREE.Color('#06141b');
    scene.fog = new THREE.FogExp2('#07232c', 0.026);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isRealisticMode ? 2 : 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = isRealisticMode;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isRealisticMode ? 1.08 : 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 後製管線：僅「擬真觀賞」啟用 EffectComposer + UnrealBloomPass；純觀賞與自由造景直接渲染加速
    let composer: EffectComposer | null = null;
    if (isRealisticMode) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.26, // 柔和微光強度
        0.42, // 光暈半徑
        0.86 // 僅高光 LED、燈魚藍線與焦散亮處發光
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // HDRI 環境光：純觀賞／自由造景使用極輕量 RoomEnvironment；擬真觀賞才載入 aquarium_studio.hdr
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    let currentEnvRT: THREE.WebGLRenderTarget | null = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = currentEnvRT.texture;
    scene.environmentIntensity = isRealisticMode ? 0.55 : 0.65;
    roomEnv.dispose();

    if (isRealisticMode) {
      const rgbeLoader = new RGBELoader();
      rgbeLoader.load(
        `${import.meta.env.BASE_URL}env/aquarium_studio.hdr`,
        (hdrTex) => {
          if (disposed) {
            hdrTex.dispose();
            return;
          }
          const envRT = pmremGenerator.fromEquirectangular(hdrTex);
          hdrTex.dispose();
          currentEnvRT?.dispose();
          currentEnvRT = envRT;
          scene.environment = envRT.texture;
          scene.environmentIntensity = 0.72;
          setAssetStatuses((prev) => ({ ...prev, 'aquarium_studio.hdr': 'loaded' }));
        },
        undefined,
        () => {
          if (!disposed) {
            setAssetStatuses((prev) => ({ ...prev, 'aquarium_studio.hdr': 'placeholder' }));
          }
        }
      );
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.0;
    controls.maxDistance = 18;
    controlsRef.current = controls;

    // 尺寸縮放：10 cm = 1.0 unit（主缸 40.15 × 24 × 25.6 cm）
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
      companion ? fitDim * 0.16 : fitDim * 0.34,
      maxH * 0.9 + fitDim * 0.14,
      fitDim * 1.42
    );
    controls.target.set(0, maxH * 0.46, 0);
    controls.update();

    // 頂部 LED 主燈（開柔和陰影）＋ 實拍自然水草色溫補光
    scene.add(new THREE.HemisphereLight('#d6f4ff', '#162830', 0.55));

    const ledKeyLight = new THREE.DirectionalLight('#fffef5', 2.2);
    ledKeyLight.position.set(mainOffsetX + 0.4, maxH + 4.5, 0.9);
    ledKeyLight.castShadow = true;
    ledKeyLight.shadow.mapSize.width = 1024;
    ledKeyLight.shadow.mapSize.height = 1024;
    ledKeyLight.shadow.camera.near = 0.5;
    ledKeyLight.shadow.camera.far = 14;
    const shadowBound = Math.max(totalL * 0.65, 3.2);
    ledKeyLight.shadow.camera.left = -shadowBound;
    ledKeyLight.shadow.camera.right = shadowBound;
    ledKeyLight.shadow.camera.top = shadowBound;
    ledKeyLight.shadow.camera.bottom = -shadowBound;
    ledKeyLight.shadow.bias = -0.0008;
    ledKeyLight.shadow.radius = 3;
    scene.add(ledKeyLight);

    // 頂部藍綠水體補光
    const ledPoint = new THREE.PointLight('#b8f1ff', 1.6, 8, 1.4);
    ledPoint.position.set(mainOffsetX, H + 0.05, 0);
    scene.add(ledPoint);

    // PBR 紋理與共享時間 Uniform
    const sharedTimeUniform = { value: 0 };
    const texturesToDispose: THREE.Texture[] = [];
    const deskTex = createWalnutDeskTexture();
    const woodTextures = createDriftwoodTextures();
    const rockTexture = createRockTexture();
    const snailTexture = createNeriteSnailTexture();
    texturesToDispose.push(deskTex, woodTextures.map, woodTextures.bumpMap, rockTexture, snailTexture);

    const assetCtx: RealisticAssetContext = {
      woodTextures,
      rockTexture,
      snailTexture,
      registerTexture: (t) => texturesToDispose.push(t),
    };

    // 胡桃木桌面（MeshPhysicalMaterial）
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(totalL + 2.2, 0.16, maxW + 1.5),
      new THREE.MeshPhysicalMaterial({
        map: deskTex,
        roughness: 0.56,
        clearcoat: 0.15,
        clearcoatRoughness: 0.45,
      })
    );
    table.position.set(0, -0.1, 0);
    table.receiveShadow = true;
    scene.add(table);

    // 物理折射玻璃材質（transmission=1, ior=1.5）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#ecfeff',
      transmission: 1.0,
      ior: 1.5,
      thickness: Math.max(0.03, (tank.glassThicknessMm || 4.5) * 0.01),
      roughness: 0.04,
      metalness: 0.0,
      reflectivity: 0.9,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const materialCache = new Map<SubstrateType, THREE.MeshPhysicalMaterial>();
    const getSubMat = (type: SubstrateType) => {
      if (!materialCache.has(type)) {
        const pair = createRealisticSubstrateTextures(type);
        texturesToDispose.push(pair.map, pair.bumpMap);
        materialCache.set(
          type,
          new THREE.MeshPhysicalMaterial({
            map: pair.map,
            bumpMap: pair.bumpMap,
            bumpScale: type === 'cory_river_sand' ? 0.032 : 0.065,
            roughness: 0.88,
            metalness: 0.0,
          })
        );
      }
      return materialCache.get(type)!;
    };

    // 世界座標連續底砂起伏高度場（確保相鄰分區接縫平滑、完全不平整又無破洞）
    const sampleSubstrateRipple = (wx: number, wz: number, type: SubstrateType) => {
      const fine =
        Math.sin(wx * 4.2 + wz * 2.1) * 0.016 +
        Math.cos(wx * 8.5 - wz * 6.3) * 0.008 +
        Math.sin(wx * 16.0 + wz * 13.7) * 0.004;
      // 越靠後景略微堆高，呈現自然景深斜坡
      const slope = Math.max(0, -wz / Math.max(0.1, innerW)) * 0.045;
      const amp =
        type === 'cory_river_sand' || type === 'white_sand'
          ? 0.9
          : type === 'aqua_soil'
            ? 1.6
            : 1.85;
      return fine * amp + slope;
    };

    const createTiledSubstrateBox = (
      segL: number,
      subH: number,
      segD: number,
      centerX: number,
      centerZ: number,
      type: SubstrateType
    ) => {
      const segsX = Math.max(4, Math.round(segL * 10));
      const segsZ = Math.max(2, Math.round(segD * 10));
      const geo = new THREE.BoxGeometry(segL + 0.003, subH, segD + 0.003, segsX, 1, segsZ);
      const pos = geo.attributes.position;
      const norm = geo.attributes.normal;
      const uv = geo.attributes.uv;
      const density = type === 'cory_river_sand' || type === 'white_sand' ? 1.55 : 1.15;

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const ly = pos.getY(i);
        const lz = pos.getZ(i);
        const wx = lx + centerX;
        const wz = lz + centerZ;
        const ny = Math.abs(norm.getY(i));
        const nx = Math.abs(norm.getX(i));

        // 僅位移上表面頂點形成自然起伏，底部保持貼合玻璃缸底
        if (ly > 0) {
          const offset = sampleSubstrateRipple(wx, wz, type);
          pos.setY(i, ly + offset);
        }

        const wy = pos.getY(i) + subH / 2;
        if (ny > 0.5) uv.setXY(i, wx * density, wz * density);
        else if (nx > 0.5) uv.setXY(i, wz * density, wy * density);
        else uv.setXY(i, wx * density, wy * density);
      }
      pos.needsUpdate = true;
      uv.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    };

    // 主缸群組
    const mainRoot = new THREE.Group();
    mainRoot.position.set(mainOffsetX, 0, 0);
    scene.add(mainRoot);

    // 計算與玻璃缸體一致的圓弧角半徑（供防滑墊、玻璃、底砂、水體、水面、彎月線與焦散共用）
    const glassCornerR = Math.min(L, W) * 0.16;
    const innerCornerR = Math.max(0.02, glassCornerR - 0.03);
    const waterL = innerL - 0.01;
    const waterW = innerW - 0.01;

    // 將 (x, z) 座標收進彎角缸前方 (+Z) 左右圓弧邊界內，確保底砂與焦散絕不凸出弧形玻璃
    const clampToCurvedFront = (x: number, z: number, halfL: number, halfW: number, r: number) => {
      if (tank.shape !== 'curved') return { x, z, inside: true };
      const cx = halfL - r;
      const cz = halfW - r;
      if (z > cz && Math.abs(x) > cx) {
        const sx = Math.sign(x);
        const dx = Math.abs(x) - cx;
        const dz = z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist > r && dist > 0.0001) {
          return {
            x: sx * (cx + (dx / dist) * r),
            z: cz + (dz / dist) * r,
            inside: false,
          };
        }
      }
      return { x, z, inside: true };
    };

    const matGeo =
      tank.shape === 'curved'
        ? createCurvedTankGeometry(L + 0.04, 0.03, W + 0.04, glassCornerR + 0.02)
        : new THREE.BoxGeometry(L + 0.04, 0.03, W + 0.04);
    const matMesh = new THREE.Mesh(
      matGeo,
      new THREE.MeshPhysicalMaterial({ color: '#0f172a', roughness: 0.9 })
    );
    matMesh.position.set(0, -0.005, 0);
    matMesh.receiveShadow = true;
    mainRoot.add(matMesh);

    const backCard = new THREE.Mesh(
      new THREE.PlaneGeometry(L - 0.02, H - 0.02),
      new THREE.MeshPhysicalMaterial({ color: '#08171e', roughness: 0.92 })
    );
    backCard.position.set(0, H / 2, -W / 2 - 0.006);
    mainRoot.add(backCard);

    // 頂部 LED 跨燈（預設保留程式生成版本作 fallback；擬真觀賞優先載入 Rhino 匯出的 light.glb）
    const fallbackLightGroup = new THREE.Group();
    const lampBar = new THREE.Mesh(
      new THREE.BoxGeometry(L * 0.98, 0.08, 0.36),
      new THREE.MeshPhysicalMaterial({ color: '#10141c', roughness: 0.35, metalness: 0.6 })
    );
    lampBar.position.set(0, H + 0.14, 0);
    fallbackLightGroup.add(lampBar);

    const legMat = new THREE.MeshPhysicalMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 });
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.24), legMat);
      leg.position.set(side * (L * 0.48), H + 0.06, 0);
      fallbackLightGroup.add(leg);
    }

    const lampGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(L * 0.92, 0.22),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.5, 1.55), side: THREE.DoubleSide })
    );
    lampGlow.rotation.x = Math.PI / 2;
    lampGlow.position.set(0, H + 0.098, 0);
    fallbackLightGroup.add(lampGlow);
    mainRoot.add(fallbackLightGroup);

    if (isRealisticMode) {
      // 以缸壁頂緣 (y = H) 與前左角 (-L/2, H, +W/2) 為基準對齊 Rhino 模型原點
      loadEquipmentGLB('light.glb').then((res) => {
        if (disposed) return;
        if (!res) {
          setAssetStatuses((prev) =>
            prev['light.glb'] === 'placeholder' ? prev : { ...prev, 'light.glb': 'placeholder' }
          );
          return;
        }
        res.group.position.set(-L / 2, H, W / 2);
        mainRoot.add(res.group);
        fallbackLightGroup.visible = false;
        setAssetStatuses((prev) =>
          prev['light.glb'] === 'loaded' ? prev : { ...prev, 'light.glb': 'loaded' }
        );
      });

      loadEquipmentGLB('fan.glb').then((res) => {
        if (disposed) return;
        if (!res) {
          setAssetStatuses((prev) =>
            prev['fan.glb'] === 'placeholder' ? prev : { ...prev, 'fan.glb': 'placeholder' }
          );
          return;
        }
        res.group.position.set(-L / 2, H, W / 2);
        mainRoot.add(res.group);
        setAssetStatuses((prev) =>
          prev['fan.glb'] === 'loaded' ? prev : { ...prev, 'fan.glb': 'loaded' }
        );
      });
    }

    // 玻璃缸體
    const tankGeo =
      tank.shape === 'curved'
        ? createCurvedTankGeometry(L, H, W, Math.min(L, W) * 0.16)
        : new THREE.BoxGeometry(L, H, W);
    const glassMesh = new THREE.Mesh(tankGeo, glassMat);
    glassMesh.position.set(0, H / 2, 0);
    mainRoot.add(glassMesh);

    const edgeLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(tankGeo, 20),
      new THREE.LineBasicMaterial({ color: '#9de5f5', transparent: true, opacity: 0.55 })
    );
    edgeLines.position.copy(glassMesh.position);
    mainRoot.add(edgeLines);

    // 依新版 16×10 格子地圖建構分區底砂（支援 L 形等任意不規則形狀與 1 格寬自然混合過渡）
    const tankGrid2D = getTankSubstrateGrid(tank);
    const gridRows = tankGrid2D.length || tank.substrateGridRows || 10;
    const gridCols = tankGrid2D[0]?.length || tank.substrateGridCols || 16;
    const cellW = innerL / gridCols;
    const cellD = innerW / gridRows;
    const cellGrid: Array<{ type: SubstrateType; depthCm: number } | null> = new Array(
      gridCols * gridRows
    ).fill(null);

    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const cell = tankGrid2D[r]?.[c] ?? null;
        cellGrid[r * gridCols + c] =
          cell && cell.thickness > 0
            ? { type: cell.materialId, depthCm: cell.thickness }
            : null;
      }
    }

    let maxSubH = 0.02;
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const cell = cellGrid[r * gridCols + c];
        if (!cell) continue;
        const subH = Math.max(0.05, Math.min(H * 0.45, cell.depthCm * S));
        maxSubH = Math.max(maxSubH, subH);
      }
    }

    // 1 格寬平滑雙線性高度內插，確保不同厚度與裸缸交界柔和無直角斷崖
    const getCellHeight = (r: number, c: number) => {
      const cell = cellGrid[r * gridCols + c];
      if (!cell) return 0.015;
      return Math.max(0.05, Math.min(H * 0.45, cell.depthCm * S)) + 0.012;
    };
    const getSurfaceYAt = (wx: number, wz: number) => {
      const gx = ((wx + innerL / 2) / innerL) * gridCols - 0.5;
      const gz = ((wz + innerW / 2) / innerW) * gridRows - 0.5;
      const c0 = Math.max(0, Math.min(gridCols - 1, Math.floor(gx)));
      const c1 = Math.max(0, Math.min(gridCols - 1, c0 + 1));
      const r0 = Math.max(0, Math.min(gridRows - 1, Math.floor(gz)));
      const r1 = Math.max(0, Math.min(gridRows - 1, r0 + 1));
      const tx = THREE.MathUtils.smoothstep(gx - Math.floor(gx), 0, 1);
      const tz = THREE.MathUtils.smoothstep(gz - Math.floor(gz), 0, 1);

      const h00 = getCellHeight(r0, c0);
      const h10 = getCellHeight(r0, c1);
      const h01 = getCellHeight(r1, c0);
      const h11 = getCellHeight(r1, c1);
      const baseH =
        h00 * (1 - tx) * (1 - tz) +
        h10 * tx * (1 - tz) +
        h01 * (1 - tx) * tz +
        h11 * tx * tz;

      const centerCol = Math.max(0, Math.min(gridCols - 1, Math.floor(((wx + innerL / 2) / innerL) * gridCols)));
      const centerRow = Math.max(0, Math.min(gridRows - 1, Math.floor(((wz + innerW / 2) / innerW) * gridRows)));
      const centerCell = cellGrid[centerRow * gridCols + centerCol];
      if (!centerCell && baseH <= 0.02) return 0.015;
      return baseH + sampleSubstrateRipple(wx, wz, centerCell?.type ?? 'cory_river_sand');
    };

    // 單一無縫 3D 底砂實體（高精起伏頂面＋貼齊弧形/直角玻璃的四周剖面側裙，零重疊穿插、零凸出邊角）
    const hasAnySubstrate = cellGrid.some((c) => Boolean(c));
    const subL = innerL - 0.008;
    const subW = innerW - 0.008;
    const subR = Math.max(0.02, innerCornerR - 0.004);

    if (hasAnySubstrate) {
      const blendedTop = createBlendedSubstrateTopTextures(cellGrid, gridCols, gridRows);
      texturesToDispose.push(blendedTop.map, blendedTop.bumpMap);

      const topMat = new THREE.MeshPhysicalMaterial({
        map: blendedTop.map,
        bumpMap: blendedTop.bumpMap,
        bumpScale: 0.035,
        roughness: 1.0,
        metalness: 0.0,
        clearcoat: 0.0,
        envMapIntensity: 0.0,
      });

      // 1) 起伏頂面（彎角缸頂點收進前方圓弧邊界內）
      const topGeo = new THREE.PlaneGeometry(subL, subW, 56, 36);
      topGeo.rotateX(-Math.PI / 2);
      const tPos = topGeo.attributes.position;
      const tUv = topGeo.attributes.uv;
      for (let i = 0; i < tPos.count; i++) {
        const clamped = clampToCurvedFront(tPos.getX(i), tPos.getZ(i), subL / 2, subW / 2, subR);
        const sy = getSurfaceYAt(clamped.x, clamped.z);
        tPos.setXYZ(i, clamped.x, sy, clamped.z);
        tUv.setXY(i, (clamped.x + subL / 2) / subL, 1 - (clamped.z + subW / 2) / subW);
      }
      tPos.needsUpdate = true;
      tUv.needsUpdate = true;
      topGeo.computeVertexNormals();

      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.receiveShadow = true;
      mainRoot.add(topMesh);

      // 2) 四周貼玻璃剖面側裙（從缸底 y=0.01 精準連到起伏頂面）
      const perimeterPts: Array<{ x: number; z: number }> = [];
      if (tank.shape === 'curved') {
        const pts2d = createCurvedTankShape(subL, subW, subR).getPoints(20);
        for (const p of pts2d) perimeterPts.push({ x: p.x, z: -p.y });
      } else {
        const segs = 24;
        for (let i = 0; i < segs; i++) perimeterPts.push({ x: -subL / 2 + (subL * i) / segs, z: -subW / 2 });
        for (let i = 0; i < segs; i++) perimeterPts.push({ x: subL / 2, z: -subW / 2 + (subW * i) / segs });
        for (let i = 0; i < segs; i++) perimeterPts.push({ x: subL / 2 - (subL * i) / segs, z: subW / 2 });
        for (let i = 0; i < segs; i++) perimeterPts.push({ x: -subL / 2, z: subW / 2 - (subW * i) / segs });
      }
      if (perimeterPts.length > 2) {
        perimeterPts.push(perimeterPts[0]);
        const cumLen: number[] = [0];
        for (let i = 1; i < perimeterPts.length; i++) {
          cumLen.push(
            cumLen[i - 1] +
              Math.hypot(
                perimeterPts[i].x - perimeterPts[i - 1].x,
                perimeterPts[i].z - perimeterPts[i - 1].z
              )
          );
        }
        const totalPerim = Math.max(0.1, cumLen[cumLen.length - 1]);

        const skirtTex = createBlendedSubstrateSkirtTextures(
          perimeterPts,
          cellGrid,
          gridCols,
          gridRows,
          innerL,
          innerW,
          maxSubH
        );
        texturesToDispose.push(skirtTex.map, skirtTex.bumpMap);

        const sPos: number[] = [];
        const sUv: number[] = [];
        const sIdx: number[] = [];
        for (let i = 0; i < perimeterPts.length; i++) {
          const pt = perimeterPts[i];
          const topY = getSurfaceYAt(pt.x, pt.z);
          const u = cumLen[i] / totalPerim;
          // 底部 v=0、頂部 v=1，對應 1:1 側剖面貼圖完全不拉伸
          sPos.push(pt.x, 0.01, pt.z);
          sUv.push(u, 0);
          sPos.push(pt.x, topY, pt.z);
          sUv.push(u, 1);
          if (i < perimeterPts.length - 1) {
            const a = i * 2;
            const b = i * 2 + 1;
            const c = (i + 1) * 2;
            const d = (i + 1) * 2 + 1;
            sIdx.push(a, b, d, a, d, c);
          }
        }
        const skirtGeo = new THREE.BufferGeometry();
        skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
        skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
        skirtGeo.setIndex(sIdx);
        skirtGeo.computeVertexNormals();
        const skirtMat = new THREE.MeshPhysicalMaterial({
          map: skirtTex.map,
          bumpMap: skirtTex.bumpMap,
          bumpScale: 0.035,
          roughness: 1.0,
          metalness: 0.0,
          clearcoat: 0.0,
          envMapIntensity: 0.0,
          side: THREE.DoubleSide,
        });
        const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
        skirtMesh.receiveShadow = true;
        mainRoot.add(skirtMesh);
      }
    }

    // 僅在粗砂區（美國矽砂／大磯砂／黑土）灑上極細微真實比例顆粒；細川砂保持純淨平滑砂面，且不超出彎角圓弧
    const pebbleEntries: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rx: number;
      ry: number;
      rz: number;
      color: THREE.Color;
    }> = [];
    const silicaPalette = ['#ebe3d5', '#c8b89f', '#8f775c', '#544a42', '#d4a66a', '#7c7872', '#a87d52'];
    const soilPalette = ['#2e2924', '#3d3630', '#24201c', '#4a423a'];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const cell = cellGrid[r * gridCols + c];
        if (!cell) continue;
        const isFineSand = cell.type === 'cory_river_sand' || cell.type === 'white_sand';
        if (isFineSand) continue;

        const isCoarse = cell.type === 'american_silica' || cell.type === 'oiso_gravel';
        const countPerCell = isCoarse ? 14 : 6;
        const palette = isCoarse ? silicaPalette : soilPalette;

        for (let k = 0; k < countPerCell; k++) {
          const px = -innerL / 2 + (c + rand()) * cellW;
          const pz = -innerW / 2 + (r + rand()) * cellD;
          const check = clampToCurvedFront(px, pz, subL / 2 - 0.02, subW / 2 - 0.02, subR);
          if (!check.inside) continue;
          const surfaceY = getSurfaceYAt(px, pz);
          const sizeBase = isCoarse ? 0.0055 + rand() * 0.005 : 0.007 + rand() * 0.005;

          pebbleEntries.push({
            x: px,
            y: surfaceY + sizeBase * 0.2,
            z: pz,
            sx: sizeBase * (0.9 + rand() * 0.55),
            sy: sizeBase * (0.45 + rand() * 0.35),
            sz: sizeBase * (0.85 + rand() * 0.5),
            rx: rand() * Math.PI,
            ry: rand() * Math.PI,
            rz: rand() * Math.PI,
            color: new THREE.Color(palette[Math.floor(rand() * palette.length)]),
          });
        }
      }
    }

    if (pebbleEntries.length > 0) {
      const pebbleGeo = new THREE.DodecahedronGeometry(1, 0);
      const pebbleMat = new THREE.MeshPhysicalMaterial({
        roughness: 1.0,
        metalness: 0.0,
        clearcoat: 0.0,
        envMapIntensity: 0.0,
      });
      const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleEntries.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pebbleEntries.length; i++) {
        const p = pebbleEntries[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        pebbleMesh.setMatrixAt(i, dummy.matrix);
        pebbleMesh.setColorAt(i, p.color);
      }
      pebbleMesh.instanceMatrix.needsUpdate = true;
      if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
      pebbleMesh.castShadow = true;
      pebbleMesh.receiveShadow = true;
      mainRoot.add(pebbleMesh);
    }

    // 清澈水體高度與水面（移除焦散反光貼片與半透明水體方塊，讓水中完全通透、底砂零反光）
    const marginUnits = (tank.waterMarginCm ?? 2) * S;
    const dropUnits = Math.max(0, previewWaterDropCm * S);
    const waterTopY = Math.max(maxSubH + 0.15, H - marginUnits - dropUnits);
    const waterHeight = Math.max(0.1, waterTopY - maxSubH);

    const waterSurfaceGeo =
      tank.shape === 'curved'
        ? createCurvedSurfaceGeometry(waterL, waterW, innerCornerR)
        : (() => {
            const g = new THREE.PlaneGeometry(waterL, waterW, 16, 10);
            g.rotateX(-Math.PI / 2);
            return g;
          })();
    const waterSurface = new THREE.Mesh(
      waterSurfaceGeo,
      new THREE.MeshPhysicalMaterial({
        color: '#b8f1f8',
        transparent: true,
        opacity: 0.28,
        roughness: 0.05,
        ior: 1.33,
        clearcoat: 1.0,
        side: THREE.DoubleSide,
      })
    );
    waterSurface.position.set(0, waterTopY, 0);
    mainRoot.add(waterSurface);

    const meniscusPts =
      tank.shape === 'curved'
        ? createCurvedTankShape(waterL, waterW, innerCornerR)
            .getPoints(16)
            .map((p) => new THREE.Vector3(p.x, waterTopY, -p.y))
        : [
            new THREE.Vector3(-waterL / 2, waterTopY, -waterW / 2),
            new THREE.Vector3(waterL / 2, waterTopY, -waterW / 2),
            new THREE.Vector3(waterL / 2, waterTopY, waterW / 2),
            new THREE.Vector3(-waterL / 2, waterTopY, waterW / 2),
          ];
    const meniscus = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(meniscusPts),
      new THREE.LineBasicMaterial({ color: '#d6f8ff', transparent: true, opacity: 0.65 })
    );
    mainRoot.add(meniscus);

    // GLSL 柔和體積光束（God Rays）
    const godRayMat = createGodRayShaderMaterial();
    for (let i = 0; i < 2; i++) {
      const rayPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(innerL * 0.92, waterHeight * 0.96),
        godRayMat
      );
      rayPlane.position.set(0, maxSubH + waterHeight * 0.5, (i === 0 ? -0.18 : 0.16) * innerW);
      rayPlane.rotation.y = (i === 0 ? -1 : 1) * 0.08;
      mainRoot.add(rayPlane);
    }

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

    const interactiveHandles: InteractiveHandle[] = [];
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

    // 1. 擺放硬體設備（水妖精、外掛、加溫棒）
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

        // 擬真觀賞模式：優先以 Rhino 匯出的 ky300.glb 取代程式生成外掛（失敗時保留 fallback）
        if (
          isRealisticMode &&
          (eq.brandModel.toUpperCase().includes('KY-300') || eq.name.includes('外掛'))
        ) {
          const fallbackHob = eqMesh;
          loadEquipmentGLB('ky300.glb').then((res) => {
            if (disposed) return;
            if (!res) {
              setAssetStatuses((prev) =>
                prev['ky300.glb'] === 'placeholder'
                  ? prev
                  : { ...prev, 'ky300.glb': 'placeholder' }
              );
              return;
            }
            // 以缸體頂緣 (-L/2, H, +W/2) 為基準精準掛在右側後方玻璃上
            res.group.position.set(-L / 2, H, W / 2);
            mainRoot.add(res.group);
            fallbackHob.visible = false;
            registerObstacleFromObject(res.group);
            setAssetStatuses((prev) =>
              prev['ky300.glb'] === 'loaded' ? prev : { ...prev, 'ky300.glb': 'loaded' }
            );
          });
        }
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

    // 2. 擺放硬造景（流木、青龍石、三孔蝦屋）與非同步 GLTFLoader / InstancedMesh 水草
    for (const plant of plants) {
      const px = -innerL / 2 + 0.22 + plant.positionX * (innerL - 0.44);
      const fallbackZ =
        plant.zone === 'foreground' ? 0.72 : plant.zone === 'background' ? 0.25 : 0.48;
      const zNorm = plant.positionZ ?? fallbackZ;
      const pz = -innerW / 2 + 0.18 + zNorm * (innerW - 0.36);
      const py = plant.zone === 'floating' ? waterTopY - 0.06 : maxSubH;

      if (SOLID_DECOR_STYLES.includes(plant.style) || !isRealisticMode) {
        const { group: mesh } = buildRealisticPlantMesh(plant, H, assetCtx);
        mesh.scale.setScalar(plant.scale ?? 1.0);
        mesh.rotation.y = ((plant.rotationDeg ?? 0) * Math.PI) / 180;
        mesh.position.set(px, py, pz);
        mesh.userData.interactiveId = plant.id;
        mesh.userData.interactiveKind = 'plant';
        mainRoot.add(mesh);
        if (SOLID_DECOR_STYLES.includes(plant.style)) {
          registerObstacleFromObject(mesh);
        }
        interactiveHandles.push({
          kind: 'plant',
          id: plant.id,
          label: plant.name,
          group: mesh,
          dragMode: 'xz',
          baseY: py,
        });
      } else {
        // 擬真觀賞模式：水草使用高擬真 PBR + InstancedMesh + 水流 Shader（支援 GLB）
        const holder = new THREE.Group();
        holder.position.set(px, py, pz);
        holder.scale.setScalar(plant.scale ?? 1.0);
        holder.rotation.y = ((plant.rotationDeg ?? 0) * Math.PI) / 180;
        holder.userData.interactiveId = plant.id;
        holder.userData.interactiveKind = 'plant';
        mainRoot.add(holder);

        interactiveHandles.push({
          kind: 'plant',
          id: plant.id,
          label: plant.name,
          group: holder,
          dragMode: 'xz',
          baseY: py,
        });

        instantiatePlantAsset(plant, H, sharedTimeUniform).then(({ group, status, filename }) => {
          if (disposed) return;
          holder.add(group);
          if (filename) {
            setAssetStatuses((prev) =>
              prev[filename] === status ? prev : { ...prev, [filename]: status }
            );
          }
        });
      }
    }

    // 障礙物偵測與角螺貼壁輔助
    const tmpClosest = new THREE.Vector3();
    const isInsideObstacle = (x: number, y: number, z: number, pad: number) => {
      const pt = new THREE.Vector3(x, y, z);
      for (const box of solidObstacles) {
        box.clampPoint(pt, tmpClosest);
        if (pt.distanceTo(tmpClosest) < pad) return true;
      }
      return false;
    };

    const wallInset = 0.065;
    const placeSnailOnWall = (
      mesh: THREE.Group,
      wall: 'front' | 'back' | 'left' | 'right',
      u: number,
      y: number
    ) => {
      if (wall === 'front') {
        // 正面玻璃在 +Z，旋轉 -PI/2 讓螺殼(+Y)朝缸內(-Z)、腹足(-Y)貼緊玻璃(+Z)
        const maxFrontU =
          tank.shape === 'curved' ? Math.max(0.1, innerL / 2 - innerCornerR) : innerL / 2 - 0.1;
        mesh.position.set(THREE.MathUtils.clamp(u, -maxFrontU, maxFrontU), y, innerW / 2 - wallInset);
        mesh.rotation.set(-Math.PI / 2, 0, 0);
      } else if (wall === 'back') {
        // 背面玻璃在 -Z，旋轉 +PI/2 讓螺殼(+Y)朝缸內(+Z)、腹足(-Y)貼緊玻璃(-Z)
        mesh.position.set(u, y, -innerW / 2 + wallInset);
        mesh.rotation.set(Math.PI / 2, 0, 0);
      } else if (wall === 'left') {
        // 左側玻璃在 -X，旋轉 -PI/2 讓螺殼(+Y)朝缸內(+X)、腹足(-Y)貼緊玻璃(-X)
        mesh.position.set(-innerL / 2 + wallInset, y, u);
        mesh.rotation.set(0, 0, -Math.PI / 2);
      } else {
        // 右側玻璃在 +X，旋轉 +PI/2 讓螺殼(+Y)朝缸內(-X)、腹足(-Y)貼緊玻璃(+X)
        mesh.position.set(innerL / 2 - wallInset, y, u);
        mesh.rotation.set(0, 0, Math.PI / 2);
      }
    };

    // 3. 透過 GLTFLoader 非同步載入全部生物（禁止基本幾何體拼裝生物，缺檔以佔位模型呈現）
    const swimmers: AnimatedSwimmer[] = [];
    const mixers: THREE.AnimationMixer[] = [];
    const activeLivestock = livestock.filter((l) => l.status !== 'deceased' && l.count > 0);
    for (const item of activeLivestock) {
      const visualCount = Math.min(item.count, item.category === 'shrimp' ? 6 : 5);
      for (let i = 0; i < visualCount; i++) {
        const phase = Math.random() * Math.PI * 2;
        const isCory = item.category === 'cory';
        const isShrimp = item.category === 'shrimp';
        const isSnail = item.category === 'snail';
        const isTop = item.category === 'top_fish';

        const minX = isCory ? -innerL * 0.05 : -innerL * 0.42;
        const maxX = innerL * 0.42;
        const minZ = -innerW * 0.38;
        const maxZ = innerW * 0.38;
        const minY = maxSubH + 0.06;
        const maxY = waterTopY - 0.14;
        const radius = isCory ? 0.23 : isShrimp ? 0.15 : isSnail ? 0.13 : 0.21;

        const holder = new THREE.Group();
        mainRoot.add(holder);

        if (isSnail) {
          const walls: Array<'front' | 'back' | 'left' | 'right'> = ['front', 'right', 'left', 'back'];
          const startWall = walls[i % walls.length];
          const halfSpan = startWall === 'front' || startWall === 'back' ? innerL / 2 - 0.2 : innerW / 2 - 0.2;
          const startU = (Math.random() - 0.5) * halfSpan * 1.4;
          const startY = minY + 0.18 + Math.random() * Math.max(0.2, (maxY - minY) * 0.55);
          placeSnailOnWall(holder, startWall, startU, startY);

          swimmers.push({
            group: holder,
            kind: 'snail',
            radius,
            speed: 0.06,
            phase,
            baseY: startY,
            bounds: { minX, maxX, minY: minY + 0.06, maxY: maxY - 0.04, minZ, maxZ },
            dirX: 0,
            dirY: 0,
            dirZ: 0,
            currentYaw: 0,
            snailWall: startWall,
            snailU: startU,
            snailDu: (Math.random() > 0.5 ? 1 : -1) * 0.85,
            snailDy: (Math.random() - 0.5) * 0.4,
          });
        } else {
          let baseY = maxSubH + waterHeight * 0.5;
          if (isCory) baseY = maxSubH + 0.09; // 熊貓鼠魚貼底覓食
          else if (isShrimp) baseY = maxSubH + 0.055; // 香吉士蝦貼底步足爬行
          else if (isTop) baseY = waterTopY - 0.18; // 女王燈貼水面游動
          else baseY = maxSubH + waterHeight * (0.4 + (i % 3) * 0.16);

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

          holder.position.set(spawnX, baseY, spawnZ);
          const dirX = (Math.random() > 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.4);
          const dirZ = (Math.random() - 0.5) * 0.6;

          swimmers.push({
            group: holder,
            kind: isCory ? 'cory' : isShrimp ? 'shrimp' : 'fish',
            radius,
            speed: isShrimp ? 0.42 : isCory ? 0.26 : 0.38 + Math.random() * 0.18,
            phase,
            baseY,
            bounds: { minX, maxX, minY, maxY, minZ, maxZ },
            dirX,
            dirY: 0,
            dirZ,
            currentYaw: Math.atan2(-dirZ, dirX),
            forageTimer: isCory ? 1.5 + Math.random() * 3.0 : undefined,
            isPecking: false,
            crawlState: isShrimp ? (Math.random() > 0.4 ? 'resting' : 'walking') : undefined,
            crawlTimer: isShrimp ? 1.8 + Math.random() * 3.2 : undefined,
            crawlTarget: isShrimp
              ? new THREE.Vector3(
                  minX + Math.random() * (maxX - minX),
                  minY + Math.random() * Math.max(0.2, maxY - minY),
                  minZ + Math.random() * (maxZ - minZ)
                )
              : undefined,
          });
        }

        const swimmerRef = swimmers[swimmers.length - 1];
        if (isRealisticMode) {
          instantiateLivestockAsset(item, sharedTimeUniform, phase, assetCtx).then(
            ({ group, status, filename, mixer, tail }) => {
              if (disposed) return;
              holder.add(group);
              if (mixer) mixers.push(mixer);
              if (tail && swimmerRef) swimmerRef.tail = tail;
              setAssetStatuses((prev) =>
                prev[filename] === status ? prev : { ...prev, [filename]: status }
              );
            }
          );
        } else {
          // 純觀賞／自由造景預設不載入 GLB，改用極輕量程序化生物加速渲染與拖曳
          const { group: liteGroup, tail } = buildRealisticLivestockMesh(item, assetCtx);
          holder.add(liteGroup);
          if (tail && swimmerRef) swimmerRef.tail = tail;
        }
      }
    }

    // 氣泡上升
    const bubbles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3 }> = [];
    if (bubbleOrigins.length > 0) {
      const bubbleGeo = new THREE.SphereGeometry(0.02, 8, 8);
      const bubbleMat = new THREE.MeshPhysicalMaterial({
        color: '#f0fcff',
        transmission: 0.9,
        ior: 1.33,
        roughness: 0.05,
        transparent: true,
        opacity: 0.78,
      });
      for (const origin of bubbleOrigins) {
        for (let i = 0; i < 10; i++) {
          const b = new THREE.Mesh(bubbleGeo, bubbleMat);
          b.scale.setScalar(0.65 + Math.random() * 0.7);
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

    // 雙缸並排旁缸
    if (companion) {
      const cTank = companion.tank;
      const cInnerL = compL - 0.06;
      const cInnerW = compW - 0.06;
      const compRoot = new THREE.Group();
      compRoot.position.set(compOffsetX, 0, (W - compW) / 2);
      scene.add(compRoot);

      const cMat = new THREE.Mesh(
        new THREE.BoxGeometry(compL + 0.04, 0.03, compW + 0.04),
        new THREE.MeshPhysicalMaterial({ color: '#0f172a', roughness: 0.9 })
      );
      cMat.position.set(0, -0.005, 0);
      cMat.receiveShadow = true;
      compRoot.add(cMat);

      const cBack = new THREE.Mesh(
        new THREE.PlaneGeometry(compL - 0.02, compH - 0.02),
        new THREE.MeshPhysicalMaterial({ color: '#08171e', roughness: 0.92 })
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
        new THREE.LineBasicMaterial({ color: '#9de5f5', transparent: true, opacity: 0.5 })
      );
      cEdges.position.copy(cGlass.position);
      compRoot.add(cEdges);

      const cGrid2D = getTankSubstrateGrid(cTank);
      const cRows = cGrid2D.length || cTank.substrateGridRows || 8;
      const cCols = cGrid2D[0]?.length || cTank.substrateGridCols || 12;
      const cCellW = cInnerL / cCols;
      const cCellD = cInnerW / cRows;
      let cMaxSubH = 0.02;
      for (let r = 0; r < cRows; r++) {
        for (let c = 0; c < cCols; c++) {
          const cell = cGrid2D[r]?.[c];
          if (!cell || cell.thickness <= 0) continue;
          const subH = Math.max(0.05, Math.min(compH * 0.45, cell.thickness * S));
          cMaxSubH = Math.max(cMaxSubH, subH);
          const px = -cInnerL / 2 + cCellW * (c + 0.5);
          const pz = -cInnerW / 2 + cCellD * (r + 0.5);
          const m = new THREE.Mesh(
            createTiledSubstrateBox(cCellW, subH, cCellD, px, pz, cell.materialId),
            getSubMat(cell.materialId)
          );
          m.position.set(px, subH / 2 + 0.01, pz);
          m.receiveShadow = true;
          compRoot.add(m);
        }
      }

      const cWaterTopY = Math.max(cMaxSubH + 0.15, compH - (cTank.waterMarginCm ?? 2) * S);
      const cWaterH = Math.max(0.1, cWaterTopY - cMaxSubH);

      const cWaterGeo =
        cTank.shape === 'curved'
          ? createCurvedTankGeometry(
              cInnerL - 0.01,
              cWaterH,
              cInnerW - 0.01,
              Math.max(0.02, Math.min(compL, compW) * 0.16 - 0.03)
            )
          : new THREE.BoxGeometry(cInnerL - 0.01, cWaterH, cInnerW - 0.01);
      const cWater = new THREE.Mesh(
        cWaterGeo,
        new THREE.MeshPhysicalMaterial({
          color: '#0d7a8a',
          transparent: true,
          opacity: 0.08,
          roughness: 0.1,
          depthWrite: false,
        })
      );
      cWater.position.set(0, cMaxSubH + cWaterH / 2, 0);
      compRoot.add(cWater);

      for (const eq of companion.equipment) {
        const p = eq.placement;
        if (!p || !p.showIn3D || p.visualType === 'none') continue;
        let sideHint: 'left' | 'right' | 'back' =
          p.positionX > 0.78 ? 'right' : p.positionX < 0.22 ? 'left' : 'back';
        if (companion.side === 'left' && sideHint === 'right') sideHint = 'back';
        if (companion.side === 'right' && sideHint === 'left') sideHint = 'back';

        const { group: eqMesh } = buildRealisticEquipmentMesh(eq, compH, cWaterTopY, cMaxSubH, sideHint);
        eqMesh.scale.setScalar(p.scale ?? 0.9);
        const px = -cInnerL / 2 + 0.16 + p.positionX * (cInnerL - 0.32);
        const pz = -cInnerW / 2 + 0.16 + p.positionZ * (cInnerW - 0.32);
        if (p.visualType === 'heater') {
          eqMesh.position.set(px, cMaxSubH + 0.18 + (p.positionY ?? 0.45) * Math.max(0.25, cWaterH - 0.35), pz);
        } else if (p.visualType === 'hob_filter') {
          const cx = sideHint === 'right' ? cInnerL / 2 - 0.16 : sideHint === 'left' ? -cInnerL / 2 + 0.16 : px;
          const cz = sideHint === 'back' ? -cInnerW / 2 + 0.16 : pz;
          eqMesh.position.set(cx, 0, cz);
        } else {
          eqMesh.position.set(px, cMaxSubH, pz);
        }
        compRoot.add(eqMesh);
      }
    }

    // 自由造景 Raycasting 拖曳系統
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

    // 為每個可拖曳物件建立極輕量 12 三角形透明碰撞盒（Hitbox），避免滑鼠移動時遞迴掃描水草葉片造成延遲
    const hitProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const hitProxyMeshes: THREE.Mesh[] = [];
    const tmpBox = new THREE.Box3();
    const tmpSize = new THREE.Vector3();
    const tmpCenter = new THREE.Vector3();

    for (const handle of interactiveHandles) {
      handle.group.updateMatrixWorld(true);
      tmpBox.setFromObject(handle.group);
      if (tmpBox.isEmpty()) {
        tmpSize.set(0.45, 0.55, 0.45);
        tmpCenter.set(0, 0.28, 0);
      } else {
        tmpBox.getSize(tmpSize);
        tmpBox.getCenter(tmpCenter);
        handle.group.worldToLocal(tmpCenter);
        tmpSize.set(
          Math.max(0.28, tmpSize.x / Math.max(0.2, handle.group.scale.x)),
          Math.max(0.28, tmpSize.y / Math.max(0.2, handle.group.scale.y)),
          Math.max(0.28, tmpSize.z / Math.max(0.2, handle.group.scale.z))
        );
      }
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(tmpSize.x, tmpSize.y, tmpSize.z), hitProxyMat);
      proxy.position.copy(tmpCenter);
      proxy.userData.interactiveId = handle.id;
      handle.group.add(proxy);
      hitProxyMeshes.push(proxy);
    }

    const onPointerDown = (e: PointerEvent) => {
      if (!sculptModeRef.current || e.button !== 0) return;
      getNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitProxyMeshes, false);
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
      if (handle.dragMode === 'xy') dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), worldPos);
      else dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), worldPos);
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
          draggingHandle.group.position.x = THREE.MathUtils.clamp(localTarget.x, -innerL / 2 + 0.16, innerL / 2 - 0.16);
          if (draggingHandle.dragMode === 'xy') {
            draggingHandle.group.position.y = THREE.MathUtils.clamp(localTarget.y, maxSubH + 0.2, waterTopY - 0.18);
          } else {
            draggingHandle.group.position.z = THREE.MathUtils.clamp(localTarget.z, -innerW / 2 + 0.16, innerW / 2 - 0.16);
          }
        }
        return;
      }
      const hits = raycaster.intersectObjects(hitProxyMeshes, false);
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
            nextPlacement.positionY = Number(
              THREE.MathUtils.clamp(
                (finished.group.position.y - (maxSubH + 0.2)) / Math.max(0.2, waterHeight - 0.4),
                0.05,
                0.95
              ).toFixed(3)
            );
          }
          callbacksRef.current.onUpdateEquipmentPlacement?.(finished.id, nextPlacement);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // 動畫主迴圈
    let rafId = 0;
    const clock = new THREE.Clock();
    const obsCenter = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // 更新所有 GLSL Shader 時間 Uniform 與 GLB 骨骼動畫（AnimationMixer）
      sharedTimeUniform.value = elapsed;
      for (const m of mixers) {
        m.update(dt);
      }
      godRayMat.uniforms.uTime.value = elapsed;
      waterSurface.position.y = waterTopY + Math.sin(elapsed * 2.0) * 0.008;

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
        b.mesh.position.x += Math.sin(elapsed * 5 + b.mesh.position.y * 6) * dt * 0.035;
        if (b.mesh.position.y >= waterTopY) {
          b.mesh.position.set(
            b.origin.x + (Math.random() - 0.5) * 0.06,
            b.origin.y,
            b.origin.z + (Math.random() - 0.5) * 0.06
          );
        }
      }

      // 1. 全活體 3D 避撞分離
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

            if (a.kind !== 'snail') {
              a.dirX += nx * strength;
              a.dirZ += nz * strength;
              if (a.kind === 'fish') a.dirY += ny * strength * 0.6;
            }
            if (b.kind !== 'snail') {
              b.dirX -= nx * strength;
              b.dirZ -= nz * strength;
              if (b.kind === 'fish') b.dirY -= ny * strength * 0.6;
            }

            const triggerShrimpTakeoff = (shrimp: AnimatedSwimmer, awayX: number, awayZ: number) => {
              if (shrimp.kind !== 'shrimp' || shrimp.crawlState !== 'resting') return;
              shrimp.crawlState = 'walking';
              shrimp.crawlTimer = 2.6;
              shrimp.crawlTarget = new THREE.Vector3(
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
                a.group.position.x = THREE.MathUtils.clamp(a.group.position.x + nx * push, a.bounds.minX, a.bounds.maxX);
                a.group.position.z = THREE.MathUtils.clamp(a.group.position.z + nz * push, a.bounds.minZ, a.bounds.maxZ);
              }
              if (b.kind !== 'snail') {
                b.group.position.x = THREE.MathUtils.clamp(b.group.position.x - nx * push, b.bounds.minX, b.bounds.maxX);
                b.group.position.z = THREE.MathUtils.clamp(b.group.position.z - nz * push, b.bounds.minZ, b.bounds.maxZ);
              }
            }
          }
        }
      }

      // 1.5 硬體與硬造景避障
      for (const s of swimmers) {
        if (s.kind === 'snail') continue;
        for (const box of solidObstacles) {
          box.clampPoint(s.group.position, tmpClosest);
          const dx = s.group.position.x - tmpClosest.x;
          const dy = s.group.position.y - tmpClosest.y;
          const dz = s.group.position.z - tmpClosest.z;
          const dist = Math.hypot(dx, dy, dz);
          const pad = s.radius + 0.04;
          const sense = pad + 0.15;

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
              const cl = Math.hypot(s.group.position.x - obsCenter.x, s.group.position.y - obsCenter.y, s.group.position.z - obsCenter.z) || 1;
              nx = (s.group.position.x - obsCenter.x) / cl;
              ny = (s.group.position.y - obsCenter.y) / cl;
              nz = (s.group.position.z - obsCenter.z) / cl;
            }
            const steer = ((sense - dist) / sense) * 4.5 * dt;
            s.dirX += nx * steer;
            s.dirZ += nz * steer;
            if (dist < pad) {
              const push = pad - dist + 0.01;
              s.group.position.x = THREE.MathUtils.clamp(s.group.position.x + nx * push, s.bounds.minX, s.bounds.maxX);
              s.group.position.z = THREE.MathUtils.clamp(s.group.position.z + nz * push, s.bounds.minZ, s.bounds.maxZ);
            }
          }
        }
      }

      // 2. 個別生物生態行為
      for (const s of swimmers) {
        if (s.kind === 'snail' && s.snailWall) {
          // 蜂蜜角螺：貼四面玻璃缸壁爬行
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
            nextWall = wall === 'front' ? 'right' : wall === 'right' ? 'front' : wall === 'back' ? 'right' : 'front';
            u = wall === 'front' || wall === 'right' ? innerW / 2 - 0.12 : -innerW / 2 + 0.12;
            s.snailDu = wall === 'front' || wall === 'right' ? -0.8 : 0.8;
          } else if (u < -halfSpan) {
            nextWall = wall === 'front' ? 'left' : wall === 'left' ? 'back' : wall === 'back' ? 'left' : 'back';
            u = wall === 'front' ? innerW / 2 - 0.12 : -innerW / 2 + 0.12;
            s.snailDu = wall === 'front' ? -0.8 : 0.8;
          }
          s.snailWall = nextWall;
          s.snailU = u;
          s.baseY = y;
          placeSnailOnWall(s.group, nextWall, u, y);
          continue;
        }

        if (s.kind === 'shrimp') {
          // 米蝦直升機式 3D 移動與停頓：原地停頓 1.8~5 秒 ↔ 往任意高度與角度斜向起飛、接近時減速懸停降落
          s.crawlTimer = (s.crawlTimer ?? 2) - dt;
          if (s.crawlState === 'resting') {
            s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, 0, Math.min(1, dt * 6));
            if (s.crawlTimer <= 0) {
              s.crawlState = 'walking';
              s.crawlTimer = 3.5;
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
              s.crawlTarget = new THREE.Vector3(tx, ty, tz);
            }
          } else {
            const target = s.crawlTarget ?? s.group.position;
            const toX = target.x - s.group.position.x;
            const toY = target.y - s.group.position.y;
            const toZ = target.z - s.group.position.z;
            const distToTarget = Math.hypot(toX, toY, toZ);

            if (distToTarget < 0.08 || (s.crawlTimer ?? 0) <= 0) {
              s.crawlState = 'resting';
              s.crawlTimer = 1.8 + Math.random() * 3.2;
              s.dirX = 0;
              s.dirY = 0;
              s.dirZ = 0;
            } else {
              const inv = 1 / distToTarget;
              s.dirX = THREE.MathUtils.lerp(s.dirX, toX * inv, Math.min(1, dt * 4));
              s.dirY = THREE.MathUtils.lerp(s.dirY, toY * inv, Math.min(1, dt * 4));
              s.dirZ = THREE.MathUtils.lerp(s.dirZ, toZ * inv, Math.min(1, dt * 4));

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

        if (s.kind === 'cory') {
          // 熊貓鼠魚：貼底巡游＋偶爾停下來微微低頭啄砂覓食
          s.forageTimer = (s.forageTimer ?? 2) - dt;
          if (s.forageTimer <= 0) {
            s.isPecking = !s.isPecking;
            s.forageTimer = s.isPecking ? 1.0 + Math.random() * 1.4 : 2.2 + Math.random() * 3.0;
          }
          if (s.isPecking) {
            // 低頭翻砂覓食動作
            s.group.position.y = s.baseY - 0.01 + Math.abs(Math.sin(elapsed * 10 + s.phase)) * 0.012;
            s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, -0.26, Math.min(1, dt * 8));
            continue;
          }
          s.group.rotation.z = THREE.MathUtils.lerp(s.group.rotation.z, 0, Math.min(1, dt * 6));
        }

        // 游動推進（S 型擺尾由 Vertex Shader 即時驅動）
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
          s.group.position.y = s.baseY + Math.sin(elapsed * 2.2 + s.phase) * 0.035;
        } else {
          s.group.position.y = s.baseY + Math.abs(Math.sin(elapsed * 3.0 + s.phase)) * 0.018;
        }

        const targetYaw = Math.atan2(-s.dirZ, s.dirX);
        let diff = targetYaw - s.currentYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.currentYaw += diff * Math.min(1, dt * 6);
        s.group.rotation.y = s.currentYaw + (s.tail ? Math.sin(elapsed * 9 + s.phase) * 0.04 : 0);

        if (s.tail) {
          s.tail.rotation.y = Math.sin(elapsed * 13 + s.phase) * 0.42;
        }
      }

      controls.update();
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 504;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      for (const m of mixers) m.stopAllAction();
      currentEnvRT?.dispose();
      pmremGenerator.dispose();
      godRayMat.dispose();
      hitProxyMat.dispose();
      texturesToDispose.forEach((t) => t.dispose());
      composer?.dispose();
      renderer.dispose();
    };
  }, [tank, equipment, plants, livestock, companion, previewWaterDropCm, isRealisticMode]);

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
    if (mode === 'front') cam.position.set(0, centerY + 0.16, fitDim * 1.48);
    else if (mode === 'top') cam.position.set(0, fitDim * 1.65, 0.35);
    else cam.position.set(companion ? fitDim * 0.16 : fitDim * 0.34, maxH * 0.9 + fitDim * 0.14, fitDim * 1.42);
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

        {/* 左上角尺寸、淨水量與 GLB 模型清單鈕 */}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          <span className="pointer-events-none rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-cyan-200 backdrop-blur border border-cyan-400/20">
            {tank.lengthCm} × {tank.widthCm} × {tank.heightCm} cm（{tank.shape === 'curved' ? '彎角缸' : '直角缸'}）
          </span>
          <span className="pointer-events-none rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-emerald-300 backdrop-blur border border-emerald-400/20">
            淨水量約 {volumes.netLiters} L
          </span>
          <button
            type="button"
            onClick={() => setShowManifest((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border backdrop-blur transition ${
              isRealisticMode
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/35 hover:bg-amber-500/30'
                : 'bg-slate-900/80 text-slate-300 border-slate-700/80 hover:text-white'
            }`}
          >
            <FileBox className="h-3.5 w-3.5" />
            {isRealisticMode
              ? `GLB 模型 (${loadedGlbCount}/${REQUIRED_MODEL_MANIFEST.length})`
              : '輕量高速（未開 GLB）'}
          </button>
        </div>

        {/* GLB 模型清單彈出卡片 */}
        {showManifest && (
          <div className="absolute top-12 left-3 z-20 w-80 sm:w-96 max-h-[380px] overflow-y-auto rounded-xl border border-slate-700 bg-slate-950/95 p-3.5 text-xs shadow-2xl backdrop-blur">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
              <span className="font-bold text-cyan-200">GLB / HDRI 模型檔案清單</span>
              <button
                type="button"
                onClick={() => setShowManifest(false)}
                className="rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mb-2.5">
              將 GLB 放進 <code className="text-cyan-300">public/models/</code>（HDRI 放進{' '}
              <code className="text-cyan-300">public/env/</code>）並重整頁面即可自動載入：
            </p>
            <div className="space-y-1.5">
              {REQUIRED_MODEL_MANIFEST.map((m) => {
                const st = assetStatuses[m.filename];
                const isLoaded = st === 'loaded';
                return (
                  <div
                    key={m.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-cyan-300 truncate">{m.path}</div>
                      <div className="text-[11px] text-slate-400 truncate">{m.label}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isLoaded
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                      }`}
                    >
                      {isLoaded ? '已載入' : '佔位中'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 右上角：純觀賞 / 擬真觀賞 / 自由造景 */}
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 text-xs backdrop-blur">
          <button
            type="button"
            onClick={() => {
              setViewerMode('view');
              setSelectedRef(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              viewerMode === 'view' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            純觀賞
          </button>
          <button
            type="button"
            onClick={() => {
              setViewerMode('realistic');
              setSelectedRef(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              viewerMode === 'realistic'
                ? 'bg-emerald-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            擬真觀賞
          </button>
          <button
            type="button"
            onClick={() => setViewerMode('edit')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              viewerMode === 'edit' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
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

        {/* 左下角提示 */}
        <div className="pointer-events-none absolute bottom-3 left-3 hidden sm:block rounded-lg bg-slate-900/70 px-2.5 py-1 text-[11px] text-cyan-200/90 backdrop-blur">
          {viewerMode === 'edit'
            ? '自由造景（輕量高速）：點選並拖曳流木／石頭／蝦屋／水草／設備・拖曳空白處旋轉視角'
            : viewerMode === 'realistic'
              ? '擬真觀賞：GLTFLoader + PBR 照片級水草 + HDRI + Bloom（拖曳旋轉・滾輪縮放）'
              : '純觀賞（輕量高速）：不載入 GLB 模型，高幀率流暢預覽（切至「擬真觀賞」看完整照片級模型）'}
        </div>
      </div>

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

function createCurvedTankShape(length: number, width: number, radius: number) {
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
  return shape;
}

function createCurvedSurfaceGeometry(length: number, width: number, radius: number) {
  const shape = createCurvedTankShape(length, width, radius);
  const geo = new THREE.ShapeGeometry(shape, 16);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createCurvedTankGeometry(length: number, height: number, width: number, radius: number) {
  const shape = createCurvedTankShape(length, width, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -height / 2, 0);
  return geo;
}
