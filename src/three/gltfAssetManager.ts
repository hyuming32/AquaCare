import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { LivestockItem, PlantItem } from '../types/aquarium';
import {
  applyFishSwimShader,
  applyPlantSwayShader,
  type PlantSwayUniforms,
  type SwimShaderUniforms,
} from './aquaticShaders';
import {
  buildRealisticLivestockMesh,
  type RealisticAssetContext,
} from './realisticModels';
import {
  getRibbonPlantTextureSet,
  getStemLeafTextureSet,
} from './botanicalTextures';

export interface RequiredModelEntry {
  key: string;
  filename: string;
  path: string;
  label: string;
  kind: 'livestock' | 'plant' | 'hdri';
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
  // 1. 垂掛水草（鹿角苔／鐵皇冠風格寬帶狀葉片，徹底告別細線）
  // =========================================================
  if (plant.style === 'floating') {
    const ribbonTex = getRibbonPlantTextureSet();
    const stemMat = new THREE.MeshPhysicalMaterial({
      color: '#345720',
      roughness: 0.65,
      metalness: 0.0,
      transmission: 0.12,
      thickness: 0.015,
    });
    applyPlantSwayShader(stemMat, swayUniforms, true);

    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: ribbonTex.map,
      alphaMap: ribbonTex.alphaMap,
      normalMap: ribbonTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: ribbonTex.roughnessMap,
      roughness: 0.58,
      metalness: 0.0,
      transmission: 0.32,
      thickness: 0.018,
      sheen: 0.45,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#b8e665'),
      alphaTest: 0.42,
      side: THREE.DoubleSide,
    });
    applyPlantSwayShader(ribbonMat, swayUniforms, true);

    const runners: THREE.CatmullRomCurve3[] = [];
    const runnerCount = 6;
    for (let b = 0; b < runnerCount; b++) {
      const zOff = (b - 2.5) * 0.13 + randRange(-0.04, 0.04);
      const xStart = randRange(-0.42, -0.18);
      const droop = innerH * randRange(0.24, 0.42);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xStart, 0, zOff),
        new THREE.Vector3(xStart + randRange(0.24, 0.36), -droop * 0.55, zOff + randRange(-0.06, 0.06)),
        new THREE.Vector3(xStart + randRange(0.55, 0.72), -droop, zOff + randRange(-0.08, 0.08)),
        new THREE.Vector3(xStart + randRange(0.86, 1.05), -droop * 0.52, zOff + randRange(-0.06, 0.06)),
      ]);
      runners.push(curve);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.009, 5, false), stemMat);
      stem.castShadow = true;
      stem.receiveShadow = true;
      g.add(stem);
    }

    // 寬帶狀彎曲葉片 InstancedMesh
    const leafGeo = createCurvedThickLeafGeometry(0.32, 0.088, 0.004, 0.032, 0.045, 0.34);
    const placements: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3; col: THREE.Color }> = [];

    for (const curve of runners) {
      const nodeCount = 7 + Math.floor(rand() * 4); // 每條莖葉數不規則
      const pts = curve.getPoints(nodeCount);
      for (let i = 1; i <= nodeCount; i++) {
        const t = i / nodeCount;
        const bladesHere = 2 + Math.floor(rand() * 3);
        for (let k = 0; k < bladesHere; k++) {
          const yaw = (k / bladesHere) * Math.PI * 2 + randRange(-0.55, 0.55) + i * 0.7;
          // 隨水流微微向左下方垂掛展開
          const pitch = randRange(-0.58, -0.12);
          const roll = randRange(-0.45, 0.45);
          const lenScale = randRange(0.74, 1.28) * (0.78 + t * 0.32);
          const widScale = randRange(0.76, 1.26);

          // 基部深橄欖綠 → 新葉嫩黃綠，每片 HSL 隨機微調
          const h = THREE.MathUtils.lerp(0.25, 0.215, t) + randRange(-0.022, 0.022);
          const s = THREE.MathUtils.lerp(0.46, 0.62, t) + randRange(-0.08, 0.08);
          const l = THREE.MathUtils.lerp(0.56, 0.88, t) + randRange(-0.07, 0.07);
          const col = new THREE.Color().setHSL(h, THREE.MathUtils.clamp(s, 0.25, 0.8), THREE.MathUtils.clamp(l, 0.38, 0.96));

          placements.push({
            pos: pts[i].clone().add(new THREE.Vector3(randRange(-0.02, 0.02), randRange(-0.02, 0.01), randRange(-0.02, 0.02))),
            rot: new THREE.Euler(roll, yaw, pitch),
            scale: new THREE.Vector3(lenScale, 1.0, widScale),
            col,
          });
        }
      }
    }

    const instanced = new THREE.InstancedMesh(leafGeo, ribbonMat, placements.length);
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.copy(p.pos);
      dummy.rotation.copy(p.rot);
      dummy.scale.copy(p.scale);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      instanced.setColorAt(i, p.col);
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.castShadow = true;
    instanced.receiveShadow = true;
    g.add(instanced);

    return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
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
