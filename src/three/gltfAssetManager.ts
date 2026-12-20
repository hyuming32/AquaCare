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
 * 建立細緻葉片幾何體供 InstancedMesh 使用
 */
function createInstancedLeafGeometry(length: number, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(length * 0.35, width, length, 0);
  shape.quadraticCurveTo(length * 0.35, -width, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 4);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * InstancedMesh 高密度水草葉片系統（金魚藻、莫絲球、羽毛草）＋水流搖曳 Shader
 * 同時優先嘗試透過 GLTFLoader 載入對應 .glb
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
  const swayUniforms: PlantSwayUniforms = {
    uTime: sharedTimeUniform,
    uSwayStrength: { value: plant.style === 'moss' ? 0.015 : 0.075 },
    uMaxHeight: { value: Math.max(0.35, innerH * 0.45) },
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

  // GLB 尚未放入時，以 GPU InstancedMesh 葉片＋隨水流搖曳 Shader 呈現（符合規格且 60fps）
  const g = new THREE.Group();
  const dummy = new THREE.Object3D();

  if (plant.style === 'floating') {
    // 金魚藻：6 條懸垂弧形莖幹 ＋ InstancedMesh 480 片細尖輪生針葉
    const stemMat = new THREE.MeshPhysicalMaterial({ color: '#3f8a2c', roughness: 0.55 });
    applyPlantSwayShader(stemMat, swayUniforms, true);

    const needleMat = new THREE.MeshPhysicalMaterial({
      color: '#76d44c',
      roughness: 0.42,
      transmission: 0.15,
      side: THREE.DoubleSide,
    });
    applyPlantSwayShader(needleMat, swayUniforms, true);

    const curves: THREE.CatmullRomCurve3[] = [];
    for (let b = 0; b < 6; b++) {
      const zOff = (b - 2.5) * 0.12;
      const xOff = (b - 2.5) * 0.11;
      const droop = innerH * (0.28 + (b % 3) * 0.08);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36 + xOff * 0.35, 0, zOff),
        new THREE.Vector3(-0.06 + xOff * 0.5, -droop * 0.65, zOff * 1.05),
        new THREE.Vector3(0.3 + xOff * 0.45, -droop, zOff * 0.7),
        new THREE.Vector3(0.64 + xOff * 0.25, -droop * 0.35, zOff * 0.5),
      ]);
      curves.push(curve);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.011, 5, false), stemMat);
      stem.castShadow = true;
      g.add(stem);
    }

    const perCurveNodes = 16;
    const perNodeNeedles = 6;
    const totalCount = curves.length * perCurveNodes * perNodeNeedles;
    const needleGeo = createInstancedLeafGeometry(0.135, 0.014);
    const instanced = new THREE.InstancedMesh(needleGeo, needleMat, totalCount);
    const tipColor = new THREE.Color('#a3e65c');
    const baseColor = new THREE.Color('#4aa832');
    const tmpColor = new THREE.Color();

    let idx = 0;
    for (const curve of curves) {
      const pts = curve.getPoints(perCurveNodes);
      for (let i = 1; i <= perCurveNodes; i++) {
        const t = i / perCurveNodes;
        tmpColor.lerpColors(baseColor, tipColor, t);
        for (let k = 0; k < perNodeNeedles; k++) {
          dummy.position.copy(pts[i]);
          dummy.rotation.set(0.15, (k / perNodeNeedles) * Math.PI * 2 + i * 0.4, 0.38);
          dummy.scale.setScalar(0.85 + t * 0.3);
          dummy.updateMatrix();
          instanced.setMatrixAt(idx, dummy.matrix);
          instanced.setColorAt(idx, tmpColor);
          idx++;
        }
      }
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.castShadow = true;
    g.add(instanced);
    return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
  }

  if (plant.style === 'moss') {
    // 莫絲球：深綠核心＋InstancedMesh 320 束細小羽狀莫絲葉片
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.19, 2),
      new THREE.MeshPhysicalMaterial({ color: '#1b4a18', roughness: 0.92 })
    );
    core.scale.set(1.25, 0.82, 1.15);
    core.position.y = 0.14;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    const frondMat = new THREE.MeshPhysicalMaterial({
      color: '#428f34',
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    applyPlantSwayShader(frondMat, swayUniforms, false);

    const count = 260;
    const frondGeo = createInstancedLeafGeometry(0.085, 0.022);
    const instanced = new THREE.InstancedMesh(frondGeo, frondMat, count);
    const c1 = new THREE.Color('#276322');
    const c2 = new THREE.Color('#5cb044');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // 均勻球面分布（Fibonacci sphere）
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const sx = Math.sin(phi) * Math.cos(theta) * 0.24;
      const sy = Math.max(0.02, Math.cos(phi) * 0.16 + 0.15);
      const sz = Math.sin(phi) * Math.sin(theta) * 0.22;

      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.8,
        Math.atan2(sz, sx),
        0.4 + Math.random() * 0.4
      );
      dummy.scale.setScalar(0.7 + Math.random() * 0.65);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      tmp.lerpColors(c1, c2, Math.random());
      instanced.setColorAt(i, tmp);
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    g.add(instanced);
    return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
  }

  // 羽毛草／水羅蘭（stem / rosette / carpet）：InstancedMesh 羽狀對生葉片＋隨水流搖曳 Shader
  const stemMat = new THREE.MeshPhysicalMaterial({ color: '#459632', roughness: 0.55 });
  applyPlantSwayShader(stemMat, swayUniforms, false);

  const leafMat = new THREE.MeshPhysicalMaterial({
    color: '#6dd14b',
    roughness: 0.36,
    transmission: 0.18,
    side: THREE.DoubleSide,
  });
  applyPlantSwayShader(leafMat, swayUniforms, false);

  const stems = 7;
  const curves: THREE.CatmullRomCurve3[] = [];
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2;
    const r = 0.06 + (i % 2) * 0.13;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r;
    const h = innerH * (0.35 + (i % 3) * 0.1);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0, sz),
      new THREE.Vector3(sx * 1.2, h * 0.52, sz * 1.2),
      new THREE.Vector3(sx * 1.45, h, sz * 1.45),
    ]);
    curves.push(curve);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.012, 5, false), stemMat);
    stem.castShadow = true;
    g.add(stem);
  }

  const levels = 9;
  const leavesPerLevel = 4;
  const totalLeaves = curves.length * levels * leavesPerLevel;
  const leafGeo = createInstancedLeafGeometry(0.22, 0.052);
  const instanced = new THREE.InstancedMesh(leafGeo, leafMat, totalLeaves);
  const lowC = new THREE.Color('#3c8c2c');
  const highC = new THREE.Color('#92e354');
  const tmpC = new THREE.Color();

  let idx = 0;
  for (let ci = 0; ci < curves.length; ci++) {
    const pts = curves[ci].getPoints(levels);
    for (let lv = 1; lv <= levels; lv++) {
      const t = lv / levels;
      tmpC.lerpColors(lowC, highC, t);
      for (let k = 0; k < leavesPerLevel; k++) {
        dummy.position.copy(pts[lv]);
        dummy.rotation.set(0.12, (k / leavesPerLevel) * Math.PI * 2 + lv * 0.8 + ci, -0.22 - t * 0.25);
        dummy.scale.setScalar(0.62 + t * 0.5);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);
        instanced.setColorAt(idx, tmpC);
        idx++;
      }
    }
  }
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  instanced.castShadow = true;
  g.add(instanced);

  return { group: g, status: 'placeholder', filename: manifest?.filename ?? null };
}
