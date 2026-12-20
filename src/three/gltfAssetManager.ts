import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { LivestockItem, PlantItem } from '../types/aquarium';
import {
  applyFishSwimShader,
  applyHornwortShader,
  applyPlantSwayShader,
  type HornwortShaderUniforms,
  type PlantSwayUniforms,
  type SwimShaderUniforms,
} from './aquaticShaders';
import {
  buildRealisticLivestockMesh,
  type RealisticAssetContext,
} from './realisticModels';
import { getStemLeafTextureSet } from './botanicalTextures';

export interface RequiredModelEntry {
  key: string;
  filename: string;
  path: string;
  label: string;
  kind: 'livestock' | 'plant' | 'equipment' | 'hdri';
  targetSizeUnits: number; // 1 unit = 10 cm
  rotationYOffset?: number; // 個別模型水平旋轉校正（弧度），修正朝向相反
}

export const REQUIRED_MODEL_MANIFEST: RequiredModelEntry[] = [
  // 生物 GLB
  {
    key: 'corydoras_panda',
    filename: 'corydoras_panda.glb',
    path: 'public/models/corydoras_panda.glb',
    label: '熊貓鼠魚（Corydoras，米色帶深色斑點）',
    kind: 'livestock',
    targetSizeUnits: 0.38,
  },
  {
    key: 'sunkist_shrimp',
    filename: 'sunkist_shrimp.glb',
    path: 'public/models/sunkist_shrimp.glb',
    label: '香吉士蝦',
    kind: 'livestock',
    targetSizeUnits: 0.22,
    rotationYOffset: Math.PI,
  },
  {
    key: 'red_cherry_shrimp',
    filename: 'red_cherry_shrimp.glb',
    path: 'public/models/red_cherry_shrimp.glb',
    label: '極火蝦',
    kind: 'livestock',
    targetSizeUnits: 0.22,
    rotationYOffset: Math.PI,
  },
  {
    key: 'neon_tetra',
    filename: 'neon_tetra.glb',
    path: 'public/models/neon_tetra.glb',
    label: '紅蓮燈魚（藍線 iridescence 反光）',
    kind: 'livestock',
    targetSizeUnits: 0.3,
  },
  {
    key: 'lampeye_killifish',
    filename: 'Oryzias_javanicus.glb',
    path: 'public/models/Oryzias_javanicus.glb',
    label: '女王燈魚',
    kind: 'livestock',
    targetSizeUnits: 0.3,
    rotationYOffset: Math.PI,
  },
  {
    key: 'white_cloud_minnow',
    filename: 'white_cloud_minnow.glb',
    path: 'public/models/white_cloud_minnow.glb',
    label: '金白雲山',
    kind: 'livestock',
    targetSizeUnits: 0.32,
    rotationYOffset: Math.PI,
  },
  {
    key: 'horned_nerite_snail',
    filename: 'horned_nerite_snail.glb',
    path: 'public/models/horned_nerite_snail.glb',
    label: '蜂蜜角螺',
    kind: 'livestock',
    targetSizeUnits: 0.14,
  },
  // 水草 GLB
  {
    key: 'hornwort',
    filename: 'hornwort.glb',
    path: 'public/models/hornwort.glb',
    label: '金魚藻（缺檔時以 Instanced 葉片＋水流 Shader 呈現）',
    kind: 'plant',
    targetSizeUnits: 1.35,
  },
  {
    key: 'moss_ball',
    filename: 'moss_ball.glb',
    path: 'public/models/moss_ball.glb',
    label: '莫絲球（缺檔時以 Instanced 絨葉＋水流 Shader 呈現）',
    kind: 'plant',
    targetSizeUnits: 0.52,
  },
  {
    key: 'hygrophila_feather',
    filename: 'hygrophila_feather.glb',
    path: 'public/models/hygrophila_feather.glb',
    label: '羽毛草／水羅蘭（缺檔時以 Instanced 羽葉＋水流 Shader 呈現）',
    kind: 'plant',
    targetSizeUnits: 0.95,
  },
  // 設備 GLB（Rhino 匯出實物模型）
  {
    key: 'ky300',
    filename: 'ky300.glb',
    path: 'public/models/ky300.glb',
    label: '酷魚 KY-300 外掛過濾器（12×8.6×17.5 cm）',
    kind: 'equipment',
    targetSizeUnits: 1.75,
  },
  {
    key: 'light',
    filename: 'light.glb',
    path: 'public/models/light.glb',
    label: '1.2 尺 LED 跨燈',
    kind: 'equipment',
    targetSizeUnits: 4.0,
  },
  {
    key: 'fan',
    filename: 'fan.glb',
    path: 'public/models/fan.glb',
    label: 'Up-D337 散熱風扇（16.2×8.5×3.2 cm）',
    kind: 'equipment',
    targetSizeUnits: 1.62,
  },
  // HDRI 環境光
  {
    key: 'aquarium_studio_hdr',
    filename: 'aquarium_studio.hdr',
    path: 'public/env/aquarium_studio.hdr',
    label: 'HDRI 攝影棚環境光貼圖（缺檔時自動使用程式 HDRI）',
    kind: 'hdri',
    targetSizeUnits: 1,
  },
];

export type AssetLoadStatus = 'loaded' | 'placeholder';

export interface LoadedGLBAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const gltfLoader = new GLTFLoader();
const glbCache = new Map<string, Promise<LoadedGLBAsset | null>>();

export function getLivestockModelKey(item: LivestockItem): string {
  if (item.category === 'cory') return 'corydoras_panda';
  if (item.category === 'shrimp') {
    const name = item.species || '';
    if (name.includes('極火') || name.toLowerCase().includes('cherry') || name.toLowerCase().includes('red')) {
      return 'red_cherry_shrimp';
    }
    return 'sunkist_shrimp';
  }
  if (item.category === 'tetra') return 'neon_tetra';
  if (item.category === 'top_fish') return 'lampeye_killifish';
  if (item.category === 'rasbora') return 'white_cloud_minnow';
  if (item.category === 'snail') return 'horned_nerite_snail';
  return 'neon_tetra';
}

export function getPlantModelKey(plant: PlantItem): string | null {
  if (plant.style === 'floating') return 'hornwort';
  if (plant.style === 'moss') return 'moss_ball';
  if (plant.style === 'stem' || plant.style === 'rosette') return 'hygrophila_feather';
  return null;
}

/**
 * 透過 GLTFLoader 非同步載入指定 GLB 模型（內建快取，保留動畫，找不到檔案時回傳 null 以便切換佔位模型）
 */
export function loadGLBTemplate(filename: string): Promise<LoadedGLBAsset | null> {
  if (!glbCache.has(filename)) {
    const url = `${import.meta.env.BASE_URL}models/${encodeURIComponent(filename)}`;
    const p = new Promise<LoadedGLBAsset | null>((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => {
          resolve({ scene: gltf.scene, animations: gltf.animations || [] });
        },
        undefined,
        () => resolve(null)
      );
    });
    glbCache.set(filename, p);
  }
  return glbCache.get(filename)!;
}

/**
 * 將載入的 GLB 材質升級為 MeshPhysicalMaterial（保留 PBR 貼圖與透明魚鰭，燈魚藍線加 iridescence）
 */
function upgradeMeshToPhysicalMaterial(
  mesh: THREE.Mesh,
  options: {
    tintColor?: string;
    isNeonTetra?: boolean;
    isCory?: boolean;
    isFish?: boolean;
    hasSkeletalAnim?: boolean;
    flipHeadTail?: boolean;
    swimUniforms?: SwimShaderUniforms;
    plantUniforms?: PlantSwayUniforms;
    isHangingPlant?: boolean;
  }
) {
  const convertOne = (src: THREE.Material): THREE.MeshPhysicalMaterial => {
    const std = src as THREE.MeshStandardMaterial;
    const matName = (src.name || mesh.name || '').toLowerCase();
    // 只有材質/網格名稱明確標示為魚鰭才強制半透明；若只是 glTF alphaMode: 'BLEND' 的圖集（身體+透明魚鰭同貼圖），保留原本 opacity 與 alpha 通道
    const isExplicitFin = matName.includes('fin') || matName.includes('tail');
    const isAtlasBlend = !isExplicitFin && Boolean(std.transparent);
    const isBlueStripe =
      options.isNeonTetra &&
      (matName.includes('blue') || matName.includes('stripe') || matName.includes('neon') || (!isExplicitFin && !matName.includes('eye')));

    // 全部生物與水草皆採自然溫潤霧面材質（移除透明膠／冰塊反光），僅紅蓮燈藍線保留微弱虹彩反光
    const roughness = isExplicitFin
      ? 0.55
      : Math.max(0.75, std.roughness ?? 0.82);
    const clearcoat = 0.0;
    const clearcoatRoughness = 1.0;
    const envMapIntensity = isBlueStripe ? 0.55 : 0.25;

    const phys = new THREE.MeshPhysicalMaterial({
      color: std.color ? std.color.clone() : new THREE.Color(options.tintColor || '#ffffff'),
      map: std.map ?? null,
      normalMap: std.normalMap ?? null,
      roughnessMap: std.roughnessMap ?? null,
      metalnessMap: std.metalnessMap ?? null,
      aoMap: std.aoMap ?? null,
      emissive: std.emissive ? std.emissive.clone() : new THREE.Color('#000000'),
      emissiveMap: std.emissiveMap ?? null,
      emissiveIntensity: std.emissiveIntensity ?? 0,
      roughness,
      metalness: isBlueStripe ? 0.15 : 0.0,
      clearcoat,
      clearcoatRoughness,
      envMapIntensity,
      transparent: isExplicitFin || isAtlasBlend,
      opacity: isExplicitFin ? 0.5 : std.opacity ?? 1.0,
      alphaTest: isAtlasBlend ? 0.05 : 0,
      transmission: isExplicitFin ? 0.2 : 0,
      side: isExplicitFin || isAtlasBlend || options.plantUniforms ? THREE.DoubleSide : THREE.FrontSide,
    });

    if (isBlueStripe) {
      // 燈魚金屬藍線虹彩反光（iridescence）
      phys.iridescence = 0.85;
      phys.iridescenceIOR = 1.45;
      phys.iridescenceThicknessRange = [260, 520];
    }

    // 若 GLB 本身已經帶骨骼游泳動畫（如 ArmatureAction），則改由 AnimationMixer 驅動，避免與 X 軸頂點著色器衝突
    if (options.swimUniforms && !options.hasSkeletalAnim) {
      // 依據每個網格自己的局部包圍盒自動計算 S 型擺尾軸向與比例振幅，避免縮放後的模型前後伸縮
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const gBox = mesh.geometry.boundingBox;
      if (gBox) {
        const gSize = new THREE.Vector3();
        gBox.getSize(gSize);
        const alongZ = gSize.z > gSize.x * 1.15;
        const bodyLen = alongZ ? gSize.z : gSize.x;
        // 若該模型套用了 180° rotationYOffset，代表其局部座標的頭在 min 端、尾在 max 端
        const flipped = Boolean(options.flipHeadTail);
        const headCoord = alongZ
          ? flipped
            ? gBox.min.z
            : gBox.max.z
          : flipped
            ? gBox.min.x
            : gBox.max.x;
        const meshSwimUniforms: SwimShaderUniforms = {
          ...options.swimUniforms,
          uBodyLength: { value: Math.max(0.0001, bodyLen) },
          uHeadCoord: { value: headCoord },
          uSwimAmp: { value: bodyLen * 0.085 },
          uAxisMode: { value: alongZ ? 1 : 0 },
          uHeadDir: { value: flipped ? -1 : 1 },
        };
        applyFishSwimShader(phys, meshSwimUniforms);
      } else {
        applyFishSwimShader(phys, options.swimUniforms);
      }
    }
    if (options.plantUniforms) {
      applyPlantSwayShader(phys, options.plantUniforms, options.isHangingPlant);
    }
    return phys;
  };

  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map(convertOne);
  } else if (mesh.material) {
    mesh.material = convertOne(mesh.material);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
}

/**
 * 計算僅包含 Mesh（排除燈光/攝影機/輔助節點）的精準包圍盒
 */
function computeMeshOnlyBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const temp = new THREE.Box3();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (!mesh.geometry) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) {
        temp.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
        box.union(temp);
      }
    }
  });
  return box;
}

/**
 * 依目標真實公分尺寸正規化 GLB 群組，並自動將沿 Z 軸的魚體轉為朝 +X 軸游動
 */
function normalizeGroupToSize(
  group: THREE.Group,
  targetSize: number,
  autoOrientFish = false,
  rotationYOffset = 0
) {
  // 移除 Sketchfab 匯出時常夾帶的內建燈光與攝影機節點
  const toRemove: THREE.Object3D[] = [];
  group.traverse((obj) => {
    const isLight = (obj as THREE.Light).isLight;
    const isCam = (obj as THREE.Camera).isCamera;
    const lowerName = (obj.name || '').toLowerCase();
    if (isLight || isCam || lowerName === 'lamp' || lowerName.startsWith('camera')) {
      toRemove.push(obj);
    }
  });
  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }

  let box = computeMeshOnlyBounds(group);
  if (box.isEmpty()) {
    box = new THREE.Box3().setFromObject(group);
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // 先縮放到目標尺寸
  const maxAxis = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetSize / maxAxis;
  group.scale.multiplyScalar(scale);

  // 若是魚類且最長軸在 Z（常見於 Blender / Sketchfab 匯出），繞 Y 軸旋轉 90° 讓魚頭朝 +X
  if (autoOrientFish && size.z > size.x * 1.3 && size.z > size.y) {
    group.rotation.y += Math.PI / 2;
  }

  // 套用個別模型的水平旋轉校正（修正倒退游動／爬行）
  if (rotationYOffset !== 0) {
    group.rotation.y += rotationYOffset;
  }

  // 旋轉與縮放後重新置中
  group.updateMatrixWorld(true);
  const finalBox = computeMeshOnlyBounds(group);
  if (!finalBox.isEmpty()) {
    finalBox.getCenter(center);
    group.position.sub(center);
  }
}

/**
 * 乾淨的「GLB 缺檔佔位模型」（遵守規範：絕不用基本幾何體拼裝生物，僅以極簡標記外框示意位置與方向）
 */
function createCleanPlaceholderMarker(
  item: LivestockItem,
  targetSize: number,
  swimUniforms?: SwimShaderUniforms
): THREE.Group {
  const g = new THREE.Group();
  const accent = new THREE.Color(item.colorHex || '#38bdf8');

  // 單一極簡流線梭形佔位框（供確認座標、游動方向與 S 型 Shader 運作，放入 GLB 後自動取代）
  const geo = new THREE.OctahedronGeometry(targetSize * 0.34, 1);
  geo.scale(1.65, 0.55, 0.42);

  const mat = new THREE.MeshPhysicalMaterial({
    color: accent,
    roughness: 0.22,
    metalness: 0.15,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.58,
    wireframe: false,
    iridescence: item.category === 'tetra' ? 1.0 : 0.2,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [260, 520],
  });
  if (swimUniforms) {
    applyFishSwimShader(mat, swimUniforms);
  }

  const core = new THREE.Mesh(geo, mat);
  core.castShadow = true;
  g.add(core);

  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo, 18),
    new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.85 })
  );
  g.add(wire);

  return g;
}

/**
 * 載入或建立生物實例（優先載入 GLB 並使用 SkeletonUtils.clone 與 AnimationMixer，找不到時使用乾淨佔位模型）
 */
export async function instantiateLivestockAsset(
  item: LivestockItem,
  sharedTimeUniform: { value: number },
  phase: number,
  assetCtx?: RealisticAssetContext
): Promise<{
  group: THREE.Group;
  status: AssetLoadStatus;
  filename: string;
  mixer?: THREE.AnimationMixer;
  tail?: THREE.Object3D;
}> {
  const key = getLivestockModelKey(item);
  const manifest = REQUIRED_MODEL_MANIFEST.find((m) => m.key === key) || REQUIRED_MODEL_MANIFEST[2];
  const isFish =
    item.category === 'cory' ||
    item.category === 'tetra' ||
    item.category === 'rasbora' ||
    item.category === 'top_fish' ||
    item.category === 'round_fish';

  const swimUniforms: SwimShaderUniforms | undefined = isFish
    ? {
        uTime: sharedTimeUniform,
        uSwimFreq: { value: item.category === 'cory' ? 7.5 : 10.5 },
        uSwimAmp: { value: manifest.targetSizeUnits * 0.09 },
        uPhase: { value: phase },
        uBodyLength: { value: manifest.targetSizeUnits },
        uHeadCoord: { value: manifest.targetSizeUnits * 0.5 },
        uAxisMode: { value: 0 },
        uHeadDir: { value: 1 },
      }
    : undefined;

  const asset = await loadGLBTemplate(manifest.filename);
  const wrapper = new THREE.Group();

  if (asset) {
    const hasSkeletalAnim = asset.animations.length > 0;
    const cloned = SkeletonUtils.clone(asset.scene) as THREE.Group;
    normalizeGroupToSize(cloned, manifest.targetSizeUnits, isFish, manifest.rotationYOffset ?? 0);
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        upgradeMeshToPhysicalMaterial(child as THREE.Mesh, {
          tintColor: item.colorHex,
          isNeonTetra: item.category === 'tetra',
          isCory: item.category === 'cory',
          isFish,
          hasSkeletalAnim,
          flipHeadTail: Math.abs(Math.sin((manifest.rotationYOffset ?? 0) / 2)) > 0.5,
          swimUniforms,
        });
      }
    });
    wrapper.add(cloned);

    let mixer: THREE.AnimationMixer | undefined;
    if (hasSkeletalAnim) {
      mixer = new THREE.AnimationMixer(cloned);
      const action = mixer.clipAction(asset.animations[0]);
      action.timeScale = 1.0 + (phase % 0.35);
      action.play();
      mixer.setTime(phase % Math.max(0.5, asset.animations[0].duration || 1));
    }

    return { group: wrapper, status: 'loaded', filename: manifest.filename, mixer };
  }

  // 找不到 GLB 時使用前晚的流線雕塑版模型作為暫用模型
  if (assetCtx) {
    const built = buildRealisticLivestockMesh(item, assetCtx);
    wrapper.add(built.group);
    return {
      group: wrapper,
      status: 'placeholder',
      filename: manifest.filename,
      tail: built.tail,
    };
  }

  const placeholder = createCleanPlaceholderMarker(item, manifest.targetSizeUnits, swimUniforms);
  wrapper.add(placeholder);
  return { group: wrapper, status: 'placeholder', filename: manifest.filename };
}

/**
 * 帶厚度、沿葉脈自然彎曲且微扭轉的 3D 葉片幾何體（告別平面十字片，極輕量 ~32 triangles/片）
 * UV.x: 0（葉柄）→ 1（葉尖），UV.y: 0 → 1（葉寬），精準對應 botanicalTextures
 */
function createCurvedThickLeafGeometry(
  length: number,
  width: number,
  thickness = 0.0045,
  arch = 0.036,
  droop = 0.028,
  twist = 0.22
): THREE.BufferGeometry {
  const segsX = 6;
  const segsZ = 2; // 左緣 / 中脈 / 右緣
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 上表面（layer=0）與下表面（layer=1）營造真實薄厚度
  for (let layer = 0; layer < 2; layer++) {
    const yThickness = layer === 0 ? thickness * 0.5 : -thickness * 0.5;
    for (let ix = 0; ix <= segsX; ix++) {
      const t = ix / segsX;
      const x = t * length;
      const centerY = Math.sin(t * Math.PI) * arch - t * t * droop;
      const twistAngle = twist * t;
      const cosT = Math.cos(twistAngle);
      const sinT = Math.sin(twistAngle);

      for (let iz = 0; iz <= segsZ; iz++) {
        const s = (iz / segsZ) * 2 - 1; // -1, 0, +1
        const localZ = s * width * 0.5;
        // 中央葉脈略凹、兩側葉翼略揚的自然 V 形弧度
        const vCup = Math.abs(s) * width * 0.09;
        // 邊緣收薄，中央略厚
        const edgeThin = 1.0 - Math.abs(s) * 0.65;
        const localY = vCup + yThickness * edgeThin;

        const rotY = localY * cosT - localZ * sinT;
        const rotZ = localY * sinT + localZ * cosT;

        positions.push(x, centerY + rotY, rotZ);
        uvs.push(t, iz / segsZ);
      }
    }
  }

  const vertsPerLayer = (segsX + 1) * (segsZ + 1);
  const stride = segsZ + 1;

  // 上表面三角形
  for (let ix = 0; ix < segsX; ix++) {
    for (let iz = 0; iz < segsZ; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const c = (ix + 1) * stride + (iz + 1);
      const d = ix * stride + (iz + 1);
      indices.push(a, d, b, b, d, c);
    }
  }
  // 下表面三角形（反向繞序）
  for (let ix = 0; ix < segsX; ix++) {
    for (let iz = 0; iz < segsZ; iz++) {
      const a = vertsPerLayer + ix * stride + iz;
      const b = vertsPerLayer + (ix + 1) * stride + iz;
      const c = vertsPerLayer + (ix + 1) * stride + (iz + 1);
      const d = vertsPerLayer + ix * stride + (iz + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 柔軟彎曲的苔球短細絲幾何體（3 段彎曲纖細絨絲，柔軟蓬鬆，非剛硬尖刺，僅 6 triangles/束）
 */
function createSoftMossStrandGeometry(length = 0.062, baseWidth = 0.0065): THREE.BufferGeometry {
  const segs = 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * length;
    // 柔和外弧與微下垂，呈現毛絨捲曲感
    const y = Math.sin(t * Math.PI * 0.85) * length * 0.24 - t * t * length * 0.16;
    const w = baseWidth * (1.0 - t * 0.72);
    positions.push(x, y, -w * 0.5);
    uvs.push(t, 0);
    positions.push(x, y, w * 0.5);
    uvs.push(t, 1);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 金魚藻（Ceratophyllum demersum）立體二分叉針狀硬葉幾何：
 * - 完全不用平面貼片或十字片，以 3 邊立體錐形管柱組裝主柄＋一級 Y 字分岔＋二級叉狀針尖
 * - 略微朝 +Y（莖頂端方向）彎曲，沿線帶細小微鋸齒（micro-serrations），任何角度皆為立體
 * - uv.x 編碼從莖基部 (0) 到針尖 (1) 的距離，供著色器做離莖擺動與核心 AO
 */
let cachedHornwortLeafGeo: THREE.BufferGeometry | null = null;
function createHornwortForkedLeafGeometry(): THREE.BufferGeometry {
  if (cachedHornwortLeafGeo) return cachedHornwortLeafGeo;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sides = 3; // 3 邊立體錐管，視覺為細針且三角形數最精簡

  // 輔助函式：沿多段控制點建立帶微鋸齒的 3D 錐形管柱
  const addTaperedSegment = (
    pts: THREE.Vector3[],
    radii: number[],
    uValues: number[],
    serrationAmp = 0.0014
  ) => {
    const baseVertexIndex = positions.length / 3;
    const upRef = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i === 0) {
        tangent.subVectors(pts[1], pts[0]).normalize();
      } else if (i === pts.length - 1) {
        tangent.subVectors(pts[i], pts[i - 1]).normalize();
      } else {
        tangent.subVectors(pts[i + 1], pts[i - 1]).normalize();
      }

      if (Math.abs(tangent.dot(upRef)) > 0.94) {
        normal.set(1, 0, 0).cross(tangent).normalize();
      } else {
        normal.crossVectors(upRef, tangent).normalize();
      }
      binormal.crossVectors(tangent, normal).normalize();

      const r = radii[i];
      const u = uValues[i];
      const isTip = i === pts.length - 1 && r <= 0.0005;

      for (let s = 0; s < sides; s++) {
        const ang = (s / sides) * Math.PI * 2 + i * 0.35;
        // 葉緣細小鋸齒：於中段節點單側微向外突出，模擬金魚藻硬葉的微刺質感
        const tooth = !isTip && i > 0 && i < pts.length - 1 && s === (i % sides) ? serrationAmp : 0;
        const rad = r + tooth;
        const cx = Math.cos(ang) * rad;
        const cy = Math.sin(ang) * rad;
        positions.push(
          p.x + normal.x * cx + binormal.x * cy,
          p.y + normal.y * cx + binormal.y * cy,
          p.z + normal.z * cx + binormal.z * cy
        );
        uvs.push(u, s / sides);
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const nextS = (s + 1) % sides;
        const a = baseVertexIndex + i * sides + s;
        const b = baseVertexIndex + i * sides + nextS;
        const c = baseVertexIndex + (i + 1) * sides + s;
        const d = baseVertexIndex + (i + 1) * sides + nextS;
        // 右手系朝外繞序 (+radial)
        indices.push(a, b, c, b, d, c);
      }
    }
  };

  // 基準長度 1.0（實例化時再依每片葉子 1.2–2.6 cm 縮放，即 0.12–0.26 units）
  // 1) 主柄段：略微朝莖頂端 (+Y) 上彎
  const p0 = new THREE.Vector3(0.0, 0.0, 0.0);
  const pMid = new THREE.Vector3(0.18, 0.025, 0.0);
  const pFork1 = new THREE.Vector3(0.36, 0.068, 0.0);
  addTaperedSegment([p0, pMid, pFork1], [0.034, 0.028, 0.023], [0.0, 0.18, 0.36], 0.009);

  // 2) 第一次分岔（左支＋右支，夾角約 38°）
  const pFork2L = new THREE.Vector3(0.68, 0.165, -0.155);
  const pFork2R = new THREE.Vector3(0.67, 0.158, 0.152);
  addTaperedSegment(
    [pFork1, new THREE.Vector3(0.52, 0.112, -0.078), pFork2L],
    [0.023, 0.020, 0.017],
    [0.36, 0.52, 0.68],
    0.010
  );
  addTaperedSegment(
    [pFork1, new THREE.Vector3(0.52, 0.108, 0.076), pFork2R],
    [0.023, 0.020, 0.017],
    [0.36, 0.52, 0.67],
    0.010
  );

  // 3) 第二次分岔（4 個細銳微彎針尖，像叉子）
  addTaperedSegment(
    [pFork2L, new THREE.Vector3(0.86, 0.228, -0.215), new THREE.Vector3(1.02, 0.29, -0.258)],
    [0.017, 0.0115, 0.0035],
    [0.68, 0.85, 1.0],
    0.0085
  );
  addTaperedSegment(
    [pFork2L, new THREE.Vector3(0.84, 0.242, -0.098), new THREE.Vector3(0.98, 0.308, -0.052)],
    [0.017, 0.011, 0.0035],
    [0.68, 0.84, 0.99],
    0.0085
  );
  addTaperedSegment(
    [pFork2R, new THREE.Vector3(0.83, 0.235, 0.094), new THREE.Vector3(0.97, 0.298, 0.05)],
    [0.017, 0.011, 0.0035],
    [0.67, 0.84, 0.98],
    0.0085
  );
  addTaperedSegment(
    [pFork2R, new THREE.Vector3(0.85, 0.218, 0.212), new THREE.Vector3(1.03, 0.275, 0.26)],
    [0.017, 0.0115, 0.0035],
    [0.67, 0.85, 1.0],
    0.0085
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  cachedHornwortLeafGeo = geo;
  return geo;
}

/**
 * 依植物學形態建構金魚藻（Ceratophyllum demersum）叢聚：
 * - 無根、5 株長短與彎曲各異的主莖（3 株漂浮水面附近＋2 株斜插後方底砂）＋3 條偶發分枝
 * - 節間距由下段 1–2 cm 往頂端指數壓縮成密集「狐狸尾巴」
 * - 每節輪生 6–12 片立體二分叉針葉，全部以單一 InstancedMesh 繪製維持 60fps
 */
function buildHornwortClump(
  innerH: number,
  sharedTimeUniform: { value: number },
  rand: () => number,
  randRange: (min: number, max: number) => number
): THREE.Group {
  const g = new THREE.Group();
  const sandLocalY = -Math.min(innerH * 0.79, 2.02); // 斜插進底砂的局部 Y 座標

  const hornwortUniforms: HornwortShaderUniforms = {
    uTime: sharedTimeUniform,
    uSwayStrength: { value: 0.072 },
    uFlowDir: { value: new THREE.Vector2(-0.92, 0.24) }, // 模擬右側外掛過濾向左流的水流
    uFloatBandY: { value: -0.45 },
    uBacklightStrength: { value: 0.44 },
  };

  // 細長柔韌莖材質（直徑 1–2 mm）
  const stemMat = new THREE.MeshPhysicalMaterial({
    color: '#466b25',
    roughness: 0.52,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    transmission: 0.18,
    thickness: 0.01,
  });
  applyHornwortShader(stemMat, hornwortUniforms, false);

  // 輪生硬葉材質（MeshPhysicalMaterial：roughness 0.4–0.6、輕微 transmission 與微濕潤高光）
  const leafMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.46,
    metalness: 0.0,
    clearcoat: 0.24,
    clearcoatRoughness: 0.36,
    transmission: 0.20,
    thickness: 0.012,
    sheen: 0.32,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color('#d2f472'),
    side: THREE.DoubleSide,
  });
  applyHornwortShader(leafMat, hornwortUniforms, true);

  interface StemSpec {
    points: THREE.Vector3[];
    radius: number; // 0.006–0.009 units = 直徑 1.2–1.8 mm
    isFloating: boolean;
    oldBaseDropRate: number; // 下段老葉掉落比例
    baseLeafScale: number;
  }

  // 場景僅放 1 株獨立清楚的金魚藻：長約 18–19 cm，從底砂斜斜長出帶一道柔和弧線，頂端不碰水面
  const stems: StemSpec[] = [
    {
      points: [
        new THREE.Vector3(-0.08, sandLocalY, -0.46),
        new THREE.Vector3(-0.18, sandLocalY * 0.68, -0.42),
        new THREE.Vector3(-0.38, sandLocalY * 0.36, -0.34),
        new THREE.Vector3(-0.66, -0.42, -0.26),
      ],
      radius: 0.0082,
      isFloating: false,
      oldBaseDropRate: 0.45,
      baseLeafScale: 0.88,
    },
  ];

  // 僅在中段長出 1 根短側枝（長約 5.5 cm，不超過主莖的 1/3）
  const branchConfigs = [
    {
      parentIdx: 0,
      tAttach: 0.48,
      offsets: [
        new THREE.Vector3(0.18, 0.20, 0.05),
        new THREE.Vector3(0.34, 0.39, 0.09),
      ],
    },
  ];

  const allCurves: Array<{ curve: THREE.CatmullRomCurve3; spec: StemSpec }> = [];
  for (const spec of stems) {
    const curve = new THREE.CatmullRomCurve3(spec.points);
    allCurves.push({ curve, spec });
  }

  for (const bc of branchConfigs) {
    const parent = allCurves[bc.parentIdx];
    const startPt = parent.curve.getPointAt(bc.tAttach);
    const branchPts = [startPt.clone()];
    for (const off of bc.offsets) {
      const p = startPt.clone().add(off);
      // 確保不碰水面
      p.y = Math.min(p.y, -0.38);
      branchPts.push(p);
    }
    const branchCurve = new THREE.CatmullRomCurve3(branchPts);
    allCurves.push({
      curve: branchCurve,
      spec: {
        points: branchPts,
        radius: 0.0062,
        isFloating: false,
        oldBaseDropRate: 0.25,
        baseLeafScale: 0.78,
      },
    });
  }

  // 建立所有細莖 Mesh 並收集全部輪生葉實例
  const placements: Array<{ mat: THREE.Matrix4; col: THREE.Color }> = [];
  const upVec = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const radialDir = new THREE.Vector3();
  const leafDir = new THREE.Vector3();
  const leafUp = new THREE.Vector3();
  const leafSide = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const scaleMat = new THREE.Matrix4();
  const transMat = new THREE.Matrix4();

  for (const { curve, spec } of allCurves) {
    const curveLen = curve.getLength(); // units (1 unit = 10 cm)
    const tubeSegs = Math.max(12, Math.round(curveLen * 12));
    const stemGeo = new THREE.TubeGeometry(curve, tubeSegs, spec.radius, 5, false);
    const stemMesh = new THREE.Mesh(stemGeo, stemMat);
    stemMesh.castShadow = true;
    stemMesh.receiveShadow = true;
    g.add(stemMesh);

    // 依實際距頂端距離控制節間距：僅頂端 3–4 cm 較密成狐狸尾，中下段拉開可清楚看見莖
    const foxtailZone = Math.min(0.36, curveLen * 0.42); // 頂端 3.6 cm（短側枝按比例）
    let dist = 0.14; // 下段從離底砂 1.4 cm 開始有零星短葉
    let nodeIdx = 0;
    while (dist < curveLen - 0.015) {
      const t = THREE.MathUtils.clamp(dist / curveLen, 0, 1);
      const remain = curveLen - dist; // 距離頂端的剩餘長度 (units, 0.36 = 3.6 cm)
      const inFoxtail = remain <= foxtailZone;
      const foxtailProg = inFoxtail ? 1.0 - remain / foxtailZone : 0.0;

      const pt = curve.getPointAt(t);
      curve.getTangentAt(t, tangent).normalize();

      if (Math.abs(tangent.dot(upVec)) > 0.94) {
        normal.set(1, 0, 0).cross(tangent).normalize();
      } else {
        normal.crossVectors(upVec, tangent).normalize();
      }
      binormal.crossVectors(tangent, normal).normalize();

      // 每節葉片數嚴格控制在 6–8 片（下段 6 片、中段 7 片、狐狸尾 8 片）
      const leafCount = inFoxtail
        ? Math.round(THREE.MathUtils.lerp(7, 8, foxtailProg))
        : t < 0.35
          ? 6
          : Math.round(THREE.MathUtils.lerp(6, 7.4, t));
      const clampedLeafCount = THREE.MathUtils.clamp(leafCount, 6, 8);

      // 每個輪生節點的基礎 HSL（保留原色調漸層：頂端亮黃綠 → 中段深橄欖綠 → 下段暗綠帶微褐）
      const nodeHue = THREE.MathUtils.lerp(0.262, 0.208, Math.pow(t, 1.1)) + randRange(-0.016, 0.016);
      const nodeSat = THREE.MathUtils.lerp(0.46, 0.74, Math.pow(t, 1.05)) + randRange(-0.06, 0.06);
      const nodeLight = THREE.MathUtils.lerp(0.32, 0.64, Math.pow(t, 1.2)) + randRange(-0.04, 0.04);

      // 整體瓶刷半徑縮小到 1.5–2.5 cm（0.15–0.25 units），下段為零星短葉
      const tipTaper = foxtailProg > 0.45 ? THREE.MathUtils.lerp(1.0, 0.64, (foxtailProg - 0.45) / 0.55) : 1.0;
      const baseTaper = t < 0.34 ? THREE.MathUtils.lerp(0.62, 1.0, t / 0.34) : 1.0;
      const nodeLeafLen = THREE.MathUtils.lerp(0.165, 0.225, Math.sin(t * Math.PI * 0.72 + 0.25)) * tipTaper * baseTaper * spec.baseLeafScale;

      // 葉片相對莖切線的張角：中下段展開露莖，只有頂端狐狸尾合攏
      const forwardTilt = inFoxtail
        ? THREE.MathUtils.lerp(0.45, 1.15, foxtailProg)
        : THREE.MathUtils.lerp(0.22, 0.45, t);
      const angleOffset = (nodeIdx * 0.6180339887) * Math.PI * 2; // 黃金角錯開相鄰節點

      for (let k = 0; k < clampedLeafCount; k++) {
        // 下段老葉稀疏，隨機缺漏露出莖
        if (t < 0.36 && rand() < spec.oldBaseDropRate * (1.0 - t / 0.36)) {
          continue;
        }

        const theta = angleOffset + (k / clampedLeafCount) * Math.PI * 2 + randRange(-0.20, 0.20);
        radialDir
          .copy(normal)
          .multiplyScalar(Math.cos(theta))
          .addScaledVector(binormal, Math.sin(theta))
          .normalize();

        // 葉片主軸：由徑向向外並朝莖頂端（tangent）前傾
        leafDir
          .copy(radialDir)
          .addScaledVector(tangent, forwardTilt + randRange(-0.12, 0.12))
          .normalize();

        // 讓幾何自身的 +Y（葉片微向上彎曲的方向）對齊莖頂端切線方向
        leafSide.crossVectors(leafDir, tangent).normalize();
        if (leafSide.lengthSq() < 0.001) {
          leafSide.copy(binormal);
        }
        leafUp.crossVectors(leafSide, leafDir).normalize();

        const len = THREE.MathUtils.clamp(nodeLeafLen * randRange(0.86, 1.14), 0.09, 0.235);
        const thickScale = randRange(0.82, 1.14);

        basisMat.makeBasis(leafDir, leafUp, leafSide);
        scaleMat.makeScale(len, len * thickScale, len * thickScale);
        transMat.makeTranslation(
          pt.x + radialDir.x * spec.radius * 0.75,
          pt.y + radialDir.y * spec.radius * 0.75,
          pt.z + radialDir.z * spec.radius * 0.75
        );

        const finalMat = new THREE.Matrix4().multiplyMatrices(transMat, basisMat).multiply(scaleMat);

        // 個別葉片顏色微調；下段老葉隨機附著褐色碎屑或褐藻色調
        const isDetritusLeaf = t < 0.36 && rand() < 0.34;
        const h = isDetritusLeaf ? randRange(0.10, 0.155) : nodeHue + randRange(-0.014, 0.014);
        const s = isDetritusLeaf ? randRange(0.32, 0.46) : nodeSat + randRange(-0.05, 0.05);
        const l = isDetritusLeaf ? randRange(0.22, 0.32) : nodeLight + randRange(-0.04, 0.04);
        const col = new THREE.Color().setHSL(
          h,
          THREE.MathUtils.clamp(s, 0.24, 0.86),
          THREE.MathUtils.clamp(l, 0.18, 0.74)
        );

        placements.push({ mat: finalMat, col });
      }

      // 節間距離：下段 2.1–2.6 cm（零星幾輪），中段 1.3–1.7 cm（清楚露莖），僅頂端 3–4 cm 密集成 0.38–0.58 cm 狐狸尾
      let step: number;
      if (inFoxtail) {
        step = THREE.MathUtils.lerp(0.062, 0.036, foxtailProg);
      } else if (t < 0.34) {
        step = THREE.MathUtils.lerp(0.25, 0.19, t / 0.34);
      } else {
        step = THREE.MathUtils.lerp(0.175, 0.125, (t - 0.34) / 0.66);
      }
      dist += step * randRange(0.88, 1.12);
      nodeIdx++;
    }
  }

  // 所有輪生分岔針葉共用單一立體幾何與單一 InstancedMesh（1 Draw Call）
  const leafGeo = createHornwortForkedLeafGeometry();
  const instanced = new THREE.InstancedMesh(leafGeo, leafMat, placements.length);
  for (let i = 0; i < placements.length; i++) {
    instanced.setMatrixAt(i, placements[i].mat);
    instanced.setColorAt(i, placements[i].col);
  }
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  instanced.castShadow = true;
  instanced.receiveShadow = true;
  g.add(instanced);

  return g;
}

/**
 * 照片級水下水草建構器（InstancedMesh + PBR 葉脈貼圖 + 透光 + 水流搖曳 + 底部 AO）
 * 優先嘗試透過 GLTFLoader 載入 .glb；缺檔時以高擬真程式植物學 InstancedMesh 呈現
 */
export async function instantiatePlantAsset(
  plant: PlantItem,
  innerH: number,
  sharedTimeUniform: { value: number }
): Promise<{
  group: THREE.Group;
  status: AssetLoadStatus;
  filename: string | null;
}> {
  const key = getPlantModelKey(plant);
  const manifest = key ? REQUIRED_MODEL_MANIFEST.find((m) => m.key === key) : null;
  const isHanging = plant.style === 'floating';
  const flowDir = { value: new THREE.Vector2(-0.88, 0.3) };
  const swayUniforms: PlantSwayUniforms = {
    uTime: sharedTimeUniform,
    uSwayStrength: { value: plant.style === 'moss' ? 0.014 : isHanging ? 0.095 : 0.068 },
    uMaxHeight: { value: Math.max(0.35, innerH * 0.48) },
    uFlowDir: flowDir,
    uEnableAO: { value: isHanging ? 0.15 : 1.0 },
    uBacklightStrength: { value: plant.style === 'moss' ? 0.18 : 0.36 },
  };

  if (manifest) {
    const asset = await loadGLBTemplate(manifest.filename);
    if (asset) {
      const cloned = SkeletonUtils.clone(asset.scene) as THREE.Group;
      normalizeGroupToSize(cloned, manifest.targetSizeUnits, false);
      cloned.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          upgradeMeshToPhysicalMaterial(child as THREE.Mesh, {
            plantUniforms: swayUniforms,
            isHangingPlant: isHanging,
          });
        }
      });
      const wrap = new THREE.Group();
      wrap.add(cloned);
      return { group: wrap, status: 'loaded', filename: manifest.filename };
    }
  }

  // 確定性亂數（依 plant.id 播種，每次重整植株姿態自然穩定不亂跳）
  let seed = 0;
  for (let i = 0; i < plant.id.length; i++) seed = (seed * 31 + plant.id.charCodeAt(i)) % 2147483647;
  if (seed <= 0) seed = 7919;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const randRange = (min: number, max: number) => min + rand() * (max - min);

  const g = new THREE.Group();
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // =========================================================
  // 1. 金魚藻（Ceratophyllum demersum）：無根細莖＋輪生二分叉立體針葉＋狐狸尾頂端
  // =========================================================
  if (plant.style === 'floating') {
    const hornwortGroup = buildHornwortClump(innerH, sharedTimeUniform, rand, randRange);
    return { group: hornwortGroup, status: 'placeholder', filename: manifest?.filename ?? null };
  }

  // =========================================================
  // 2. 苔球／莫絲球（柔軟蓬鬆短細絲，徹底告別刺球）
  // =========================================================
  if (plant.style === 'moss') {
    // 不規則柔和深橄欖絨核心（略壓扁貼底砂）
    const coreGeo = new THREE.IcosahedronGeometry(0.185, 2);
    const cPos = coreGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const n = 1.0 + 0.09 * Math.sin(vx * 14 + vz * 11) + 0.06 * Math.cos(vy * 16 - vx * 9);
      cPos.setXYZ(i, vx * n * 1.18, vy * n * 0.78, vz * n * 1.12);
    }
    coreGeo.computeVertexNormals();
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: '#214017',
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#5f8a36'),
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.135;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    // 640 束柔軟彎曲短細絲 InstancedMesh
    const strandMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0.0,
      transmission: 0.22,
      thickness: 0.008,
      sheen: 0.6,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#8ec252'),
      side: THREE.DoubleSide,
    });
    applyPlantSwayShader(strandMat, swayUniforms, false);

    const strandCount = 640;
    const strandGeo = createSoftMossStrandGeometry(0.068, 0.0068);
    const instanced = new THREE.InstancedMesh(strandGeo, strandMat, strandCount);

    for (let i = 0; i < strandCount; i++) {
      // 均勻球面分佈＋隨機微偏移
      const phi = Math.acos(1 - (2 * (i + 0.5)) / strandCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + randRange(-0.2, 0.2);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      // 只包覆露出底砂的上半與側面（避免往下穿進缸底）
      const px = nx * 0.215 * randRange(0.92, 1.06);
      const py = Math.max(0.015, ny * 0.14 + 0.135 + randRange(-0.012, 0.012));
      const pz = nz * 0.205 * randRange(0.92, 1.06);

      dummy.position.set(px, py, pz);
      // 朝向球體切面偏外側柔和散開（非筆直放射刺出！）
      const outYaw = Math.atan2(-nz, nx) + randRange(-0.85, 0.85);
      const outPitch = THREE.MathUtils.clamp(ny * 0.45 + randRange(-0.35, 0.35), -0.35, 0.65);
      dummy.rotation.set(randRange(-0.5, 0.5), outYaw, outPitch);
      dummy.scale.set(randRange(0.72, 1.32), 1.0, randRange(0.75, 1.25));
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);

      // 底部深墨綠 → 頂部受光嫩橄欖綠＋微褐老絲
      const topNorm = THREE.MathUtils.clamp((py - 0.02) / 0.26, 0, 1);
      const isOldTip = rand() < 0.09;
      const h = (isOldTip ? 0.13 : THREE.MathUtils.lerp(0.28, 0.23, topNorm)) + randRange(-0.02, 0.02);
      const s = (isOldTip ? 0.36 : THREE.MathUtils.lerp(0.42, 0.54, topNorm)) + randRange(-0.07, 0.07);
      const l = THREE.MathUtils.lerp(0.2, 0.4, topNorm) + randRange(-0.05, 0.05);
      tmpColor.setHSL(h, s, l);
      instanced.setColorAt(i, tmpColor);
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.castShadow = true;
    instanced.receiveShadow = true;
    g.add(instanced);

    return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
  }

  // =========================================================
  // 3. 有莖水草（水羅蘭／羽毛草／小榕）：微彎莖幹＋節點＋帶厚度彎曲 PBR 葉片
  // =========================================================
  const leafTex = getStemLeafTextureSet();
  const stemMat = new THREE.MeshPhysicalMaterial({
    color: '#3f6324',
    roughness: 0.64,
    metalness: 0.0,
    transmission: 0.14,
    thickness: 0.018,
  });
  applyPlantSwayShader(stemMat, swayUniforms, false);

  const leafMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: leafTex.map,
    alphaMap: leafTex.alphaMap,
    normalMap: leafTex.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: leafTex.roughnessMap,
    roughness: 0.6,
    metalness: 0.0,
    transmission: 0.3,
    thickness: 0.02,
    sheen: 0.42,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#b6e05e'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  applyPlantSwayShader(leafMat, swayUniforms, false);

  const stemCount = 6 + Math.floor(rand() * 3); // 6~8 株不規則叢生
  const nodePositions: THREE.Vector3[] = [];
  const leafPlacements: Array<{
    pos: THREE.Vector3;
    rot: THREE.Euler;
    scale: THREE.Vector3;
    col: THREE.Color;
  }> = [];

  for (let si = 0; si < stemCount; si++) {
    const baseAngle = (si / stemCount) * Math.PI * 2 + randRange(-0.35, 0.35);
    const baseR = si === 0 ? randRange(0.01, 0.04) : randRange(0.06, 0.18);
    const bx = Math.cos(baseAngle) * baseR;
    const bz = Math.sin(baseAngle) * baseR;
    const stemH = innerH * randRange(0.28, 0.5);

    // 自然微彎 S 形莖幹（絕不垂直筆直）
    const leanX = Math.cos(baseAngle) * randRange(0.05, 0.14) - 0.05; // 略順水流偏左
    const leanZ = Math.sin(baseAngle) * randRange(0.05, 0.12);
    const midBendX = leanX * 0.45 + randRange(-0.04, 0.04);
    const midBendZ = leanZ * 0.45 + randRange(-0.04, 0.04);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, 0, bz),
      new THREE.Vector3(bx + midBendX, stemH * 0.36, bz + midBendZ),
      new THREE.Vector3(bx + leanX * 0.85, stemH * 0.72, bz + leanZ * 0.85),
      new THREE.Vector3(bx + leanX * 1.15, stemH, bz + leanZ * 1.15),
    ]);

    const stemRadius = randRange(0.0085, 0.0125);
    const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, stemRadius, 6, false), stemMat);
    stemMesh.castShadow = true;
    stemMesh.receiveShadow = true;
    g.add(stemMesh);

    // 每株 5~8 個不規則節點（由下到上逐漸加密）
    const numNodes = 5 + Math.floor(rand() * 4);
    for (let n = 1; n <= numNodes; n++) {
      // 節點位置加入微隨機抖動
      const t = THREE.MathUtils.clamp((n / (numNodes + 0.3)) + randRange(-0.03, 0.03), 0.14, 0.99);
      const pt = curve.getPoint(t);
      nodePositions.push(pt);

      // 每節葉數不規則（2~4 片，頂芽較密較小）
      const leavesAtNode = n === numNodes ? 3 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
      const twistBase = n * 1.35 + si * 0.9 + randRange(-0.3, 0.3);

      for (let k = 0; k < leavesAtNode; k++) {
        const yaw = twistBase + (k / leavesAtNode) * Math.PI * 2 + randRange(-0.42, 0.42);
        // 下層老葉平展微垂、上層新葉略往上挺（角度隨機 ±25%）
        const basePitch = THREE.MathUtils.lerp(-0.18, 0.42, t);
        const pitch = basePitch + randRange(-0.26, 0.26);
        const roll = randRange(-0.32, 0.32);

        // 長度、寬度各隨機 ±25–30%
        const sizeCurve = 0.65 + Math.sin(t * Math.PI * 0.85) * 0.55;
        const lenScale = sizeCurve * randRange(0.74, 1.28);
        const widScale = sizeCurve * randRange(0.75, 1.26);

        // 顏色基部深橄欖綠 → 新葉嫩黃綠；老葉偶帶微褐調，每片 HSL 隨機微調
        const isAgedLeaf = t < 0.38 && rand() < 0.22;
        const h = (isAgedLeaf ? 0.15 : THREE.MathUtils.lerp(0.265, 0.215, t)) + randRange(-0.025, 0.025);
        const s = (isAgedLeaf ? 0.38 : THREE.MathUtils.lerp(0.44, 0.64, t)) + randRange(-0.08, 0.08);
        const l = THREE.MathUtils.lerp(0.54, 0.92, t) + randRange(-0.07, 0.07);
        const col = new THREE.Color().setHSL(
          h,
          THREE.MathUtils.clamp(s, 0.25, 0.8),
          THREE.MathUtils.clamp(l, 0.38, 0.98)
        );

        leafPlacements.push({
          pos: pt,
          rot: new THREE.Euler(roll, yaw, pitch),
          scale: new THREE.Vector3(lenScale, 1.0, widScale),
          col,
        });
      }
    }
  }

  // 膨大莖節點 InstancedMesh（1 個 Draw Call）
  if (nodePositions.length > 0) {
    const nodeGeo = new THREE.SphereGeometry(0.0155, 6, 5);
    nodeGeo.scale(1.15, 0.72, 1.15);
    const nodeMesh = new THREE.InstancedMesh(nodeGeo, stemMat, nodePositions.length);
    for (let i = 0; i < nodePositions.length; i++) {
      dummy.position.copy(nodePositions[i]);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.setScalar(randRange(0.85, 1.2));
      dummy.updateMatrix();
      nodeMesh.setMatrixAt(i, dummy.matrix);
    }
    nodeMesh.instanceMatrix.needsUpdate = true;
    nodeMesh.castShadow = true;
    nodeMesh.receiveShadow = true;
    g.add(nodeMesh);
  }

  // 帶厚度彎曲 PBR 葉片 InstancedMesh（1 個 Draw Call）
  const stemLeafGeo = createCurvedThickLeafGeometry(0.24, 0.092, 0.0045, 0.036, 0.028, 0.22);
  const instancedLeaves = new THREE.InstancedMesh(stemLeafGeo, leafMat, leafPlacements.length);
  for (let i = 0; i < leafPlacements.length; i++) {
    const lp = leafPlacements[i];
    dummy.position.copy(lp.pos);
    dummy.rotation.copy(lp.rot);
    dummy.scale.copy(lp.scale);
    dummy.updateMatrix();
    instancedLeaves.setMatrixAt(i, dummy.matrix);
    instancedLeaves.setColorAt(i, lp.col);
  }
  instancedLeaves.instanceMatrix.needsUpdate = true;
  if (instancedLeaves.instanceColor) instancedLeaves.instanceColor.needsUpdate = true;
  instancedLeaves.castShadow = true;
  instancedLeaves.receiveShadow = true;
  g.add(instancedLeaves);

  return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
}

export interface EquipmentGLBSpec {
  filename: 'ky300.glb' | 'light.glb' | 'fan.glb';
  label: string;
  /** 實際硬體尺寸（cm，供 Box3 檢核比對用；不強行縮放猜測） */
  expectedCm?: { x: number; y: number; z: number };
  toleranceRatio?: number;
}

const EQUIPMENT_SPECS: Record<EquipmentGLBSpec['filename'], EquipmentGLBSpec> = {
  'ky300.glb': {
    filename: 'ky300.glb',
    label: '酷魚 KY-300 外掛過濾器',
    expectedCm: { x: 8.6, y: 17.5, z: 12.0 },
    toleranceRatio: 0.25,
  },
  'light.glb': {
    filename: 'light.glb',
    label: '1.2 尺 LED 跨燈',
    expectedCm: { x: 40.0, y: 5.9, z: 6.5 },
    toleranceRatio: 0.2,
  },
  'fan.glb': {
    filename: 'fan.glb',
    label: 'Up-D337 散熱風扇',
    expectedCm: { x: 3.2, y: 16.2, z: 8.5 },
    toleranceRatio: 0.25,
  },
};

/**
 * 載入 Rhino 匯出的設備 GLB（ky300.glb / light.glb / fan.glb）
 * - 單位換算：1 場景單位 = 10 cm = 100 mm（Rhino 若以公釐匯出乘 0.01；若偵測實際檔案為公尺匯出則以 SI 精確換算乘 10，並印出 console.warn）
 * - 使用 Box3 檢查尺寸是否符合實物尺寸，不符時僅印出警告，不自行等比縮放猜測
 * - 依物件／材質名稱套用材質（透明管 MeshPhysicalMaterial + transmission、塑膠外殼 roughness 0.6、燈面 emissive 接 Bloom），保留原色
 * - 全部網格開啟 castShadow / receiveShadow 與 scene.fog 支援
 */
export async function loadEquipmentGLB(
  filename: EquipmentGLBSpec['filename']
): Promise<{ group: THREE.Group; status: AssetLoadStatus; filename: string } | null> {
  const spec = EQUIPMENT_SPECS[filename];
  const asset = await loadGLBTemplate(filename);
  if (!asset) {
    console.warn(`[AquaCare GLB] 無法載入 ${filename}，將退回程式生成模型。`);
    return null;
  }

  const root = SkeletonUtils.clone(asset.scene) as THREE.Group;

  // 先量測原始 GLB 單位尺寸
  root.updateMatrixWorld(true);
  const rawBox = computeMeshOnlyBounds(root);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z);

  // 標準換算係數：場景 1 單位 = 10 cm = 100 mm
  let unitScale = 0.01; // mm -> scene units
  if (rawMax > 0 && rawMax < 1.5) {
    // 檔案本身在 Rhino 匯出時已是公尺（m），依 SI 精確換算：1 m = 10 scene units
    unitScale = 10;
    console.warn(
      `[AquaCare GLB] ${spec.label} (${filename}) 原始邊界盒最大軸為 ${rawMax.toFixed(3)}（符合公尺單位 m），已改用 SI 精確換算 ×10 轉為場景單位（若原預期為公釐 mm 請於 Rhino 檢查匯出單位）。`
    );
  }
  root.scale.setScalar(unitScale);
  root.updateMatrixWorld(true);

  // Box3 檢查換算後尺寸（1 scene unit = 10 cm）
  const checkedBox = computeMeshOnlyBounds(root);
  const sizeUnits = new THREE.Vector3();
  checkedBox.getSize(sizeUnits);
  const sizeCm = sizeUnits.clone().multiplyScalar(10);

  if (spec.expectedCm) {
    const tol = spec.toleranceRatio ?? 0.25;
    const dx = Math.abs(sizeCm.x - spec.expectedCm.x) / Math.max(0.1, spec.expectedCm.x);
    const dy = Math.abs(sizeCm.y - spec.expectedCm.y) / Math.max(0.1, spec.expectedCm.y);
    const dz = Math.abs(sizeCm.z - spec.expectedCm.z) / Math.max(0.1, spec.expectedCm.z);
    if (dx > tol || dy > tol || dz > tol) {
      console.warn(
        `[AquaCare GLB] ${spec.label} (${filename}) Box3 尺寸與預期不符（未自動縮放）：實際約 ${sizeCm.x.toFixed(1)}×${sizeCm.y.toFixed(1)}×${sizeCm.z.toFixed(1)} cm，預期約 ${spec.expectedCm.x}×${spec.expectedCm.y}×${spec.expectedCm.z} cm（註：若包含管件／支架總包圍盒會較本體略大）。`
      );
    }
  }

  // 依物件名稱或原始材質特徵套用材質（保留原本顏色為基底，開啟霧氣與陰影）
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const nameLower = `${mesh.name || ''} ${mesh.parent?.name || ''}`.toLowerCase();

    const applyToMat = (origMat: THREE.Material): THREE.Material => {
      const matNameLower = (origMat.name || '').toLowerCase();
      const combined = `${nameLower} ${matNameLower}`;
      const baseColor =
        origMat instanceof THREE.MeshStandardMaterial || origMat instanceof THREE.MeshPhysicalMaterial
          ? origMat.color.clone()
          : new THREE.Color('#3a3e44');

      // 1) 燈面：加上 emissive 並接到 Bloom
      if (
        combined.includes('led') ||
        combined.includes('lamp') ||
        combined.includes('emitter') ||
        combined.includes('emissive') ||
        combined.includes('燈面')
      ) {
        return new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: new THREE.Color('#e8f8ff'),
          emissiveIntensity: 1.85,
          roughness: 0.22,
          metalness: 0.0,
          toneMapped: false,
          fog: true,
        });
      }

      // 2) 透明管件（名稱匹配，或 ky300.glb 中極深色管件材質）
      const isDarkPipeFallback =
        filename === 'ky300.glb' &&
        baseColor.r < 0.12 &&
        baseColor.g < 0.12 &&
        baseColor.b < 0.12;
      if (
        combined.includes('tube') ||
        combined.includes('pipe') ||
        combined.includes('glass') ||
        combined.includes('clear') ||
        combined.includes('transparent') ||
        combined.includes('透明') ||
        combined.includes('管') ||
        isDarkPipeFallback
      ) {
        return new THREE.MeshPhysicalMaterial({
          color: isDarkPipeFallback ? baseColor.clone().lerp(new THREE.Color('#27404f'), 0.45) : baseColor,
          transmission: isDarkPipeFallback ? 0.48 : 0.78,
          transparent: true,
          opacity: isDarkPipeFallback ? 0.78 : 0.65,
          ior: 1.49,
          thickness: 0.04,
          roughness: 0.18,
          metalness: 0.0,
          fog: true,
          side: THREE.DoubleSide,
        });
      }

      // 3) 塑膠外殼／支架：roughness 0.6，保留原本顏色
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.6,
        metalness: 0.06,
        fog: true,
        envMapIntensity: 0.55,
      });
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(applyToMat);
    } else if (mesh.material) {
      mesh.material = applyToMat(mesh.material);
    }

    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });

  // 針對無命名燈面的 light.glb，於燈條底面補上發光面以觸發 Bloom 柔和光暈
  if (filename === 'light.glb') {
    const stripGeo = new THREE.PlaneGeometry(3.08, 0.52);
    const stripMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#dff6ff'),
      emissiveIntensity: 1.65,
      roughness: 0.25,
      metalness: 0.0,
      toneMapped: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.rotation.x = Math.PI / 2;
    // Rhino 座標燈條底面：X = 4..36 cm (中心 2.0), Y = 3.0 cm (0.295), Z = -13.2..-6.7 cm (中心 -0.995)
    strip.position.set(2.0, 0.294, -0.995);
    root.add(strip);
  }

  return { group: root, status: 'loaded', filename };
}
