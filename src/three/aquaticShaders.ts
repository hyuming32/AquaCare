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
}

/**
 * 水草隨水流搖曳 Vertex Shader（支援一般 Mesh 與 InstancedMesh，底部固定、越靠近葉梢擺幅越大）
 */
export function applyPlantSwayShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: PlantSwayUniforms,
  isHanging = false
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSwayStrength = uniforms.uSwayStrength;
    shader.uniforms.uMaxHeight = uniforms.uMaxHeight;

    const factorExpr = isHanging
      ? 'clamp(abs(transformed.y) / max(0.05, uMaxHeight), 0.0, 1.0)'
      : 'clamp(transformed.y / max(0.05, uMaxHeight), 0.0, 1.0)';

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSwayStrength;
        uniform float uMaxHeight;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 refPos = transformed;
        #ifdef USE_INSTANCING
          refPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        float flex = pow(${factorExpr}, 1.45);
        float flow1 = sin(uTime * 1.45 + refPos.x * 3.1 + refPos.z * 2.3);
        float flow2 = cos(uTime * 2.15 + refPos.x * 5.2 - refPos.z * 3.7) * 0.4;
        float sway = (flow1 + flow2) * uSwayStrength * flex;
        transformed.x += sway;
        transformed.z += sway * 0.55;`
      );
  };
  material.customProgramCacheKey = () => `plant-sway-${isHanging ? 'hang' : 'grow'}`;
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
