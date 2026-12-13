/**
 * js/models.js
 * Hệ thống dựng hình 3D sắc nét hoàn toàn bằng code (Procedural 3D Models & Arena):
 * - Đấu trường lôi đài bát giác lơ lửng giữa biển mây, lát đá ngọc khắc pháp trận phát sáng,
 *   8 cột đá cổ chạm phù văn, đèn lồng linh khí và bầu trời đổi màu động.
 * - Nhân vật 3D Thực Thể Bóng Tối & Lửa Hắc Ảnh (Living 3D Shadow-Flame Entity):
 *   + Toàn bộ cơ thể 3D đa khớp liền thành 1 khối bóng tối đồng nhất (Unified Shadow-Mass Shader):
 *     lõi đen sâu ánh sắc nguyên tố + vân khói bóng tối cuộn dọc cơ thể + viền Fresnel bập bùng sắc nét,
 *     đôi mắt 3D phát linh quang và đuôi khăn choàng tan thành khói lửa.
 *   + Hệ thống ngọn lửa bóng tối cùng màu với cơ thể tỏa ra đa tầng:
 *     1) Lớp áo lửa 3D khối (Volumetric Shadow-Flame Shrouds) bao quanh thân, vai, cánh tay, cổ chân & mặt đất.
 *     2) 120 ngọn lửa bóng tối GPU (Analytical Flame-Tongue Shader, 1 draw call) bốc lên trực tiếp từ các khớp
 *        chuyển động và để lại vệt lửa bóng tối theo quán tính khi chạy, lướt, xoay người ra chiêu.
 *     3) Tàn lửa linh khí siêu mảnh tạo điểm nhấn tương phản nổi bật trên cả nền sáng lẫn bầu trời đêm.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  // Bộ đệm texture procedural để tránh vẽ lại nhiều lần và tiết kiệm VRAM
  const _texCache = {};

  function hexToRgb(hexInt) {
    return {
      r: (hexInt >> 16) & 255,
      g: (hexInt >> 8) & 255,
      b: hexInt & 255,
    };
  }

  function hexToRgbStr(hexInt, alpha) {
    const { r, g, b } = hexToRgb(hexInt);
    return typeof alpha === 'number'
      ? `rgba(${r},${g},${b},${alpha})`
      : `rgb(${r},${g},${b})`;
  }

  function mixHexColor(hexA, hexB, factor) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const r = Math.round(a.r + (b.r - a.r) * factor);
    const g = Math.round(a.g + (b.g - a.g) * factor);
    const bl = Math.round(a.b + (b.b - a.b) * factor);
    return (r << 16) | (g << 8) | bl;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutBack(t) {
    const x = clamp(t, 0, 1);
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  /**
   * Bảng màu thân thể & hào quang theo Vai Trò / Nguyên Tố
   */
  function getShadowPalette(elemCfg, role) {
    if (role === 'dps') {
      const id = elemCfg.id;
      if (id === 'fire') {
        return {
          coreHex: 0x260604,
          midHex: 0x701507,
          rimHex: 0xff5a1f,
          edgeFlameHex: 0xff3b0a,
          additiveAura: true,
        };
      }
      if (id === 'lightning') {
        // Hệ Lôi: cơ thể màu đen tím (dark purple-black) sắc nét
        return {
          coreHex: 0x080312,
          midHex: 0x240b4a,
          rimHex: 0xa66eff,
          edgeFlameHex: 0x6224cc,
          additiveAura: false,
        };
      }
      if (id === 'water') {
        // Hệ Thủy: toàn bộ cơ thể màu xanh nước biển rực rỡ
        return {
          coreHex: 0x083b7a,
          midHex: 0x1076cc,
          rimHex: 0x6beeff,
          edgeFlameHex: 0x1d9bff,
          additiveAura: false,
        };
      }
      if (id === 'wood') {
        return {
          coreHex: 0x0b301e,
          midHex: 0x186640,
          rimHex: 0x7effb4,
          edgeFlameHex: 0x34d97b,
          additiveAura: false,
        };
      }
      if (id === 'ice') {
        return {
          coreHex: 0x183c57,
          midHex: 0x3e82ad,
          rimHex: 0xdff8ff,
          edgeFlameHex: 0x99e8ff,
          additiveAura: false,
        };
      }
    }
    const coreHex = mixHexColor(0x030407, elemCfg.robeSecondary, 0.14);
    const midHex = mixHexColor(0x090c14, elemCfg.robePrimary, 0.24);
    const rimHex = mixHexColor(0x1b2336, elemCfg.colorInt, 0.56);
    const edgeFlameHex = mixHexColor(0x111726, elemCfg.colorInt, 0.48);
    return { coreHex, midHex, rimHex, edgeFlameHex, additiveAura: false };
  }

  // ============================================================================
  // SHADER THỰC THỂ BÓNG TỐI 1 KHỐI & LỬA BÓNG TỐI CÙNG MÀU (GLSL)
  // ============================================================================

  /**
   * Shader cơ thể 1 khối liền mạch (Unified Body Shader)
   */
  function createShadowBodyMaterial(elemCfg, opts) {
    const o = opts || {};
    const pal = getShadowPalette(elemCfg, o.role);
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCoreColor: { value: new THREE.Color(pal.coreHex) },
        uMidColor: { value: new THREE.Color(pal.midHex) },
        uRimColor: { value: new THREE.Color(pal.rimHex) },
        uBuffMix: { value: 0 },
        uTipFade: { value: o.tipFade ? 1.0 : 0.0 },
        uRimStrength: { value: typeof o.rimStrength === 'number' ? o.rimStrength : 0.78 },
      },
      transparent: !!o.tipFade,
      depthWrite: !o.tipFade,
      side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      vertexShader: `
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCoreColor;
        uniform vec3 uMidColor;
        uniform vec3 uRimColor;
        uniform float uBuffMix;
        uniform float uTipFade;
        uniform float uRimStrength;

        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 N = normalize(vViewNormal);
          vec3 V = normalize(vViewDir);
          float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

          // Luồng khói lửa bóng tối cuộn dọc từ dưới lên khắp bề mặt cơ thể
          vec2 flowUv = vec2(vWorldPos.x * 2.4 + vWorldPos.z * 2.4, vWorldPos.y * 3.2 - uTime * 2.9);
          float n1 = noise2D(flowUv);
          float n2 = noise2D(flowUv * 2.15 - vec2(uTime * 0.4, uTime * 2.1));
          float shadowNoise = n1 * 0.62 + n2 * 0.38;

          // Giữ toàn bộ cơ thể là 1 khối bóng tối liền mạch, chỉ nổi nhẹ khối 3D
          float subtleDepth = clamp(N.y * 0.5 + 0.5, 0.0, 1.0) * 0.14;
          vec3 baseCol = mix(uCoreColor, uMidColor, subtleDepth + shadowNoise * 0.12);

          // Viền Fresnel lửa bóng tối bập bùng quanh đường viền 3D
          float rimPow = pow(1.0 - ndotv, 2.55);
          float rimFlicker = 0.65 + shadowNoise * 0.72;
          vec3 activeRim = mix(uRimColor, vec3(1.0, 0.24, 0.05), uBuffMix);
          vec3 col = mix(baseCol, activeRim, clamp(rimPow * rimFlicker * uRimStrength, 0.0, 0.90));

          // Khi nhận Buff ATK: lõi bóng tối bừng mạch lửa đỏ thẫm
          col += vec3(0.90, 0.14, 0.03) * uBuffMix * (0.14 + shadowNoise * 0.24);

          float alpha = 1.0;
          if (uTipFade > 0.5) {
            float dissolve = smoothstep(1.02, 0.38, vUv.y + (shadowNoise - 0.5) * 0.34);
            alpha = dissolve;
            if (alpha < 0.04) discard;
          }
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  /**
   * Shader lớp áo lửa bóng tối 3D (Volumetric Shadow-Flame Aura Shroud)
   * Dùng NormalBlending để hiển thị NGỌN LỬA ĐEN / BÓNG TỐI THẬT SỰ cùng màu cơ thể!
   */
  function createShadowFlameAuraMaterial(elemCfg, opts) {
    const o = opts || {};
    const pal = getShadowPalette(elemCfg, o.role);
    const useAdd = !!pal.additiveAura || !!o.additive;
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCoreColor: { value: new THREE.Color(pal.coreHex) },
        uEdgeColor: { value: new THREE.Color(pal.edgeFlameHex) },
        uBuffMix: { value: 0 },
        uOpacity: { value: typeof o.opacity === 'number' ? o.opacity : 0.86 },
        uSpeed: { value: typeof o.speed === 'number' ? o.speed : 3.2 },
        uFreqX: { value: typeof o.freqX === 'number' ? o.freqX : 5.5 },
        uFreqY: { value: typeof o.freqY === 'number' ? o.freqY : 2.6 },
        uSwayAmp: { value: typeof o.swayAmp === 'number' ? o.swayAmp : 0.075 },
        uWindVec: { value: new THREE.Vector3(0, 0, 0) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: useAdd ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uSwayAmp;
        uniform vec3 uWindVec;
        varying vec2 vUv;
        varying float vViewRim;

        void main() {
          vUv = uv;
          vec3 p = position;
          float h = clamp(uv.y, 0.0, 1.0);
          float bend = h * h;

          // Uốn lượn như lưỡi lửa bốc lên cao
          float waveX = sin(p.y * 6.5 - uTime * (uSpeed * 2.1) + p.z * 4.0) * uSwayAmp * bend;
          float waveZ = cos(p.y * 5.8 - uTime * (uSpeed * 1.9) + p.x * 4.0) * uSwayAmp * bend;
          p.x += waveX + uWindVec.x * bend;
          p.z += waveZ + uWindVec.z * bend;
          p.y += sin(uv.x * 12.566 + uTime * 4.5) * 0.025 * h;

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vec3 N = normalize(normalMatrix * normal);
          vec3 V = normalize(-mvPos.xyz);
          vViewRim = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);

          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCoreColor;
        uniform vec3 uEdgeColor;
        uniform float uBuffMix;
        uniform float uOpacity;
        uniform float uSpeed;
        uniform float uFreqX;
        uniform float uFreqY;

        varying vec2 vUv;
        varying float vViewRim;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.54 * noise2D(p);
          v += 0.30 * noise2D(p * 2.07 + vec2(1.7, -uTime * 0.6));
          v += 0.16 * noise2D(p * 4.12 + vec2(-2.3, -uTime * 1.1));
          return v;
        }

        void main() {
          // Tạo nhiều lưỡi lửa bóng tối liếm lên trên, tự nối liền quanh chu vi uv.x
          float angle = vUv.x * 6.2831853;
          vec2 cylCoord = vec2(cos(angle) * 1.35 + sin(angle) * 0.65, vUv.y * uFreqY - uTime * uSpeed);
          float n1 = fbm(cylCoord * vec2(uFreqX * 0.45, 1.0));
          float n2 = fbm(vec2(sin(angle) * 1.45 - cos(angle) * 0.55, vUv.y * uFreqY * 1.65 - uTime * uSpeed * 1.35));
          float n = n1 * 0.62 + n2 * 0.38;

          // Thu nhọn thành các ngọn lửa sắc khi càng lên cao (vUv.y -> 1.0)
          float threshold = 0.24 + vUv.y * 0.58;
          float flameShape = smoothstep(threshold - 0.12, threshold + 0.14, n + (1.0 - vUv.y) * 0.28);

          // Làm mềm nhẹ chân lửa & vuốt tan mượt ở đỉnh
          float verticalMask = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float alpha = flameShape * verticalMask * uOpacity;
          if (alpha < 0.03) discard;

          // Lõi ngọn lửa cùng màu đen bóng tối với cơ thể, viền ngoài ánh khói nguyên tố sắc nét
          float coreFactor = smoothstep(0.28, 0.78, flameShape);
          vec3 edgeCol = mix(uEdgeColor, vec3(1.0, 0.26, 0.05), uBuffMix);
          vec3 col = mix(edgeCol, uCoreColor, coreFactor);
          col = mix(col, edgeCol * 1.25, vViewRim * 0.35 * (1.0 - coreFactor * 0.6));

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  /**
   * Shader vòng bóng tối xoáy cuộn dưới chân nhân vật (Shadow Vortex Ground Pool)
   */
  function createShadowPoolMaterial(elemCfg, role) {
    const pal = getShadowPalette(elemCfg, role);
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCoreColor: { value: new THREE.Color(pal.coreHex) },
        uEdgeColor: { value: new THREE.Color(pal.edgeFlameHex) },
        uBuffMix: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCoreColor;
        uniform vec3 uEdgeColor;
        uniform float uBuffMix;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float swirl = noise2D(vec2(ang * 2.5 + uTime * 1.4, r * 4.5 - uTime * 1.8));
          float swirl2 = noise2D(vec2(ang * 4.0 - uTime * 1.9, r * 6.5 - uTime * 2.2));
          float n = swirl * 0.6 + swirl2 * 0.4;

          float mask = smoothstep(0.96, 0.34, r + (n - 0.5) * 0.34);
          float alpha = mask * 0.82;
          if (alpha < 0.03) discard;

          vec3 edgeCol = mix(uEdgeColor, vec3(1.0, 0.24, 0.04), uBuffMix);
          vec3 col = mix(edgeCol, uCoreColor, smoothstep(0.25, 0.72, mask));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  /**
   * Hệ thống 120 ngọn lửa bóng tối GPU (1 Draw Call, Analytical Flame-Tongue SDF)
   * Lưỡi lửa uốn cong sắc nét, lõi tối cùng màu cơ thể + viền khói sáng nhẹ, bốc lên từ mọi khớp cơ thể!
   */
  function createShadowFlameWispSystem(elemCfg, count, opts) {
    const o = opts || {};
    const pal = getShadowPalette(elemCfg, o.role);
    const coreColor = o.coreHex !== undefined ? o.coreHex : pal.coreHex;
    const edgeColor = o.edgeHex !== undefined ? o.edgeHex : pal.rimHex;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      seeds[i] = Math.random();
      sizes[i] = 0.4;
      alphas[i] = 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uCoreColor: { value: new THREE.Color(coreColor) },
        uEdgeColor: { value: new THREE.Color(edgeColor) },
        uBuffMix: { value: 0 },
        uMode: { value: o.mode !== undefined ? o.mode : 2 },
      },
      transparent: true,
      depthWrite: false,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aSeed;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vSeed;

        void main() {
          vAlpha = aAlpha;
          vSeed = aSeed;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.2, -mvPosition.z);
          gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / dist), 2.0, 140.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCoreColor;
        uniform vec3 uEdgeColor;
        uniform float uBuffMix;
        uniform float uMode; // 0 = lưỡi lửa thật (hệ Hỏa), 1 = âm khí sương lạnh (hệ Băng), 2 = lửa bóng tối màu nguyên tố
        varying float vAlpha;
        varying float vSeed;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
          return v;
        }

        void main() {
          if (vAlpha <= 0.01) discard;
          float fy = 1.0 - gl_PointCoord.y;
          float fx = gl_PointCoord.x - 0.5;
          float phase = vSeed * 6.2831853;
          vec2 nUv = vec2(fx * 3.2 + vSeed * 17.0, fy * 2.6 - uTime * 2.4 - vSeed * 9.0);

          if (uMode > 0.5 && uMode < 1.5) {
            // Âm khí: búi sương mềm, mép bị gió xé vụn bằng nhiễu
            vec2 c = gl_PointCoord - 0.5;
            float r = length(c) * 2.0;
            float n = fbm(c * 3.5 + vec2(vSeed * 11.0, uTime * 0.35));
            float d = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.7);
            float a = d * vAlpha * (0.55 + 0.45 * n);
            if (a < 0.02) discard;
            vec3 col = mix(uEdgeColor, uCoreColor, smoothstep(0.25, 0.9, d * n * 1.6));
            gl_FragColor = vec4(col, a * 0.75);
            return;
          }

          // Lưỡi lửa: thân giọt nước, uốn chữ S theo nhiễu, mép bị nhiễu ăn mòn
          float n1 = fbm(nUv);
          float sway = (sin(fy * 5.0 - uTime * 7.5 + phase) * 0.05 + (n1 - 0.5) * 0.16) * fy;
          float x = fx - sway;
          float widthProfile = 0.3 * sin(clamp(fy * 0.92 + 0.06, 0.0, 1.0) * 3.1415926) * (1.0 - 0.62 * fy) + 0.008;
          float baseRound = max(0.0, (0.12 - fy) / 0.12);
          float dist = length(vec2(x / max(0.02, widthProfile), baseRound));
          float body = 1.0 - dist;
          float n2 = fbm(nUv * 2.1 + 3.7);
          body -= (n2 - 0.35) * (0.3 + 0.9 * fy);
          float density = smoothstep(0.0, 0.42, body) * smoothstep(0.0, 0.08, fy);
          float a = density * vAlpha;
          if (a < 0.02) discard;

          // Nhiệt độ: lõi đáy nóng nhất, nguội dần lên đỉnh và ra mép
          float heat = clamp(body * 1.15 * (1.0 - fy * 0.9), 0.0, 1.0);
          vec3 col;
          if (uMode < 0.5) {
            vec3 smoke = vec3(0.16, 0.03, 0.01);
            vec3 red = vec3(0.92, 0.14, 0.02);
            vec3 orange = vec3(1.0, 0.48, 0.08);
            vec3 hot = vec3(1.0, 0.9, 0.62);
            col = mix(smoke, red, smoothstep(0.0, 0.15, heat));
            col = mix(col, orange, smoothstep(0.2, 0.5, heat));
            col = mix(col, hot, smoothstep(0.68, 1.0, heat));
            col *= 0.85;
            col *= 1.0 + smoothstep(0.75, 1.0, heat) * 0.55; // HDR nhẹ cho bloom ở lõi
            col = mix(col, vec3(1.0, 0.85, 0.3) * 1.6, uBuffMix * smoothstep(0.4, 1.0, heat));
          } else {
            vec3 edgeCol = mix(uEdgeColor, vec3(1.0, 0.25, 0.05), uBuffMix);
            col = mix(edgeCol, uCoreColor, smoothstep(0.2, 0.75, heat));
          }
          gl_FragColor = vec4(col, a);
        }
      `,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, geo, mat, positions, sizes, alphas, count };
  }

  /**
   * Tạo vân đá ngọc bát giác có khắc pháp trận phát sáng ở tâm sân
   */
  function createArenaFloorTexture() {
    if (_texCache.arenaFloor) return _texCache.arenaFloor;

    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.52);
    bgGrad.addColorStop(0, '#183c47');
    bgGrad.addColorStop(0.45, '#112a36');
    bgGrad.addColorStop(0.82, '#0b1c26');
    bgGrad.addColorStop(1, '#07121a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    for (let i = 0; i < 48; i++) {
      ctx.beginPath();
      let x = (Math.sin(i * 19.3) * 0.5 + 0.5) * size;
      let y = (Math.cos(i * 7.7) * 0.5 + 0.5) * size;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += Math.sin(i * 3.1 + s * 1.9) * 85;
        y += Math.cos(i * 2.3 + s * 2.4) * 85;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(110, 235, 215, 0.06)' : 'rgba(230, 194, 122, 0.05)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    [130, 225, 330, 430, 485].forEach((r, idx) => {
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = idx >= 3 ? 'rgba(230, 194, 122, 0.45)' : 'rgba(90, 232, 216, 0.30)';
      ctx.lineWidth = idx === 4 ? 6 : 2.2;
      ctx.stroke();
    });

    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 115, Math.sin(a) * 115);
      ctx.lineTo(Math.cos(a) * 480, Math.sin(a) * 480);
      ctx.strokeStyle = 'rgba(230, 194, 122, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 215);
    glow.addColorStop(0, 'rgba(90, 232, 216, 0.38)');
    glow.addColorStop(0.55, 'rgba(230, 194, 122, 0.16)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 215, 0, Math.PI * 2);
    ctx.fill();

    [68, 112, 168, 196].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(90, 232, 216, 0.85)' : 'rgba(240, 206, 130, 0.80)';
      ctx.lineWidth = idx === 2 ? 3.5 : 2;
      ctx.stroke();
    });

    for (let offset = 0; offset < 2; offset++) {
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + (offset * Math.PI) / 4;
        const px = Math.cos(a) * 166;
        const py = Math.sin(a) * 166;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = offset === 0 ? 'rgba(230, 194, 122, 0.76)' : 'rgba(90, 232, 216, 0.68)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 232, 166, 0.88)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -182);
      ctx.beginPath();
      ctx.moveTo(-7, -6);
      ctx.lineTo(7, -6);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 7);
      if (i % 2 === 0) {
        ctx.moveTo(-5, 1);
        ctx.lineTo(5, 1);
      } else {
        ctx.moveTo(-6, 5);
        ctx.lineTo(6, -1);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(130, 255, 240, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    _texCache.arenaFloor = tex;
    return tex;
  }

  /**
   * Tạo texture vòng tròn ma pháp xoay sắc nét (dùng cho tâm sân & Buff ATK Q)
   */
  function createMagicCircleTexture() {
    if (_texCache.magicCircle) return _texCache.magicCircle;

    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.translate(c, c);

    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 240);
    grad.addColorStop(0, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 240, 0, Math.PI * 2);
    ctx.fill();

    [232, 214, 174, 128, 72].forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = i === 0 || i === 2 ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.68)';
      ctx.lineWidth = i === 0 ? 5 : 2.5;
      ctx.stroke();
    });

    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3 + (s * Math.PI) / 3;
        const x = Math.cos(a) * 172;
        const y = Math.sin(a) * 172;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -194);
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(8, -7);
      ctx.lineTo(0, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    _texCache.magicCircle = tex;
    return tex;
  }

  /**
   * Tạo texture hạt sáng mềm (radial soft glow) cho particles & biển mây
   */
  /** Vân vỏ cây procedural (map + bump): sọc dọc đứt gãy, rãnh sâu, mắt gỗ */
  function createBarkTexture() {
    if (_texCache.bark) return _texCache.bark;
    const W = 128, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7a5a3c';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * W;
      const w = 2 + Math.random() * 6;
      const y0 = Math.random() * H;
      const len = 60 + Math.random() * 260;
      const shade = Math.random() < 0.6 ? 30 + Math.random() * 40 : 140 + Math.random() * 50;
      ctx.strokeStyle = 'rgba(' + shade + ',' + (shade * 0.72) + ',' + (shade * 0.48) + ',0.55)';
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      for (let y = y0; y < y0 + len; y += 16) ctx.lineTo(x + Math.sin(y * 0.05 + i) * 3, y);
      ctx.stroke();
    }
    for (let k = 0; k < 6; k++) {
      const gx = Math.random() * W, gy = Math.random() * H;
      const grd = ctx.createRadialGradient(gx, gy, 1, gx, gy, 10);
      grd.addColorStop(0, 'rgba(25,15,8,0.9)');
      grd.addColorStop(1, 'rgba(25,15,8,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.ellipse(gx, gy, 7, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    _texCache.bark = tex;
    return tex;
  }

  function createSoftGlowTexture() {
    if (_texCache.softGlow) return _texCache.softGlow;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    _texCache.softGlow = tex;
    return tex;
  }

  /**
   * Tạo texture cột đá cổ khắc phù văn phát sáng
   */
  function createPillarRuneTexture() {
    if (_texCache.pillarRune) return _texCache.pillarRune;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1b2733';
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let x = 16; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }

    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + 32;
      ctx.strokeStyle = '#6cf7e6';
      ctx.lineWidth = 3;
      for (let row = 0; row < 8; row++) {
        const cy = 54 + row * 56;
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 12);
        ctx.lineTo(cx + 10, cy - 12);
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx, cy + 14);
        ctx.moveTo(cx - 8, cy + 2);
        ctx.lineTo(cx + 8, cy + 2);
        if ((row + col) % 2 === 0) {
          ctx.moveTo(cx - 8, cy + 14);
          ctx.lineTo(cx + 8, cy + 14);
        }
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#d4aa57';
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillRect(0, 490, 256, 22);

    const tex = new THREE.CanvasTexture(canvas);
    _texCache.pillarRune = tex;
    return tex;
  }

  // ============================================================================
  // CÔNG CỤ ĐIÊU KHẮC CƠ THỂ 1 KHỐI BÓNG TỐI (SHADOW-WARRIOR 3D SCULPTING)
  // ============================================================================

  function createSculptedLathe(profile, radialSegments, opts) {
    const pts = profile.map((p) => new THREE.Vector2(Math.max(0.0005, p[0]), p[1]));
    const geo = new THREE.LatheGeometry(pts, radialSegments || 20);
    const o = opts || {};
    const pos = geo.attributes.position;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanY = Math.max(0.0001, maxY - minY);
    const sx = o.scaleX || 1;
    const sz = o.scaleZ || 1;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * sx;
      const y = pos.getY(i);
      let z = pos.getZ(i) * sz;
      const t = (y - minY) / spanY;

      if (o.xCurve) x *= o.xCurve(t);
      if (o.zScaleCurve) z *= o.zScaleCurve(t);
      if (o.zOffsetCurve) z += o.zOffsetCurve(t);
      if (o.frontBulge && z > 0) {
        const w = z / Math.max(0.001, Math.abs(z) + Math.abs(x) * 0.35);
        z += o.frontBulge(t) * w;
      }
      if (o.backBulge && z < 0) {
        const w = -z / Math.max(0.001, Math.abs(z) + Math.abs(x) * 0.35);
        z -= o.backBulge(t) * w;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  function createTaperedStrandGeo(points, rStart, rEnd, tubularSegs, radialSegs, flatten) {
    const curve = new THREE.CatmullRomCurve3(points);
    const tSegs = tubularSegs || 16;
    const rSegs = radialSegs || 10;
    const flat = typeof flatten === 'number' ? flatten : 0.62;
    const frames = curve.computeFrenetFrames(tSegs, false);

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= tSegs; i++) {
      const u = i / tSegs;
      const p = curve.getPointAt(u);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const taper = Math.pow(1 - u, 0.85);
      const rad = lerp(rEnd, rStart, taper) * (1 + Math.sin(u * Math.PI) * 0.14);

      for (let j = 0; j <= rSegs; j++) {
        const v = (j / rSegs) * Math.PI * 2;
        const cosV = Math.cos(v);
        const sinV = Math.sin(v);
        const vx = p.x + rad * (cosV * N.x + sinV * flat * B.x);
        const vy = p.y + rad * (cosV * N.y + sinV * flat * B.y);
        const vz = p.z + rad * (cosV * N.z + sinV * flat * B.z);
        positions.push(vx, vy, vz);
        uvs.push(j / rSegs, u);
      }
    }

    const row = rSegs + 1;
    for (let i = 0; i < tSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createCurvedPlateGeo(radiusTop, radiusBottom, height, arcAngle, radialSegs) {
    const arc = arcAngle || Math.PI * 0.72;
    const geo = new THREE.CylinderGeometry(
      radiusTop,
      radiusBottom,
      height,
      radialSegs || 14,
      3,
      true,
      -arc * 0.5,
      arc
    );
    geo.computeVertexNormals();
    return geo;
  }

  function createExtrudedBlade(points, depth, bevel) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth || 0.020,
      bevelEnabled: true,
      bevelThickness: bevel || 0.008,
      bevelSize: bevel || 0.007,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -(depth || 0.020) * 0.5);
    return geo;
  }

  /** Tinh thể băng thật: lăng trụ lục giác + chóp nhọn 2 đầu, mặt phẳng phẳng (flat) để bắt sáng từng mặt */
  function createIceCrystalGeo(r, h) {
    const pts = [
      new THREE.Vector2(0.0001, 0),
      new THREE.Vector2(r * 0.8, h * 0.1),
      new THREE.Vector2(r, h * 0.22),
      new THREE.Vector2(r * 0.92, h * 0.72),
      new THREE.Vector2(0.0001, h),
    ];
    const geo = new THREE.LatheGeometry(pts, 6).toNonIndexed();
    geo.computeVertexNormals();
    return geo;
  }

  /** Sương giá procedural: hạt muối băng + vân nứt li ti (dùng cho bump/roughness của giáp & kiếm băng) */
  function createFrostTexture() {
    if (_texCache.frost) return _texCache.frost;
    const S = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const v = 120 + Math.random() * 135;
      ctx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.25 + Math.random() * 0.5) + ')';
      const s = Math.random() < 0.9 ? 1 : 2;
      ctx.fillRect(Math.random() * S, Math.random() * S, s, s);
    }
    ctx.strokeStyle = 'rgba(230,230,230,0.35)';
    for (let k = 0; k < 40; k++) {
      let x = Math.random() * S, y = Math.random() * S;
      ctx.lineWidth = 0.6 + Math.random();
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (Math.random() - 0.5) * 40;
        y += (Math.random() - 0.5) * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    _texCache.frost = tex;
    return tex;
  }

  function createIceMaterials() {
    const frost = createFrostTexture();
    const steel = new THREE.MeshPhysicalMaterial({
      color: 0x8fc0de,
      metalness: 0.88,
      roughness: 0.3,
      roughnessMap: frost,
      bumpMap: frost,
      bumpScale: 0.6,
      clearcoat: 0.7,
      clearcoatRoughness: 0.25,
      emissive: 0x0f3a5a,
      emissiveIntensity: 0.35,
    });
    steel.userData.envIntensity = 1.15;
    const trim = new THREE.MeshPhysicalMaterial({ color: 0xe8f6ff, metalness: 1.0, roughness: 0.16, clearcoat: 1.0 });
    trim.userData.envIntensity = 1.3;
    const crystal = new THREE.MeshPhysicalMaterial({
      color: 0xd6f6ff,
      metalness: 0.0,
      roughness: 0.06,
      transmission: 0.92,
      thickness: 0.18,
      ior: 1.31,
      attenuationColor: new THREE.Color(0x5cc8ff),
      attenuationDistance: 0.25,
      clearcoat: 1.0,
      emissive: 0x2a8fd0,
      emissiveIntensity: 0.4,
      flatShading: true,
    });
    crystal.userData.envIntensity = 1.5;
    const rune = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.25, 1.7) });
    return { steel, trim, crystal, rune };
  }

  /**
   * Lưỡi kiếm sắc thật: quét mặt cắt (1 lưỡi: hình thấu kính vát; 2 lưỡi: hình thoi có sống giữa)
   * dọc sống kiếm cong, mặt phẳng từng mặt (flat) để các đường mài bắt sáng sắc nét.
   * o: { length, width, thickness, baseY, curve, taper, tipStart, doubleEdge, segments }
   * geo.userData.edgeAt(t, outVec) trả điểm trên lưỡi cắt (t: 0 chuôi → 1 mũi).
   */
  function createSharpBladeGeo(o) {
    const L = o.length;
    const segs = o.segments || 36;
    const curve = o.curve || 0;
    const w0 = o.width;
    const th0 = o.thickness;
    const baseY = o.baseY || 0;
    const tipStart = o.tipStart !== undefined ? o.tipStart : 0.84;
    const taper = o.taper !== undefined ? o.taper : 0.3;
    const dbl = !!o.doubleEdge;

    const frame = (t) => {
      let w = w0 * (1 - taper * t);
      if (t > tipStart) w *= Math.sqrt(Math.max(0, (1 - t) / (1 - tipStart)));
      const th = th0 * Math.pow(Math.max(w, 1e-4) / w0, 0.55);
      return { x: curve * t * t, y: baseY + t * L, w, th };
    };
    const section = (t) => {
      const f = frame(t);
      if (dbl) {
        return [
          [f.x + f.w * 0.5, f.y, 0],
          [f.x, f.y, f.th],
          [f.x - f.w * 0.5, f.y, 0],
          [f.x, f.y, -f.th],
        ];
      }
      // lưỡi cắt (+x) · gờ vát trên/dưới · sống kiếm dày (−x)
      return [
        [f.x + f.w * 0.72, f.y, 0],
        [f.x + f.w * 0.08, f.y, f.th],
        [f.x - f.w * 0.28, f.y, f.th * 0.82],
        [f.x - f.w * 0.28, f.y, -f.th * 0.82],
        [f.x + f.w * 0.08, f.y, -f.th],
      ];
    };

    const pos = [];
    const tri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    let prev = section(0);
    const n = prev.length;
    // nắp chuôi
    for (let k = 1; k < n - 1; k++) tri(prev[0], prev[k + 1], prev[k]);
    for (let i = 1; i <= segs; i++) {
      const cur = section(i / segs);
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        tri(prev[k], prev[k2], cur[k2]);
        tri(prev[k], cur[k2], cur[k]);
      }
      prev = cur;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo.userData.edgeAt = (t, out) => {
      const f = frame(t);
      return out.set(f.x + f.w * (dbl ? 0.5 : 0.72), f.y, 0);
    };
    geo.userData.spineAt = (t, out) => {
      const f = frame(t);
      return out.set(f.x, f.y, 0);
    };
    return geo;
  }

  /** Dải phát sáng mảnh bám theo lưỡi cắt (mép kiếm nung đỏ / băng tinh / nước) */
  function createBladeEdgeGlow(bladeGeo, radius, mat, t0, t1) {
    const pts = [];
    const a = t0 !== undefined ? t0 : 0.02;
    const b = t1 !== undefined ? t1 : 0.995;
    for (let i = 0; i <= 24; i++) {
      pts.push(bladeGeo.userData.edgeAt(a + (b - a) * (i / 24), new THREE.Vector3()));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 5, false), mat);
  }

  /**
   * Bộ phát hạt thế giới (world-trailing) dùng chung shader lưỡi lửa/sương nhiễu.
   * spawn(rig, outVec) đặt điểm sinh trong hệ toạ độ local của rig.root; vel(outVec) vận tốc ban đầu.
   */
  function createRigEmitter(elemCfg, count, opts) {
    const sys = createShadowFlameWispSystem(elemCfg, count, opts);
    const state = [];
    for (let i = 0; i < count; i++) {
      state.push({
        life: 0,
        maxLife: 1,
        size: 0.3,
        vel: new THREE.Vector3(),
        born: false,
        delay: Math.random() * (opts.lifeMax || 0.6),
      });
    }
    return {
      sys,
      state,
      spawn: opts.spawn,
      velocity: opts.velocity,
      lifeMin: opts.lifeMin || 0.3,
      lifeMax: opts.lifeMax || 0.6,
      sizeMin: opts.sizeMin || 0.2,
      sizeMax: opts.sizeMax || 0.4,
      alpha: opts.alpha !== undefined ? opts.alpha : 0.8,
      trail: opts.trail !== undefined ? opts.trail : 0.8,
      floorY: opts.floorY,
      floorSpread: opts.floorSpread || 0,
      active: true,
    };
  }

  function createSculptedHelmGeo(radius) {
    const r = radius || 0.132;
    const geo = new THREE.SphereGeometry(r, 28, 22);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const ny = y / r;
      const nx = x / r;
      const nz = z / r;

      x *= 0.88;
      y *= 1.12;
      z *= 1.04;

      if (ny < -0.05) {
        const jawT = smoothstep(-0.05, -0.95, ny);
        x *= 1.0 - jawT * 0.42;
        if (nz > 0) {
          z += jawT * (1 - jawT * 0.7) * r * 0.22 * nz;
          y -= jawT * r * 0.08 * nz;
        } else {
          z *= 1.0 - jawT * 0.28;
        }
      }

      if (nz > 0.2) {
        const centerRidge = Math.exp(-Math.pow(nx / 0.16, 2)) * smoothstep(-0.85, 0.35, ny);
        z += centerRidge * r * 0.09;

        const browRidge = Math.exp(-Math.pow((ny - 0.18) / 0.12, 2)) * Math.exp(-Math.pow(nx / 0.85, 2));
        z += browRidge * r * 0.11;

        const eyeSlot = Math.exp(-Math.pow((ny - 0.02) / 0.09, 2)) * Math.exp(-Math.pow(nx / 0.78, 2));
        z -= eyeSlot * r * 0.10;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Xây dựng toàn bộ Đấu Trường Bát Giác Lơ Lửng, Biển Mây, Cột Đá, Đèn Lồng & Bầu Trời Động
   */
  function createArena(scene) {
    const C = Game.Config.CONSTANTS;
    const DEFAULT_SKY = Game.Config.DEFAULT_SKY;
    const arenaGroup = new THREE.Group();
    scene.add(arenaGroup);

    const hemiLight = new THREE.HemisphereLight(DEFAULT_SKY.ambient, 0x162230, 0.95);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(DEFAULT_SKY.dirLight, 1.72);
    dirLight.position.set(16, 30, 16);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 5;
    dirLight.shadow.camera.far = 90;
    const d = 24;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x88fff0, 1.25);
    rimLight.position.set(-18, 16, -20);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffdfb0, 0.52);
    fillLight.position.set(14, 10, -14);
    scene.add(fillLight);

    const centerGlowLight = new THREE.PointLight(0x5ae8d8, 1.4, 26, 1.7);
    centerGlowLight.position.set(0, 2.2, 0);
    arenaGroup.add(centerGlowLight);

    scene.fog = new THREE.FogExp2(DEFAULT_SKY.fog, 0.0082);

    const skyUniforms = {
      uTopColor: { value: new THREE.Color(DEFAULT_SKY.top) },
      uHorizonColor: { value: new THREE.Color(DEFAULT_SKY.horizon) },
      uTime: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 0.85 + 0.15, 0.0, 1.0);
          float band = smoothstep(0.0, 0.72, h);
          vec3 col = mix(uHorizonColor, uTopColor, band);
          float wave = sin(dir.x * 6.0 + uTime * 0.25) * cos(dir.z * 5.0 - uTime * 0.2);
          col += uHorizonColor * max(0.0, wave) * 0.09 * (1.0 - band);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), skyMat);
    scene.add(skyDome);

    const starCount = 340;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      const rad = 145 + Math.random() * 20;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
      starPositions[i * 3 + 1] = Math.cos(phi) * rad + 10;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xfff5d6,
      size: 1.4,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const floorTex = createArenaFloorTexture();
    const platformGeo = new THREE.CylinderGeometry(C.ARENA_RADIUS, C.ARENA_RADIUS + 0.8, 1.4, 8);
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x162532,
      roughness: 0.62,
      metalness: 0.32,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.30,
      metalness: 0.22,
      emissive: new THREE.Color(0x16424a),
      emissiveMap: floorTex,
      emissiveIntensity: 0.54,
    });
    const platform = new THREE.Mesh(platformGeo, [sideMat, topMat, sideMat]);
    platform.position.y = -0.7;
    platform.rotation.y = Math.PI / 8;
    platform.receiveShadow = true;
    arenaGroup.add(platform);

    const rimGeo = new THREE.TorusGeometry(C.ARENA_RADIUS + 0.08, 0.24, 8, 8);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdab464,
      roughness: 0.28,
      metalness: 0.78,
      emissive: 0x5c3e0d,
      emissiveIntensity: 0.45,
    });
    const rimRing = new THREE.Mesh(rimGeo, rimMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.rotation.z = Math.PI / 8;
    rimRing.position.y = -0.02;
    arenaGroup.add(rimRing);

    const spireMat = new THREE.MeshStandardMaterial({
      color: 0x13202d,
      roughness: 0.88,
      metalness: 0.1,
      flatShading: true,
    });
    const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(C.ARENA_RADIUS * 0.92, 16, 8), spireMat);
    mainSpire.rotation.x = Math.PI;
    mainSpire.rotation.y = Math.PI / 8;
    mainSpire.position.y = -9.4;
    arenaGroup.add(mainSpire);

    const floatingRocks = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const dist = C.ARENA_RADIUS + 8 + (i % 3) * 5;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.9, 0),
        spireMat
      );
      rock.scale.set(1.2, 1.8, 1.0);
      rock.position.set(Math.cos(a) * dist, -4 - (i % 4) * 2.5, Math.sin(a) * dist);
      arenaGroup.add(rock);
      floatingRocks.push({ mesh: rock, baseY: rock.position.y, phase: i * 0.9 });
    }

    const centerCircleTex = createMagicCircleTexture();
    const centerRuneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 11.6),
      new THREE.MeshBasicMaterial({
        map: centerCircleTex,
        color: 0x5ae8d8,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    centerRuneMesh.rotation.x = -Math.PI / 2;
    centerRuneMesh.position.y = 0.03;
    arenaGroup.add(centerRuneMesh);

    const pillarTex = createPillarRuneTexture();
    const pillarMat = new THREE.MeshStandardMaterial({
      map: pillarTex,
      roughness: 0.55,
      metalness: 0.25,
      emissive: new THREE.Color(0x289999),
      emissiveMap: pillarTex,
      emissiveIntensity: 0.55,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xc9a050,
      roughness: 0.32,
      metalness: 0.74,
    });
    const lanternCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const lanternHaloMat = new THREE.MeshBasicMaterial({
      color: 0x5ae8d8,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const lanterns = [];
    const pillarRadius = C.ARENA_RADIUS + 0.95;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * pillarRadius;
      const pz = Math.sin(a) * pillarRadius;

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);
      pillarGroup.lookAt(0, 0, 0);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.85, 6), sideMat);
      base.position.y = 0.42;
      base.castShadow = true;
      base.receiveShadow = true;
      pillarGroup.add(base);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 6.2, 8), pillarMat);
      shaft.position.y = 3.9;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      pillarGroup.add(shaft);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 0.82, 0.65, 6), capMat);
      cap.position.y = 7.3;
      pillarGroup.add(cap);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({
          color: 0x6df5e6,
          emissive: 0x2ec4b6,
          emissiveIntensity: 0.9,
          roughness: 0.15,
          metalness: 0.2,
        })
      );
      crystal.position.y = 8.45;
      pillarGroup.add(crystal);

      const lanternGroup = new THREE.Group();
      lanternGroup.position.set(0, 5.2, 1.45);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.62, 6), lanternCoreMat);
      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 6), capMat);
      topRim.position.y = 0.34;
      const botRim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 6), capMat);
      botRim.position.y = -0.34;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), lanternHaloMat);
      lanternGroup.add(body, topRim, botRim, halo);
      pillarGroup.add(lanternGroup);

      arenaGroup.add(pillarGroup);
      lanterns.push({ lantern: lanternGroup, crystal, phase: i * 0.85 });
    }

    const glowTex = createSoftGlowTexture();
    const cloudMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xbfdcf0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const clouds = [];
    for (let i = 0; i < 68; i++) {
      const sprite = new THREE.Sprite(cloudMat);
      const angle = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 78;
      const y = -16 + Math.random() * 14;
      const scaleX = 18 + Math.random() * 26;
      const scaleY = 7 + Math.random() * 9;
      sprite.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
      sprite.scale.set(scaleX, scaleY, 1);
      arenaGroup.add(sprite);
      clouds.push({ sprite, angle, dist, y, speed: 0.012 + Math.random() * 0.018 });
    }

    const moteCount = 120;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 17;
      motePos[i * 3] = Math.cos(a) * r;
      motePos[i * 3 + 1] = Math.random() * 11;
      motePos[i * 3 + 2] = Math.sin(a) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: glowTex,
      color: 0x7efce0,
      size: 0.42,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spiritMotes = new THREE.Points(moteGeo, moteMat);
    arenaGroup.add(spiritMotes);

    const stormVortex = new THREE.Group();
    stormVortex.position.set(0, 26, 0);
    stormVortex.visible = false;
    const vortexRings = [];
    for (let i = 0; i < 7; i++) {
      const radius = 4.5 + i * 3.6;
      const ringGeo = new THREE.TorusGeometry(radius, 1.05 + i * 0.25, 10, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x130d24 : 0x5c3de0,
        transparent: true,
        opacity: 0.72 - i * 0.07,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = i * 1.1;
      stormVortex.add(ring);
      vortexRings.push(ring);
    }
    const vortexCore = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 5.4, 9, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x99d6ff,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    vortexCore.position.y = -2.2;
    stormVortex.add(vortexCore);
    scene.add(stormVortex);

    const snowCount = 340;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 48;
      snowPos[i * 3 + 1] = Math.random() * 26;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowSystem = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: glowTex,
        color: 0xffffff,
        size: 0.55,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    snowSystem.visible = false;
    scene.add(snowSystem);

    const lavaUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    const lavaMat = new THREE.ShaderMaterial({
      uniforms: lavaUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 0.25 + uTime * 2.2) * cos(p.y * 0.25 - uTime * 1.8) * 0.35;
          p.z += wave;
          vPos = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vec2 p = vPos.xy * 0.16;
          float n1 = sin(p.x * 2.4 + uTime * 1.4) * cos(p.y * 2.1 - uTime * 1.1);
          float n2 = sin((p.x + p.y) * 3.8 - uTime * 2.3) * 0.5;
          float n3 = cos((p.x - p.y) * 5.2 + uTime * 1.8) * 0.25;
          float heat = clamp((n1 + n2 + n3) * 0.5 + 0.52, 0.0, 1.0);
          vec3 crust = vec3(0.18, 0.03, 0.02);
          vec3 magma = vec3(0.95, 0.22, 0.04);
          vec3 goldCore = vec3(1.0, 0.82, 0.22);
          vec3 col = mix(crust, magma, smoothstep(0.22, 0.65, heat));
          col = mix(col, goldCore, smoothstep(0.68, 0.96, heat));
          float distFade = 1.0 - smoothstep(26.0, 58.0, length(vPos.xy));
          gl_FragColor = vec4(col, uOpacity * distFade);
        }
      `,
    });
    const lavaSea = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 48, 48), lavaMat);
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.y = -1.25;
    lavaSea.visible = false;
    scene.add(lavaSea);

    const lavaLight = new THREE.PointLight(0xff5514, 0, 55, 1.4);
    lavaLight.position.set(0, 3.5, 0);
    scene.add(lavaLight);

    const domainState = {
      mode: 'normal',
      timer: 0,
      collapseProgress: 0,
      darkProgress: 0,
      woodProgress: 0,
    };

    function setDomainMode(mode, duration) {
      domainState.mode = mode || 'normal';
      domainState.timer = duration || 0;
    }

    const skyState = {
      target: {
        top: new THREE.Color(DEFAULT_SKY.top),
        horizon: new THREE.Color(DEFAULT_SKY.horizon),
        fog: new THREE.Color(DEFAULT_SKY.fog),
        ambient: new THREE.Color(DEFAULT_SKY.ambient),
        dirLight: new THREE.Color(DEFAULT_SKY.dirLight),
      },
      overrideTimer: 0,
      overridePriority: 0,
      stormTimer: 0,
      snowTimer: 0,
    };

    function _applySkyColors(cfg) {
      const c = cfg || DEFAULT_SKY;
      skyState.target.top.setHex(c.top);
      skyState.target.horizon.setHex(c.horizon);
      skyState.target.fog.setHex(c.fog);
      skyState.target.ambient.setHex(c.ambient);
      skyState.target.dirLight.setHex(c.dirLight);
    }

    function setSkyMood(skyCfg, duration, priority) {
      const cfg = skyCfg || DEFAULT_SKY;
      const dur = duration || 0;
      const prio = typeof priority === 'number' ? priority : 1;

      if (cfg && cfg.stormVortex && dur > 0) {
        skyState.stormTimer = Math.max(skyState.stormTimer, dur);
      }
      if (cfg && cfg.snowfall && dur > 0) {
        skyState.snowTimer = Math.max(skyState.snowTimer, dur);
      }

      if (dur <= 0 || skyState.overrideTimer <= 0 || prio >= skyState.overridePriority) {
        _applySkyColors(cfg);
        skyState.overrideTimer = dur;
        skyState.overridePriority = dur > 0 ? prio : 0;
      }
    }

    function resetSky() {
      _applySkyColors(DEFAULT_SKY);
      skyState.overrideTimer = 0;
      skyState.overridePriority = 0;
      skyState.stormTimer = 0;
      skyState.snowTimer = 0;
      domainState.mode = 'normal';
      domainState.timer = 0;
      domainState.collapseProgress = 0;
      domainState.darkProgress = 0;
      domainState.woodProgress = 0;
      platform.position.y = -0.7;
      platform.visible = true;
      rimRing.position.y = -0.02;
      rimRing.visible = true;
      centerRuneMesh.position.y = 0.03;
      centerRuneMesh.visible = true;
      lavaSea.visible = false;
      lavaUniforms.uOpacity.value = 0;
      lavaLight.intensity = 0;
      topMat.color.setHex(0xffffff);
      topMat.emissiveIntensity = 0.54;
    }

    function update(dt, elapsed) {
      skyUniforms.uTime.value = elapsed;

      if (skyState.overrideTimer > 0) {
        skyState.overrideTimer -= dt;
        if (skyState.overrideTimer <= 0) {
          skyState.overrideTimer = 0;
          skyState.overridePriority = 0;
          _applySkyColors(DEFAULT_SKY);
        }
      }
      if (skyState.stormTimer > 0) skyState.stormTimer = Math.max(0, skyState.stormTimer - dt);
      if (skyState.snowTimer > 0) skyState.snowTimer = Math.max(0, skyState.snowTimer - dt);

      const lerpSpeed = Math.min(1, dt * 3.4);
      skyUniforms.uTopColor.value.lerp(skyState.target.top, lerpSpeed);
      skyUniforms.uHorizonColor.value.lerp(skyState.target.horizon, lerpSpeed);
      scene.fog.color.lerp(skyState.target.fog, lerpSpeed);
      hemiLight.color.lerp(skyState.target.ambient, lerpSpeed);
      dirLight.color.lerp(skyState.target.dirLight, lerpSpeed);
      cloudMat.color.lerp(skyState.target.horizon, lerpSpeed * 0.6);

      centerRuneMesh.rotation.z = elapsed * 0.22;
      centerRuneMesh.material.opacity = 0.30 + Math.sin(elapsed * 2.1) * 0.08;
      centerGlowLight.intensity = 1.2 + Math.sin(elapsed * 2.5) * 0.25;

      for (let i = 0; i < lanterns.length; i++) {
        const item = lanterns[i];
        item.lantern.position.y = 5.2 + Math.sin(elapsed * 1.8 + item.phase) * 0.24;
        item.crystal.position.y = 8.45 + Math.sin(elapsed * 2.2 + item.phase) * 0.28;
        item.crystal.rotation.y = elapsed * 1.1 + item.phase;
      }

      for (let i = 0; i < floatingRocks.length; i++) {
        const r = floatingRocks[i];
        r.mesh.position.y = r.baseY + Math.sin(elapsed * 0.7 + r.phase) * 0.65;
        r.mesh.rotation.y += dt * 0.08;
      }

      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.angle += dt * c.speed;
        c.sprite.position.x = Math.cos(c.angle) * c.dist;
        c.sprite.position.z = Math.sin(c.angle) * c.dist;
      }

      const mp = moteGeo.attributes.position.array;
      for (let i = 0; i < moteCount; i++) {
        mp[i * 3 + 1] += dt * (0.55 + (i % 5) * 0.14);
        if (mp[i * 3 + 1] > 12) mp[i * 3 + 1] = 0.2;
      }
      moteGeo.attributes.position.needsUpdate = true;

      stormVortex.visible = skyState.stormTimer > 0;
      if (stormVortex.visible) {
        stormVortex.rotation.y += dt * 4.2;
        for (let i = 0; i < vortexRings.length; i++) {
          vortexRings[i].rotation.z = elapsed * (3.8 - i * 0.35);
        }
        vortexCore.material.opacity = 0.42 + Math.random() * 0.45;
      }

      snowSystem.visible = skyState.snowTimer > 0;
      if (snowSystem.visible) {
        const sp = snowGeo.attributes.position.array;
        for (let i = 0; i < snowCount; i++) {
          sp[i * 3] += Math.sin(elapsed * 2 + i) * dt * 1.6;
          sp[i * 3 + 1] -= dt * (6.2 + (i % 4) * 1.4);
          if (sp[i * 3 + 1] < 0) sp[i * 3 + 1] = 24 + Math.random() * 4;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      if (domainState.timer > 0) {
        domainState.timer -= dt;
        if (domainState.timer <= 0) {
          domainState.timer = 0;
          domainState.mode = 'normal';
        }
      }
      const wantLava = domainState.mode === 'lava' ? 1 : 0;
      const wantDark = domainState.mode === 'dark_thunder' ? 1 : 0;
      const wantWood = domainState.mode === 'wood_green' ? 1 : 0;
      domainState.collapseProgress += (wantLava - domainState.collapseProgress) * Math.min(1, dt * 4.5);
      domainState.darkProgress += (wantDark - domainState.darkProgress) * Math.min(1, dt * 4.5);
      domainState.woodProgress += (wantWood - domainState.woodProgress) * Math.min(1, dt * 4.5);

      const colP = domainState.collapseProgress;
      if (colP > 0.01) {
        lavaSea.visible = true;
        lavaUniforms.uTime.value = elapsed;
        lavaUniforms.uOpacity.value = Math.min(1, colP * 1.25);
        lavaLight.intensity = colP * 3.4;
        const sinkY = -colP * 14.0;
        platform.position.y = -0.7 + sinkY;
        rimRing.position.y = -0.02 + sinkY;
        centerRuneMesh.position.y = 0.03 + sinkY;
        platform.visible = colP < 0.92;
        rimRing.visible = colP < 0.92;
        centerRuneMesh.visible = colP < 0.85;
      } else {
        lavaSea.visible = false;
        lavaLight.intensity = 0;
        platform.position.y = -0.7;
        rimRing.position.y = -0.02;
        centerRuneMesh.position.y = 0.03;
        platform.visible = true;
        rimRing.visible = true;
        centerRuneMesh.visible = true;
      }

      const darkP = domainState.darkProgress;
      const woodP = domainState.woodProgress;
      const floorShade = 1.0 - darkP * 0.84;
      topMat.color.setRGB(
        floorShade * (1 - woodP * 0.55),
        Math.min(1.25, floorShade * (1 - darkP * 0.15) + woodP * 0.35),
        floorShade * (1 - woodP * 0.45) + darkP * 0.08
      );
      topMat.emissiveIntensity = 0.54 * (1 - darkP * 0.86) + woodP * 0.45;
    }

    return {
      group: arenaGroup,
      stormVortex,
      snowSystem,
      setSkyMood,
      setDomainMode,
      resetSky,
      update,
    };
  }

  /**
   * Tạo vũ khí 3D Hắc Ảnh đồng bộ chất liệu bóng tối với cơ thể (kèm mạch năng lượng sắc lẹm)
   */
  function buildWeaponMesh(weaponType, elemCfg, shadowBodyMat) {
    const group = new THREE.Group();
    const bladeMat = shadowBodyMat || createShadowBodyMaterial(elemCfg, { rimStrength: 0.92 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: elemCfg.colorInt,
      emissive: elemCfg.colorInt,
      emissiveIntensity: 1.65,
      roughness: 0.12,
      metalness: 0.2,
    });

    if (weaponType === 'sword') {
      // Viêm Hoàng Đao: lưỡi cong thép đen tôi lửa, mép lưỡi nung đỏ rực, chắn kiếm đồng, chuôi quấn da
      const steelMat = new THREE.MeshPhysicalMaterial({
        color: 0x2b2421,
        metalness: 0.88,
        roughness: 0.26,
        clearcoat: 0.5,
        clearcoatRoughness: 0.2,
        emissive: 0x3a0700,
        emissiveIntensity: 0.6,
      });
      steelMat.userData.envIntensity = 1.1;
      const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xb4772c, metalness: 1.0, roughness: 0.32 });
      bronzeMat.userData.envIntensity = 1.0;
      const leatherMat = new THREE.MeshStandardMaterial({ color: 0x2a0d07, roughness: 0.72, metalness: 0.05 });
      const moltenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.72, 0.12) });

      const bladeGeo = createSharpBladeGeo({
        length: 1.16, width: 0.15, thickness: 0.019, baseY: 0.25, curve: 0.14, taper: 0.22, tipStart: 0.86, segments: 44,
      });
      const bladeBody = new THREE.Mesh(bladeGeo, steelMat);
      const moltenEdge = createBladeEdgeGlow(bladeGeo, 0.0055, moltenMat, 0.03, 0.992);
      // vân lửa tôi (hamon) chạy dọc thân lưỡi, hơi lùi vào trong lưỡi cắt
      const hamonPts = [];
      const tmpH = new THREE.Vector3();
      for (let i = 0; i <= 30; i++) {
        const t = 0.05 + (i / 30) * 0.8;
        bladeGeo.userData.edgeAt(t, tmpH);
        const sp = bladeGeo.userData.spineAt(t, new THREE.Vector3());
        hamonPts.push(tmpH.clone().lerp(sp, 0.42 + Math.sin(t * 38) * 0.08));
      }
      const hamonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.32, 0.05), transparent: true, opacity: 0.85 });
      const hamonL = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hamonPts), 60, 0.0024, 4), hamonMat);
      hamonL.position.z = 0.013;
      const hamonR = hamonL.clone();
      hamonR.position.z = -0.013;

      // Chắn kiếm (tsuba) hình hoa lửa + vòng habaki đồng
      const tsubaShape = new THREE.Shape();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const r = 0.078 + Math.pow(Math.abs(Math.sin(a * 2.5)), 3) * 0.022;
        const x = Math.cos(a) * r * 1.25;
        const y = Math.sin(a) * r;
        if (i === 0) tsubaShape.moveTo(x, y); else tsubaShape.lineTo(x, y);
      }
      const tsuba = new THREE.Mesh(
        new THREE.ExtrudeGeometry(tsubaShape, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }),
        bronzeMat
      );
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.y = 0.232;
      const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.04), bronzeMat);
      habaki.position.set(0.004, 0.27, 0);

      // Chuôi: lõi + 9 vòng quấn da + bịt chuôi đồng
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.026, 0.44, 16), leatherMat);
      grip.position.y = 0.0;
      grip.scale.z = 0.8;
      for (let w = 0; w < 9; w++) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 6, 18), leatherMat);
        wrap.rotation.x = Math.PI / 2;
        wrap.rotation.y = (w % 2 ? 1 : -1) * 0.28;
        wrap.position.y = -0.19 + w * 0.046;
        wrap.scale.set(1, 0.82, 1);
        group.add(wrap);
      }
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.032, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), bronzeMat);
      pommel.rotation.x = Math.PI;
      pommel.position.y = -0.22;
      const pommelRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 20), bronzeMat);
      pommelRing.rotation.x = Math.PI / 2;
      pommelRing.position.y = -0.215;

      group.add(pommel, pommelRing, grip, tsuba, habaki, bladeBody, moltenEdge, hamonL, hamonR);
      group.userData.bladeGeo = bladeGeo;
      group.userData.bladeEmitFire = true;
      group.userData.tipOffset = bladeGeo.userData.edgeAt(1, new THREE.Vector3());
    } else if (weaponType === 'thunder_arms') {
      // Trên cổ tay thật có vòng phù văn lôi dẫn lực (2 cánh tay khổng lồ hóa thân sấm sét gắn ở vai)
      const wristArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.056, 0.012, 6, 16),
        glowMat
      );
      wristArc.rotation.x = Math.PI / 2;
      group.add(wristArc);
      group.userData.tipOffset = new THREE.Vector3(0, 0.2, 0.9);
    } else if (weaponType === 'spear') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 2.45, 12), bladeMat);
      shaft.position.y = 0.52;
      const butt = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.24, 8), bladeMat);
      butt.rotation.x = Math.PI;
      butt.position.y = -0.80;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.042, 0.20, 8), bladeMat);
      collar.position.y = 1.78;
      const head = new THREE.Mesh(
        createExtrudedBlade([
          [-0.068, 1.82], [0.068, 1.82], [0.048, 2.28], [0, 2.72], [-0.048, 2.28],
        ], 0.018, 0.010),
        bladeMat
      );
      const coreSpear = new THREE.Mesh(
        createExtrudedBlade([[-0.014, 1.88], [0.014, 1.88], [0, 2.58]], 0.024, 0.004),
        glowMat
      );
      const wings = new THREE.Mesh(
        createExtrudedBlade([
          [0, 1.80], [0.28, 2.04], [0.16, 2.30], [0.07, 1.98],
          [-0.07, 1.98], [-0.16, 2.30], [-0.28, 2.04],
        ], 0.015, 0.006),
        bladeMat
      );
      group.add(shaft, butt, collar, head, coreSpear, wings);
      group.userData.tipOffset = new THREE.Vector3(0, 2.74, 0);
    } else if (weaponType === 'dual_blades') {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 10), bladeMat);
      const guard = new THREE.Mesh(
        createExtrudedBlade([[-0.07, 0.14], [0.08, 0.16], [0.06, 0.20], [-0.06, 0.18]], 0.022, 0.005),
        bladeMat
      );
      const blade = new THREE.Mesh(
        createExtrudedBlade([
          [-0.030, 0.16], [0.044, 0.16], [0.12, 0.62], [0.17, 1.02], [0.06, 1.34],
          [0.08, 1.05], [0.05, 0.96], [0.07, 0.84], [0.03, 0.72], [0.04, 0.56],
        ], 0.014, 0.007),
        bladeMat
      );
      const edgeGlow = new THREE.Mesh(
        createExtrudedBlade([
          [0.034, 0.20], [0.048, 0.20], [0.126, 0.62], [0.176, 1.02], [0.064, 1.35],
          [0.152, 1.00], [0.110, 0.60],
        ], 0.018, 0.003),
        glowMat
      );
      group.add(grip, guard, blade, edgeGlow);
      group.userData.tipOffset = new THREE.Vector3(0.07, 1.35, 0);
    } else if (weaponType === 'wood_staff') {
      // Trượng gỗ cổ thụ: thân gỗ xù xì vân vỏ cây thật, dây leo quấn xoắn, đầu trượng 5 nhánh khum chụm ôm lõi linh ngọc
      const barkTex = createBarkTexture();
      const barkMat = new THREE.MeshStandardMaterial({
        color: 0x8a6a4a,
        map: barkTex,
        bumpMap: barkTex,
        bumpScale: 2.2,
        roughness: 0.92,
        metalness: 0.0,
      });
      const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f5a22, roughness: 0.7, emissive: 0x0d2a0a, emissiveIntensity: 0.4 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4fae3c, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x16420f, emissiveIntensity: 0.35 });
      const jadeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 2.2, 1.1) });

      // Thân trượng: đường cong hơi lượn + các mắt gỗ u lồi
      const shaftPts = [];
      for (let i = 0; i <= 8; i++) {
        const y = -0.62 + i * 0.21;
        shaftPts.push(new THREE.Vector3(Math.sin(i * 1.3) * 0.014, y, Math.cos(i * 1.7) * 0.012));
      }
      const shaft = new THREE.Mesh(createTaperedStrandGeo(shaftPts, 0.024, 0.031, 48, 12, 1), barkMat);
      group.add(shaft);
      [[-0.2, 0.034], [0.32, 0.036], [0.74, 0.034]].forEach(([y, r]) => {
        const knot = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), barkMat);
        knot.scale.set(1.15, 0.7, 1.0);
        knot.position.set(Math.sin(y * 9) * 0.01, y, 0);
        group.add(knot);
      });
      const foot = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.1, 10), barkMat);
      foot.rotation.x = Math.PI;
      foot.position.y = -0.66;
      group.add(foot);

      // Dây leo xoắn quanh nửa trên thân
      const vinePts = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = t * Math.PI * 7;
        vinePts.push(new THREE.Vector3(Math.cos(a) * 0.036, 0.25 + t * 0.85, Math.sin(a) * 0.036));
      }
      group.add(new THREE.Mesh(createTaperedStrandGeo(vinePts, 0.0075, 0.004, 120, 6, 1), vineMat));
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.quadraticCurveTo(0.03, 0.035, 0, 0.085);
      leafShape.quadraticCurveTo(-0.03, 0.035, 0, 0);
      const leafGeo = new THREE.ShapeGeometry(leafShape, 6);
      [0.42, 0.66, 0.9, 1.06].forEach((y, i) => {
        const a = y * 7 * Math.PI / 0.85;
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.set(Math.cos(a) * 0.04, y, Math.sin(a) * 0.04);
        leaf.rotation.set(0.3, -a + Math.PI / 2, (i % 2 ? 1 : -1) * 0.9);
        group.add(leaf);
      });

      // Cổ trượng + đầu 5 nhánh khum ra rồi chụm vào chóp → lồng gỗ ôm lõi
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.013, 10, 22), barkMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.08;
      group.add(collar);
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const tw = 0.35; // các nhánh xoắn nhẹ khi chụm lại
        const pts = [
          new THREE.Vector3(c * 0.022, 1.08, s * 0.022),
          new THREE.Vector3(c * 0.085, 1.17, s * 0.085),
          new THREE.Vector3(Math.cos(a + tw) * 0.1, 1.29, Math.sin(a + tw) * 0.1),
          new THREE.Vector3(Math.cos(a + tw * 2) * 0.062, 1.41, Math.sin(a + tw * 2) * 0.062),
          new THREE.Vector3(0, 1.5, 0),
        ];
        group.add(new THREE.Mesh(createTaperedStrandGeo(pts, 0.016, 0.004, 28, 8, 1), barkMat));
      }
      const tipCap = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.08, 10), barkMat);
      tipCap.position.y = 1.53;
      const spiritSeed = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 1), jadeMat);
      spiritSeed.scale.set(0.9, 1.25, 0.9);
      spiritSeed.position.y = 1.3;
      const seedGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: createSoftGlowTexture(), color: 0x6dff9e, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      seedGlow.scale.set(0.42, 0.42, 1);
      seedGlow.position.y = 1.3;
      group.add(tipCap, spiritSeed, seedGlow);
      group.userData.tipOffset = new THREE.Vector3(0, 1.3, 0);
      group.userData.staffSeed = spiritSeed;
    } else if (weaponType === 'greatsword') {
      // Hàn Sương Trọng Kiếm: lưỡi to bản 2 cạnh mặt vát, thép phủ sương, rãnh phù văn băng phát sáng,
      // tinh thể băng mọc dọc 2 mép lưỡi, chắn kiếm cánh băng, mảnh hàn tinh xoay quanh thân kiếm.
      const M = createIceMaterials();
      const bladeGeo = createSharpBladeGeo({
        length: 1.85, width: 0.3, thickness: 0.042, baseY: 0.27, curve: 0, taper: 0.18, tipStart: 0.82, doubleEdge: true, segments: 40,
      });
      const blade = new THREE.Mesh(bladeGeo, M.steel);
      const runePts = [];
      for (let i = 0; i <= 14; i++) runePts.push(bladeGeo.userData.spineAt(0.05 + (i / 14) * 0.72, new THREE.Vector3()));
      const runeF = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(runePts), 40, 0.007, 6), M.rune);
      runeF.position.z = 0.03;
      const runeB = runeF.clone();
      runeB.position.z = -0.03;
      const edgeR = createBladeEdgeGlow(bladeGeo, 0.004, M.trim, 0.02, 0.99);
      const edgeL = edgeR.clone();
      edgeL.scale.x = -1;
      group.add(blade, runeF, runeB, edgeR, edgeL);
      // tinh thể băng mọc chĩa ra từ 2 mép lưỡi
      const tmpE = new THREE.Vector3();
      for (let k = 0; k < 9; k++) {
        const t = 0.1 + k * 0.085;
        const s = k % 2 ? 1 : -1;
        bladeGeo.userData.edgeAt(t, tmpE);
        const c = new THREE.Mesh(createIceCrystalGeo(0.022 + (k % 3) * 0.006, 0.12 + (k % 3) * 0.05), M.crystal);
        c.position.set(tmpE.x * s, tmpE.y, 0);
        c.rotation.z = -s * (0.9 + (k % 3) * 0.2);
        group.add(c);
      }
      // chắn kiếm: 2 cánh băng + khung bạc + ngọc hàn tinh
      const guard = new THREE.Mesh(
        createExtrudedBlade([[-0.36, 0.2], [-0.14, 0.33], [0, 0.28], [0.14, 0.33], [0.36, 0.2], [0.2, 0.15], [-0.2, 0.15]], 0.05, 0.012),
        M.steel
      );
      const guardTrim = new THREE.Mesh(
        createExtrudedBlade([[-0.34, 0.205], [-0.14, 0.325], [0, 0.285], [0.14, 0.325], [0.34, 0.205], [0.2, 0.19], [-0.2, 0.19]], 0.056, 0.004),
        M.trim
      );
      [-1, 1].forEach((s) => {
        const wing = new THREE.Mesh(createIceCrystalGeo(0.035, 0.26), M.crystal);
        wing.position.set(s * 0.3, 0.22, 0);
        wing.rotation.z = -s * 1.25;
        group.add(wing);
      });
      const gem = new THREE.Mesh(createIceCrystalGeo(0.04, 0.12), M.crystal);
      gem.position.set(0, 0.2, 0.03);
      gem.rotation.x = Math.PI / 2;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.037, 0.46, 16), new THREE.MeshStandardMaterial({ color: 0x1a2c3d, roughness: 0.6 }));
      for (let w = 0; w < 8; w++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.006, 6, 18), M.trim);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.2 + w * 0.055;
        group.add(ring);
      }
      const pommel = new THREE.Mesh(createIceCrystalGeo(0.045, 0.14), M.crystal);
      pommel.rotation.x = Math.PI;
      pommel.position.y = -0.24;
      group.add(guard, guardTrim, gem, grip, pommel);

      // hàn khí: mảnh tinh thể nhỏ xoay quanh thân kiếm (nhóm iceColdAura được rig xoay theo trục kiếm)
      const iceColdAura = new THREE.Group();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const sh = new THREE.Mesh(createIceCrystalGeo(0.012, 0.06), M.crystal);
        sh.position.set(Math.cos(a) * 0.24, 0.5 + k * 0.2, Math.sin(a) * 0.24);
        sh.rotation.set(a, a * 2, 0.6);
        iceColdAura.add(sh);
      }
      group.add(iceColdAura);
      group.userData.iceColdAura = iceColdAura;
      group.userData.bladeGeo = bladeGeo;
      group.userData.bladeEmitFrost = true;
      group.userData.tipOffset = bladeGeo.userData.edgeAt(1, new THREE.Vector3());
    } else if (weaponType === 'hammer') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 1.94, 12), bladeMat);
      handle.position.y = 0.50;
      const headCore = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.94, 8), bladeMat);
      headCore.rotation.z = Math.PI / 2;
      headCore.position.y = 1.54;
      const centerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.30, 8), bladeMat);
      centerBand.rotation.z = Math.PI / 2;
      centerBand.position.y = 1.54;
      const faceL = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 0.12, 8), glowMat);
      faceL.rotation.z = Math.PI / 2;
      faceL.position.set(-0.48, 1.54, 0);
      const faceR = faceL.clone();
      faceR.position.x = 0.48;
      const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 6), bladeMat);
      topSpike.position.y = 2.02;
      group.add(handle, headCore, centerBand, faceL, faceR, topSpike);
      group.userData.tipOffset = new THREE.Vector3(0, 1.72, 0);
    }

    return group;
  }

  /**
   * Tạo Sách Ma Pháp Bóng Tối bay lơ lửng tinh xảo (cho Buff & Heal)
   */
  function buildFloatingTome(elemCfg, shadowBodyMat) {
    const tome = new THREE.Group();
    const coverMat = shadowBodyMat || createShadowBodyMaterial(elemCfg);
    const pageMat = new THREE.MeshStandardMaterial({
      color: 0x101624,
      emissive: elemCfg.colorInt,
      emissiveIntensity: 0.72,
      roughness: 0.35,
    });

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.08), coverMat);
    tome.add(spine);

    const leftWing = new THREE.Group();
    const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.44, 0.03), coverMat);
    leftCover.position.x = -0.15;
    const leftPage = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.40, 0.024), pageMat);
    leftPage.position.set(-0.14, 0, 0.024);
    leftWing.add(leftCover, leftPage);
    leftWing.rotation.y = 0.45;

    const rightWing = new THREE.Group();
    const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.44, 0.03), coverMat);
    rightCover.position.x = 0.15;
    const rightPage = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.40, 0.024), pageMat);
    rightPage.position.set(0.14, 0, 0.024);
    rightWing.add(rightCover, rightPage);
    rightWing.rotation.y = -0.45;

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.016, 8, 28),
      new THREE.MeshBasicMaterial({
        color: elemCfg.colorInt,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
      })
    );
    halo.position.z = -0.06;

    tome.add(leftWing, rightWing, halo);
    return { group: tome, leftWing, rightWing, halo };
  }

  /**
   * LÔI DPS: Xây dựng 1 Cánh Tay Khổng Lồ hóa thân từ sấm sét tinh xảo (khớp vai, bắp tay, khuỷu,
   * cẳng tay giáp lôi, cổ tay, lòng bàn tay phát sáng & đủ 5 ngón vuốt sắc có khớp đốt!)
   */
  function buildGiantLightningArm(side) {
    const sign = side === 'L' ? -1 : 1;
    const armRoot = new THREE.Group();

    const thunderBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c0940,
      emissive: 0x4a1bb8,
      emissiveIntensity: 0.62,
      roughness: 0.3,
      metalness: 0.4,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    });
    thunderBodyMat.userData.envIntensity = 0.45;
    const thunderPlateMat = new THREE.MeshPhysicalMaterial({
      color: 0x120726,
      emissive: 0x2a0f70,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.92,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    });
    thunderPlateMat.userData.envIntensity = 1.2;
    const arcCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.35, 1.7) });
    const arcPurpleMat = new THREE.MeshBasicMaterial({
      color: 0xb88cff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    });

    // 1. Vòng pháp ấn vai (vành phù văn xoay) & Giáp vai Lôi Thần 3 tầng lá giáp cong ôm vai
    const shoulder = new THREE.Group();
    const shHalo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.016, 10, 48), arcCoreMat);
    shHalo.rotation.y = Math.PI / 2;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(k % 4 === 0 ? 0.07 : 0.04, 0.012, 0.012), arcPurpleMat);
      tick.position.set(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0);
      tick.rotation.z = a;
      shHalo.add(tick);
    }
    const shHalo2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.009, 6, 6), arcPurpleMat);
    shHalo2.rotation.y = Math.PI / 2;
    const shBall = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 18), thunderBodyMat);
    const pauldron = new THREE.Group();
    const layers = [
      { r: 0.215, h: 0.15, y: 0.13 },
      { r: 0.245, h: 0.14, y: 0.03 },
      { r: 0.275, h: 0.13, y: -0.07 },
    ];
    layers.forEach((L, i) => {
      const plate = new THREE.Mesh(createCurvedPlateGeo(L.r * 0.9, L.r, L.h, Math.PI * 1.15, 24), thunderPlateMat);
      plate.position.y = L.y;
      pauldron.add(plate);
      const rim = new THREE.Mesh(createCurvedPlateGeo(L.r * 1.012, L.r * 1.012, 0.014, Math.PI * 1.15, 24), i === 2 ? arcCoreMat : arcPurpleMat);
      rim.position.y = L.y - L.h * 0.5;
      pauldron.add(rim);
    });
    pauldron.rotation.y = sign * Math.PI / 2;
    pauldron.rotation.z = sign * 0.28;
    pauldron.position.set(sign * 0.04, 0.06, 0);
    const pauldronRim = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), arcCoreMat);
    pauldronRim.scale.set(0.6, 1.7, 0.6);
    pauldronRim.position.set(sign * 0.12, 0.3, 0);
    shoulder.add(shHalo, shHalo2, shBall, pauldron, pauldronRim);
    armRoot.add(shoulder);

    // 2. Bắp tay cơ bắp năng lượng + mạch lõi sét sáng rực
    const upperArmGeo = createSculptedLathe(
      [
        [0.105, -0.54],
        [0.135, -0.38],
        [0.158, -0.18],
        [0.145, -0.04],
        [0.115, 0.04],
      ],
      16,
      { scaleX: 0.96, scaleZ: 1.08 }
    );
    const upperArm = new THREE.Mesh(upperArmGeo, thunderBodyMat);
    const upperCore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.50, 8), arcCoreMat);
    upperCore.position.y = -0.26;
    const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 18), arcPurpleMat);
    upperRing.rotation.x = Math.PI / 2;
    upperRing.position.y = -0.26;
    shoulder.add(upperArm, upperCore, upperRing);

    // 3. Khớp khuỷu tay & gai lôi điện + Cẳng tay giáp năng lượng
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.56, 0);
    shoulder.add(elbow);

    const elbowCore = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), arcCoreMat);
    const elbowSpike = new THREE.Mesh(
      createExtrudedBlade([[0, 0.14], [0.10, 0.02], [0.06, -0.18], [-0.06, -0.18], [-0.10, 0.02]], 0.042, 0.008),
      thunderPlateMat
    );
    elbowSpike.position.set(0, 0, -0.13);
    elbow.add(elbowCore, elbowSpike);

    const forearmGeo = createSculptedLathe(
      [
        [0.095, -0.60],
        [0.115, -0.44],
        [0.152, -0.20],
        [0.158, -0.06],
        [0.120, 0.03],
      ],
      16,
      { scaleX: 0.95, scaleZ: 1.10 }
    );
    const forearm = new THREE.Mesh(forearmGeo, thunderBodyMat);
    const gauntlet = new THREE.Mesh(
      createCurvedPlateGeo(0.165, 0.115, 0.44, Math.PI * 1.4, 12),
      thunderPlateMat
    );
    gauntlet.position.y = -0.32;
    gauntlet.rotation.y = sign * Math.PI * 0.5;
    elbow.add(forearm, gauntlet);

    // 3 vây hồ quang sắc nhọn dọc cẳng tay + vòng sét xoáy
    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(
        createExtrudedBlade([[0, 0.12], [0.095, 0.02], [0.045, -0.14], [0, -0.16]], 0.028, 0.006),
        f === 1 ? arcCoreMat : thunderPlateMat
      );
      fin.position.set(sign * 0.15, -0.14 - f * 0.15, -0.02);
      fin.rotation.y = sign > 0 ? 0 : Math.PI;
      elbow.add(fin);
    }
    const coilRing = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.016, 8, 20), arcCoreMat);
    coilRing.rotation.x = Math.PI / 2;
    coilRing.position.y = -0.36;
    elbow.add(coilRing);

    // 4. Cổ tay & Bàn Tay Lôi Thần: lòng bàn tay điêu khắc, 5 ngón 3 đốt (khớp lồng nhau để co duỗi), móng vuốt sét cong sắc
    const wrist = new THREE.Group();
    wrist.position.set(0, -0.62, 0);
    elbow.add(wrist);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.02, 10, 30), arcCoreMat);
    cuff.rotation.x = Math.PI / 2;
    const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.1, 22, 16), thunderBodyMat);
    wristJoint.scale.set(1.15, 0.8, 0.72);
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.13, 8, 20), thunderBodyMat);
    palm.scale.set(1.38, 1, 0.56);
    palm.position.y = -0.17;
    const backPlate = new THREE.Mesh(createCurvedPlateGeo(0.142, 0.13, 0.2, Math.PI * 0.95, 18), thunderPlateMat);
    backPlate.rotation.y = Math.PI;
    backPlate.scale.set(1, 1, 0.52);
    backPlate.position.y = -0.16;
    const backRidge = new THREE.Mesh(createCurvedPlateGeo(0.146, 0.146, 0.012, Math.PI * 0.95, 18), arcPurpleMat);
    backRidge.rotation.y = Math.PI;
    backRidge.scale.set(1, 1, 0.53);
    backRidge.position.y = -0.255;
    const palmCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 18, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 2.4, 3.2) })
    );
    palmCore.scale.set(1, 1.15, 0.5);
    palmCore.position.set(0, -0.17, 0.05);
    const palmGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createSoftGlowTexture(), color: 0x7fe6ff, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    palmGlow.scale.set(0.42, 0.42, 1);
    palmGlow.position.set(0, -0.17, 0.08);
    wrist.add(cuff, wristJoint, palm, backPlate, backRidge, palmCore, palmGlow);

    // Móng vuốt: lưỡi sắc 1 cạnh, uốn cong về phía lòng bàn tay (bake hướng: dọc −Y, cong +Z)
    const makeClaw = (len, r) => {
      const g = createSharpBladeGeo({ length: len, width: r * 1.5, thickness: r * 0.42, curve: len * 0.38, taper: 0.55, tipStart: 0.55, segments: 10 });
      g.rotateY(-Math.PI / 2);
      g.rotateZ(Math.PI);
      g.computeVertexNormals();
      return new THREE.Mesh(g, arcCoreMat);
    };
    const buildFinger = (len, r) => {
      const fRoot = new THREE.Group();
      const ratios = [0.44, 0.32, 0.24];
      const joints = [];
      let parent = fRoot;
      let prevLen = 0;
      for (let k = 0; k < 3; k++) {
        const j = new THREE.Group();
        j.position.y = -prevLen;
        parent.add(j);
        const segLen = len * ratios[k];
        const rr = r * (1 - k * 0.14);
        const knuckle = new THREE.Mesh(new THREE.SphereGeometry(rr * 1.08, 14, 10), k === 0 ? arcCoreMat : thunderBodyMat);
        const seg = new THREE.Mesh(new THREE.CapsuleGeometry(rr * 0.92, Math.max(0.005, segLen - rr * 1.6), 4, 12), thunderBodyMat);
        seg.position.y = -segLen * 0.5;
        const plate = new THREE.Mesh(createCurvedPlateGeo(rr * 1.22, rr * 1.06, segLen * 0.72, Math.PI * 0.95, 10), thunderPlateMat);
        plate.rotation.y = Math.PI;
        plate.position.y = -segLen * 0.5;
        j.add(knuckle, seg, plate);
        joints.push(j);
        parent = j;
        prevLen = segLen;
      }
      const claw = makeClaw(len * 0.42, r);
      claw.position.y = -prevLen + r * 0.3;
      claw.position.z = r * 0.15;
      parent.add(claw);
      return { root: fRoot, joints };
    };

    const fingers = [];
    const fingerSpecs = [
      { x: -0.098, len: 0.27, r: 0.025, splay: 0.11 },
      { x: -0.033, len: 0.31, r: 0.027, splay: 0.03 },
      { x: 0.033, len: 0.29, r: 0.026, splay: -0.03 },
      { x: 0.096, len: 0.23, r: 0.022, splay: -0.11 },
    ];
    fingerSpecs.forEach((f) => {
      const fg = buildFinger(f.len, f.r);
      fg.root.position.set(f.x, -0.29, 0.004);
      fg.root.rotation.z = f.splay;
      wrist.add(fg.root);
      fingers.push(fg);
    });
    // Ngón cái đối diện, 3 đốt, chếch vào lòng bàn tay
    const thumb = buildFinger(0.22, 0.029);
    thumb.root.position.set(-sign * 0.13, -0.1, 0.035);
    thumb.root.rotation.set(-0.35, 0, -sign * 0.78);
    wrist.add(thumb.root);
    fingers.push(thumb);

    return {
      root: armRoot,
      shoulder,
      elbow,
      wrist,
      shHalo,
      coilRing,
      fingers,
      palmGlow,
      curl: 0.3,
    };
  }

  /**
   * THỦY DPS: Tạo Kiếm Thủy Tinh Xanh Biển Bay Lơ Lửng (hướng mũi +Z để phóng thẳng vào địch!)
   */
  function buildFloatingWaterSword() {
    // Kiếm thuỷ tinh biển: lưỡi 2 cạnh mặt vát thật (thuỷ tinh khúc xạ xanh biển), rãnh nước phát sáng,
    // chắn kiếm hình sóng cuộn, chuôi quấn dây bạc, núm chuôi giọt nước. Mũi hướng +Z để lookAt/phóng thẳng.
    const sg = new THREE.Group();
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x8fdcff,
      metalness: 0.0,
      roughness: 0.04,
      transmission: 1.0,
      thickness: 0.25,
      ior: 1.52,
      attenuationColor: new THREE.Color(0x0b7be6),
      attenuationDistance: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      emissive: 0x0a4f9a,
      emissiveIntensity: 0.35,
    });
    glassMat.userData.envIntensity = 1.6;
    const silverMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, metalness: 1.0, roughness: 0.18, clearcoat: 0.6 });
    silverMat.userData.envIntensity = 1.3;
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0x0b2f5c, roughness: 0.55, metalness: 0.2 });
    const channelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.75, 1.15) });
    const glintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.05, 1.25), transparent: true, opacity: 0.55 });

    const bladeGeo = createSharpBladeGeo({
      length: 1.16, width: 0.13, thickness: 0.021, baseY: 0.02, curve: 0, taper: 0.28, tipStart: 0.8, doubleEdge: true, segments: 30,
    });
    const blade = new THREE.Mesh(bladeGeo, glassMat);
    const channelPts = [];
    for (let i = 0; i <= 12; i++) channelPts.push(bladeGeo.userData.spineAt(0.04 + (i / 12) * 0.78, new THREE.Vector3()));
    const channel = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(channelPts), 32, 0.006, 6), channelMat);
    const glintR = createBladeEdgeGlow(bladeGeo, 0.0028, glintMat, 0.05, 0.99);
    const glintL = glintR.clone();
    glintL.scale.x = -1;
    const bladeGroup = new THREE.Group();
    bladeGroup.add(blade, channel, glintR, glintL);

    // Chắn kiếm: con sóng cuộn 2 bên (extrude cong) + ngọc nước giữa
    const waveShape = new THREE.Shape();
    waveShape.moveTo(-0.03, 0.0);
    waveShape.quadraticCurveTo(-0.12, 0.0, -0.17, 0.06);
    waveShape.quadraticCurveTo(-0.2, 0.11, -0.15, 0.115);
    waveShape.quadraticCurveTo(-0.11, 0.1, -0.13, 0.07);
    waveShape.quadraticCurveTo(-0.08, 0.05, -0.03, 0.045);
    waveShape.lineTo(0.03, 0.045);
    waveShape.quadraticCurveTo(0.08, 0.05, 0.13, 0.07);
    waveShape.quadraticCurveTo(0.11, 0.1, 0.15, 0.115);
    waveShape.quadraticCurveTo(0.2, 0.11, 0.17, 0.06);
    waveShape.quadraticCurveTo(0.12, 0.0, 0.03, 0.0);
    waveShape.closePath();
    const guard = new THREE.Mesh(
      new THREE.ExtrudeGeometry(waveShape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3, curveSegments: 10 }),
      silverMat
    );
    guard.geometry.translate(0, -0.03, -0.015);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), glassMat);
    gem.scale.set(1, 1.3, 0.7);
    gem.position.y = 0.0;

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.24, 16), wrapMat);
    grip.position.y = -0.15;
    const wrapPts = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = t * Math.PI * 14;
      wrapPts.push(new THREE.Vector3(Math.cos(a) * 0.022, -0.265 + t * 0.23, Math.sin(a) * 0.022));
    }
    const wrap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrapPts), 180, 0.0035, 5), silverMat);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), glassMat);
    pommel.scale.set(1, 1.5, 1);
    pommel.position.y = -0.3;
    const pommelCap = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 20), silverMat);
    pommelCap.rotation.x = Math.PI / 2;
    pommelCap.position.y = -0.275;

    const sword = new THREE.Group();
    sword.add(bladeGroup, guard, gem, grip, wrap, pommel, pommelCap);
    sword.rotation.x = Math.PI / 2; // trục +Y của kiếm → +Z
    sg.add(sword);
    return sg;
  }

  /**
   * MỘC DPS: Vòng tròn lốc xoáy xoay phía sau lưng nhân vật (Rotating Spirit Wind Cyclone Ring)
   */
  function buildWoodVortexCircle() {
    // Lốc xoáy linh mộc: các dải gió dẹt xoắn ốc mờ dần 2 đầu (3 lớp sâu), lá linh khí bay vòng, lõi sáng dịu
    const vg = new THREE.Group();
    if (!_texCache.ribbonFade) {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 128;
      const ctx = c.getContext('2d');
      const grd = ctx.createLinearGradient(0, 0, 0, 128);
      grd.addColorStop(0, '#000');
      grd.addColorStop(0.3, '#fff');
      grd.addColorStop(0.75, '#bbb');
      grd.addColorStop(1, '#000');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 4, 128);
      _texCache.ribbonFade = new THREE.CanvasTexture(c);
    }
    const fade = _texCache.ribbonFade;
    const mkMat = (color, opacity) => new THREE.MeshBasicMaterial({
      color, alphaMap: fade, transparent: true, opacity, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const greenMat = mkMat(0x45e889, 0.55);
    const paleMat = mkMat(0xc8ffe0, 0.32);

    const ribbons = [];
    for (let s = 0; s < 9; s++) {
      const layer = s % 3;
      const baseA = (s / 9) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const u = k / 16;
        const r = 0.12 + u * (0.6 + layer * 0.05);
        const a = baseA + u * Math.PI * (1.25 + layer * 0.2);
        pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, (layer - 1) * 0.06 + Math.sin(u * 6 + s) * 0.015));
      }
      const geo = createTaperedStrandGeo(pts, 0.012, 0.05, 48, 6, 0.12);
      const rib = new THREE.Mesh(geo, layer === 1 ? paleMat : greenMat);
      ribbons.push(rib);
      vg.add(rib);
    }

    // Lá linh khí: phiến lá có gân, bay quanh vành ngoài & lật nhẹ theo gió
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, -0.06);
    leafShape.quadraticCurveTo(0.042, -0.01, 0, 0.07);
    leafShape.quadraticCurveTo(-0.042, -0.01, 0, -0.06);
    const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x5fcf4a, emissive: 0x1f7a2c, emissiveIntensity: 0.55, roughness: 0.5, side: THREE.DoubleSide,
    });
    const veinMat = new THREE.MeshBasicMaterial({ color: 0xc9ffb0 });
    const leaves = [];
    for (let l = 0; l < 12; l++) {
      const a = (l / 12) * Math.PI * 2 + (l % 2) * 0.2;
      const r = 0.5 + (l % 3) * 0.1;
      const holder = new THREE.Group();
      holder.position.set(Math.cos(a) * r, Math.sin(a) * r, (l % 2 ? 1 : -1) * 0.05);
      holder.rotation.z = a + Math.PI * 0.5;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.12, 0.002), veinMat);
      leaf.add(vein);
      leaf.scale.setScalar(0.8 + (l % 4) * 0.12);
      holder.add(leaf);
      leaves.push(leaf);
      vg.add(holder);
    }

    const ringMat = mkMat(0x7dffb0, 0.28);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.006, 6, 64), new THREE.MeshBasicMaterial({
      color: 0x7dffb0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createSoftGlowTexture(), color: 0x9dffc4, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    core.scale.set(0.55, 0.55, 1);
    vg.add(outerRing, core);
    vg.userData.leaves = leaves;
    vg.userData.ringMat = ringMat;
    return vg;
  }

  /**
   * BĂNG DPS: Gắn bộ Chiến Giáp Hàn Sương tinh xảo bao quanh cơ thể (ngực, vai, eo, cẳng tay, ống chân & mũ giáp)
   */
  function attachIceBattleArmor(parts) {
    // Chiến giáp Hàn Sương: thép phủ sương giá (bump/roughness thật), viền bạc, tinh thể băng khúc xạ ánh sáng
    const M = createIceMaterials();
    const armorSteelMat = M.steel;
    const frostCrystalMat = M.crystal;
    const crystal = (r, h) => new THREE.Mesh(createIceCrystalGeo(r, h), frostCrystalMat);

    // 1. Giáp ngực 2 lớp + viền bạc + lõi hàn tinh + 2 vây tinh thể sau lưng
    const breastPlate = new THREE.Mesh(
      createExtrudedBlade([
        [-0.21, 0.35], [0.21, 0.35], [0.24, 0.22], [0.16, 0.08],
        [0, 0.02], [-0.16, 0.08], [-0.24, 0.22],
      ], 0.065, 0.012),
      armorSteelMat
    );
    breastPlate.position.set(0, 0.03, 0.155);
    const upperPlate = new THREE.Mesh(
      createExtrudedBlade([[-0.17, 0.36], [0.17, 0.36], [0.19, 0.27], [0.0, 0.2], [-0.19, 0.27]], 0.03, 0.008),
      M.trim
    );
    upperPlate.position.set(0, 0.03, 0.2);
    const chestCore = crystal(0.045, 0.16);
    chestCore.position.set(0, 0.17, 0.225);
    const chestRune = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 6, 6), M.rune);
    chestRune.position.set(0, 0.25, 0.224);
    const backFinL = crystal(0.04, 0.38);
    backFinL.position.set(-0.12, 0.2, -0.16);
    backFinL.rotation.set(-0.35, 0, 0.42);
    const backFinR = crystal(0.04, 0.38);
    backFinR.position.set(0.12, 0.2, -0.16);
    backFinR.rotation.set(-0.35, 0, -0.42);
    const backFinC = crystal(0.032, 0.28);
    backFinC.position.set(0, 0.22, -0.17);
    backFinC.rotation.x = -0.4;
    parts.torso.add(breastPlate, upperPlate, chestCore, chestRune, backFinL, backFinR, backFinC);

    ['L', 'R'].forEach((sideKey) => {
      const sign = sideKey === 'L' ? -1 : 1;
      // 2. Giáp vai 2 tầng (tầng trên lớn + tầng dưới chồng mép) + cụm gai băng
      const paulShape = [
        [-0.03 * sign, 0.09], [0.16 * sign, 0.12], [0.21 * sign, 0.01],
        [0.12 * sign, -0.07], [-0.03 * sign, 0.0],
      ];
      const paul1 = new THREE.Mesh(createExtrudedBlade(paulShape, 0.17, 0.016), armorSteelMat);
      paul1.position.set(sign * 0.02, 0.045, 0);
      const paul2 = new THREE.Mesh(createExtrudedBlade(paulShape, 0.15, 0.014), armorSteelMat);
      paul2.scale.setScalar(0.86);
      paul2.position.set(sign * 0.045, -0.035, 0);
      paul2.rotation.z = -sign * 0.22;
      const paulTrim = new THREE.Mesh(createExtrudedBlade(paulShape, 0.176, 0.004), M.trim);
      paulTrim.scale.set(1.02, 0.22, 1);
      paulTrim.position.set(sign * 0.02, 0.06, 0);
      const horn1 = crystal(0.03, 0.24);
      horn1.position.set(sign * 0.13, 0.13, 0);
      horn1.rotation.z = -sign * 0.55;
      const horn2 = crystal(0.022, 0.16);
      horn2.position.set(sign * 0.17, 0.08, 0.05);
      horn2.rotation.set(0.4, 0, -sign * 0.95);
      parts['shoulder' + sideKey].add(paul1, paul2, paulTrim, horn1, horn2);

      // 3. Giáp cẳng tay ôm khớp + lưỡi tinh thể + viền bạc cổ tay
      const armPlate = new THREE.Mesh(createCurvedPlateGeo(0.078, 0.056, 0.24, Math.PI * 1.4, 20), armorSteelMat);
      armPlate.position.y = -0.15;
      armPlate.rotation.y = sign * Math.PI * 0.5;
      const cuffTrim = new THREE.Mesh(createCurvedPlateGeo(0.06, 0.06, 0.018, Math.PI * 1.4, 20), M.trim);
      cuffTrim.position.y = -0.265;
      cuffTrim.rotation.y = sign * Math.PI * 0.5;
      const armBlade = crystal(0.022, 0.2);
      armBlade.position.set(sign * 0.075, -0.24, 0);
      armBlade.rotation.z = sign * 0.25;
      parts['elbow' + sideKey].add(armPlate, cuffTrim, armBlade);

      // 4. Giáp hông (tassets) 2 lá chồng
      if (parts['tasset' + sideKey]) {
        const hipShape = [[0, 0.04], [0.11, -0.02], [0.13, -0.28], [0.02, -0.34], [-0.09, -0.26], [-0.09, -0.02]];
        const hipPlate = new THREE.Mesh(createExtrudedBlade(hipShape, 0.026, 0.008), armorSteelMat);
        hipPlate.rotation.y = sign * Math.PI * 0.5;
        hipPlate.position.set(sign * 0.026, 0, 0);
        const hipPlate2 = new THREE.Mesh(createExtrudedBlade(hipShape, 0.022, 0.006), M.trim);
        hipPlate2.scale.set(0.7, 0.55, 1);
        hipPlate2.rotation.y = sign * Math.PI * 0.5;
        hipPlate2.position.set(sign * 0.045, 0.01, 0);
        parts['tasset' + sideKey].add(hipPlate, hipPlate2);
      }

      // 5. Giáp ống chân + tinh thể gối
      const shinPlate = new THREE.Mesh(createCurvedPlateGeo(0.088, 0.062, 0.34, Math.PI * 1.2, 20), armorSteelMat);
      shinPlate.position.set(0, -0.21, 0.012);
      const shinRidge = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.012), M.trim);
      shinRidge.position.set(0, -0.21, 0.098);
      shinRidge.rotation.x = -0.08;
      const kneeIce = crystal(0.035, 0.12);
      kneeIce.position.set(0, -0.04, 0.075);
      kneeIce.rotation.x = 0.35;
      parts['knee' + sideKey].add(shinPlate, shinRidge, kneeIce);
    });

    // 6. Mào giáp: 3 lưỡi tinh thể xoè hình quạt trên mũ + vành bạc trán
    const crestC = crystal(0.03, 0.3);
    crestC.position.set(0, 0.2, 0.04);
    crestC.rotation.x = -0.35;
    const crestL = crystal(0.022, 0.2);
    crestL.position.set(-0.05, 0.18, 0.03);
    crestL.rotation.set(-0.3, 0, 0.55);
    const crestR = crystal(0.022, 0.2);
    crestR.position.set(0.05, 0.18, 0.03);
    crestR.rotation.set(-0.3, 0, -0.55);
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.009, 8, 40, Math.PI), M.trim);
    circlet.position.set(0, 0.1, 0.0);
    circlet.rotation.set(-0.15, 0, 0);
    parts.head.add(crestC, crestL, crestR, circlet);
  }

  /**
   * Mô hình Nhân Vật 3D Thực Thể Bóng Tối 1 Khối + Lửa Bóng Tối Tỏa Ra Quanh Người
   */
  class CharacterRig {
    constructor(charConfig, isBot) {
      this.config = charConfig;
      this.isBot = !!isBot;
      this.elemCfg = Game.Config.ELEMENTS[charConfig.element] || Game.Config.ELEMENTS.fire;
      this.role = charConfig.role;

      this.root = new THREE.Group();
      this.parts = {};
      this.attachments = {};

      this.isDps = this.role === 'dps';
      this.dpsElem = this.isDps ? this.elemCfg.id : null;

      this.animState = 'idle';
      this.animTimer = 0;
      this.animDuration = 0.45;
      this.comboIndex = 0;

      // Lưu danh sách shader để đồng bộ uTime, uBuffMix và uWindVec
      this._shadowShaders = [];
      this._flameAuraShaders = [];
      this._wispSystem = null;
      this._wispState = [];
      this._emberSystem = null;
      this._emberState = [];
      this._iceChillSystem = null;
      this._iceChillState = [];
      this._lightningSparks = [];
      this._emitters = [];
      this._lightningSparkTimer = 0;
      this._floatingSwordAtk = { active: false, timer: 0, duration: 0.34, targetDist: 4.5, combo: 0 };
      this._tmpVecA = new THREE.Vector3();
      this._tmpVecB = new THREE.Vector3();
      this._prevRootPos = new THREE.Vector3();
      this._hasPrevRootPos = false;
      this._buffMix = 0;

      // Vật lý thứ cấp mượt mà cho khăn choàng chiến binh & dây thắt lưng
      this._dyn = {
        scarf1: 0.22,
        scarf2: 0.18,
        scarf3: 0.14,
        scarfYaw: 0,
        sash1: 0.12,
        sash2: 0.10,
        prevTorsoYaw: 0,
      };

      this._buildHumanoid();
      this._buildShadowFlameSystem();
      this._buildPersistentAuras();

      if (Game.ModelsUpgrade && typeof Game.ModelsUpgrade.enhanceRig === 'function') {
        Game.ModelsUpgrade.enhanceRig(this);
      }
    }

    _buildHumanoid() {
      const e = this.elemCfg;
      const isTank = this.role === 'tank';
      const isCaster = this.role === 'buff' || this.role === 'heal';
      const bulk = isTank ? 1.15 : isCaster ? 0.92 : 1.02;
      const shoulderSpread = isTank ? 1.15 : isCaster ? 0.93 : 1.05;
      const heightScale = isTank ? 1.07 : isCaster ? 0.98 : 1.02;

      // Chất liệu thân thể 1 khối đồng bộ theo Vai trò & Nguyên tố DPS
      const shadowBodyMat = createShadowBodyMaterial(e, {
        role: this.role,
        rimStrength: this.dpsElem === 'water' || this.dpsElem === 'ice' ? 0.92 : 0.80,
      });
      const shadowScarfMat = createShadowBodyMaterial(e, {
        role: this.role,
        tipFade: true,
        doubleSide: true,
        rimStrength: 0.95,
      });
      this._shadowShaders.push(shadowBodyMat, shadowScarfMat);
      this.shadowBodyMat = shadowBodyMat;

      // Đôi mắt linh khí 3D sắc bén làm điểm nhấn trên khối bóng tối
      const accentGlowMat = new THREE.MeshStandardMaterial({
        color: e.colorInt,
        emissive: e.colorInt,
        emissiveIntensity: 2.0,
        roughness: 0.10,
        metalness: 0.12,
      });

      // Vòng định vị dưới chân
      const ringColor = this.isBot ? 0xff4942 : 0x5ae8d8;
      const groundRing = new THREE.Mesh(
        new THREE.RingGeometry(0.68, 0.80, 44),
        new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      groundRing.rotation.x = -Math.PI / 2;
      groundRing.position.y = 0.04;
      this.root.add(groundRing);
      this.parts.groundRing = groundRing;

      // Body root (tỉ lệ võ giả 8.2 đầu sắc nét)
      const body = new THREE.Group();
      body.scale.set(1, heightScale, 1);
      this.root.add(body);
      this.parts.body = body;

      // =========================================================================
      // 1. KHUNG CHẬU (PELVIS) LIỀN KHỐI BÓNG TỐI
      // =========================================================================
      const pelvis = new THREE.Group();
      pelvis.position.y = 1.02;
      body.add(pelvis);
      this.parts.pelvis = pelvis;

      const pelvisGeo = createSculptedLathe(
        [
          [0.090 * bulk, -0.10],
          [0.172 * bulk, -0.05],
          [0.190 * bulk, 0.02],
          [0.172 * bulk, 0.09],
          [0.150 * bulk, 0.135],
        ],
        20,
        {
          scaleX: 1.08,
          scaleZ: 0.82,
          backBulge: (t) => (1 - Math.abs(t - 0.35) * 1.4) * 0.022,
        }
      );
      const hipMesh = new THREE.Mesh(pelvisGeo, shadowBodyMat);
      hipMesh.castShadow = true;
      pelvis.add(hipMesh);

      const sashGeo = createSculptedLathe(
        [
          [0.194 * bulk, 0.00],
          [0.184 * bulk, 0.055],
          [0.166 * bulk, 0.125],
        ],
        20,
        { scaleX: 1.09, scaleZ: 0.85 }
      );
      const sashMesh = new THREE.Mesh(sashGeo, shadowBodyMat);
      pelvis.add(sashMesh);

      // Giáp hông bóng tối gọn ôm sát đùi
      ['L', 'R'].forEach((sideKey) => {
        const sign = sideKey === 'L' ? -1 : 1;
        const tassetPivot = new THREE.Group();
        tassetPivot.position.set(sign * 0.185 * bulk, 0.02, 0);

        const plateGeo = createExtrudedBlade([
          [0, 0.02], [0.088, -0.01], [0.105, -0.22], [0.025, -0.27], [-0.078, -0.21], [-0.082, -0.01],
        ], 0.018, 0.005);
        const plate = new THREE.Mesh(plateGeo, shadowBodyMat);
        plate.rotation.y = sign * Math.PI * 0.5;
        plate.position.set(sign * 0.014, 0, 0);
        plate.castShadow = true;

        tassetPivot.add(plate);
        pelvis.add(tassetPivot);
        this.parts['tasset' + sideKey] = tassetPivot;
      });

      // Dải khói/đai mảnh tan dần thành lửa bóng tối bên hông trái
      const sideSash1 = new THREE.Group();
      sideSash1.position.set(-0.175 * bulk, 0.03, -0.06);
      const sashStrip1 = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-0.04, -0.16, -0.03),
            new THREE.Vector3(-0.06, -0.32, -0.05),
          ],
          0.032,
          0.024,
          10,
          7,
          0.32
        ),
        shadowBodyMat
      );
      sideSash1.add(sashStrip1);

      const sideSash2 = new THREE.Group();
      sideSash2.position.set(-0.06, -0.31, -0.05);
      const sashStrip2 = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-0.02, -0.14, -0.02),
            new THREE.Vector3(-0.01, -0.28, -0.01),
          ],
          0.024,
          0.004,
          10,
          7,
          0.30
        ),
        shadowScarfMat
      );
      sideSash2.add(sashStrip2);
      sideSash1.add(sideSash2);
      pelvis.add(sideSash1);
      this.parts.sideSash1 = sideSash1;
      this.parts.sideSash2 = sideSash2;

      // =========================================================================
      // 2. KHỚP EO -> THÂN TRÊN CHỮ V LIỀN KHỐI BÓNG TỐI
      // =========================================================================
      const waist = new THREE.Group();
      waist.position.y = 0.09;
      pelvis.add(waist);
      this.parts.waist = waist;

      const waistGeo = createSculptedLathe(
        [
          [0.156 * bulk, -0.04],
          [0.146 * bulk, 0.05],
          [0.164 * bulk, 0.15],
        ],
        18,
        { scaleX: 1.06, scaleZ: 0.80 }
      );
      const waistMesh = new THREE.Mesh(waistGeo, shadowBodyMat);
      waistMesh.castShadow = true;
      waist.add(waistMesh);

      const torso = new THREE.Group();
      torso.position.y = 0.13;
      waist.add(torso);
      this.parts.torso = torso;

      const chestGeo = createSculptedLathe(
        [
          [0.158 * bulk, -0.03],
          [0.180 * bulk, 0.08],
          [0.224 * bulk, 0.21],
          [0.244 * bulk, 0.32],
          [0.210 * bulk, 0.39],
          [0.100 * bulk, 0.435],
        ],
        24,
        {
          scaleX: 1.12 * (shoulderSpread / bulk),
          scaleZ: 0.78,
          frontBulge: (t) => Math.exp(-Math.pow((t - 0.62) / 0.22, 2)) * 0.034 * bulk,
          backBulge: (t) => Math.exp(-Math.pow((t - 0.68) / 0.24, 2)) * 0.028 * bulk,
        }
      );
      const chest = new THREE.Mesh(chestGeo, shadowBodyMat);
      chest.castShadow = true;
      torso.add(chest);

      // Tạo đường khối ngực sắc nét nhưng liền thành 1 khối bóng tối đồng chất
      [-1, 1].forEach((side) => {
        const pecPlate = new THREE.Mesh(
          createExtrudedBlade([
            [0.012 * side, 0.35],
            [0.175 * side * shoulderSpread, 0.33],
            [0.165 * side * shoulderSpread, 0.18],
            [0.075 * side * bulk, 0.11],
            [0.012 * side, 0.14],
          ], 0.020, 0.006),
          shadowBodyMat
        );
        pecPlate.position.set(0, 0.02, 0.150 * bulk);
        pecPlate.rotation.y = -side * 0.22;
        pecPlate.castShadow = true;
        torso.add(pecPlate);
      });

      // Bao kiếm đeo chéo sau lưng hòa liền silhouette bóng tối
      if (!isCaster) {
        const backSheath = new THREE.Group();
        backSheath.position.set(-0.02, 0.22, -0.195 * bulk);
        backSheath.rotation.z = 0.56;

        const sheathBody = new THREE.Mesh(
          createExtrudedBlade([
            [-0.030, -0.58], [0.030, -0.58], [0.036, 0.42], [-0.036, 0.42],
          ], 0.026, 0.007),
          shadowBodyMat
        );
        const sheathMouth = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.045, 0.044), shadowBodyMat);
        sheathMouth.position.y = 0.42;
        const sheathTip = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.12, 4), shadowBodyMat);
        sheathTip.rotation.x = Math.PI;
        sheathTip.position.y = -0.64;
        const sheathGripStub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.22, 8), shadowBodyMat);
        sheathGripStub.position.y = 0.54;
        const sheathPommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.030, 0), shadowBodyMat);
        sheathPommel.position.y = 0.66;

        backSheath.add(sheathBody, sheathMouth, sheathTip, sheathGripStub, sheathPommel);
        torso.add(backSheath);
        this.parts.backSheath = backSheath;
      } else {
        const backHalo = new THREE.Group();
        backHalo.position.set(0, 0.34, -0.26);
        const outerH = new THREE.Mesh(
          new THREE.TorusGeometry(0.46, 0.016, 10, 36),
          new THREE.MeshBasicMaterial({
            color: e.colorInt,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
          })
        );
        const innerH = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.012, 8, 6),
          new THREE.MeshBasicMaterial({
            color: e.trimColor,
            transparent: true,
            opacity: 0.75,
          })
        );
        backHalo.add(outerH, innerH);
        torso.add(backHalo);
        this.parts.backHalo = backHalo;
      }

      // Khăn choàng cổ bóng tối 3 đốt (đốt cuối tự tan thành khói lửa!)
      const neckScarfCollar = new THREE.Mesh(
        new THREE.TorusGeometry(0.118, 0.036, 10, 22),
        shadowBodyMat
      );
      neckScarfCollar.rotation.x = Math.PI / 2 + 0.16;
      neckScarfCollar.position.set(0, 0.425, 0.005);
      torso.add(neckScarfCollar);

      const scarfSeg1 = new THREE.Group();
      scarfSeg1.position.set(0.03, 0.405, -0.125);
      const scarfTail1A = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(-0.02, 0, 0),
            new THREE.Vector3(-0.04, -0.16, -0.05),
            new THREE.Vector3(-0.07, -0.34, -0.07),
          ],
          0.056,
          0.044,
          12,
          8,
          0.26
        ),
        shadowBodyMat
      );
      const scarfTail1B = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0.03, 0, 0),
            new THREE.Vector3(0.06, -0.14, -0.04),
            new THREE.Vector3(0.09, -0.28, -0.06),
          ],
          0.038,
          0.022,
          10,
          7,
          0.26
        ),
        shadowScarfMat
      );
      scarfSeg1.add(scarfTail1A, scarfTail1B);

      const scarfSeg2 = new THREE.Group();
      scarfSeg2.position.set(-0.07, -0.33, -0.07);
      const scarfTail2 = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-0.02, -0.16, -0.03),
            new THREE.Vector3(-0.03, -0.33, -0.04),
          ],
          0.045,
          0.032,
          10,
          8,
          0.24
        ),
        shadowBodyMat
      );
      scarfSeg2.add(scarfTail2);

      const scarfSeg3 = new THREE.Group();
      scarfSeg3.position.set(-0.03, -0.32, -0.04);
      const scarfTail3 = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-0.01, -0.15, -0.02),
            new THREE.Vector3(0.0, -0.34, -0.01),
          ],
          0.032,
          0.004,
          10,
          7,
          0.22
        ),
        shadowScarfMat
      );
      scarfSeg3.add(scarfTail3);
      scarfSeg2.add(scarfSeg3);
      scarfSeg1.add(scarfSeg2);
      torso.add(scarfSeg1);

      this.parts.cloak = scarfSeg1;
      this.parts.scarfSeg1 = scarfSeg1;
      this.parts.scarfSeg2 = scarfSeg2;
      this.parts.scarfSeg3 = scarfSeg3;
      this.parts.ribbons = [];

      // =========================================================================
      // 3. KHỚP CỔ -> ĐẦU BÓNG TỐI SỪNG CONG + MẮT LINH KHÍ 3D SẮC LẸM
      // =========================================================================
      const neckGroup = new THREE.Group();
      neckGroup.position.set(0, 0.42, 0.008);
      torso.add(neckGroup);
      this.parts.neck = neckGroup;

      const neckMesh = new THREE.Mesh(
        createSculptedLathe(
          [
            [0.082, -0.02],
            [0.058, 0.04],
            [0.054, 0.115],
          ],
          14,
          { scaleX: 0.96, scaleZ: 0.96 }
        ),
        shadowBodyMat
      );
      neckGroup.add(neckMesh);

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.095, 0.006);
      neckGroup.add(headGroup);
      this.parts.head = headGroup;

      const helmMesh = new THREE.Mesh(createSculptedHelmGeo(0.128), shadowBodyMat);
      helmMesh.position.y = 0.125;
      helmMesh.castShadow = true;
      headGroup.add(helmMesh);

      const jawMask = new THREE.Mesh(
        createExtrudedBlade([
          [0, 0.02], [0.095, 0.05], [0.088, -0.035], [0.042, -0.085], [0, -0.098],
          [-0.042, -0.085], [-0.088, -0.035], [-0.095, 0.05],
        ], 0.055, 0.008),
        shadowBodyMat
      );
      jawMask.position.set(0, 0.082, 0.088);
      headGroup.add(jawMask);

      const browCrest = new THREE.Mesh(
        createExtrudedBlade([
          [0, 0.068], [0.098, 0.020], [0.084, -0.010], [0, 0.018], [-0.084, -0.010], [-0.098, 0.020],
        ], 0.024, 0.005),
        shadowBodyMat
      );
      browCrest.position.set(0, 0.165, 0.120);
      headGroup.add(browCrest);

      // Đôi mắt 3D phát linh quang rực rỡ xuyên qua màn bóng tối
      [-1, 1].forEach((side) => {
        const eyeMesh = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0], [0.046 * side, 0.014], [0.040 * side, 0.002], [0.004 * side, -0.008],
          ], 0.014, 0.002),
          accentGlowMat
        );
        eyeMesh.position.set(side * 0.018, 0.130, 0.125);
        eyeMesh.rotation.y = -side * 0.24;
        headGroup.add(eyeMesh);
      });

      const neckFlap = new THREE.Mesh(
        createCurvedPlateGeo(0.126, 0.148, 0.13, Math.PI * 1.12, 14),
        shadowBodyMat
      );
      neckFlap.rotation.y = Math.PI;
      neckFlap.position.set(0, 0.058, -0.010);
      neckFlap.rotation.x = 0.14;
      headGroup.add(neckFlap);

      // Cặp sừng cong vuốt ngược hòa liền khối đầu bóng tối
      const hornScale = isTank ? 1.28 : isCaster ? 0.92 : 1.10;
      [-1, 1].forEach((side) => {
        const horn = new THREE.Mesh(
          createTaperedStrandGeo(
            [
              new THREE.Vector3(side * 0.048, 0.215, 0.095),
              new THREE.Vector3(side * 0.072 * hornScale, 0.295 * hornScale, 0.072),
              new THREE.Vector3(side * 0.064 * hornScale, 0.375 * hornScale, 0.015),
              new THREE.Vector3(side * 0.042 * hornScale, 0.435 * hornScale, -0.045),
            ],
            0.024 * hornScale,
            0.003,
            14,
            8,
            0.72
          ),
          shadowBodyMat
        );
        horn.castShadow = true;
        headGroup.add(horn);
      });

      const crownRidge = new THREE.Mesh(
        createTaperedStrandGeo(
          [
            new THREE.Vector3(0, 0.225, 0.095),
            new THREE.Vector3(0, 0.285, 0.010),
            new THREE.Vector3(0, 0.245, -0.115),
          ],
          0.020,
          0.012,
          12,
          6,
          0.35
        ),
        shadowBodyMat
      );
      headGroup.add(crownRidge);

      // =========================================================================
      // 4. CHUỖI KHỚP TAY LIỀN KHỐI BÓNG TỐI (CLAVICLE -> SHOULDER -> ELBOW -> WRIST -> FIST)
      // =========================================================================
      const shoulderX = 0.245 * shoulderSpread;
      ['L', 'R'].forEach((sideKey) => {
        const sign = sideKey === 'L' ? -1 : 1;

        const clavicle = new THREE.Group();
        clavicle.position.set(sign * 0.08, 0.37, 0);
        torso.add(clavicle);
        this.parts['clavicle' + sideKey] = clavicle;

        const shoulder = new THREE.Group();
        shoulder.position.set(sign * (shoulderX - 0.08), -0.012, 0);
        clavicle.add(shoulder);
        this.parts['shoulder' + sideKey] = shoulder;

        const deltoidBall = new THREE.Mesh(
          new THREE.SphereGeometry(0.074 * bulk, 16, 14),
          shadowBodyMat
        );
        deltoidBall.scale.set(1.06, 1.10, 0.98);
        shoulder.add(deltoidBall);

        const pScale = isTank ? 1.24 : isCaster ? 0.88 : 1.04;
        const pauldronTop = new THREE.Mesh(
          createExtrudedBlade([
            [-0.02 * sign, 0.075],
            [0.105 * sign * pScale, 0.062 * pScale],
            [0.135 * sign * pScale, -0.025 * pScale],
            [0.065 * sign * pScale, -0.065 * pScale],
            [-0.02 * sign, 0.02],
          ], 0.145 * pScale, 0.016),
          shadowBodyMat
        );
        pauldronTop.position.set(sign * 0.01, 0.022, 0);
        pauldronTop.castShadow = true;
        shoulder.add(pauldronTop);

        const pauldronLow = new THREE.Mesh(
          createCurvedPlateGeo(0.088 * pScale, 0.080 * pScale, 0.095 * pScale, Math.PI * 0.92, 12),
          shadowBodyMat
        );
        pauldronLow.rotation.y = sign * Math.PI * 0.5;
        pauldronLow.position.set(sign * 0.012, -0.055, 0);
        pauldronLow.rotation.z = -sign * 0.16;
        shoulder.add(pauldronLow);

        const upperArmGeo = createSculptedLathe(
          [
            [0.048 * bulk, -0.31],
            [0.058 * bulk, -0.22],
            [0.069 * bulk, -0.12],
            [0.070 * bulk, -0.04],
            [0.058 * bulk, 0.02],
          ],
          18,
          {
            scaleX: 0.94,
            scaleZ: 1.06,
            frontBulge: (t) => Math.sin(t * Math.PI) * 0.014 * bulk,
            backBulge: (t) => Math.exp(-Math.pow((t - 0.62) / 0.25, 2)) * 0.012 * bulk,
          }
        );
        const upperArm = new THREE.Mesh(upperArmGeo, shadowBodyMat);
        upperArm.castShadow = true;
        shoulder.add(upperArm);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.31, 0);
        shoulder.add(elbow);
        this.parts['elbow' + sideKey] = elbow;

        const elbowBall = new THREE.Mesh(
          new THREE.SphereGeometry(0.050 * bulk, 14, 12),
          shadowBodyMat
        );
        elbow.add(elbowBall);

        const elbowGuard = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0.055], [0.036, 0.008], [0.024, -0.052], [0, -0.072], [-0.024, -0.052], [-0.036, 0.008],
          ], 0.016, 0.005),
          shadowBodyMat
        );
        elbowGuard.position.set(0, 0, -0.046 * bulk);
        elbow.add(elbowGuard);

        const forearmGeo = createSculptedLathe(
          [
            [0.036 * bulk, -0.29],
            [0.042 * bulk, -0.20],
            [0.056 * bulk, -0.10],
            [0.058 * bulk, -0.03],
            [0.048 * bulk, 0.018],
          ],
          18,
          { scaleX: 0.92, scaleZ: 1.04 }
        );
        const forearm = new THREE.Mesh(forearmGeo, shadowBodyMat);
        forearm.castShadow = true;
        elbow.add(forearm);

        const vambrace = new THREE.Mesh(
          createCurvedPlateGeo(0.060 * bulk, 0.042 * bulk, 0.22, Math.PI * 1.48, 12),
          shadowBodyMat
        );
        vambrace.position.y = -0.155;
        vambrace.rotation.y = sign * Math.PI * 0.5;
        vambrace.castShadow = true;
        elbow.add(vambrace);

        const vambraceFin = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0.09], [0.028, 0.04], [0.018, -0.09], [0, -0.10],
          ], 0.014, 0.004),
          shadowBodyMat
        );
        vambraceFin.position.set(sign * 0.044 * bulk, -0.15, -0.01);
        vambraceFin.rotation.y = sign > 0 ? 0 : Math.PI;
        elbow.add(vambraceFin);

        const wrist = new THREE.Group();
        wrist.position.set(0, -0.29, 0);
        elbow.add(wrist);
        this.parts['wrist' + sideKey] = wrist;

        const wristBall = new THREE.Mesh(new THREE.SphereGeometry(0.036 * bulk, 12, 10), shadowBodyMat);
        wrist.add(wristBall);

        const fistGroup = new THREE.Group();
        fistGroup.position.set(0, -0.02, 0);
        wrist.add(fistGroup);
        this.parts['hand' + sideKey] = fistGroup;

        const palmBlock = new THREE.Mesh(
          createSculptedLathe(
            [
              [0.030 * bulk, -0.072],
              [0.040 * bulk, -0.042],
              [0.036 * bulk, 0.0],
            ],
            12,
            { scaleX: 0.85, scaleZ: 1.18 }
          ),
          shadowBodyMat
        );
        palmBlock.castShadow = true;
        fistGroup.add(palmBlock);

        const curledFingers = new THREE.Mesh(
          new THREE.BoxGeometry(0.044 * bulk, 0.044 * bulk, 0.078 * bulk),
          shadowBodyMat
        );
        curledFingers.position.set(-sign * 0.012 * bulk, -0.068 * bulk, 0.004);
        curledFingers.rotation.z = sign * 0.22;
        fistGroup.add(curledFingers);

        const knuckleArmor = new THREE.Mesh(
          createExtrudedBlade([
            [-0.036, 0.022], [0.038, 0.022], [0.034, -0.032], [-0.032, -0.032],
          ], 0.016, 0.005),
          shadowBodyMat
        );
        knuckleArmor.rotation.y = sign * Math.PI * 0.5;
        knuckleArmor.position.set(sign * 0.032 * bulk, -0.042 * bulk, 0.004);
        fistGroup.add(knuckleArmor);

        const thumbWrap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.013 * bulk, 0.011 * bulk, 0.052 * bulk, 8),
          shadowBodyMat
        );
        thumbWrap.position.set(-sign * 0.022 * bulk, -0.046 * bulk, 0.036 * bulk);
        thumbWrap.rotation.x = 0.85;
        thumbWrap.rotation.z = sign * 0.45;
        fistGroup.add(thumbWrap);

        const weaponMount = new THREE.Group();
        weaponMount.position.set(-sign * 0.012, -0.062, 0.018);
        weaponMount.rotation.x = Math.PI * 0.52;
        wrist.add(weaponMount);
        this.parts['weaponMount' + sideKey] = weaponMount;
      });

      // =========================================================================
      // 5. CHUỖI KHỚP CHÂN LIỀN KHỐI BÓNG TỐI (HIP -> KNEE -> ANKLE -> BOOT)
      // =========================================================================
      ['L', 'R'].forEach((sideKey) => {
        const sign = sideKey === 'L' ? -1 : 1;

        const hip = new THREE.Group();
        hip.position.set(sign * 0.115 * bulk, -0.04, 0);
        pelvis.add(hip);
        this.parts['hip' + sideKey] = hip;

        const hipJointBall = new THREE.Mesh(
          new THREE.SphereGeometry(0.088 * bulk, 16, 12),
          shadowBodyMat
        );
        hip.add(hipJointBall);

        const thighGeo = createSculptedLathe(
          [
            [0.063 * bulk, -0.45],
            [0.080 * bulk, -0.34],
            [0.096 * bulk, -0.18],
            [0.100 * bulk, -0.06],
            [0.085 * bulk, 0.02],
          ],
          18,
          {
            scaleX: 0.96,
            scaleZ: 1.06,
            frontBulge: (t) => Math.sin(t * Math.PI) * 0.018 * bulk,
          }
        );
        const thigh = new THREE.Mesh(thighGeo, shadowBodyMat);
        thigh.castShadow = true;
        hip.add(thigh);

        const knee = new THREE.Group();
        knee.position.set(0, -0.45, 0);
        hip.add(knee);
        this.parts['knee' + sideKey] = knee;

        const kneeBall = new THREE.Mesh(
          new THREE.SphereGeometry(0.064 * bulk, 14, 12),
          shadowBodyMat
        );
        knee.add(kneeBall);

        const kneeGuard = new THREE.Mesh(
          createExtrudedBlade([
            [0, 0.072], [0.052 * bulk, 0.024], [0.040 * bulk, -0.054], [0, -0.078],
            [-0.040 * bulk, -0.054], [-0.052 * bulk, 0.024],
          ], 0.022, 0.006),
          shadowBodyMat
        );
        kneeGuard.position.set(0, 0.005, 0.058 * bulk);
        knee.add(kneeGuard);

        const shinGeo = createSculptedLathe(
          [
            [0.045 * bulk, -0.44],
            [0.050 * bulk, -0.34],
            [0.070 * bulk, -0.20],
            [0.074 * bulk, -0.10],
            [0.063 * bulk, 0.015],
          ],
          18,
          {
            scaleX: 0.92,
            scaleZ: 1.05,
            backBulge: (t) => Math.exp(-Math.pow((t - 0.62) / 0.24, 2)) * 0.026 * bulk,
          }
        );
        const shin = new THREE.Mesh(shinGeo, shadowBodyMat);
        shin.castShadow = true;
        knee.add(shin);

        const ankle = new THREE.Group();
        ankle.position.set(0, -0.44, 0);
        knee.add(ankle);
        this.parts['ankle' + sideKey] = ankle;

        const ankleBall = new THREE.Mesh(new THREE.SphereGeometry(0.044 * bulk, 12, 10), shadowBodyMat);
        ankle.add(ankleBall);

        const heelBlock = new THREE.Mesh(
          createSculptedLathe(
            [
              [0.046 * bulk, -0.088],
              [0.050 * bulk, -0.048],
              [0.044 * bulk, 0.0],
            ],
            12,
            { scaleX: 0.95, scaleZ: 1.15 }
          ),
          shadowBodyMat
        );
        heelBlock.position.set(0, 0, -0.018);
        heelBlock.castShadow = true;

        const vamp = new THREE.Mesh(
          createTaperedStrandGeo(
            [
              new THREE.Vector3(0, -0.032, -0.015),
              new THREE.Vector3(0, -0.055, 0.068),
              new THREE.Vector3(0, -0.066, 0.148),
              new THREE.Vector3(0, -0.058, 0.195),
            ],
            0.052 * bulk,
            0.024 * bulk,
            12,
            10,
            0.60
          ),
          shadowBodyMat
        );
        vamp.castShadow = true;

        const sole = new THREE.Mesh(
          createExtrudedBlade([
            [-0.044 * bulk, -0.058], [0.044 * bulk, -0.058], [0.052 * bulk, 0.072],
            [0.038 * bulk, 0.175], [0, 0.200], [-0.038 * bulk, 0.175], [-0.052 * bulk, 0.072],
          ], 0.020, 0.004),
          shadowBodyMat
        );
        sole.rotation.x = Math.PI / 2;
        sole.position.set(0, -0.079, 0);

        ankle.add(heelBlock, vamp, sole);
      });

      // =========================================================================
      // 6. GẮN VŨ KHÍ & TRANG BỊ ĐẶC TRƯNG TỪNG HỆ DPS
      // =========================================================================
      if (this.config.weaponType === 'tome') {
        const tomeObj = buildFloatingTome(e, shadowBodyMat);
        tomeObj.group.position.set(0.68, 1.55, 0.28);
        this.root.add(tomeObj.group);
        this.parts.floatingTome = tomeObj;
      } else if (this.dpsElem === 'lightning') {
        // HỆ LÔI: 2 Cánh Tay Khổng Lồ hóa thân từ sấm sét tinh xảo hai bên vai
        const giantL = buildGiantLightningArm('L');
        giantL.root.position.set(-0.62, 1.72, -0.08);
        const giantR = buildGiantLightningArm('R');
        giantR.root.position.set(0.62, 1.72, -0.08);
        this.root.add(giantL.root, giantR.root);
        this.parts.giantArmL = giantL;
        this.parts.giantArmR = giantR;

        const wristWepR = buildWeaponMesh('thunder_arms', e, shadowBodyMat);
        const wristWepL = buildWeaponMesh('thunder_arms', e, shadowBodyMat);
        this.parts.weaponMountR.add(wristWepR);
        this.parts.weaponMountL.add(wristWepL);
        this.parts.weaponR = wristWepR;
      } else if (this.dpsElem === 'water') {
        // HỆ THỦY: 2 Thanh Kiếm Bay Lơ Lửng bên cạnh cơ thể (phóng thẳng tới địch khi tấn công!)
        const fSwordL = buildFloatingWaterSword();
        fSwordL.position.set(-0.76, 1.38, 0.24);
        const fSwordR = buildFloatingWaterSword();
        fSwordR.position.set(0.76, 1.38, 0.24);
        this.root.add(fSwordL, fSwordR);
        this.parts.floatingSwordL = fSwordL;
        this.parts.floatingSwordR = fSwordR;
      } else {
        const mainWep = buildWeaponMesh(this.config.weaponType, e, shadowBodyMat);
        this.parts.weaponMountR.add(mainWep);
        // trượng dựng gần thẳng đứng khi cầm ở tư thế nghỉ (góc đo từ hướng khớp tay idle), không chéo xuyên qua thân
        if (this.config.weaponType === 'wood_staff') mainWep.rotation.set(-0.763, 0.169, -0.416);
        this.parts.weaponR = mainWep;
        if (mainWep.userData.fireBladeAura) {
          this.attachments.fireBladeAura = mainWep.userData.fireBladeAura;
          this.attachments.alwaysFireBlade = !!mainWep.userData.alwaysFireBlade;
          this.attachments.bladeTongues = mainWep.userData.bladeTongues || null;
        }
        if (mainWep.userData.iceColdAura) {
          this.attachments.iceColdAura = mainWep.userData.iceColdAura;
        }
        if (mainWep.userData.bladeEmitFire) {
          // Lửa đỏ bốc liên tục dọc lưỡi, sinh trong không gian thế giới → kéo vệt lửa theo đường vung kiếm
          const bladeGeo = mainWep.userData.bladeGeo;
          const tmpBlade = new THREE.Vector3();
          this._addEmitter(createRigEmitter(e, 72, {
            role: this.role,
            additive: true,
            mode: 0,
            lifeMin: 0.22,
            lifeMax: 0.5,
            sizeMin: 0.14,
            sizeMax: 0.3,
            alpha: 0.62,
            trail: 0.85,
            spawn: (rig, out) => {
              bladeGeo.userData.edgeAt(0.06 + Math.random() * 0.9, tmpBlade);
              tmpBlade.z += (Math.random() - 0.5) * 0.02;
              mainWep.localToWorld(out.copy(tmpBlade));
              rig.root.worldToLocal(out);
            },
            velocity: (out) => out.set((Math.random() - 0.5) * 0.35, 0.8 + Math.random() * 0.9, (Math.random() - 0.5) * 0.35),
          }));
        }
        if (mainWep.userData.bladeEmitFrost) {
          // Hàn khí cực mạnh: sương lạnh nặng trĩu tràn ra từ lưỡi kiếm, chìm xuống rồi loang là là mặt sân
          const bladeGeo = mainWep.userData.bladeGeo;
          const tmpBlade = new THREE.Vector3();
          this._addEmitter(createRigEmitter(e, 56, {
            role: this.role,
            additive: false,
            mode: 1,
            coreHex: 0xf2fdff,
            edgeHex: 0x8fd8ff,
            lifeMin: 0.7,
            lifeMax: 1.3,
            sizeMin: 0.28,
            sizeMax: 0.55,
            alpha: 0.32,
            trail: 0.6,
            floorY: 0.08,
            floorSpread: 2.4,
            spawn: (rig, out) => {
              bladeGeo.userData.edgeAt(0.05 + Math.random() * 0.9, tmpBlade);
              tmpBlade.x *= Math.random() < 0.5 ? -1 : 1;
              mainWep.localToWorld(out.copy(tmpBlade));
              rig.root.worldToLocal(out);
            },
            velocity: (out) => out.set((Math.random() - 0.5) * 0.5, -0.5 - Math.random() * 0.6, (Math.random() - 0.5) * 0.5),
          }));
        }
        if (this.config.weaponType === 'dual_blades') {
          const offWep = buildWeaponMesh('dual_blades', e, shadowBodyMat);
          this.parts.weaponMountL.add(offWep);
          this.parts.weaponL = offWep;
        }
      }

      // HỆ MỘC: Vòng tròn lốc xoáy xoay phía sau lưng
      if (this.dpsElem === 'wood') {
        const vortexRing = buildWoodVortexCircle();
        vortexRing.position.set(0, 0.28, -0.34);
        this.parts.torso.add(vortexRing);
        this.parts.woodVortexRing = vortexRing;
      }

      // HỆ BĂNG: Gắn Chiến Giáp Hàn Sương bảo vệ quanh toàn bộ cơ thể
      if (this.dpsElem === 'ice') {
        attachIceBattleArmor(this.parts);
      }
    }

    /**
     * Xây dựng hệ thống NGỌN LỬA BÓNG TỐI CÙNG MÀU CƠ THỂ tỏa ra 3 lớp:
     * 1) Áo lửa 3D khối (Volumetric Shadow-Flame Shrouds) bám trên thân, vai, cẳng tay, ống chân & mặt đất
     * 2) 120 lưỡi lửa bóng tối GPU bốc trực tiếp từ các khớp chuyển động + kéo vệt theo vận tốc di chuyển
     * 3) Tàn lửa linh khí siêu mảnh làm nổi bật khối lửa đen trên mọi phông nền
     */
    _buildShadowFlameSystem() {
      const e = this.elemCfg;
      const p = this.parts;
      const isTank = this.role === 'tank';
      const bulk = isTank ? 1.15 : this.role === 'buff' || this.role === 'heal' ? 0.92 : 1.02;

      const isFireDps = this.dpsElem === 'fire';
      const isLightningDps = this.dpsElem === 'lightning';
      const isWaterDps = this.dpsElem === 'water';
      const isIceDps = this.dpsElem === 'ice';

      // --- LỚP 1: ÁO HÀO QUANG 3D KHỐI BÁM SÁT CƠ THỂ ---
      const torsoFlameMat = createShadowFlameAuraMaterial(e, {
        role: this.role,
        additive: isFireDps,
        opacity: isFireDps ? 0.72 : isWaterDps ? 0.54 : 0.88,
        speed: isFireDps ? 3.8 : 2.9,
        freqX: 5.5,
        freqY: 2.6,
        swayAmp: isFireDps ? 0.11 : 0.085,
      });
      const limbFlameMat = createShadowFlameAuraMaterial(e, {
        role: this.role,
        additive: isFireDps,
        opacity: isFireDps ? 0.65 : isWaterDps ? 0.45 : 0.78,
        speed: isFireDps ? 4.2 : 3.4,
        freqX: 4.5,
        freqY: 2.2,
        swayAmp: isFireDps ? 0.075 : 0.055,
      });
      const poolMat = createShadowPoolMaterial(e, this.role);

      this._flameAuraShaders.push(torsoFlameMat, limbFlameMat);
      this._shadowShaders.push(torsoFlameMat, limbFlameMat, poolMat);

      const torsoShroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46 * bulk, 0.25 * bulk, 0.86, 22, 12, true),
        torsoFlameMat
      );
      torsoShroud.scale.set(1.08, 1.0, 0.84);
      torsoShroud.position.set(0, 0.36, -0.02);
      p.torso.add(torsoShroud);

      const pelvisShroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32 * bulk, 0.22 * bulk, 0.56, 18, 8, true),
        limbFlameMat
      );
      pelvisShroud.scale.set(1.05, 1.0, 0.86);
      pelvisShroud.position.set(0, 0.14, 0);
      p.pelvis.add(pelvisShroud);

      ['L', 'R'].forEach((sideKey) => {
        const armShroud = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115 * bulk, 0.068 * bulk, 0.42, 12, 6, true),
          limbFlameMat
        );
        armShroud.position.set(0, -0.08, 0);
        p['elbow' + sideKey].add(armShroud);

        const legShroud = new THREE.Mesh(
          new THREE.CylinderGeometry(0.145 * bulk, 0.082 * bulk, 0.52, 12, 6, true),
          limbFlameMat
        );
        legShroud.position.set(0, -0.18, 0);
        p['knee' + sideKey].add(legShroud);
      });

      const shadowPool = new THREE.Mesh(
        new THREE.PlaneGeometry(isIceDps ? 2.85 : 1.85, isIceDps ? 2.85 : 1.85),
        poolMat
      );
      shadowPool.rotation.x = -Math.PI / 2;
      shadowPool.position.y = 0.025;
      if (this.dpsElem === 'wood') shadowPool.visible = false;
      this.root.add(shadowPool);
      this.parts.shadowPool = shadowPool;

      // --- LỚP 2: NGỌN LỬA / ÂM KHÍ GPU BỐC HOẶC PHẢ TỪ CƠ THỂ ---
      // Lôi/Thủy/Mộc DPS có hiệu ứng riêng (tia sét, thân nước đồng nhất, lốc xoáy) → không phủ lửa bóng tối
      const noWisps = isLightningDps || isWaterDps || this.dpsElem === 'wood';
      const wispCount = noWisps ? 0 : isFireDps ? 110 : 120;
      const wispSys = createShadowFlameWispSystem(e, wispCount, {
        role: this.role,
        additive: isFireDps,
        mode: isFireDps ? 0 : isIceDps ? 1 : 2,
        coreHex: isFireDps ? 0xff2a08 : isIceDps ? 0xdff8ff : undefined,
        edgeHex: isFireDps ? 0xffb329 : isIceDps ? 0x62d9ff : undefined,
      });
      this._wispSystem = wispSys;
      this._shadowShaders.push(wispSys.mat);
      this.root.add(wispSys.points);

      const emitterPool = [
        { key: 'torso', spread: 0.22, yOff: 0.24 },
        { key: 'torso', spread: 0.24, yOff: 0.36 },
        { key: 'head', spread: 0.12, yOff: 0.18 },
        { key: 'shoulderL', spread: 0.12, yOff: 0.02 },
        { key: 'shoulderR', spread: 0.12, yOff: 0.02 },
        { key: 'elbowL', spread: 0.08, yOff: -0.06 },
        { key: 'elbowR', spread: 0.08, yOff: -0.06 },
        { key: 'wristL', spread: 0.07, yOff: -0.02 },
        { key: 'wristR', spread: 0.07, yOff: -0.02 },
        { key: 'pelvis', spread: 0.20, yOff: 0.04 },
        { key: 'kneeL', spread: 0.10, yOff: -0.05 },
        { key: 'kneeR', spread: 0.10, yOff: -0.05 },
        { key: 'ankleL', spread: 0.10, yOff: 0.04 },
        { key: 'ankleR', spread: 0.10, yOff: 0.04 },
      ];

      this._wispState = [];
      for (let i = 0; i < wispCount; i++) {
        const em = emitterPool[i % emitterPool.length];
        const maxLife = isIceDps ? 0.85 + Math.random() * 0.65 : 0.45 + Math.random() * 0.55;
        const outAngle = Math.random() * Math.PI * 2;
        this._wispState.push({
          emitter: em,
          life: Math.random() * maxLife,
          maxLife,
          // Hệ Hỏa: ngọn lửa tỏa nhẹ ra xung quanh + bốc lên; Hệ Băng: âm khí lạnh phả tự nhiên từ trên xuống đất!
          vx: isIceDps
            ? Math.cos(outAngle) * (0.28 + Math.random() * 0.36)
            : isFireDps
            ? Math.cos(outAngle) * (0.22 + Math.random() * 0.34)
            : (Math.random() - 0.5) * 0.28,
          vy: isIceDps
            ? -(0.65 + Math.random() * 0.55)
            : isFireDps
            ? 1.05 + Math.random() * 1.35
            : 0.85 + Math.random() * 1.15,
          vz: isIceDps
            ? Math.sin(outAngle) * (0.28 + Math.random() * 0.36)
            : isFireDps
            ? Math.sin(outAngle) * (0.22 + Math.random() * 0.34)
            : (Math.random() - 0.5) * 0.28,
          baseSize: isIceDps ? 0.32 + Math.random() * 0.34 : isFireDps ? 0.42 + Math.random() * 0.45 : 0.26 + Math.random() * 0.34,
          swirlPhase: Math.random() * Math.PI * 2,
          initialized: false,
        });
      }

      // HỆ BĂNG: Lớp sương âm khí lạnh lẽo tỏa đều là là trên mặt đất dưới chân
      if (isIceDps) {
        const chillCount = 56;
        const chillPos = new Float32Array(chillCount * 3);
        const chillGeo = new THREE.BufferGeometry();
        chillGeo.setAttribute('position', new THREE.BufferAttribute(chillPos, 3));
        const chillMat = new THREE.PointsMaterial({
          map: createSoftGlowTexture(),
          color: 0xc9f4ff,
          size: 0.72,
          transparent: true,
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const chillPts = new THREE.Points(chillGeo, chillMat);
        chillPts.frustumCulled = false;
        this.root.add(chillPts);
        this._iceChillSystem = { points: chillPts, geo: chillGeo, mat: chillMat, count: chillCount };
        this._iceChillState = [];
        for (let i = 0; i < chillCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 0.25 + Math.random() * 1.65;
          chillPos[i * 3] = Math.cos(a) * r;
          chillPos[i * 3 + 1] = 0.08 + Math.random() * 0.25;
          chillPos[i * 3 + 2] = Math.sin(a) * r;
          this._iceChillState.push({
            angle: a,
            radius: r,
            maxR: 1.75 + Math.random() * 0.6,
            speedR: 0.42 + Math.random() * 0.45,
          });
        }
      }

      // HỆ LÔI: Nhóm tia lửa điện phóng ra ngoài xung quanh cơ thể đen tím
      if (isLightningDps) {
        const sparkGroup = new THREE.Group();
        this.root.add(sparkGroup);
        this.parts.lightningSparkGroup = sparkGroup;
      }

      // --- LỚP 3: 32 TÀN LỬA / LINH TỬ SIÊU MẢNH BAY RA TỪ CƠ THỂ ---
      const emberCount = isFireDps ? 48 : 32;
      const emberPos = new Float32Array(emberCount * 3);
      const emberGeo = new THREE.BufferGeometry();
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
      const emberMat = new THREE.PointsMaterial({
        map: createSoftGlowTexture(),
        color: e.colorInt,
        size: isFireDps ? 0.20 : 0.14,
        transparent: true,
        opacity: 0.76,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const emberPoints = new THREE.Points(emberGeo, emberMat);
      emberPoints.frustumCulled = false;
      this.root.add(emberPoints);
      this._emberSystem = { points: emberPoints, geo: emberGeo, mat: emberMat, count: emberCount };
      this._emberState = [];
      for (let i = 0; i < emberCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 0.15 + Math.random() * (isFireDps ? 0.62 : 0.42);
        emberPos[i * 3] = Math.cos(a) * r;
        emberPos[i * 3 + 1] = 0.15 + Math.random() * 1.85;
        emberPos[i * 3 + 2] = Math.sin(a) * r;
        this._emberState.push({
          speedY: isIceDps ? -(0.45 + Math.random() * 0.45) : 0.75 + Math.random() * 0.95,
          angle: a,
          radius: r,
          swirl: (Math.random() > 0.5 ? 1 : -1) * (0.8 + Math.random() * 1.2),
        });
      }
    }

    /**
     * Dựng sẵn các hào quang & trạng thái gắn trực tiếp lên nhân vật
     */
    _buildPersistentAuras() {
      const glowTex = createSoftGlowTexture();

      // 1. Khiên Nham
      const geoShieldGroup = new THREE.Group();
      geoShieldGroup.position.y = 1.08;
      const shieldShell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.22, 0),
        new THREE.MeshStandardMaterial({
          color: 0xf5c851,
          emissive: 0xd99b26,
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.28,
          roughness: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const shieldWire = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.25, 0),
        new THREE.MeshBasicMaterial({
          color: 0xffe694,
          wireframe: true,
          transparent: true,
          opacity: 0.85,
        })
      );
      geoShieldGroup.add(shieldShell, shieldWire);
      geoShieldGroup.visible = false;
      this.root.add(geoShieldGroup);
      this.attachments.geoShield = geoShieldGroup;

      // 2. 4 Quả Cầu Nước xoay đều sau lưng (Buff HP Q)
      const waterOrbsGroup = new THREE.Group();
      waterOrbsGroup.position.set(0, 1.32, -0.45);
      const orbMat = new THREE.MeshStandardMaterial({
        color: 0x38d9ff,
        emissive: 0x1ea8ff,
        emissiveIntensity: 1.25,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.92,
      });
      const orbGlowMat = new THREE.MeshBasicMaterial({
        color: 0x9cf7ff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const waterOrbs = [];
      for (let i = 0; i < 4; i++) {
        const orbHolder = new THREE.Group();
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), orbMat);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), orbGlowMat);
        orbHolder.add(sphere, halo);
        waterOrbsGroup.add(orbHolder);
        waterOrbs.push(orbHolder);
      }
      waterOrbsGroup.visible = false;
      this.root.add(waterOrbsGroup);
      this.attachments.waterOrbs = { group: waterOrbsGroup, orbs: waterOrbs };

      // 3. Buff ATK E
      const atkBuffGroup = new THREE.Group();
      const redShell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.82, 1.9, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff3219,
          transparent: true,
          opacity: 0.26,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      redShell.position.y = 1.0;
      atkBuffGroup.add(redShell);

      const emberCount = 28;
      const emberPositions = new Float32Array(emberCount * 3);
      for (let i = 0; i < emberCount; i++) {
        const a = (i / emberCount) * Math.PI * 2;
        const r = 0.55 + Math.random() * 0.48;
        emberPositions[i * 3] = Math.cos(a) * r;
        emberPositions[i * 3 + 1] = Math.random() * 2.0;
        emberPositions[i * 3 + 2] = Math.sin(a) * r;
      }
      const emberGeo = new THREE.BufferGeometry();
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
      const emberPoints = new THREE.Points(
        emberGeo,
        new THREE.PointsMaterial({
          map: glowTex,
          color: 0xff6229,
          size: 0.34,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      atkBuffGroup.add(emberPoints);
      atkBuffGroup.visible = false;
      this.root.add(atkBuffGroup);
      this.attachments.atkBuffAura = { group: atkBuffGroup, emberGeo, emberCount };

      // 4. Hồ quang điện xanh tím quanh người (Lôi DPS E)
      const lightningGroup = new THREE.Group();
      const arcMat = new THREE.MeshBasicMaterial({
        color: 0x9b7cff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      });
      const arcs = [];
      for (let i = 0; i < 4; i++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.95 + i * 0.28, 0.042, 6, 20), arcMat);
        arc.position.y = 0.55 + i * 0.48;
        arc.rotation.x = Math.PI / 2 + (i - 1.5) * 0.45;
        lightningGroup.add(arc);
        arcs.push(arc);
      }
      lightningGroup.visible = false;
      this.root.add(lightningGroup);
      this.attachments.lightningAura = { group: lightningGroup, arcs };

      // 4b. Hào quang Lửa Vàng & Ánh Sáng Trắng
      const goldenAura = new THREE.Mesh(
        new THREE.SphereGeometry(1.45, 16, 14),
        new THREE.MeshBasicMaterial({
          color: 0xffd24d,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      goldenAura.scale.set(0.95, 1.45, 0.95);
      goldenAura.position.y = 1.15;
      goldenAura.visible = false;
      this.root.add(goldenAura);
      this.attachments.goldenFireAura = goldenAura;

      const whiteAura = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 16, 14),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      whiteAura.scale.set(0.95, 1.45, 0.95);
      whiteAura.position.y = 1.15;
      whiteAura.visible = false;
      this.root.add(whiteAura);
      this.attachments.whiteIceAura = whiteAura;

      // 5. Hóa đá (Tank Q)
      const stoneMesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.04, 0),
        new THREE.MeshStandardMaterial({
          color: 0xc99c47,
          roughness: 0.85,
          metalness: 0.25,
          transparent: true,
          opacity: 0.66,
          flatShading: true,
        })
      );
      stoneMesh.scale.set(0.9, 1.35, 0.9);
      stoneMesh.position.y = 1.05;
      stoneMesh.visible = false;
      this.root.add(stoneMesh);
      this.attachments.petrifyShell = stoneMesh;

      // 6. Đóng băng (Ice Q)
      const iceMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.08, 0),
        new THREE.MeshStandardMaterial({
          color: 0xbcf2ff,
          emissive: 0x4cc7ff,
          emissiveIntensity: 0.55,
          roughness: 0.12,
          transparent: true,
          opacity: 0.58,
          flatShading: true,
        })
      );
      iceMesh.scale.set(0.88, 1.44, 0.88);
      iceMesh.position.y = 1.08;
      iceMesh.visible = false;
      this.root.add(iceMesh);
      this.attachments.freezeShell = iceMesh;

      // 7. Trói chân (Wood E)
      const vineGroup = new THREE.Group();
      const vineMat = new THREE.MeshStandardMaterial({
        color: 0x269952,
        emissive: 0x165e33,
        emissiveIntensity: 0.45,
        roughness: 0.6,
      });
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.54 - i * 0.05, 0.055, 6, 18), vineMat);
        coil.rotation.x = Math.PI / 2 + (i - 1) * 0.18;
        coil.position.y = 0.24 + i * 0.28;
        vineGroup.add(coil);
      }
      vineGroup.visible = false;
      this.root.add(vineGroup);
      this.attachments.vineSnare = vineGroup;
    }

    setAnimation(name, duration, comboIndex) {
      this.animState = name;
      this.animTimer = 0;
      this.animDuration = duration || 0.45;
      if (typeof comboIndex === 'number') this.comboIndex = comboIndex;
    }

    resetAnimation() {
      this.animState = 'idle';
      this.animTimer = 0;
      this.animDuration = 0.45;
    }

    dispose() {
      if (this.root && this.root.parent) {
        this.root.parent.remove(this.root);
      }
      if (!this.root) return;
      const disposedGeos = new Set();
      const disposedMats = new Set();
      this.root.traverse((child) => {
        if (child.geometry && !disposedGeos.has(child.geometry)) {
          child.geometry.dispose();
          disposedGeos.add(child.geometry);
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m && !disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          }
        }
      });
    }

    getCenterWorldPos(outVec) {
      const v = outVec || new THREE.Vector3();
      const hoverY = this.dpsElem === 'wood' ? 1.72 : 1.25;
      v.set(this.root.position.x, this.root.position.y + hoverY, this.root.position.z);
      return v;
    }

    getWeaponTipWorldPos(outVec) {
      const v = outVec || new THREE.Vector3();
      if (this.dpsElem === 'lightning' && this.parts.giantArmR) {
        const arm = (this.comboIndex % 2 === 0 && this.parts.giantArmL) ? this.parts.giantArmL : this.parts.giantArmR;
        arm.wrist.getWorldPosition(v);
        return v;
      }
      if (this.dpsElem === 'water' && this.parts.floatingSwordR) {
        const sw = (this.comboIndex % 2 === 0 && this.parts.floatingSwordL) ? this.parts.floatingSwordL : this.parts.floatingSwordR;
        sw.getWorldPosition(v);
        return v;
      }
      if (this.parts.weaponR && this.parts.weaponR.userData.tipOffset) {
        v.copy(this.parts.weaponR.userData.tipOffset);
        this.parts.weaponR.localToWorld(v);
        return v;
      }
      if (this.parts.floatingTome) {
        this.parts.floatingTome.group.getWorldPosition(v);
        return v;
      }
      return this.getCenterWorldPos(v);
    }

    /**
     * THỦY DPS: Kích hoạt 2 thanh kiếm bay lơ lửng phóng thẳng tới kẻ địch rồi quay về vị trí
     */
    triggerFloatingSwordAttack(targetWorldPos, comboIdx) {
      let dist = 4.5;
      if (targetWorldPos) {
        const dx = targetWorldPos.x - this.root.position.x;
        const dz = targetWorldPos.z - this.root.position.z;
        dist = clamp(Math.hypot(dx, dz), 2.2, 11.5);
      }
      this._floatingSwordAtk.active = true;
      this._floatingSwordAtk.timer = 0;
      this._floatingSwordAtk.duration = 0.34;
      this._floatingSwordAtk.targetDist = dist;
      this._floatingSwordAtk.combo = comboIdx || 0;
    }

    _addEmitter(em) {
      this._emitters.push(em);
      this._shadowShaders.push(em.sys.mat);
      this.root.add(em.sys.points);
      return em;
    }

    _tickEmitters(dt, localDelta) {
      this.root.updateMatrixWorld(true);
      const v = this._tmpVecA;
      for (let e = 0; e < this._emitters.length; e++) {
        const em = this._emitters[e];
        const sys = em.sys;
        const pos = sys.positions;
        for (let i = 0; i < sys.count; i++) {
          const s = em.state[i];
          if (!s.born) {
            s.delay -= dt;
            sys.alphas[i] = 0;
            if (s.delay > 0) continue;
            s.born = true;
            s.life = s.maxLife = 1; // ép sinh ngay bên dưới
          }
          s.life += dt;
          if (s.life >= s.maxLife) {
            if (!em.active) { sys.alphas[i] = 0; continue; }
            s.life = 0;
            s.maxLife = em.lifeMin + Math.random() * (em.lifeMax - em.lifeMin);
            s.size = em.sizeMin + Math.random() * (em.sizeMax - em.sizeMin);
            em.spawn(this, v);
            pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
            em.velocity(s.vel);
          } else {
            const onFloor = em.floorY !== undefined && pos[i * 3 + 1] <= em.floorY;
            const spread = onFloor ? em.floorSpread : 1;
            pos[i * 3] += s.vel.x * dt * spread - localDelta.x * em.trail;
            pos[i * 3 + 1] = onFloor ? em.floorY : pos[i * 3 + 1] + s.vel.y * dt - localDelta.y * em.trail;
            pos[i * 3 + 2] += s.vel.z * dt * spread - localDelta.z * em.trail;
          }
          const u = s.life / s.maxLife;
          sys.sizes[i] = s.size * (0.5 + smoothstep(0, 0.25, u) * 0.75);
          sys.alphas[i] = em.alpha * smoothstep(0, 0.15, u) * (1 - smoothstep(0.5, 1, u));
        }
        sys.geo.attributes.position.needsUpdate = true;
        sys.geo.attributes.aSize.needsUpdate = true;
        sys.geo.attributes.aAlpha.needsUpdate = true;
      }
    }

    _spawnWispAtJoint(idx, wisp, posArr) {
      const em = wisp.emitter;
      const targetPart = this.parts[em.key] || this.parts.torso;
      const v = this._tmpVecA;
      v.set(
        (Math.random() - 0.5) * em.spread * 2,
        em.yOff + (Math.random() - 0.5) * em.spread,
        (Math.random() - 0.5) * em.spread * 2
      );
      targetPart.localToWorld(v);
      this.root.worldToLocal(v);
      posArr[idx * 3] = v.x;
      posArr[idx * 3 + 1] = Math.max(0.05, v.y);
      posArr[idx * 3 + 2] = v.z;
    }

    /**
     * Cập nhật hoạt ảnh võ học đa khớp & hiệu ứng lửa bóng tối tỏa ra quanh cơ thể
     */
    update(dt, elapsed, state) {
      const p = this.parts;
      const st = state || {};
      const frozen = !!(st.petrified || st.frozen);
      const safeDt = Math.min(dt, 0.05);
      if (!frozen) {
        this.animTimer += safeDt;
      }
      const speedRatio = clamp(st.speedRatio || 0, 0, 1.5);

      if (
        (this.animState === 'attack' ||
          this.animState === 'castE' ||
          this.animState === 'castQ' ||
          this.animState === 'healQ') &&
        this.animTimer >= this.animDuration
      ) {
        this.animState = 'idle';
      }

      const pose = {
        bodyY: -0.025,
        bodyPitch: 0,
        bodyYaw: 0,
        bodyRoll: 0,
        pelvisYaw: 0,
        pelvisRoll: 0,
        waistYaw: 0,
        waistPitch: 0,
        waistRoll: 0,
        torsoYaw: 0,
        torsoPitch: 0,
        torsoRoll: 0,
        neckPitch: 0,
        neckYaw: 0,
        headYaw: 0,
        headPitch: 0,
        headRoll: 0,
        clavLZ: 0,
        clavRZ: 0,
        shRX: -0.18,
        shRY: 0.14,
        shRZ: 0.36,
        elRX: -0.22,
        elRZ: 0,
        wrRX: 0.56,
        wrRY: 0.08,
        wrRZ: 0.14,
        shLX: 0.06,
        shLY: 0,
        shLZ: -0.32,
        elLX: -0.48,
        elLZ: 0.12,
        wrLX: 0,
        wrLY: 0,
        wrLZ: 0,
        hipLX: -0.16,
        hipLZ: -0.14,
        hipRX: 0.14,
        hipRZ: 0.14,
        kneeLX: 0.24,
        kneeRX: 0.20,
        ankleLX: -0.08,
        ankleLZ: 0.14,
        ankleRX: -0.34,
        ankleRZ: -0.14,
      };

      let smoothRate = 15.0;

      if (!frozen) {
        if (this.animState === 'defeat') {
          smoothRate = 7.5;
          pose.bodyY = -0.80;
          pose.bodyPitch = 1.26;
          pose.waistPitch = 0.24;
          pose.torsoPitch = 0.22;
          pose.neckPitch = 0.35;
          pose.headPitch = 0.24;
          pose.shRX = -0.58;
          pose.shRZ = 0.52;
          pose.elRX = -0.35;
          pose.shLX = -0.52;
          pose.shLZ = -0.48;
          pose.elLX = -0.40;
          pose.hipLX = -0.55;
          pose.hipRX = -0.30;
          pose.kneeLX = 0.95;
          pose.kneeRX = 0.65;
          pose.ankleLX = 0.45;
          pose.ankleRX = 0.35;
          pose.ankleLZ = 0;
          pose.ankleRZ = 0;
        } else if (st.isDashing) {
          smoothRate = 24.0;
          const dashFlutter = Math.sin(elapsed * 22) * 0.03;
          pose.bodyY = -0.18 + dashFlutter;
          pose.bodyPitch = 0.48;
          pose.waistPitch = 0.14;
          pose.torsoPitch = 0.14;
          pose.neckPitch = -0.28;
          pose.headPitch = -0.24;
          pose.shRX = 0.96;
          pose.shRZ = 0.34;
          pose.elRX = -0.22;
          pose.wrRX = 0.35;
          pose.shLX = 0.90;
          pose.shLZ = -0.34;
          pose.elLX = -0.24;
          pose.hipLX = -0.80;
          pose.hipLZ = -0.10;
          pose.hipRX = 0.64;
          pose.hipRZ = 0.10;
          pose.kneeLX = 0.62;
          pose.kneeRX = 0.88;
          pose.ankleLX = 0.22;
          pose.ankleRX = 0.56;
          pose.ankleLZ = 0;
          pose.ankleRZ = 0;
        } else if (this.animState === 'attack') {
          smoothRate = 28.0;
          const t = clamp(this.animTimer / Math.max(0.08, this.animDuration), 0, 1);
          let strike;
          if (t < 0.24) {
            strike = -easeInOutCubic(t / 0.24) * 0.48;
          } else if (t < 0.62) {
            strike = -0.48 + easeOutBack((t - 0.24) / 0.38) * 1.48;
          } else {
            strike = 1.0 - easeInOutCubic((t - 0.62) / 0.38) * 0.24;
          }
          const impactArc = Math.sin(t * Math.PI);
          const snap = smoothstep(0.22, 0.56, t) * (1 - smoothstep(0.68, 1.0, t));
          const c = this.comboIndex % 4;

          pose.ankleLZ = 0.08;
          pose.ankleRZ = -0.08;

          if (this.config.weaponType === 'tome' || this.config.weaponType === 'wood_staff') {
            const dir = c % 2 === 0 ? -1 : 1;
            pose.pelvisYaw = dir * 0.18 * strike;
            pose.waistYaw = dir * 0.24 * strike;
            pose.torsoYaw = dir * 0.32 * strike;
            pose.headYaw = -dir * 0.45 * strike;
            pose.shRX = -1.48 * impactArc - 0.22;
            pose.shRZ = 0.36 * impactArc + 0.18;
            pose.elRX = -0.20;
            pose.wrRX = -0.35 * snap;
            pose.shLX = -0.95 * impactArc - 0.15;
            pose.shLZ = -0.34 * impactArc - 0.18;
            pose.elLX = -0.45;
            pose.bodyY = 0.10 * impactArc;
          } else if (this.config.weaponType === 'spear') {
            if (c === 1) {
              pose.pelvisYaw = -0.32 * strike;
              pose.waistYaw = -0.42 * strike;
              pose.torsoYaw = -0.52 * strike;
              pose.headYaw = 0.85 * strike;
              pose.shRX = -1.18;
              pose.shRZ = 0.95 * strike + 0.25;
              pose.elRX = -0.14;
              pose.wrRY = -0.55 * snap;
              pose.shLX = -0.88 * impactArc;
              pose.shLZ = -0.30;
              pose.elLX = -0.55;
            } else {
              pose.pelvisYaw = -0.26 * strike;
              pose.waistYaw = -0.30 * strike;
              pose.torsoYaw = -0.36 * strike;
              pose.torsoPitch = 0.20 * impactArc;
              pose.headYaw = 0.65 * strike;
              pose.shRX = -1.62 * impactArc - 0.12;
              pose.shRZ = 0.24;
              pose.elRX = -0.08;
              pose.wrRX = 0.44 * snap;
              pose.shLX = -1.10 * impactArc;
              pose.shLZ = -0.26;
              pose.elLX = -0.38;
              pose.hipLX = -0.48 * impactArc;
              pose.hipRX = 0.44 * impactArc;
              pose.kneeLX = 0.54 * impactArc;
              pose.kneeRX = 0.18 * impactArc;
            }
          } else if (this.config.weaponType === 'hammer') {
            const dir = c === 0 ? -1 : c === 1 ? 1 : 0;
            pose.pelvisYaw = dir * 0.30 * strike;
            pose.waistYaw = dir * 0.36 * strike;
            pose.torsoYaw = dir * 0.44 * strike;
            pose.headYaw = -dir * 0.72 * strike;
            pose.waistPitch = (c === 2 ? 0.24 : 0.12) * strike;
            pose.torsoPitch = (c === 2 ? 0.28 : 0.14) * strike;
            pose.shRX = -2.42 + 2.86 * Math.max(0, strike);
            pose.shRZ = 0.26;
            pose.shLX = -2.05 + 2.48 * Math.max(0, strike);
            pose.shLZ = -0.24;
            pose.elRX = -0.20;
            pose.elLX = -0.32;
            pose.wrRX = -0.25 + 0.85 * snap;
            pose.bodyY = c === 2 ? 0.28 * Math.sin(t * Math.PI) : 0.04 * impactArc;
            pose.hipLX = -0.34 * impactArc;
            pose.hipRX = 0.28 * impactArc;
            pose.kneeLX = 0.42 * impactArc;
          } else if (this.config.weaponType === 'dual_blades') {
            if (c === 3) {
              pose.bodyYaw = easeInOutCubic(t) * Math.PI * 2;
              pose.waistPitch = 0.12;
              pose.torsoPitch = 0.12;
              pose.shRX = -1.18;
              pose.shLX = -1.18;
              pose.shRZ = 1.18;
              pose.shLZ = -1.18;
              pose.elRX = -0.20;
              pose.elLX = -0.20;
              pose.bodyY = 0.20 * impactArc;
              pose.kneeLX = 0.46 * impactArc;
              pose.kneeRX = 0.46 * impactArc;
            } else {
              const dir = c % 2 === 0 ? -1 : 1;
              pose.pelvisYaw = dir * 0.28 * strike;
              pose.waistYaw = dir * 0.36 * strike;
              pose.torsoYaw = dir * 0.44 * strike;
              pose.headYaw = -dir * 0.76 * strike;
              pose.torsoPitch = 0.16 * impactArc;
              pose.shRX = c % 2 === 0 ? -2.02 + 2.58 * Math.max(0, strike) : -0.68;
              pose.shLX = c % 2 === 1 ? -2.02 + 2.58 * Math.max(0, strike) : -0.68;
              pose.shRZ = 0.64 * impactArc + 0.20;
              pose.shLZ = -0.64 * impactArc - 0.20;
              pose.wrRX = 0.55 * snap;
              pose.wrLX = 0.55 * snap;
              pose.hipLX = -0.34 * impactArc;
              pose.hipRX = 0.30 * impactArc;
              pose.kneeLX = 0.38 * impactArc;
            }
          } else {
            if (c === 2) {
              pose.bodyYaw = easeInOutCubic(t) * Math.PI * 2;
              pose.waistPitch = 0.10;
              pose.torsoPitch = 0.14;
              pose.shRX = -1.32;
              pose.shRZ = 1.12;
              pose.elRX = -0.10;
              pose.wrRX = 0.40;
              pose.shLX = -0.58;
              pose.shLZ = -0.68;
              pose.bodyY = 0.18 * impactArc;
              pose.kneeLX = 0.38 * impactArc;
              pose.kneeRX = 0.38 * impactArc;
            } else {
              const dir = c === 0 ? -1 : c === 1 ? 1 : 0;
              pose.pelvisYaw = dir * 0.32 * strike;
              pose.waistYaw = dir * 0.40 * strike;
              pose.torsoYaw = dir * 0.48 * strike;
              pose.headYaw = -dir * 0.84 * strike;
              pose.waistPitch = (c === 3 ? 0.16 : 0.08) * impactArc;
              pose.torsoPitch = (c === 3 ? 0.24 : 0.12) * impactArc;
              pose.clavRZ = 0.16 * impactArc;
              pose.shRX = -2.35 + 2.92 * Math.max(0, strike);
              pose.shRZ = (c === 1 ? -0.42 : 0.64) * impactArc + 0.22;
              pose.elRX = -0.14;
              pose.wrRX = -0.25 + 0.90 * snap;
              pose.wrRY = dir * 0.38 * snap;
              pose.shLX = -0.65 * impactArc - 0.10;
              pose.shLZ = -0.44 * impactArc - 0.20;
              pose.elLX = -0.52;
              pose.bodyY = c === 3 ? 0.30 * impactArc : 0.04 * impactArc;
              pose.hipLX = -0.38 * impactArc;
              pose.hipRX = 0.34 * impactArc;
              pose.kneeLX = 0.42 * impactArc;
              pose.kneeRX = 0.22 * impactArc;
            }
          }
        } else if (this.animState === 'castE' || this.animState === 'castQ' || this.animState === 'healQ') {
          smoothRate = 12.0;
          const t = clamp(this.animTimer / Math.max(0.1, this.animDuration), 0, 1);
          const raise = Math.sin(easeInOutCubic(t) * Math.PI);
          const isUlt = this.animState === 'castQ' || this.animState === 'healQ';
          pose.bodyY = isUlt ? 0.56 * raise : 0.14 * raise;
          pose.waistPitch = -0.12 * raise;
          pose.torsoPitch = -0.14 * raise;
          pose.neckPitch = -0.10 * raise;
          pose.headPitch = -0.08 * raise;
          pose.clavRZ = 0.20 * raise;
          pose.clavLZ = -0.20 * raise;
          pose.shRX = -2.55 * raise - 0.20;
          pose.shLX = -2.28 * raise - 0.20;
          pose.shRZ = 0.44 * raise + 0.18;
          pose.shLZ = -0.44 * raise - 0.18;
          pose.elRX = -0.26;
          pose.elLX = -0.26;
          pose.wrRX = -0.30 * raise;
          pose.wrLX = -0.30 * raise;
          pose.hipLX = -0.22 * raise;
          pose.hipRX = 0.24 * raise;
          pose.hipLZ = -0.14;
          pose.hipRZ = 0.14;
          pose.kneeLX = 0.26 * raise;
          pose.kneeRX = 0.62 * raise;
          pose.ankleLX = 0.45 * raise;
          pose.ankleRX = 0.58 * raise;
          pose.ankleLZ = 0;
          pose.ankleRZ = 0;
        } else if (speedRatio > 0.08) {
          if (this.dpsElem === 'wood') {
            // HỆ MỘC: Di chuyển bay lượn lơ lửng trên không mượt mà như tiên nhân ngự phong!
            smoothRate = 12.0;
            const amp = clamp(speedRatio, 0.35, 1.15);
            const hoverBob = Math.sin(elapsed * 3.4) * 0.07;
            pose.bodyY = 0.54 + hoverBob;
            pose.bodyPitch = 0.36 * amp;
            pose.bodyRoll = Math.sin(elapsed * 2.2) * 0.06 * amp;
            pose.waistPitch = -0.10 * amp;
            pose.torsoPitch = -0.08 * amp;
            pose.neckPitch = -0.22 * amp;
            pose.headPitch = -0.14 * amp;

            pose.hipLX = 0.24 * amp;
            pose.hipLZ = -0.10;
            pose.hipRX = 0.42 * amp;
            pose.hipRZ = 0.10;
            pose.kneeLX = 0.18;
            pose.kneeRX = 0.58;
            pose.ankleLX = 0.46;
            pose.ankleRX = 0.54;
            pose.ankleLZ = 0.06;
            pose.ankleRZ = -0.06;

            pose.shRX = -0.28 + Math.sin(elapsed * 3.0) * 0.08;
            pose.shRZ = 0.38;
            pose.elRX = -0.45;
            pose.wrRX = 0.18;
            pose.shLX = 0.55 * amp;
            pose.shLZ = -0.36;
            pose.elLX = -0.28;
          } else {
            smoothRate = 19.0;
            const stride = elapsed * (10.2 + speedRatio * 2.8);
            const s = Math.sin(stride);
            const c = Math.cos(stride);
            const amp = clamp(speedRatio, 0.35, 1.15);

            pose.bodyY = Math.abs(c) * 0.085 * amp - 0.045 * amp;
            pose.bodyPitch = 0.18 * amp;
            pose.bodyRoll = s * 0.04 * amp;
            pose.pelvisYaw = -s * 0.16 * amp;
            pose.pelvisRoll = s * 0.05 * amp;
            pose.waistYaw = s * 0.14 * amp;
            pose.torsoYaw = s * 0.18 * amp;
            pose.torsoPitch = 0.08 * amp;
            pose.neckPitch = -0.14 * amp;
            pose.headYaw = -s * 0.16 * amp;

            pose.hipLX = s * 0.82 * amp;
            pose.hipLZ = -0.06;
            pose.hipRX = -s * 0.82 * amp;
            pose.hipRZ = 0.06;
            pose.kneeLX = (Math.max(0, -c) * 0.88 + 0.12) * amp;
            pose.kneeRX = (Math.max(0, c) * 0.88 + 0.12) * amp;
            pose.ankleLX = (-s * 0.28 + Math.max(0, -c) * 0.32) * amp;
            pose.ankleRX = (s * 0.28 + Math.max(0, c) * 0.32) * amp;
            pose.ankleLZ = 0.04;
            pose.ankleRZ = -0.04;

            pose.shRX = -s * 0.60 * amp - 0.14;
            pose.shRZ = 0.24;
            pose.shLX = s * 0.60 * amp - 0.14;
            pose.shLZ = -0.24;
            pose.elRX = -0.58 - Math.max(0, -s) * 0.32 * amp;
            pose.elLX = -0.58 - Math.max(0, s) * 0.32 * amp;
            pose.wrRX = 0.28;
            pose.wrLX = 0;
          }
        } else {
          smoothRate = 11.0;
          const br = Math.sin(elapsed * 2.3);
          const br2 = Math.sin(elapsed * 2.3 - 0.55);
          const sway = Math.sin(elapsed * 1.15);

          pose.bodyY = -0.032 + br * 0.018;
          pose.pelvisYaw = -0.14;
          pose.pelvisRoll = sway * 0.018;
          pose.waistYaw = -0.06;
          pose.torsoYaw = -0.10;
          pose.torsoPitch = 0.05 + br * 0.02;
          pose.neckYaw = 0.12;
          pose.headYaw = 0.18;
          pose.headPitch = -0.04 - br2 * 0.018;
          pose.clavRZ = br * 0.025;
          pose.clavLZ = -br * 0.025;

          if (this.dpsElem === 'wood') {
            // HỆ MỘC: Đứng yên vẫn bay lơ lửng trên không bồng bềnh nhẹ nhàng
            pose.bodyY = 0.48 + Math.sin(elapsed * 2.4) * 0.09;
            pose.torsoPitch = 0.06 + br * 0.02;
            pose.shRX = -0.26 + br2 * 0.05;
            pose.shRZ = 0.30;
            pose.elRX = -0.56;
            pose.wrRX = 0.18;
            pose.shLX = -0.30 - br2 * 0.05;
            pose.shLZ = -0.32;
            pose.elLX = -0.62;
            pose.hipLX = 0.08;
            pose.hipLZ = -0.10;
            pose.hipRX = 0.24;
            pose.hipRZ = 0.10;
            pose.kneeLX = 0.20;
            pose.kneeRX = 0.55;
            pose.ankleLX = 0.42;
            pose.ankleLZ = 0.06;
            pose.ankleRX = 0.50;
            pose.ankleRZ = -0.06;
          } else if (this.config.weaponType === 'tome' || this.config.weaponType === 'wood_staff') {
            pose.shRX = -0.22 + br2 * 0.04;
            pose.shRZ = 0.28;
            pose.elRX = -0.52;
            pose.wrRX = 0.15;
            pose.shLX = -0.28 - br2 * 0.04;
            pose.shLZ = -0.30;
            pose.elLX = -0.58;
            pose.hipLX = -0.18;
            pose.hipLZ = -0.16;
            pose.hipRX = 0.14;
            pose.hipRZ = 0.16;
            pose.kneeLX = 0.28;
            pose.kneeRX = 0.22;
            pose.ankleLX = -0.10;
            pose.ankleLZ = 0.16;
            pose.ankleRX = -0.36;
            pose.ankleRZ = -0.16;
          } else if (this.config.weaponType === 'dual_blades') {
            pose.bodyY = -0.055 + br * 0.018;
            pose.torsoPitch = 0.10 + br * 0.02;
            pose.shRX = -0.20 + br2 * 0.04;
            pose.shRZ = 0.38;
            pose.elRX = -0.34;
            pose.wrRX = 0.48;
            pose.shLX = -0.14 - br2 * 0.04;
            pose.shLZ = -0.38;
            pose.elLX = -0.40;
            pose.wrLX = 0.44;
            pose.hipLX = -0.18;
            pose.hipLZ = -0.16;
            pose.hipRX = 0.14;
            pose.hipRZ = 0.16;
            pose.kneeLX = 0.28;
            pose.kneeRX = 0.22;
            pose.ankleLX = -0.10;
            pose.ankleLZ = 0.16;
            pose.ankleRX = -0.36;
            pose.ankleRZ = -0.16;
          } else {
            pose.shRX = -0.18 + br2 * 0.035;
            pose.shRY = 0.14;
            pose.shRZ = 0.38;
            pose.elRX = -0.18;
            pose.wrRX = 0.62 + br2 * 0.03;
            pose.wrRY = 0.10;
            pose.wrRZ = 0.16;

            pose.shLX = 0.06 - br2 * 0.03;
            pose.shLZ = -0.34;
            pose.elLX = -0.48;
            pose.elLZ = 0.14;
            pose.hipLX = -0.18;
            pose.hipLZ = -0.16;
            pose.hipRX = 0.14;
            pose.hipRZ = 0.16;
            pose.kneeLX = 0.28;
            pose.kneeRX = 0.22;
            pose.ankleLX = -0.10;
            pose.ankleLZ = 0.16;
            pose.ankleRX = -0.36;
            pose.ankleRZ = -0.16;
          }
        }

        // Hệ Mộc luôn giữ thân người lơ lửng trên không ngay cả khi đang ra đòn hoặc thi triển E/Q
        if (this.dpsElem === 'wood' && (this.animState === 'attack' || this.animState === 'castE' || st.isDashing)) {
          pose.bodyY = Math.max(pose.bodyY + 0.42, 0.44);
          pose.kneeLX = 0.24;
          pose.kneeRX = 0.52;
          pose.ankleLX = 0.42;
          pose.ankleRX = 0.48;
        }
      }

      if (!frozen) {
        const k = 1 - Math.exp(-smoothRate * safeDt);
        p.body.position.y += (pose.bodyY - p.body.position.y) * k;
        p.body.rotation.x += (pose.bodyPitch - p.body.rotation.x) * k;
        p.body.rotation.z += (pose.bodyRoll - p.body.rotation.z) * k;
        p.body.rotation.y = pose.bodyYaw !== 0 ? pose.bodyYaw : p.body.rotation.y * (1 - k);

        p.pelvis.rotation.y += (pose.pelvisYaw - p.pelvis.rotation.y) * k;
        p.pelvis.rotation.z += (pose.pelvisRoll - p.pelvis.rotation.z) * k;

        p.waist.rotation.y += (pose.waistYaw - p.waist.rotation.y) * k;
        p.waist.rotation.x += (pose.waistPitch - p.waist.rotation.x) * k;
        p.waist.rotation.z += (pose.waistRoll - p.waist.rotation.z) * k;

        p.torso.rotation.y += (pose.torsoYaw - p.torso.rotation.y) * k;
        p.torso.rotation.x += (pose.torsoPitch - p.torso.rotation.x) * k;
        p.torso.rotation.z += (pose.torsoRoll - p.torso.rotation.z) * k;

        p.neck.rotation.x += (pose.neckPitch - p.neck.rotation.x) * k;
        p.neck.rotation.y += (pose.neckYaw - p.neck.rotation.y) * k;
        p.head.rotation.y += (pose.headYaw - p.head.rotation.y) * k;
        p.head.rotation.x += (pose.headPitch - p.head.rotation.x) * k;
        p.head.rotation.z += (pose.headRoll - p.head.rotation.z) * k;

        p.clavicleL.rotation.z += (pose.clavLZ - p.clavicleL.rotation.z) * k;
        p.clavicleR.rotation.z += (pose.clavRZ - p.clavicleR.rotation.z) * k;

        p.shoulderR.rotation.x += (pose.shRX - p.shoulderR.rotation.x) * k;
        p.shoulderR.rotation.y += (pose.shRY - p.shoulderR.rotation.y) * k;
        p.shoulderR.rotation.z += (pose.shRZ - p.shoulderR.rotation.z) * k;
        p.elbowR.rotation.x += (pose.elRX - p.elbowR.rotation.x) * k;
        p.elbowR.rotation.z += (pose.elRZ - p.elbowR.rotation.z) * k;
        p.wristR.rotation.x += (pose.wrRX - p.wristR.rotation.x) * k;
        p.wristR.rotation.y += (pose.wrRY - p.wristR.rotation.y) * k;
        p.wristR.rotation.z += (pose.wrRZ - p.wristR.rotation.z) * k;

        p.shoulderL.rotation.x += (pose.shLX - p.shoulderL.rotation.x) * k;
        p.shoulderL.rotation.y += (pose.shLY - p.shoulderL.rotation.y) * k;
        p.shoulderL.rotation.z += (pose.shLZ - p.shoulderL.rotation.z) * k;
        p.elbowL.rotation.x += (pose.elLX - p.elbowL.rotation.x) * k;
        p.elbowL.rotation.z += (pose.elLZ - p.elbowL.rotation.z) * k;
        p.wristL.rotation.x += (pose.wrLX - p.wristL.rotation.x) * k;
        p.wristL.rotation.y += (pose.wrLY - p.wristL.rotation.y) * k;
        p.wristL.rotation.z += (pose.wrLZ - p.wristL.rotation.z) * k;

        p.hipL.rotation.x += (pose.hipLX - p.hipL.rotation.x) * k;
        p.hipL.rotation.z += (pose.hipLZ - p.hipL.rotation.z) * k;
        p.hipR.rotation.x += (pose.hipRX - p.hipR.rotation.x) * k;
        p.hipR.rotation.z += (pose.hipRZ - p.hipR.rotation.z) * k;

        p.kneeL.rotation.x += (pose.kneeLX - p.kneeL.rotation.x) * k;
        p.kneeR.rotation.x += (pose.kneeRX - p.kneeR.rotation.x) * k;
        p.ankleL.rotation.x += (pose.ankleLX - p.ankleL.rotation.x) * k;
        p.ankleL.rotation.z += (pose.ankleLZ - p.ankleL.rotation.z) * k;
        p.ankleR.rotation.x += (pose.ankleRX - p.ankleR.rotation.x) * k;
        p.ankleR.rotation.z += (pose.ankleRZ - p.ankleR.rotation.z) * k;

        if (p.tassetL) {
          const liftL = Math.max(0, -p.hipL.rotation.x) * 0.45 + Math.abs(p.hipL.rotation.z) * 0.65;
          p.tassetL.rotation.z += (-0.08 - liftL - p.tassetL.rotation.z) * k;
          p.tassetL.rotation.x += (p.hipL.rotation.x * 0.25 - p.tassetL.rotation.x) * k;
        }
        if (p.tassetR) {
          const liftR = Math.max(0, -p.hipR.rotation.x) * 0.45 + Math.abs(p.hipR.rotation.z) * 0.65;
          p.tassetR.rotation.z += (0.08 + liftR - p.tassetR.rotation.z) * k;
          p.tassetR.rotation.x += (p.hipR.rotation.x * 0.25 - p.tassetR.rotation.x) * k;
        }
      }

      // Khăn choàng bóng tối 3 đốt & đai lụa bay theo gió
      if (!frozen) {
        const dyn = this._dyn;
        const totalYaw = p.pelvis.rotation.y + p.waist.rotation.y + p.torso.rotation.y;
        const yawVel = clamp((totalYaw - dyn.prevTorsoYaw) / Math.max(0.008, safeDt), -10, 10);
        dyn.prevTorsoYaw = totalYaw;

        const isUlt = this.animState === 'castQ' || this.animState === 'healQ';
        const windBoost = (isUlt ? 0.55 : 0) + (st.isDashing ? 0.85 : 0) + speedRatio * 0.55;

        const k1 = 1 - Math.exp(-10.0 * safeDt);
        const k2 = 1 - Math.exp(-7.5 * safeDt);
        const k3 = 1 - Math.exp(-5.8 * safeDt);

        const tScarf1 = 0.20 + windBoost + Math.sin(elapsed * 4.5) * 0.06;
        const tScarf2 = 0.14 + windBoost * 0.52 + Math.sin(elapsed * 5.2 - 0.9) * 0.10;
        const tScarf3 = 0.10 + windBoost * 0.42 + Math.sin(elapsed * 5.8 - 1.8) * 0.14;
        dyn.scarf1 += (tScarf1 - dyn.scarf1) * k1;
        dyn.scarf2 += (tScarf2 - dyn.scarf2) * k2;
        dyn.scarf3 += (tScarf3 - dyn.scarf3) * k3;
        dyn.scarfYaw += (-yawVel * 0.11 - dyn.scarfYaw) * k2;

        if (p.scarfSeg1) {
          p.scarfSeg1.rotation.x = dyn.scarf1;
          p.scarfSeg1.rotation.z = dyn.scarfYaw;
        }
        if (p.scarfSeg2) {
          p.scarfSeg2.rotation.x = dyn.scarf2;
          p.scarfSeg2.rotation.z = dyn.scarfYaw * 0.85;
        }
        if (p.scarfSeg3) {
          p.scarfSeg3.rotation.x = dyn.scarf3;
          p.scarfSeg3.rotation.z = dyn.scarfYaw * 0.7;
        }

        const tSash1 = 0.12 + windBoost * 0.55 + Math.sin(elapsed * 4.2 + 0.5) * 0.06;
        const tSash2 = 0.08 + windBoost * 0.35 + Math.sin(elapsed * 4.8 - 0.6) * 0.09;
        dyn.sash1 += (tSash1 - dyn.sash1) * k1;
        dyn.sash2 += (tSash2 - dyn.sash2) * k2;
        if (p.sideSash1) {
          p.sideSash1.rotation.x = dyn.sash1;
          p.sideSash1.rotation.z = -0.14 + dyn.scarfYaw * 0.6;
        }
        if (p.sideSash2) {
          p.sideSash2.rotation.x = dyn.sash2;
        }

        if (p.backHalo) {
          p.backHalo.rotation.z = elapsed * 1.15;
        }
      }

      // =========================================================================
      // CẬP NHẬT SHADER KHỐI BÓNG TỐI & 120 NGỌN LỬA BÓNG TỐI CÙNG MÀU CƠ THỂ
      // =========================================================================
      const hasAtkBuff = !!st.hasAtkBuffGlow;
      const targetBuff = hasAtkBuff ? 0.82 + 0.18 * Math.sin(elapsed * 9.0) : 0.0;
      this._buffMix += (targetBuff - this._buffMix) * Math.min(1, safeDt * 8.0);

      for (let i = 0; i < this._shadowShaders.length; i++) {
        const sh = this._shadowShaders[i];
        if (sh.uniforms.uTime) sh.uniforms.uTime.value = elapsed;
        if (sh.uniforms.uBuffMix) sh.uniforms.uBuffMix.value = this._buffMix;
      }

      const windZ = -(speedRatio * 0.18 + (st.isDashing ? 0.34 : 0));
      for (let i = 0; i < this._flameAuraShaders.length; i++) {
        this._flameAuraShaders[i].uniforms.uWindVec.value.set(0, 0, windZ);
      }

      // Tính độ dịch chuyển thực tế trong không gian local để lửa bóng tối để lại vệt khi di chuyển
      const localDelta = this._tmpVecB.set(0, 0, 0);
      if (this._hasPrevRootPos) {
        const dx = this.root.position.x - this._prevRootPos.x;
        const dy = this.root.position.y - this._prevRootPos.y;
        const dz = this.root.position.z - this._prevRootPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > 0.000001 && distSq < 2.25) {
          const cosY = Math.cos(-this.root.rotation.y);
          const sinY = Math.sin(-this.root.rotation.y);
          localDelta.set(dx * cosY + dz * sinY, dy, -dx * sinY + dz * cosY);
        }
      }
      this._prevRootPos.copy(this.root.position);
      this._hasPrevRootPos = true;

      if (this._wispSystem && !frozen) {
        this.root.updateMatrixWorld(true);
        const ws = this._wispSystem;
        const posArr = ws.positions;
        const sizeArr = ws.sizes;
        const alphaArr = ws.alphas;
        const boostSpeed = 1.0 + speedRatio * 0.45 + (st.isDashing ? 0.85 : 0);
        const isIceDps = this.dpsElem === 'ice';

        for (let i = 0; i < ws.count; i++) {
          const w = this._wispState[i];
          w.life += safeDt * boostSpeed;
          if (!w.initialized || w.life >= w.maxLife) {
            w.life = w.initialized ? 0 : Math.random() * w.maxLife;
            w.initialized = true;
            this._spawnWispAtJoint(i, w, posArr);
          } else if (isIceDps) {
            // HỆ BĂNG: Âm khí lạnh lẽo phả nhẹ từ cơ thể xuống dưới mặt đất rồi lan tỏa tự nhiên
            const curY = posArr[i * 3 + 1];
            const nearFloor = curY <= 0.22;
            const spreadMult = nearFloor ? 2.15 : 1.0;
            posArr[i * 3] += (w.vx * spreadMult + Math.sin(elapsed * 2.8 + w.swirlPhase) * 0.16) * safeDt - localDelta.x * 0.55;
            posArr[i * 3 + 1] = Math.max(0.06, curY + (nearFloor ? 0.02 : w.vy) * safeDt);
            posArr[i * 3 + 2] += (w.vz * spreadMult + Math.cos(elapsed * 2.5 + w.swirlPhase) * 0.16) * safeDt - localDelta.z * 0.55;
          } else {
            posArr[i * 3] += (w.vx + Math.sin(elapsed * 5.2 + w.swirlPhase) * 0.24) * safeDt - localDelta.x * 0.68;
            posArr[i * 3 + 1] += w.vy * safeDt - localDelta.y * 0.45;
            posArr[i * 3 + 2] += (w.vz - speedRatio * 0.55 - (st.isDashing ? 1.15 : 0)) * safeDt - localDelta.z * 0.68;
          }

          const u = clamp(w.life / w.maxLife, 0, 1);
          const growth = smoothstep(0.0, 0.22, u) * (1.0 - smoothstep(0.45, 1.0, u) * 0.62);
          sizeArr[i] = w.baseSize * (0.45 + growth * 0.95);
          alphaArr[i] = smoothstep(0.0, 0.18, u) * (1.0 - smoothstep(0.55, 1.0, u)) * (isIceDps ? 0.36 : 0.42);
        }
        ws.geo.attributes.position.needsUpdate = true;
        ws.geo.attributes.aSize.needsUpdate = true;
        ws.geo.attributes.aAlpha.needsUpdate = true;
      }

      if (this._emitters.length && !frozen) this._tickEmitters(safeDt, localDelta);

      // HỆ BĂNG: Sương âm khí lạnh lẽo tỏa đều trên mặt đất dưới chân
      if (this._iceChillSystem && !frozen) {
        const cs = this._iceChillSystem;
        const arr = cs.geo.attributes.position.array;
        for (let i = 0; i < cs.count; i++) {
          const item = this._iceChillState[i];
          item.radius += item.speedR * safeDt;
          item.angle += 0.45 * safeDt;
          if (item.radius > item.maxR) {
            item.radius = 0.22 + Math.random() * 0.35;
          }
          arr[i * 3] = Math.cos(item.angle) * item.radius - localDelta.x * 0.35;
          arr[i * 3 + 1] = 0.08 + Math.sin(elapsed * 2.2 + i) * 0.04;
          arr[i * 3 + 2] = Math.sin(item.angle) * item.radius - localDelta.z * 0.35;
        }
        cs.geo.attributes.position.needsUpdate = true;
      }

      if (this._emberSystem && !frozen) {
        const es = this._emberSystem;
        const arr = es.geo.attributes.position.array;
        const isIceDps = this.dpsElem === 'ice';
        for (let i = 0; i < es.count; i++) {
          const item = this._emberState[i];
          item.angle += item.swirl * safeDt;
          arr[i * 3] = Math.cos(item.angle) * item.radius - localDelta.x * 0.4;
          arr[i * 3 + 1] += item.speedY * safeDt;
          arr[i * 3 + 2] = Math.sin(item.angle) * item.radius - localDelta.z * 0.4;
          if (isIceDps) {
            if (arr[i * 3 + 1] < 0.06) arr[i * 3 + 1] = 1.65 + Math.random() * 0.5;
          } else if (arr[i * 3 + 1] > 2.25) {
            arr[i * 3 + 1] = 0.08 + Math.random() * 0.35;
          }
        }
        es.geo.attributes.position.needsUpdate = true;
        es.mat.color.setHex(hasAtkBuff ? 0xff4514 : this.elemCfg.colorInt);
      }

      // HỆ LÔI: Tia lửa điện phóng từ cơ thể đen tím ra xung quanh + Hoạt ảnh 2 Cánh Tay Khổng Lồ Sấm Sét!
      if (p.lightningSparkGroup && !frozen) {
        // Tia điện ziczac 3D: nhánh chính + nhánh rẽ, lõi trắng xanh nóng + quầng tím, sống ~0.1s rồi phóng tia mới
        this._lightningSparkTimer += safeDt;
        const sg = p.lightningSparkGroup;
        if (!this._sparkMats) {
          this._sparkMats = {
            core: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.4, 3.0) }),
            halo: new THREE.MeshBasicMaterial({ color: 0x8f4dff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
          };
        }
        const fade = 1 - this._lightningSparkTimer / 0.1;
        this._sparkMats.halo.opacity = 0.45 * Math.max(0, fade);
        if (this._lightningSparkTimer >= 0.1) {
          this._lightningSparkTimer = 0;
          while (sg.children.length > 0) {
            const ch = sg.children[0];
            sg.remove(ch);
            if (ch.geometry) ch.geometry.dispose();
          }
          const zig = (from, dirV, len, segs, jit) => {
            const pts = [from.clone()];
            const side = new THREE.Vector3();
            for (let k = 1; k <= segs; k++) {
              const u = k / segs;
              const q = from.clone().addScaledVector(dirV, len * u);
              if (k < segs) {
                side.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(jit * 2);
                q.add(side);
              }
              pts.push(q);
            }
            return pts;
          };
          const addBolt = (pts, r) => {
            // đường gấp khúc thật (không làm mượt) → TubeGeometry trên CurvePath các đoạn thẳng
            const path = new THREE.CurvePath();
            for (let k = 0; k < pts.length - 1; k++) path.add(new THREE.LineCurve3(pts[k], pts[k + 1]));
            sg.add(new THREE.Mesh(new THREE.TubeGeometry(path, pts.length * 2, r, 4, false), this._sparkMats.core));
            sg.add(new THREE.Mesh(new THREE.TubeGeometry(path, pts.length * 2, r * 3.2, 5, false), this._sparkMats.halo));
          };
          const dirV = new THREE.Vector3();
          const n = 4 + Math.floor(Math.random() * 3);
          for (let b = 0; b < n; b++) {
            const ang = Math.random() * Math.PI * 2;
            const y0 = 0.4 + Math.random() * 1.5;
            const from = new THREE.Vector3(Math.cos(ang) * 0.2, y0, Math.sin(ang) * 0.2);
            dirV.set(Math.cos(ang), (Math.random() - 0.4) * 0.9, Math.sin(ang)).normalize();
            const len = 0.6 + Math.random() * 0.8;
            const main = zig(from, dirV, len, 7, 0.09);
            addBolt(main, 0.007);
            // nhánh rẽ từ giữa tia chính
            const bi = 2 + Math.floor(Math.random() * 3);
            const bdir = dirV.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)).normalize();
            addBolt(zig(main[bi], bdir, len * 0.45, 4, 0.06), 0.0045);
          }
        }
      }

      if (p.giantArmL && p.giantArmR && !frozen) {
        const armL = p.giantArmL;
        const armR = p.giantArmR;
        const tk = 1 - Math.exp(-18.0 * safeDt);
        const bob = Math.sin(elapsed * 2.8) * 0.06;

        let lPosX = -0.66, lPosY = 1.72 + bob, lPosZ = -0.10;
        let rPosX = 0.66, rPosY = 1.72 - bob, rPosZ = -0.10;
        let lShX = -0.25, lShY = 0, lShZ = -0.24, lElX = -0.82, lWrX = 0.15;
        let rShX = -0.25, rShY = 0, rShZ = 0.24, rElX = -0.82, rWrX = 0.15;

        if (st.isDashing) {
          lPosZ = -0.26; rPosZ = -0.26;
          lShX = 0.72; rShX = 0.72;
          lElX = -0.25; rElX = -0.25;
        } else if (this.animState === 'attack') {
          const t = clamp(this.animTimer / Math.max(0.08, this.animDuration), 0, 1);
          const punch = Math.sin(t * Math.PI);
          const c = this.comboIndex % 4;
          if (c === 0) {
            // Đấm thẳng Tay Trái Khổng Lồ
            lPosZ = 0.65 * punch - 0.05;
            lPosX = -0.45;
            lShX = -1.48 * punch - 0.15;
            lShZ = -0.10;
            lElX = -0.10;
            lWrX = -0.25 * punch;
          } else if (c === 1) {
            // Đấm chéo Tay Phải Khổng Lồ
            rPosZ = 0.68 * punch - 0.05;
            rPosX = 0.45;
            rShX = -1.50 * punch - 0.15;
            rShZ = 0.10;
            rElX = -0.10;
            rWrX = -0.25 * punch;
          } else if (c === 2) {
            // Song Thủ Xé Ngang
            const sweep = -0.85 + t * 1.9;
            lPosZ = 0.45 * punch; rPosZ = 0.45 * punch;
            lShX = -1.25; rShX = -1.25;
            lShY = -sweep; rShY = sweep;
            lElX = -0.20; rElX = -0.20;
          } else {
            // Song Thủ Giáng Sét
            const slam = -1.8 + easeOutBack(t) * 2.2;
            lPosY = 2.0 - slam * 0.35; rPosY = 2.0 - slam * 0.35;
            lPosZ = 0.55 * punch; rPosZ = 0.55 * punch;
            lShX = -2.2 + slam * 1.15; rShX = -2.2 + slam * 1.15;
            lElX = -0.18; rElX = -0.18;
          }
        } else if (this.animState === 'castE' || this.animState === 'castQ') {
          lPosY = 1.98; rPosY = 1.98;
          lShX = -2.15; rShX = -2.15;
          lShZ = -0.48; rShZ = 0.48;
          lElX = -0.30; rElX = -0.30;
        }

        armL.root.position.x += (lPosX - armL.root.position.x) * tk;
        armL.root.position.y += (lPosY - armL.root.position.y) * tk;
        armL.root.position.z += (lPosZ - armL.root.position.z) * tk;
        armL.shoulder.rotation.x += (lShX - armL.shoulder.rotation.x) * tk;
        armL.shoulder.rotation.y += (lShY - armL.shoulder.rotation.y) * tk;
        armL.shoulder.rotation.z += (lShZ - armL.shoulder.rotation.z) * tk;
        armL.elbow.rotation.x += (lElX - armL.elbow.rotation.x) * tk;
        armL.wrist.rotation.x += (lWrX - armL.wrist.rotation.x) * tk;
        armL.shHalo.rotation.z = elapsed * 2.8;
        armL.coilRing.rotation.z = -elapsed * 4.5;

        armR.root.position.x += (rPosX - armR.root.position.x) * tk;
        armR.root.position.y += (rPosY - armR.root.position.y) * tk;
        armR.root.position.z += (rPosZ - armR.root.position.z) * tk;
        armR.shoulder.rotation.x += (rShX - armR.shoulder.rotation.x) * tk;
        armR.shoulder.rotation.y += (rShY - armR.shoulder.rotation.y) * tk;
        armR.shoulder.rotation.z += (rShZ - armR.shoulder.rotation.z) * tk;
        armR.elbow.rotation.x += (rElX - armR.elbow.rotation.x) * tk;
        armR.wrist.rotation.x += (rWrX - armR.wrist.rotation.x) * tk;
        armR.shHalo.rotation.z = -elapsed * 2.8;
        armR.coilRing.rotation.z = elapsed * 4.5;

        // Co duỗi 5 ngón: nắm đấm khi đấm/giáng, xoè vuốt khi xé, mở bàn khi thi triển
        let lCurl = 0.32 + Math.sin(elapsed * 1.7) * 0.05;
        let rCurl = 0.32 + Math.sin(elapsed * 1.7 + 1.3) * 0.05;
        if (this.animState === 'attack') {
          const c = this.comboIndex % 4;
          if (c === 0) lCurl = 1.35;
          else if (c === 1) rCurl = 1.35;
          else if (c === 2) { lCurl = 0.62; rCurl = 0.62; }
          else { lCurl = 1.2; rCurl = 1.2; }
        } else if (this.animState === 'castE' || this.animState === 'castQ') {
          lCurl = 0.05; rCurl = 0.05;
        }
        const ck = 1 - Math.exp(-22 * safeDt);
        armL.curl += (lCurl - armL.curl) * ck;
        armR.curl += (rCurl - armR.curl) * ck;
        const jointW = [0.95, 1.15, 0.8];
        [armL, armR].forEach((arm) => {
          for (let f = 0; f < arm.fingers.length; f++) {
            const fj = arm.fingers[f].joints;
            const thumbScale = f === 4 ? 0.55 : 1;
            for (let k = 0; k < fj.length; k++) fj[k].rotation.x = -arm.curl * jointW[k] * thumbScale;
          }
          arm.palmGlow.material.opacity = 0.65 + Math.sin(elapsed * 23 + arm.curl) * 0.2;
        });
      }

      // HỆ THỦY: 2 Thanh Kiếm Bay Lơ Lửng phóng thẳng tới kẻ địch khi tấn công!
      if (p.floatingSwordL && p.floatingSwordR && !frozen) {
        const swL = p.floatingSwordL;
        const swR = p.floatingSwordR;
        if (this._floatingSwordAtk.active) {
          this._floatingSwordAtk.timer += safeDt;
          const u = clamp(this._floatingSwordAtk.timer / this._floatingSwordAtk.duration, 0, 1);
          const thrust = u < 0.48
            ? easeOutBack(u / 0.48)
            : 1.0 - easeInOutCubic((u - 0.48) / 0.52);
          const fwdZ = 0.25 + thrust * this._floatingSwordAtk.targetDist;
          const convergeX = 0.72 * (1 - thrust * 0.78);
          swL.position.set(-convergeX, 1.38 + Math.sin(u * Math.PI) * 0.14, fwdZ);
          swR.position.set(convergeX, 1.38 + Math.sin(u * Math.PI) * 0.14, fwdZ);
          swL.rotation.set(0, -0.06 * (1 - thrust), elapsed * 14 * thrust);
          swR.rotation.set(0, 0.06 * (1 - thrust), -elapsed * 14 * thrust);
          if (u >= 1) {
            this._floatingSwordAtk.active = false;
          }
        } else {
          const tk = 1 - Math.exp(-12.0 * safeDt);
          const bobL = Math.sin(elapsed * 3.1) * 0.11;
          const bobR = Math.sin(elapsed * 3.1 + 1.4) * 0.11;
          swL.position.x += (-0.76 - swL.position.x) * tk;
          swL.position.y += (1.38 + bobL - swL.position.y) * tk;
          swL.position.z += (0.24 - swL.position.z) * tk;
          swR.position.x += (0.76 - swR.position.x) * tk;
          swR.position.y += (1.38 + bobR - swR.position.y) * tk;
          swR.position.z += (0.24 - swR.position.z) * tk;
          swL.rotation.set(Math.sin(elapsed * 2.2) * 0.08, 0.06, Math.sin(elapsed * 1.8) * 0.14);
          swR.rotation.set(Math.sin(elapsed * 2.2 + 1.0) * 0.08, -0.06, -Math.sin(elapsed * 1.8) * 0.14);
        }
      }

      // HỆ MỘC: Vòng tròn lốc xoáy phía sau lưng xoay đều
      if (p.woodVortexRing && !frozen) {
        p.woodVortexRing.rotation.z = elapsed * (speedRatio > 0.1 ? 4.8 : 2.6);
        const lv = p.woodVortexRing.userData.leaves;
        if (lv) for (let i = 0; i < lv.length; i++) { lv[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.7) * 0.9; lv[i].rotation.x = Math.sin(elapsed * 2.3 + i) * 0.35; }
      }

      // Sách Ma Pháp bay lơ lửng
      if (p.floatingTome) {
        const tome = p.floatingTome;
        const hidePersonalTome = !!(st.hasHealPillar && this.role === 'heal');
        tome.group.visible = !hidePersonalTome;
        if (!hidePersonalTome && !frozen) {
          const targetX = 0.68 + Math.cos(elapsed * 1.6) * 0.08;
          const targetY = 1.54 + Math.sin(elapsed * 2.5) * 0.12;
          const targetZ = 0.26 + Math.sin(elapsed * 1.6) * 0.08;
          const tk = 1 - Math.exp(-8.0 * safeDt);
          tome.group.position.x += (targetX - tome.group.position.x) * tk;
          tome.group.position.y += (targetY - tome.group.position.y) * tk;
          tome.group.position.z += (targetZ - tome.group.position.z) * tk;
          tome.group.rotation.y = Math.sin(elapsed * 1.4) * 0.35;
          tome.leftWing.rotation.y = 0.42 + Math.sin(elapsed * 3) * 0.12;
          tome.rightWing.rotation.y = -0.42 - Math.sin(elapsed * 3) * 0.12;
          tome.halo.rotation.z = elapsed * 1.8;
        }
      }

      // === CẬP NHẬT HÀO QUANG & TRẠNG THÁI ===
      const hasShield = !!st.hasShield;
      this.attachments.geoShield.visible = hasShield;
      if (hasShield) {
        this.attachments.geoShield.rotation.y = elapsed * 0.75;
        this.attachments.geoShield.rotation.x = Math.sin(elapsed * 0.9) * 0.2;
      }

      const hasOrbs = !!st.hasWaterOrbs;
      this.attachments.waterOrbs.group.visible = hasOrbs;
      if (hasOrbs) {
        const orbs = this.attachments.waterOrbs.orbs;
        for (let i = 0; i < 4; i++) {
          const a = elapsed * 2.6 + (i * Math.PI) / 2;
          orbs[i].position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.44, -0.15 + Math.sin(a * 2) * 0.08);
        }
      }

      this.attachments.atkBuffAura.group.visible = hasAtkBuff;
      if (hasAtkBuff) {
        const emb = this.attachments.atkBuffAura;
        const arr = emb.emberGeo.attributes.position.array;
        for (let i = 0; i < emb.emberCount; i++) {
          arr[i * 3 + 1] += safeDt * (1.4 + (i % 4) * 0.35);
          if (arr[i * 3 + 1] > 2.2) arr[i * 3 + 1] = 0.05;
        }
        emb.emberGeo.attributes.position.needsUpdate = true;
        emb.group.rotation.y = elapsed * 1.4;
      }

      if (this.attachments.fireBladeAura) {
        const onFire = !!st.hasFireBlade || !!this.attachments.alwaysFireBlade;
        this.attachments.fireBladeAura.visible = onFire;
        if (onFire) {
          const mult = st.hasFireBlade ? 1.28 : 0.92;
          const pulse = mult + Math.sin(elapsed * 18) * 0.16;
          this.attachments.fireBladeAura.scale.set(pulse, st.hasFireBlade ? 1.12 : 0.96, pulse);
          this.attachments.fireBladeAura.rotation.y = elapsed * 8.0;
          if (this.attachments.bladeTongues) {
            for (let f = 0; f < this.attachments.bladeTongues.length; f++) {
              this.attachments.bladeTongues[f].scale.y = 0.85 + Math.sin(elapsed * 20 + f * 1.7) * 0.28;
            }
          }
        }
      }

      if (this.attachments.iceColdAura) {
        const pCold = 1.0 + Math.sin(elapsed * 6.5) * 0.12;
        this.attachments.iceColdAura.scale.set(pCold, 1.0, pCold);
        this.attachments.iceColdAura.rotation.y = elapsed * 2.2;
      }

      const hasLightning = !!st.hasLightningSpeed;
      this.attachments.lightningAura.group.visible = hasLightning;
      if (hasLightning) {
        const arcs = this.attachments.lightningAura.arcs;
        for (let i = 0; i < arcs.length; i++) {
          arcs[i].rotation.z = elapsed * (6.5 + i * 2.2);
          arcs[i].rotation.y = elapsed * (3.2 - i * 1.5);
        }
      }

      if (this.attachments.goldenFireAura) {
        const showGold = !!st.goldenFireAura;
        this.attachments.goldenFireAura.visible = showGold;
        if (showGold) {
          const pGold = 1 + Math.sin(elapsed * 12) * 0.08;
          this.attachments.goldenFireAura.scale.set(0.95 * pGold, 1.45 * pGold, 0.95 * pGold);
        }
      }
      if (this.attachments.whiteIceAura) {
        const showWhite = !!st.whiteIceAura;
        this.attachments.whiteIceAura.visible = showWhite;
        if (showWhite) {
          const pW = 1 + Math.sin(elapsed * 10) * 0.08;
          this.attachments.whiteIceAura.scale.set(0.95 * pW, 1.45 * pW, 0.95 * pW);
        }
      }

      this.attachments.petrifyShell.visible = !!st.petrified;
      this.attachments.freezeShell.visible = !!st.frozen;
      this.attachments.vineSnare.visible = !!st.rooted;

      if (Game.ModelsUpgrade && typeof Game.ModelsUpgrade.updateUpgrade === 'function') {
        Game.ModelsUpgrade.updateUpgrade(this, safeDt, elapsed, st);
      }
    }
  }

  Game.Models = {
    createArena,
    createCharacterModel: (charConfig, isBot) => new CharacterRig(charConfig, isBot),
    createMagicCircleTexture,
    createSoftGlowTexture,
    createFlameSystem: createShadowFlameWispSystem,
    createBarkTexture,
    createIceCrystalGeo,
    createIceMaterials,
    createSharpBladeGeo,
    createBladeEdgeGlow,
  };
})(window);
