import * as THREE from 'three';
import type { EquipmentItem, LivestockItem, PlantItem } from '../types/aquarium';
import { createFishSkinTexture, type SubstrateTexturePair } from './proceduralTextures';

export interface RealisticAssetContext {
  woodTextures: SubstrateTexturePair;
  rockTexture: THREE.CanvasTexture;
  snailTexture: THREE.CanvasTexture;
  registerTexture?: (tex: THREE.Texture) => void;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/**
 * 建立披針形水草單葉幾何體
 */
function createLanceLeafGeometry(length = 0.22, width = 0.07): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(length * 0.35, width, length, 0);
  shape.quadraticCurveTo(length * 0.35, -width, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 5);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * 高擬真水草與硬造景建構器
 */
export function buildRealisticPlantMesh(
  plant: PlantItem,
  innerH: number,
  assets: RealisticAssetContext
): { group: THREE.Group; swayable: boolean } {
  const g = new THREE.Group();

  if (plant.style === 'floating') {
    // 羽毛狀金魚藻：多條弧形柔莖＋每節 6 片細針葉放射＋頂芽嫩黃綠漸層
    const stemMat = new THREE.MeshStandardMaterial({ color: '#3b822b', roughness: 0.65 });
    const leafBaseMat = new THREE.MeshStandardMaterial({
      color: '#4ea836',
      roughness: 0.55,
      side: THREE.DoubleSide,
    });
    const leafTipMat = new THREE.MeshStandardMaterial({
      color: '#8ce055',
      roughness: 0.48,
      side: THREE.DoubleSide,
    });
    const needleGeo = createLanceLeafGeometry(0.14, 0.018);

    for (let b = 0; b < 6; b++) {
      const zOff = (b - 2.5) * 0.11;
      const spreadX = (b - 2.5) * 0.11;
      const droop = innerH * (0.28 + (b % 3) * 0.08);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36 + spreadX * 0.35, 0, zOff),
        new THREE.Vector3(-0.08 + spreadX * 0.55, -droop * 0.65, zOff * 1.1),
        new THREE.Vector3(0.28 + spreadX * 0.5, -droop, zOff * 0.75),
        new THREE.Vector3(0.62 + spreadX * 0.3, -droop * 0.38, zOff * 0.5),
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.013, 5, false), stemMat);
      g.add(tube);

      const pts = curve.getPoints(16);
      for (let i = 1; i < pts.length; i++) {
        const isTip = i > pts.length - 5;
        const mat = isTip ? leafTipMat : leafBaseMat;
        for (let k = 0; k < 5; k++) {
          const needle = new THREE.Mesh(needleGeo, mat);
          needle.position.copy(pts[i]);
          needle.rotation.y = (k / 5) * Math.PI * 2 + i * 0.45;
          needle.rotation.z = 0.42;
          g.add(needle);
        }
      }
    }
    enableShadows(g, true, false);
    return { group: g, swayable: true };
  }

  if (plant.style === 'stem') {
    // 水羅蘭：多株自然弧形莖幹＋對生披針形嫩綠葉片
    const stemMat = new THREE.MeshStandardMaterial({ color: '#459632', roughness: 0.6 });
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#6ad149',
      roughness: 0.42,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const leafGeo = createLanceLeafGeometry(0.24, 0.075);

    const stems = 7;
    for (let i = 0; i < stems; i++) {
      const angle = (i / stems) * Math.PI * 2;
      const r = 0.06 + (i % 2) * 0.13;
      const sx = Math.cos(angle) * r;
      const sz = Math.sin(angle) * r;
      const h = innerH * (0.36 + (i % 3) * 0.1);

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 0, sz),
        new THREE.Vector3(sx * 1.25, h * 0.52, sz * 1.25),
        new THREE.Vector3(sx * 1.48, h, sz * 1.48),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.013, 5, false), stemMat));

      const pts = curve.getPoints(7);
      for (let lv = 1; lv < pts.length; lv++) {
        const scale = 0.68 + (lv / pts.length) * 0.45;
        for (let side = 0; side < 2; side++) {
          const leaf = new THREE.Mesh(leafGeo, leafMat);
          leaf.position.copy(pts[lv]);
          leaf.scale.setScalar(scale);
          leaf.rotation.y = angle + lv * 1.57 + side * Math.PI;
          leaf.rotation.z = -0.25 - (lv / pts.length) * 0.25;
          g.add(leaf);
        }
      }
    }
    enableShadows(g, true, false);
    return { group: g, swayable: true };
  }

  if (plant.style === 'rosette') {
    // 小榕：深墨綠光澤心形葉片放射展開
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#1b692f',
      roughness: 0.28,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const petioleMat = new THREE.MeshStandardMaterial({ color: '#174723', roughness: 0.65 });
    const broadLeafGeo = createLanceLeafGeometry(0.28, 0.13);

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.22;
      const tilt = 0.32 + (i % 3) * 0.2;
      const stemLen = 0.22 + (i % 3) * 0.08;

      const petiole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.014, stemLen, 6), petioleMat);
      petiole.position.set(Math.cos(a) * 0.07, stemLen * 0.44, Math.sin(a) * 0.07);
      petiole.rotation.z = -Math.cos(a) * tilt;
      petiole.rotation.x = Math.sin(a) * tilt;
      g.add(petiole);

      const blade = new THREE.Mesh(broadLeafGeo, leafMat);
      blade.position.set(
        Math.cos(a) * (0.11 + tilt * 0.12),
        stemLen * 0.86,
        Math.sin(a) * (0.11 + tilt * 0.12)
      );
      blade.rotation.y = -a;
      blade.rotation.z = -0.3;
      g.add(blade);
    }
    enableShadows(g, true, false);
    return { group: g, swayable: true };
  }

  if (plant.style === 'moss') {
    // 毛絨莫絲叢：多層深淺細密簇群
    const mats = [
      new THREE.MeshStandardMaterial({ color: '#1f541c', roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: '#2f7328', roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: '#459438', roughness: 0.88 }),
    ];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ring = i < 4 ? 0.05 : i < 10 ? 0.16 : 0.24;
      const r = i < 4 ? 0.15 : 0.11;
      const tuft = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mats[i % mats.length]);
      tuft.scale.set(1.15, 0.78, 1.05);
      tuft.position.set(
        Math.cos(a) * ring,
        0.07 + (i < 4 ? 0.09 : (i % 3) * 0.03),
        Math.sin(a) * ring
      );
      g.add(tuft);
    }
    enableShadows(g, true, true);
    return { group: g, swayable: false };
  }

  if (plant.style === 'carpet') {
    const mat = new THREE.MeshStandardMaterial({ color: '#47c96b', roughness: 0.82 });
    const leafGeo = createLanceLeafGeometry(0.08, 0.035);
    for (let i = 0; i < 24; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 24) * 0.34;
      const m = new THREE.Mesh(leafGeo, mat);
      m.position.set(Math.cos(a) * r, 0.025 + (i % 2) * 0.015, Math.sin(a) * r);
      m.rotation.y = a;
      m.rotation.z = -0.25;
      g.add(m);
    }
    enableShadows(g, false, true);
    return { group: g, swayable: false };
  }

  if (plant.style === 'driftwood') {
    // 濕潤自然流木（樹皮貼圖＋凹凸貼圖＋微濕光澤＋有機多層分枝）
    const woodMat = new THREE.MeshStandardMaterial({
      map: assets.woodTextures.map,
      bumpMap: assets.woodTextures.bumpMap,
      bumpScale: 0.03,
      color: '#6b4c35',
      roughness: 0.62,
      metalness: 0.04,
    });

    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.66, 0.09, 0.08),
      new THREE.Vector3(-0.24, 0.15, -0.05),
      new THREE.Vector3(0.24, 0.22, 0.06),
      new THREE.Vector3(0.66, 0.12, -0.06),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 24, 0.115, 10, false), woodMat));

    const branch1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.1, 0.17, -0.03),
      new THREE.Vector3(0.14, 0.37, -0.09),
      new THREE.Vector3(0.36, 0.56, -0.13),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(branch1, 14, 0.052, 8, false), woodMat));

    const branch2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, 0.21, 0.05),
      new THREE.Vector3(0.38, 0.35, 0.18),
      new THREE.Vector3(0.54, 0.44, 0.22),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(branch2, 12, 0.04, 8, false), woodMat));

    const rootTwig = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.13, -0.02),
      new THREE.Vector3(-0.52, 0.24, -0.15),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(rootTwig, 8, 0.032, 7, false), woodMat));

    enableShadows(g, true, true);
    return { group: g, swayable: false };
  }

  if (plant.style === 'rock') {
    // 造景青龍石：層理紋理＋尖銳岩面＋副石堆疊
    const rockGeo = new THREE.IcosahedronGeometry(0.35, 2);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        1 +
        0.19 * Math.sin(vx * 7.5 + vy * 5.2) +
        0.13 * Math.cos(vz * 8.2 - vx * 4.1) +
        (vy < 0 ? -0.24 : 0.14);
      pos.setXYZ(i, vx * n * 1.28, Math.max(-0.02, vy * n * 0.94), vz * n * 0.96);
    }
    rockGeo.computeVertexNormals();

    const rockMat = new THREE.MeshStandardMaterial({
      map: assets.rockTexture,
      bumpMap: assets.rockTexture,
      bumpScale: 0.025,
      color: '#738294',
      roughness: 0.78,
      flatShading: true,
    });
    const mainRock = new THREE.Mesh(rockGeo, rockMat);
    mainRock.position.set(0, 0.22, 0);
    g.add(mainRock);

    const subRock = new THREE.Mesh(rockGeo.clone(), rockMat);
    subRock.scale.set(0.56, 0.48, 0.6);
    subRock.rotation.y = 1.4;
    subRock.position.set(0.3, 0.1, 0.15);
    g.add(subRock);

    enableShadows(g, true, true);
    return { group: g, swayable: false };
  }

  // 三孔躲避蝦屋：真實中空厚壁灰陶管
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 0.105, 0, Math.PI * 2, false);
  const holePath = new THREE.Path();
  holePath.absarc(0, 0, 0.075, 0, Math.PI * 2, true);
  ringShape.holes.push(holePath);

  const tubeGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 18,
  });
  tubeGeo.translate(0, 0, -0.23);

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: '#6b7280',
    roughness: 0.76,
    metalness: 0.05,
  });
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
  enableShadows(g, true, true);
  return { group: g, swayable: false };
}

/**
 * 參數化雕塑真實魚體幾何體（沿頭 +X 到尾 -X 依上下輪廓與寬度截面掃掠，自動生成完美側面 UV）
 */
function createSculptedFishBodyGeometry(
  length: number,
  topProfile: (t: number) => number,
  bottomProfile: (t: number) => number,
  widthProfile: (t: number) => number,
  segsX = 18,
  segsRing = 16
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ix = 0; ix <= segsX; ix++) {
    const t = ix / segsX; // 0 = 吻端 (+X), 1 = 尾柄 (-X)
    const x = (0.5 - t) * length;
    const yTop = topProfile(t);
    const yBot = bottomProfile(t);
    const yMid = (yTop + yBot) * 0.5;
    const ry = Math.max(0.002, (yTop - yBot) * 0.5);
    const rz = Math.max(0.002, widthProfile(t));

    for (let ir = 0; ir <= segsRing; ir++) {
      const a = (ir / segsRing) * Math.PI * 2;
      const cosA = Math.cos(a); // +1 背脊, -1 腹部
      const sinA = Math.sin(a);
      const y = yMid + cosA * ry;
      const z = sinA * rz;

      positions.push(x, y, z);
      // UV: u 沿頭→尾 (0→1)，v 沿背脊→腹部 (0→1)
      const v = (1 - cosA) * 0.5;
      uvs.push(t, 1 - v);
    }
  }

  const stride = segsRing + 1;
  for (let ix = 0; ix < segsX; ix++) {
    for (let ir = 0; ir < segsRing; ir++) {
      const a = ix * stride + ir;
      const b = (ix + 1) * stride + ir;
      const c = (ix + 1) * stride + (ir + 1);
      const d = ix * stride + (ir + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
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
 * 真實深叉燕尾鰭幾何體（XY 平面）
 */
function createForkedTailGeometry(length: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, height * 0.14);
  shape.quadraticCurveTo(-length * 0.45, height * 0.48, -length, height * 0.55);
  shape.quadraticCurveTo(-length * 0.65, height * 0.12, -length * 0.42, 0);
  shape.quadraticCurveTo(-length * 0.65, -height * 0.12, -length, -height * 0.55);
  shape.quadraticCurveTo(-length * 0.45, -height * 0.48, 0, -height * 0.14);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 8);
}

/**
 * 真實流線背鰭／臀鰭幾何體
 */
function createStreamlinedFinGeometry(width: number, height: number, swept = true): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(width * 0.45, 0);
  if (swept) {
    shape.quadraticCurveTo(width * 0.1, height * 0.95, -width * 0.45, height);
    shape.quadraticCurveTo(-width * 0.35, height * 0.35, -width * 0.55, 0);
  } else {
    shape.quadraticCurveTo(0, height * 1.05, -width * 0.45, height * 0.65);
    shape.lineTo(-width * 0.45, 0);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 6);
}

/**
 * 高擬真活體 3D 模型（流線雕塑魚體、深叉剪裁魚鰭、多節弓背米蝦、斑馬紋蜜蜂角螺）
 */
export function buildRealisticLivestockMesh(
  item: LivestockItem,
  assets: RealisticAssetContext
): { group: THREE.Group; tail?: THREE.Object3D } {
  const g = new THREE.Group();
  const baseColor = new THREE.Color(item.colorHex || '#38bdf8');
  const finMat = new THREE.MeshPhysicalMaterial({
    color: '#e2e8f0',
    transparent: true,
    opacity: 0.44,
    roughness: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  if (item.category === 'cory') {
    // 熊貓鼠魚：高拱圓背＋平坦貼底腹＋微下傾吻部＋專屬眼罩/尾柄黑帶貼圖＋黑背鰭＋透明深叉尾＋小鬍鬚
    const skinTex = createFishSkinTexture('cory');
    assets.registerTexture?.(skinTex);

    const bodyLen = 0.38;
    const bodyGeo = createSculptedFishBodyGeometry(
      bodyLen,
      (t) => Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.105 + 0.015 * (1 - t), // 高拱背脊
      (t) => -Math.sin(Math.pow(t, 0.85) * Math.PI) * 0.048 - 0.015 * (1 - t), // 平坦貼底腹
      (t) => Math.sin(Math.pow(t, 0.78) * Math.PI) * 0.068
    );
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      roughness: 0.34,
      metalness: 0.06,
    });
    g.add(new THREE.Mesh(bodyGeo, bodyMat));

    // 經典黑色三角高背鰭
    const blackFinMat = new THREE.MeshStandardMaterial({
      color: '#181512',
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const dorsal = new THREE.Mesh(createStreamlinedFinGeometry(0.11, 0.11, true), blackFinMat);
    dorsal.position.set(0.02, 0.088, 0);
    g.add(dorsal);

    // 脂鰭（鼠魚尾部小肉鰭）
    const adipose = new THREE.Mesh(createStreamlinedFinGeometry(0.04, 0.032, true), finMat);
    adipose.position.set(-0.11, 0.045, 0);
    g.add(adipose);

    // 展開透明扇形胸鰭（貼底支撐感）
    const pecGeo = createStreamlinedFinGeometry(0.09, 0.065, false);
    for (const side of [-1, 1]) {
      const pec = new THREE.Mesh(pecGeo, finMat);
      pec.rotation.x = Math.PI / 2 - side * 0.25;
      pec.rotation.z = -0.35;
      pec.position.set(0.06, -0.038, side * 0.052);
      g.add(pec);
    }

    // 立體雙眼（銀環＋黑瞳）
    const irisMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.2 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#050505' });
    for (const side of [-1, 1]) {
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), irisMat);
      iris.position.set(0.105, 0.032, side * 0.046);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), pupilMat);
      pupil.position.set(0.109, 0.033, side * 0.056);
      g.add(iris, pupil);
    }

    // 兩對彎曲小鬍鬚
    const barbelMat = new THREE.MeshStandardMaterial({ color: '#d8c5a3', roughness: 0.6 });
    for (const side of [-1, 1]) {
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.17, -0.022, side * 0.018),
        new THREE.Vector3(0.205, -0.042, side * 0.035),
        new THREE.Vector3(0.22, -0.055, side * 0.042),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 6, 0.0035, 5, false), barbelMat));
    }

    // 深叉透明尾鰭（可擺動）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-bodyLen * 0.47, 0.005, 0);
    tailPivot.add(new THREE.Mesh(createForkedTailGeometry(0.125, 0.145), finMat));
    g.add(tailPivot);

    enableShadows(g, true, false);
    return { group: g, tail: tailPivot };
  }

  if (item.category === 'shrimp') {
    // 真實弓背多節米蝦：頭胸甲＋6節弧形收細腹甲＋5片扇形尾扇＋彎曲長觸鬚＋眼柄黑眼＋5對步足
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      transparent: true,
      opacity: 0.86,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const innerCoreMat = new THREE.MeshStandardMaterial({
      color: baseColor.clone().multiplyScalar(0.65),
      roughness: 0.5,
    });

    // 頭胸甲（含前尖額角 Rostrum）
    const carapaceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.095, 0.012, 0),
      new THREE.Vector3(0.06, 0.018, 0),
      new THREE.Vector3(0.01, 0.022, 0),
    ]);
    const carapace = new THREE.Mesh(new THREE.TubeGeometry(carapaceCurve, 8, 0.026, 8, false), shellMat);
    carapace.scale.set(1, 1.05, 0.82);
    g.add(carapace);

    // 前尖額角
    const rostrum = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.036, 5), shellMat);
    rostrum.rotation.z = -Math.PI / 2 + 0.15;
    rostrum.position.set(0.11, 0.016, 0);
    g.add(rostrum);

    // 頭胸甲內部微暗色內臟
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), innerCoreMat);
    core.scale.set(1.4, 0.9, 0.7);
    core.position.set(0.045, 0.018, 0);
    g.add(core);

    // 6 節弓形彎曲腹甲（漸細收尾）
    const abdomenPts = [
      new THREE.Vector3(0.015, 0.022, 0),
      new THREE.Vector3(-0.015, 0.028, 0),
      new THREE.Vector3(-0.045, 0.026, 0),
      new THREE.Vector3(-0.072, 0.018, 0),
      new THREE.Vector3(-0.096, 0.005, 0),
      new THREE.Vector3(-0.116, -0.012, 0),
    ];
    for (let i = 0; i < abdomenPts.length - 1; i++) {
      const r = 0.024 - i * 0.0032;
      const segCurve = new THREE.LineCurve3(abdomenPts[i], abdomenPts[i + 1]);
      const seg = new THREE.Mesh(new THREE.TubeGeometry(segCurve, 3, r, 7, false), shellMat);
      seg.scale.set(1, 1.05, 0.8);
      g.add(seg);
    }

    // 展開扇形尾扇（3 片薄扇葉）
    const fanGeo = createLanceLeafGeometry(0.048, 0.014);
    for (const yaw of [-0.38, 0, 0.38]) {
      const fan = new THREE.Mesh(fanGeo, shellMat);
      fan.position.set(-0.114, -0.012, 0);
      fan.rotation.y = Math.PI + yaw;
      fan.rotation.z = 0.42;
      g.add(fan);
    }

    // 眼柄黑色複眼
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#050505' });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 6, 6), eyeMat);
      eye.position.set(0.092, 0.024, side * 0.018);
      g.add(eye);
    }

    // 兩根優雅向後彎曲的長白觸鬚（TubeGeometry）
    const antMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.72 });
    for (const side of [-1, 1]) {
      const antCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.095, 0.015, side * 0.014),
        new THREE.Vector3(0.145, 0.032, side * 0.042),
        new THREE.Vector3(0.11, 0.055, side * 0.075),
        new THREE.Vector3(0.02, 0.068, side * 0.092),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(antCurve, 10, 0.0018, 4, false), antMat));
    }

    // 5 對細小彎曲步足與泳足
    const legMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      transparent: true,
      opacity: 0.72,
      roughness: 0.3,
    });
    for (let i = 0; i < 5; i++) {
      const lx = 0.068 - i * 0.028;
      for (const side of [-1, 1]) {
        const legCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lx, 0.002, side * 0.014),
          new THREE.Vector3(lx + 0.01, -0.018, side * 0.026),
          new THREE.Vector3(lx + 0.004, -0.035, side * 0.02),
        ]);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 4, 0.0022, 4, false), legMat));
      }
    }

    enableShadows(g, true, false);
    return { group: g };
  }

  if (item.category === 'snail') {
    // 蜜蜂角螺：黃黑斑馬紋理球殼＋4 根小角刺
    const shellMat = new THREE.MeshStandardMaterial({
      map: assets.snailTexture,
      roughness: 0.32,
      metalness: 0.08,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 12), shellMat);
    shell.scale.set(1.08, 0.85, 1.0);
    g.add(shell);

    const hornMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.5 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.03, 5), hornMat);
      horn.position.set(Math.cos(a) * 0.052, 0.03, Math.sin(a) * 0.052);
      horn.rotation.z = -Math.cos(a) * 0.7;
      horn.rotation.x = Math.sin(a) * 0.7;
      g.add(horn);
    }

    enableShadows(g, true, false);
    return { group: g };
  }

  // 小型游動魚（紅蓮燈／金白雲山／女王燈／圓身魚）：流線雕塑魚體＋真實皮膚貼圖＋深叉尾鰭＋背臀胸鰭
  const isRound = item.category === 'round_fish';
  const isTop = item.category === 'top_fish';
  const skinKind =
    item.category === 'tetra'
      ? 'tetra'
      : item.category === 'rasbora'
        ? 'rasbora'
        : isTop
          ? 'top_fish'
          : 'generic';
  const skinTex = createFishSkinTexture(skinKind, item.colorHex);
  assets.registerTexture?.(skinTex);

  const bodyLen = isRound ? 0.32 : 0.34;
  const maxH = isRound ? 0.125 : 0.058;
  const maxW = isRound ? 0.035 : 0.032;

  const bodyGeo = createSculptedFishBodyGeometry(
    bodyLen,
    (t) => Math.sin(Math.pow(t, 0.82) * Math.PI) * maxH,
    (t) => -Math.sin(Math.pow(t, 0.78) * Math.PI) * maxH * 0.92,
    (t) => Math.sin(Math.pow(t, 0.8) * Math.PI) * maxW
  );

  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: skinTex,
    roughness: 0.2,
    metalness: item.category === 'tetra' ? 0.32 : 0.18,
    emissive: item.category === 'tetra' ? '#0c4a6e' : '#000000',
    emissiveIntensity: item.category === 'tetra' ? 0.35 : 0,
    transparent: isTop,
    opacity: isTop ? 0.78 : 1,
  });
  g.add(new THREE.Mesh(bodyGeo, bodyMat));

  // 立體雙眼（女王燈配發光冰藍大眼）
  const irisMat = isTop
    ? new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 1.5,
      })
    : new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.15 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#050505' });

  for (const side of [-1, 1]) {
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), irisMat);
    iris.position.set(bodyLen * 0.33, maxH * 0.16, side * (maxW * 0.72));
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), pupilMat);
    pupil.position.set(bodyLen * 0.34, maxH * 0.16, side * (maxW * 0.95));
    g.add(iris, pupil);
  }

  const accentFinMat =
    item.category === 'rasbora'
      ? new THREE.MeshPhysicalMaterial({
          color: '#fb7185',
          transparent: true,
          opacity: 0.72,
          roughness: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      : finMat;

  // 背鰭
  const dorsal = new THREE.Mesh(createStreamlinedFinGeometry(0.085, 0.068, true), accentFinMat);
  dorsal.position.set(-0.01, maxH * 0.85, 0);
  g.add(dorsal);

  // 臀鰭
  const anal = new THREE.Mesh(createStreamlinedFinGeometry(0.075, 0.045, true), finMat);
  anal.scale.y = -1;
  anal.position.set(-0.05, -maxH * 0.65, 0);
  g.add(anal);

  // 左右小胸鰭
  const pecGeo = createStreamlinedFinGeometry(0.055, 0.036, false);
  for (const side of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, finMat);
    pec.rotation.x = Math.PI / 2 - side * 0.45;
    pec.position.set(0.04, -maxH * 0.3, side * (maxW * 0.8));
    g.add(pec);
  }

  // 可擺動深叉燕尾鰭
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-bodyLen * 0.48, 0, 0);
  tailPivot.add(new THREE.Mesh(createForkedTailGeometry(0.115, isRound ? 0.15 : 0.115), accentFinMat));
  g.add(tailPivot);

  enableShadows(g, true, false);
  return { group: g, tail: tailPivot };
}

/**
 * 高細節硬體設備（水妖精、外掛過濾／圓桶、石英玻璃加溫棒）
 */
export function buildRealisticEquipmentMesh(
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

  const darkPlastic = new THREE.MeshStandardMaterial({
    color: '#181d24',
    roughness: 0.42,
    metalness: 0.18,
  });
  const spongeMat = new THREE.MeshStandardMaterial({ color: '#101215', roughness: 0.96 });
  const pipeMat = new THREE.MeshStandardMaterial({
    color: '#252e3a',
    roughness: 0.35,
    metalness: 0.22,
  });

  if (placement.visualType === 'sponge_filter') {
    const spongeH = Math.min(0.85, (waterTopY - maxSubH) * 0.48);
    const sponge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, spongeH, 18), spongeMat);
    sponge.position.set(0, spongeH / 2 + 0.04, 0);
    g.add(sponge);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.05, 18), darkPlastic);
    base.position.set(0, 0.025, 0);
    g.add(base);

    const pipeH = Math.max(0.35, waterTopY - maxSubH - spongeH - 0.15);
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, pipeH, 12), pipeMat);
    riser.position.set(0, spongeH + 0.04 + pipeH / 2, 0);
    g.add(riser);

    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.09), darkPlastic);
    nozzle.position.set(0.05, spongeH + pipeH + 0.04, 0);
    g.add(nozzle);

    const airTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, tankH - maxSubH + 0.25, 8),
      new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.52, roughness: 0.15 })
    );
    airTube.position.set(-0.1, (tankH - maxSubH) / 2 + 0.08, -0.04);
    g.add(airTube);

    enableShadows(g, true, true);
    return {
      group: g,
      bubbleOriginLocal: new THREE.Vector3(0.1, spongeH + pipeH + 0.06, 0),
    };
  }

  if (placement.visualType === 'hob_filter') {
    const tubeTopY = tankH + 0.06;
    const intakeBottomY = maxSubH + 0.28;
    const intakeH = Math.max(0.5, tubeTopY - intakeBottomY);

    const intakeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, intakeH, 12), pipeMat);
    intakeTube.position.set(0, intakeBottomY + intakeH / 2, 0);
    g.add(intakeTube);

    const guardSponge = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.42, 16), spongeMat);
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
      new THREE.MeshStandardMaterial({ color: '#13171f', roughness: 0.35, metalness: 0.28 })
    );
    filterBox.position.set(boxOffset.x, tubeTopY - bodyH * 0.46, boxOffset.z);
    g.add(filterBox);

    enableShadows(g, true, true);
    return { group: g };
  }

  if (placement.visualType === 'heater') {
    const heaterLen = 1.25;
    const glassTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, heaterLen, 16),
      new THREE.MeshPhysicalMaterial({
        color: '#f1f5f9',
        transparent: true,
        opacity: 0.38,
        roughness: 0.08,
        metalness: 0.12,
        clearcoat: 1.0,
      })
    );
    glassTube.rotation.z = Math.PI / 2;
    g.add(glassTube);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, heaterLen * 0.72, 10),
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        emissive: '#f97316',
        emissiveIntensity: 0.72,
      })
    );
    core.rotation.z = Math.PI / 2;
    g.add(core);

    const capLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.16, 14), darkPlastic);
    capLeft.rotation.z = Math.PI / 2;
    capLeft.position.set(-heaterLen / 2 - 0.04, 0, 0);
    g.add(capLeft);

    const capRight = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.082, 0.22, 14), darkPlastic);
    capRight.rotation.z = Math.PI / 2;
    capRight.position.set(heaterLen / 2 + 0.06, 0, 0);
    g.add(capRight);

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ff3b30' })
    );
    led.position.set(heaterLen * 0.25, 0, 0.065);
    g.add(led);

    const tiltRad = ((placement.tiltDeg ?? 25) * Math.PI) / 180;
    g.rotation.z = tiltRad;

    enableShadows(g, true, false);
    return { group: g };
  }

  return { group: g };
}
