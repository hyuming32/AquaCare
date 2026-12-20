import * as THREE from 'three';

export interface SwimShaderUniforms {
  uTime: { value: number };
  uSwimFreq: { value: number };
  uSwimAmp: { value: number };
  uPhase: { value: number };
  uBodyLength: { value: number };
  uHeadCoord: { value: number };
  uAxisMode: { value: number }; // 0 = 頭尾沿 X / 左右擺 Z；1 = 頭尾沿 Z / 左右擺 X
  uHeadDir: { value: number }; // +1 = 頭在正方向；-1 = 頭在負方向
}

/**
 * 魚類 S 型擺尾 Vertex Shader（自動適配模型原始局部座標尺度與頭尾軸向，振幅從頭到尾遞增）
 */
export function applyFishSwimShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: SwimShaderUniforms
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSwimFreq = uniforms.uSwimFreq;
    shader.uniforms.uSwimAmp = uniforms.uSwimAmp;
    shader.uniforms.uPhase = uniforms.uPhase;
    shader.uniforms.uBodyLength = uniforms.uBodyLength;
    shader.uniforms.uHeadCoord = uniforms.uHeadCoord;
    shader.uniforms.uAxisMode = uniforms.uAxisMode;
    shader.uniforms.uHeadDir = uniforms.uHeadDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSwimFreq;
        uniform float uSwimAmp;
        uniform float uPhase;
        uniform float uBodyLength;
        uniform float uHeadCoord;
        uniform float uAxisMode;
        uniform float uHeadDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float longPos = uAxisMode > 0.5 ? transformed.z : transformed.x;
        float distFromHead = (uHeadCoord - longPos) * uHeadDir;
        float headToTail = clamp(distFromHead / max(0.0001, uBodyLength), 0.0, 1.0);
        float waveAmp = pow(headToTail, 1.65) * uSwimAmp;
        float wave = sin(uTime * uSwimFreq - headToTail * 5.2 + uPhase);
        if (uAxisMode > 0.5) {
          transformed.x += wave * waveAmp;
        } else {
          transformed.z += wave * waveAmp;
        }`
      );
  };
  material.customProgramCacheKey = () =>
    `fish-swim-v2-${uniforms.uAxisMode.value}-${uniforms.uHeadDir.value}`;
  material.needsUpdate = true;
}

export interface PlantSwayUniforms {
  uTime: { value: number };
  uSwayStrength: { value: number };
  uMaxHeight: { value: number };
  uFlowDir?: { value: THREE.Vector2 }; // 過濾器水流方向（預設由右往左前慢流）
  uEnableAO?: { value: number }; // 1 = 開啟底部 AO 壓暗
  uBacklightStrength?: { value: number }; // 上方 LED 穿透薄葉片的黃綠背光透射強度
}

/**
 * 照片級水下水草 Shader：
 * - Vertex：模擬過濾器水流方向緩慢擺動，越靠近葉尖與植株頂部擺幅越大，相位依實例位置隨機錯開
 * - Fragment：底部 AO 自然變暗 ＋ 上方 LED 背光透射（葉緣與薄葉處泛黃綠透光）
 */
export function applyPlantSwayShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: PlantSwayUniforms,
  isHanging = false
) {
  const flowDirUniform = uniforms.uFlowDir ?? { value: new THREE.Vector2(-0.88, 0.32) };
  const aoUniform = uniforms.uEnableAO ?? { value: isHanging ? 0.2 : 1.0 };
  const backlightUniform = uniforms.uBacklightStrength ?? { value: 0.34 };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSwayStrength = uniforms.uSwayStrength;
    shader.uniforms.uMaxHeight = uniforms.uMaxHeight;
    shader.uniforms.uFlowDir = flowDirUniform;
    shader.uniforms.uEnableAO = aoUniform;
    shader.uniforms.uBacklightStrength = backlightUniform;

    const heightNormExpr = isHanging
      ? 'clamp(1.0 - abs(refPos.y) / max(0.08, uMaxHeight), 0.0, 1.0)'
      : 'clamp(refPos.y / max(0.08, uMaxHeight), 0.0, 1.0)';
    const swayFlexExpr = isHanging
      ? 'clamp(abs(refPos.y) / max(0.08, uMaxHeight), 0.0, 1.0)'
      : 'clamp(refPos.y / max(0.08, uMaxHeight), 0.0, 1.0)';

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSwayStrength;
        uniform float uMaxHeight;
        uniform vec2 uFlowDir;
        varying float vPlantHeightNorm;
        varying float vLeafTip;
        varying float vLeafEdge;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 refPos = transformed;
        float instSeed = 0.0;
        #ifdef USE_INSTANCING
          vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          refPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          instSeed = fract(sin(dot(instOrigin.xz * 17.3 + instOrigin.y * 9.1, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
        #else
          instSeed = fract(sin(dot(transformed.xz * 7.1, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
        #endif

        float hNorm = ${heightNormExpr};
        float flexHeight = pow(${swayFlexExpr}, 1.35);
        #ifdef USE_UV
          float tipFactor = clamp(uv.x, 0.0, 1.0);
          float edgeFactor = abs(uv.y - 0.5) * 2.0;
        #else
          float tipFactor = flexHeight;
          float edgeFactor = 0.35;
        #endif

        vPlantHeightNorm = hNorm;
        vLeafTip = tipFactor;
        vLeafEdge = edgeFactor;

        // 越靠近葉尖與高處幅度越大，緩慢水流方向偏擺＋柔順微顫
        float tipWeight = pow(tipFactor, 1.5) * 0.65 + flexHeight * 0.55;
        float slowCurrent = sin(uTime * 1.05 + refPos.x * 2.4 + refPos.z * 1.9 + instSeed);
        float microFlutter = sin(uTime * 2.35 - refPos.x * 4.1 + refPos.y * 3.5 + instSeed * 1.7) * 0.28;
        float drift = (0.35 + slowCurrent * 0.65 + microFlutter) * uSwayStrength * tipWeight;

        transformed.x += uFlowDir.x * drift;
        transformed.z += uFlowDir.y * drift + microFlutter * uSwayStrength * tipWeight * 0.45;
        transformed.y -= abs(drift) * 0.14;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uEnableAO;
        uniform float uBacklightStrength;
        varying float vPlantHeightNorm;
        varying float vLeafTip;
        varying float vLeafEdge;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// 1) 底部環境遮蔽（AO）：靠近底砂根部自然壓暗
        float bottomAO = mix(1.0, mix(0.54, 1.0, smoothstep(0.0, 0.48, vPlantHeightNorm)), uEnableAO);
        gl_FragColor.rgb *= bottomAO;

        // 2) 上方 LED 背光透射：薄葉邊緣與新葉尖端透出柔和黃綠光感
        float translucentMask = smoothstep(0.2, 0.95, vLeafTip * 0.6 + vLeafEdge * 0.55) * (0.45 + 0.55 * vPlantHeightNorm);
        vec3 warmLeafGlow = vec3(0.42, 0.62, 0.12) * translucentMask * uBacklightStrength;
        gl_FragColor.rgb += warmLeafGlow * 0.48;
        #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => `plant-photoreal-sway-${isHanging ? 'hang' : 'grow'}`;
  material.needsUpdate = true;
}

export interface HornwortShaderUniforms {
  uTime: { value: number };
  uSwayStrength: { value: number };
  uFlowDir: { value: THREE.Vector2 };
  uFloatBandY: { value: number }; // 局部座標 y 高於此值視為漂浮段（隨水面微幅起伏）
  uBacklightStrength: { value: number };
}

/**
 * 金魚藻（Ceratophyllum demersum）專屬著色器：
 * - 頂點著色器：過濾器水流緩慢擺動（離莖越遠 uv.x 與越靠近頂端擺幅越大、每株相位隨機）＋漂浮段隨水面輕微上下起伏
 * - 片段著色器：輪生密集核心 AO（越近莖軸越暗）＋上方 LED 背光透射黃綠光感
 */
export function applyHornwortShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: HornwortShaderUniforms,
  isLeaf: boolean
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSwayStrength = uniforms.uSwayStrength;
    shader.uniforms.uFlowDir = uniforms.uFlowDir;
    shader.uniforms.uFloatBandY = uniforms.uFloatBandY;
    shader.uniforms.uBacklightStrength = uniforms.uBacklightStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSwayStrength;
        uniform vec2 uFlowDir;
        uniform float uFloatBandY;
        varying float vLeafDist;
        varying float vWorldDepthFade;
        varying float vTipHighlight;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 localRef = transformed;
        float plantPhase = 0.0;
        #ifdef USE_INSTANCING
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          localRef = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          // 依植株區域分群相位，讓同叢內鄰近節點協同擺動、不同株不同步
          plantPhase = fract(sin(dot(floor(instPos.xz * 2.5 + 0.5), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
          plantPhase += fract(sin(dot(instPos.xyz * 7.3, vec3(39.346, 11.135, 27.193))) * 14375.5453) * 0.65;
        #else
          plantPhase = fract(sin(dot(floor(transformed.xz * 2.5 + 0.5), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
        #endif

        // uv.x = 0（莖基部）→ 1（細葉尖端），uv.y = 節點在莖上的生長進度（0=老基部，1=狐狸尾頂端）
        #ifdef USE_UV
          float leafReach = ${isLeaf ? 'clamp(uv.x, 0.0, 1.0)' : '0.18'};
        #else
          float leafReach = 0.35;
        #endif

        // 局部座標 y = 0 為水面下 6mm，y = -2.0 為底砂面
        float topProximity = clamp((localRef.y + 2.05) / 2.05, 0.0, 1.0);
        // 越靠近水面（漂浮段）與越靠近葉尖，擺動幅度越大
        float swayAmp = uSwayStrength * (0.28 + pow(topProximity, 1.45) * 0.72) * (0.38 + pow(leafReach, 1.35) * 0.85);

        float waveMain = sin(uTime * 0.92 + localRef.x * 2.1 + localRef.z * 1.7 + plantPhase);
        float waveFine = sin(uTime * 2.15 - localRef.x * 3.8 + localRef.y * 3.2 + plantPhase * 1.4) * 0.26;
        float drift = (0.30 + waveMain * 0.70 + waveFine) * swayAmp;

        // 漂浮段（接近水面）隨水波輕微上下起伏
        float floatMask = smoothstep(uFloatBandY - 0.35, uFloatBandY + 0.25, localRef.y);
        float surfaceBob = sin(uTime * 1.35 + localRef.x * 3.2 - localRef.z * 2.4 + plantPhase) * 0.016 * floatMask;

        transformed.x += uFlowDir.x * drift;
        transformed.z += uFlowDir.y * drift + waveFine * swayAmp * 0.45;
        transformed.y += surfaceBob - abs(drift) * 0.10;

        vLeafDist = leafReach;
        vWorldDepthFade = topProximity;
        vTipHighlight = leafReach * (0.45 + 0.55 * topProximity);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uBacklightStrength;
        varying float vLeafDist;
        varying float vWorldDepthFade;
        varying float vTipHighlight;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// 1) 輪生密集處 AO：靠近莖軸交會處自然壓暗，讓狐狸尾與瓶刷具有立體層次
        float whorlCoreAO = mix(0.56, 1.0, smoothstep(0.0, 0.62, vLeafDist));
        // 下段水域光線略弱
        float depthAO = mix(0.76, 1.0, smoothstep(0.0, 0.75, vWorldDepthFade));
        gl_FragColor.rgb *= whorlCoreAO * depthAO;

        // 2) 頂光穿過細葉的柔和黃綠透光感
        vec3 translucentGlow = vec3(0.46, 0.68, 0.14) * pow(clamp(vTipHighlight, 0.0, 1.0), 1.35) * uBacklightStrength;
        gl_FragColor.rgb += translucentGlow * 0.42;
        #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => `hornwort-photoreal-${isLeaf ? 'leaf' : 'stem'}`;
  material.needsUpdate = true;
}

/**
 * 真實 GLSL 干涉波紋焦散著色器（非圓圈貼圖，柔和自然的水波折射光網）
 */
export function createCausticsShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#9be7f5') },
      uIntensity: { value: 0.24 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;

      float causticPattern(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        float inten = 0.045;
        for (int n = 0; n < 4; n++) {
          float fn = float(n + 1);
          vec2 q = i + vec2(
            cos(t * 0.55 - i.x * 1.3 + fn) + sin(t * 0.42 + i.y * 1.5),
            sin(t * 0.48 - i.y * 1.4) + cos(t * 0.36 + i.x * 1.2 + fn)
          );
          c += 1.0 / length(vec2(p.x / (sin(q.x + t * 0.4) / inten), p.y / (cos(q.y + t * 0.35) / inten)));
          i = q * 0.65;
        }
        c /= 4.0;
        c = 1.15 - pow(c, 1.35);
        return clamp(pow(abs(c), 6.5), 0.0, 1.0);
      }

      void main() {
        vec2 uv = vUv * vec2(7.0, 4.5);
        float c1 = causticPattern(uv, uTime * 0.85);
        float c2 = causticPattern(uv * 1.25 + vec2(2.3, 1.7), -uTime * 0.65);
        float val = clamp((c1 + c2) * 0.6, 0.0, 1.0);

        // 邊緣柔化，避免切齊玻璃產生生硬邊界
        float edgeX = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float edgeY = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float alpha = val * edgeX * edgeY * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * 真實 GLSL 水中體積光束（God Rays / 頂部 LED 丁達爾光柱）
 */
export function createGodRayShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#c7f2ff') },
      uOpacity: { value: 0.14 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        // 多道柔和斜向光束隨水波微微明暗浮動
        float xShift = vUv.x + (1.0 - vUv.y) * 0.12;
        float rays =
          0.5 + 0.5 * sin(xShift * 19.0 + uTime * 0.7) *
          (0.6 + 0.4 * sin(xShift * 31.0 - uTime * 0.55));
        rays = pow(clamp(rays, 0.0, 1.0), 2.2);

        // 上方強、下方柔和消散，左右柔邊
        float verticalFade = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float horizFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float alpha = rays * verticalFade * horizFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}
