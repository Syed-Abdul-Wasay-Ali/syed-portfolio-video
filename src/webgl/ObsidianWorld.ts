import * as THREE from 'three'
import type { SitePalette } from '../lib/siteColor'

export interface MonolithConfig {
  id: string
  slug: string
  indexLabel: string
  title: string
  client: string
  year: string
  role: string
  category: string
  summary: string
  cover: string
  videoSrc?: string
  tags: string[]
}

export interface MonolithProjection {
  id: string
  x: number
  y: number
  visible: boolean
  distance: number
}

export interface SphereReelConfig {
  id: string
  label: string
  src: string
  accent: string
}

export type SphereDisplayMode = 'wrap' | 'mosaic' | 'strips' | 'floating' | 'hex'

export interface WorldCallbacks {
  onProgress: (progress: number, velocity: number, stageIndex: number) => void
  onHoverChange: (monolithId: string | null) => void
  onSelectMonolith: (monolithId: string) => void
  onActiveMonolithChange: (monolithId: string | null) => void
  onProjectedUpdate: (projections: Record<string, MonolithProjection>) => void
  onSphereReelChange?: (index: number) => void
  onWebGLUnavailable?: () => void
}

export type SculptureMode = 0 | 1 | 2 // 0 = Crystal Diamond, 1 = Torus Lens, 2 = Motion Wave

interface MonolithInstance {
  config: MonolithConfig
  group: THREE.Group
  outerShell: THREE.Mesh
  glassBodyMat: THREE.MeshStandardMaterial
  wireframe: THREE.LineSegments
  edgeMat: THREE.LineBasicMaterial
  frameMat: THREE.LineBasicMaterial
  mediaMesh: THREE.Mesh
  mediaMat: THREE.MeshBasicMaterial
  rimMat: THREE.ShaderMaterial
  shards: THREE.Group
  hitMesh: THREE.Mesh
  basePos: THREE.Vector3
  videoEl?: HTMLVideoElement
  videoTex?: THREE.VideoTexture
  hoverAmount: number
  seed: number
}

// Deterministic hash + 2D value noise for sculpted obsidian alpine ridge
function hash2(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return h - Math.floor(h)
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbmRidge(x: number, y: number): number {
  let value = 0
  let amp = 0.55
  let freq = 1.0
  for (let i = 0; i < 4; i++) {
    const n = 1.0 - Math.abs(noise2(x * freq, y * freq) * 2.0 - 1.0)
    value += n * n * amp
    freq *= 2.08
    amp *= 0.48
  }
  return value
}

// Las Vegas "The Sphere" full-coverage LED exosphere shader:
// wraps real playing portfolio videos across 100% of the spherical shell with LED puck matrix,
// smooth A/B crossfades, and 5 seamless display modes:
// Full Wrap, 4X Wall, 16:9 Moving Strips, Hex Dome, and Smoked LED Core (under Floating 3D Screens).
function createSphereExosphereMaterial(
  fallbackTex: THREE.Texture,
  accentHex: string,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    uniforms: {
      uTexA: { value: fallbackTex },
      uTexB: { value: fallbackTex },
      uTexC: { value: fallbackTex },
      uTexD: { value: fallbackTex },
      uBlend: { value: 0 },
      uWeightMosaic: { value: 0 },
      uWeightStrips: { value: 0 },
      uWeightHex: { value: 0 },
      uWeightFloating: { value: 0 },
      uTime: { value: 0 },
      uSpin: { value: 0 },
      uWrapDrift: { value: 0 },
      uHover: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform sampler2D uTexC;
      uniform sampler2D uTexD;
      uniform float uBlend;
      uniform float uWeightMosaic;
      uniform float uWeightStrips;
      uniform float uWeightHex;
      uniform float uWeightFloating;
      uniform float uTime;
      uniform float uSpin;
      uniform float uWrapDrift;
      uniform float uHover;
      uniform vec3 uAccent;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      vec3 sampleFeed(float idx, vec2 uv) {
        float m = mod(floor(idx + 0.5), 4.0);
        if (m < 0.5) return texture2D(uTexA, uv).rgb;
        if (m < 1.5) return texture2D(uTexB, uv).rgb;
        if (m < 2.5) return texture2D(uTexC, uv).rgb;
        return texture2D(uTexD, uv).rgb;
      }

      // Full-sphere un-mirrored front hemisphere (uv.x 0.25..0.75 -> video 0..1) + seamless mirrored back wrap
      vec2 wrapSphereUv(vec2 uv, float drift) {
        float s = fract(uv.x - 0.25 + drift);
        float uMir = s < 0.5 ? (s * 2.0) : (2.0 - s * 2.0);
        float vMapped = clamp(pow(uv.y, 0.94) * 0.95 + 0.025, 0.015, 0.985);
        return vec2(uMir, vMapped);
      }

      vec3 sampleWrap(vec2 uv) {
        vec2 wUv = wrapSphereUv(uv, uWrapDrift);
        vec3 colA = texture2D(uTexA, wUv).rgb;
        vec3 colB = texture2D(uTexB, wUv).rgb;
        vec3 col = mix(colA, colB, smoothstep(0.0, 1.0, uBlend));

        float zenith = smoothstep(0.90, 0.996, uv.y);
        if (zenith > 0.001) {
          vec2 oppUv = wrapSphereUv(vec2(uv.x + 0.5, uv.y), uWrapDrift);
          vec3 oppA = texture2D(uTexA, oppUv).rgb;
          vec3 oppB = texture2D(uTexB, oppUv).rgb;
          vec3 oppCol = mix(oppA, oppB, smoothstep(0.0, 1.0, uBlend));
          col = mix(col, 0.5 * (col + oppCol), zenith * 0.55);
        }
        return col;
      }

      // Mode 2: 4X Live Wall (simultaneous 4-feed staggered spherical bays)
      vec3 sampleMosaic(vec2 uv) {
        float cols = 4.0;
        float rows = 2.0;
        float rowIdx = floor(clamp(uv.y * rows, 0.0, rows - 0.001));
        float rowOffset = rowIdx * 0.5;
        float gx = fract(uv.x + uSpin * 1.15) * cols + rowOffset;
        float colIdx = mod(floor(gx), cols);
        vec2 cellUv = vec2(fract(gx), fract(uv.y * rows));

        float borderX = smoothstep(0.0, 0.022, cellUv.x) * smoothstep(0.0, 0.022, 1.0 - cellUv.x);
        float borderY = smoothstep(0.0, 0.028, cellUv.y) * smoothstep(0.0, 0.028, 1.0 - cellUv.y);
        float cellMask = borderX * borderY;

        vec2 padUv = clamp(cellUv * 0.96 + 0.02, 0.01, 0.99);
        vec3 col = sampleFeed(colIdx + rowIdx * 2.0, padUv);
        vec3 dividerCol = uAccent * 0.35 + vec3(0.04, 0.06, 0.09);
        return mix(dividerCol, col, cellMask);
      }

      // Mode 3: 16:9 Moving Video Strips (3 counter-scrolling true-widescreen cinema bands across the globe)
      vec3 sampleStrips(vec2 uv) {
        // Dark obsidian architectural track backdrop for poles and between-strip channels
        vec3 capBase = vec3(0.035, 0.048, 0.072) + uAccent * 0.08 * (0.4 + 0.6 * sin(uv.y * 42.0 - uTime * 2.0));
        float capRings = smoothstep(0.92, 0.99, abs(sin(uv.y * 55.0)));
        vec3 trackCol = capBase + uAccent * capRings * 0.16;

        float bandMin = 0.11;
        float bandMax = 0.87;
        if (uv.y < bandMin || uv.y > bandMax) {
          // Subtle luminous crown/base latitude border line
          float edgeLine = smoothstep(0.014, 0.0, abs(uv.y - bandMax)) + smoothstep(0.014, 0.0, abs(uv.y - bandMin));
          return trackCol + uAccent * edgeLine * 0.55;
        }

        float normY = (uv.y - bandMin) / (bandMax - bandMin);
        float rows = 3.0;
        float rowIdx = floor(clamp(normY * rows, 0.0, rows - 0.001));
        float rowV = fract(normY * rows);

        // True spherical 16:9 column counts per latitude band + alternating counter-scroll directions
        float cols = 6.0;
        float speed = -0.042;
        if (rowIdx < 0.5) {
          cols = 5.0;
          speed = 0.048;
        } else if (rowIdx > 1.5) {
          cols = 4.0;
          speed = 0.056;
        }

        float scrollU = fract(uv.x + uTime * speed + rowIdx * 0.37) * cols;
        float colIdx = mod(floor(scrollU), cols);
        float cellU = fract(scrollU);

        // Sleek horizontal cinema channel gaps between the 3 moving 16:9 tracks
        float padV = 0.095;
        float padU = 0.038;
        float inV = smoothstep(padV - 0.012, padV + 0.012, rowV) * smoothstep(padV - 0.012, padV + 0.012, 1.0 - rowV);
        float inU = smoothstep(padU - 0.008, padU + 0.008, cellU) * smoothstep(padU - 0.008, padU + 0.008, 1.0 - cellU);
        float frameMask = inU * inV;

        // Crisp luminous accent hairline frame hugging every moving 16:9 screen
        float outerV = smoothstep(padV - 0.028, padV - 0.008, rowV) * smoothstep(padV - 0.028, padV - 0.008, 1.0 - rowV);
        float outerU = smoothstep(padU - 0.016, padU - 0.004, cellU) * smoothstep(padU - 0.016, padU - 0.004, 1.0 - cellU);
        float bezelRing = clamp(outerU * outerV - frameMask, 0.0, 1.0);

        // Moving rail ticker pips inside the dark horizontal rails
        float railLine = smoothstep(0.022, 0.0, abs(rowV - 0.032)) + smoothstep(0.022, 0.0, abs(rowV - 0.968));
        float railTicks = smoothstep(0.7, 0.95, sin((uv.x * 90.0 + uTime * speed * 140.0)));
        vec3 railGlow = trackCol + uAccent * railLine * (0.28 + 0.34 * railTicks);

        vec2 vidUv = vec2(
          clamp((cellU - padU) / (1.0 - padU * 2.0), 0.01, 0.99),
          clamp((rowV - padV) / (1.0 - padV * 2.0), 0.01, 0.99)
        );
        vec3 vidCol = sampleFeed(colIdx + rowIdx * 1.0, vidUv);
        vec3 bezelCol = mix(vec3(0.16, 0.22, 0.30), uAccent * 1.15, 0.65);

        return mix(railGlow, bezelCol, bezelRing) * (1.0 - frameMask) + vidCol * frameMask;
      }

      // Hexagonal distance helper for Mode 4 (Hex Dome)
      float hexDist(vec2 p) {
        p = abs(p);
        return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
      }

      // Mode 4: Geodesic Hex Dome (seamless honeycomb multi-feed LED matrix)
      vec3 sampleHex(vec2 uv) {
        // Exact integer horizontal repeat (14 cols) ensures 100% seamless 360° wrap
        vec2 p = vec2((uv.x + uSpin * 0.55) * 14.0, uv.y * 5.6);
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        vec2 id = p - gv;

        float hd = hexDist(gv);
        float innerMask = smoothstep(0.455, 0.415, hd);
        float seamGlow = smoothstep(0.39, 0.47, hd) * smoothstep(0.515, 0.465, hd);

        vec2 cellId = floor(id * 2.0 + 0.5);
        float feedIdx = abs(cellId.x * 1.0 + cellId.y * 2.0);
        vec2 hexUv = clamp(gv * 1.18 + 0.5, 0.03, 0.97);
        vec3 vidCol = sampleFeed(feedIdx, hexUv);

        // Animated diagonal energy wave rippling across the geodesic hex cells
        float wave = 0.5 + 0.5 * sin(cellId.x * 0.42 + cellId.y * 0.58 - uTime * 2.1);
        float pulseBoost = 0.88 + 0.24 * pow(wave, 2.0);

        vec3 darkSeam = vec3(0.03, 0.045, 0.07);
        vec3 glowSeam = mix(uAccent * 0.65, vec3(0.75, 0.94, 1.0), wave * 0.45);
        vec3 col = mix(darkSeam, vidCol * pulseBoost, innerMask);
        col += glowSeam * seamGlow * (0.55 + 0.65 * wave);
        return col;
      }

      // Mode 5 Backdrop: Smoked obsidian holographic LED core behind the 3D Floating Screens
      vec3 sampleFloatingCore(vec2 uv) {
        vec3 ghostVid = sampleWrap(uv);
        float luma = dot(ghostVid, vec3(0.299, 0.587, 0.114));
        vec3 smoked = mix(vec3(luma) * 0.22, ghostVid * 0.34, 0.55);
        smoked = mix(smoked, uAccent * 0.22, 0.30);

        // Architectural latitude/longitude telemetry LED lattice
        vec2 latLon = vec2(fract((uv.x + uSpin * 0.45) * 24.0), fract(uv.y * 12.0));
        float lineX = smoothstep(0.045, 0.0, min(latLon.x, 1.0 - latLon.x));
        float lineY = smoothstep(0.055, 0.0, min(latLon.y, 1.0 - latLon.y));
        float grid = max(lineX, lineY);
        float node = lineX * lineY;

        float radar = smoothstep(0.14, 0.0, abs(fract(uv.y - uTime * 0.14) - 0.5));
        vec3 gridCol = uAccent * (0.28 + 0.45 * radar);
        return smoked + gridCol * grid * 0.42 + (uAccent + vec3(0.35)) * node * 0.75;
      }

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float ndotv = max(dot(N, V), 0.0);

        float wMosaic = smoothstep(0.0, 1.0, uWeightMosaic);
        float wStrips = smoothstep(0.0, 1.0, uWeightStrips);
        float wHex = smoothstep(0.0, 1.0, uWeightHex);
        float wFloat = smoothstep(0.0, 1.0, uWeightFloating);
        float wWrap = max(0.0, 1.0 - wMosaic - wStrips - wHex - wFloat);
        float wSum = max(wWrap + wMosaic + wStrips + wHex + wFloat, 0.0001);

        vec3 baseCol = vec3(0.0);
        if (wWrap > 0.001) baseCol += sampleWrap(vUv) * wWrap;
        if (wMosaic > 0.001) baseCol += sampleMosaic(vUv) * wMosaic;
        if (wStrips > 0.001) baseCol += sampleStrips(vUv) * wStrips;
        if (wHex > 0.001) baseCol += sampleHex(vUv) * wHex;
        if (wFloat > 0.001) baseCol += sampleFloatingCore(vUv) * wFloat;
        baseCol /= wSum;

        // Emissive LED vibrancy boost (slightly calmer in Floating mode so 3D screens pop)
        float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
        float satBoost = mix(1.24, 1.08, wFloat);
        float gainBoost = mix(1.16, 1.02, wFloat);
        vec3 vibrant = mix(vec3(luma), baseCol, satBoost) * gainBoost;

        // Authentic Las Vegas Sphere fine LED puck micro-matrix (high-density architectural exosphere)
        vec2 ledCoord = vec2(vUv.x * 420.0, vUv.y * 210.0);
        vec2 cell = fract(ledCoord) - 0.5;
        float puck = smoothstep(0.54, 0.16, length(cell));
        float ledStructure = mix(0.89, 1.09, puck);
        vec3 ledCol = vibrant * ledStructure;

        // Subtle horizontal micro-scan pulse sweeping gracefully along latitude
        float sweep = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 1.35);
        ledCol *= (0.96 + sweep * 0.06);

        // Curved 3D sphere shading + luminous atmospheric limb Fresnel halo
        float coreCurve = mix(0.76, 1.08, pow(ndotv, 0.42));
        float fresnel = pow(1.0 - ndotv, 2.65);
        vec3 limbCol = mix(baseCol * 1.15, uAccent, mix(0.45, 0.78, wFloat));
        vec3 finalCol = ledCol * coreCurve + limbCol * fresnel * (0.58 + uHover * 0.32 + wFloat * 0.22);

        // Architectural collar grounding AO right where sphere enters the dark obsidian drum
        float collarAO = smoothstep(0.0, 0.075, vUv.y);
        finalCol *= mix(0.18, 1.0, collarAO);

        // Subtle warm LED floor lip reflection right above collar
        float collarGlow = smoothstep(0.09, 0.02, vUv.y) * smoothstep(0.0, 0.025, vUv.y);
        finalCol += uAccent * collarGlow * 0.28;

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  })
}

// Curved 16:9 cylindrical-arc panel geometry for floating orbital video screens over The Sphere
function createCurvedScreenGeometry(
  width: number,
  height: number,
  curveRadius: number,
  segsX = 24,
  segsY = 8,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segsX, segsY)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const angle = x / curveRadius
    const nx = Math.sin(angle) * curveRadius
    const nz = (Math.cos(angle) - 1.0) * curveRadius
    pos.setXYZ(i, nx, y, nz)
  }
  geo.computeVertexNormals()
  return geo
}

// Luminous floating 16:9 curved hologram/cinema screen material hovering around The Sphere
function createFloatingScreenMaterial(
  fallbackTex: THREE.Texture,
  accentHex: string,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTex: { value: fallbackTex },
      uAccent: { value: new THREE.Color(accentHex) },
      uOpacity: { value: 0 },
      uHover: { value: 0 },
      uDepthFade: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform vec3 uAccent;
      uniform float uOpacity;
      uniform float uHover;
      uniform float uDepthFade;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        if (uOpacity < 0.01) discard;

        // Crisp 16:9 cinema bezel + subtle corner brackets
        float edgeX = min(vUv.x, 1.0 - vUv.x);
        float edgeY = min(vUv.y, 1.0 - vUv.y);
        float borderLine = 1.0 - smoothstep(0.010, 0.018, edgeX) * smoothstep(0.018, 0.030, edgeY);

        vec2 padUv = clamp((vUv - vec2(0.016, 0.026)) / vec2(0.968, 0.948), 0.005, 0.995);
        vec3 vid = texture2D(uTex, padUv).rgb;

        // Punchy HDR-like LED monitor clarity
        float luma = dot(vid, vec3(0.299, 0.587, 0.114));
        vec3 vibrant = mix(vec3(luma), vid, 1.18) * (1.08 + uHover * 0.14);

        // Subtle glass Fresnel specular reflection on grazing orbital angles
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
        vibrant += mix(vec3(0.75, 0.92, 1.0), uAccent, 0.55) * fresnel * (0.28 + uHover * 0.25);

        // Corner telemetry ticks + live pulsing pixel in top-left corner
        float inCornerX = step(edgeX, 0.065);
        float inCornerY = step(edgeY, 0.11);
        float cornerBoost = inCornerX * inCornerY * borderLine;
        vec3 frameCol = mix(vec3(0.45, 0.58, 0.72), uAccent * 1.35, 0.55 + uHover * 0.45);
        frameCol += vec3(0.45, 0.85, 1.0) * cornerBoost * 0.75;

        vec3 finalCol = mix(vibrant, frameCol, borderLine);
        finalCol *= mix(0.42, 1.0, uDepthFade);

        // Subtle micro-scanline sheen
        float scan = 0.97 + 0.03 * sin(vUv.y * 120.0 - uTime * 3.0);
        finalCol *= scan;

        gl_FragColor = vec4(finalCol, uOpacity);
      }
    `,
  })
}

// Soft volumetric atmospheric glow shell hugging The Sphere silhouette
function createSphereAuraMaterial(accentHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(accentHex) },
      uHover: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uHover;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        // BackSide normals point inward, so dot(N, V) is negative near center and 0 at outer silhouette
        float rim = clamp(1.0 + dot(N, V), 0.0, 1.0);
        float glow = pow(1.0 - rim, 2.45) * (0.56 + uHover * 0.24);
        float breathe = 0.92 + 0.08 * sin(uTime * 1.4);
        gl_FragColor = vec4(uColor, glow * breathe);
      }
    `,
  })
}

// Fresnel obsidian crystal rim shader: translucent smoked glass core + crisp cryo-cyan specular edge
function createCrystalRimMaterial(accentHex = 0x6ce5f5): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(accentHex) },
      uBaseColor: { value: new THREE.Color(0x1b2434) },
      uHover: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uBaseColor;
      uniform float uHover;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(N, V)), 2.35);
        float scan = 0.5 + 0.5 * sin(vWorldPos.y * 5.0 - uTime * 2.2);
        float edgeGlow = fresnel * (0.48 + uHover * 0.62 + scan * 0.12);
        vec3 col = mix(uBaseColor, uColor, clamp(fresnel * 1.15 + uHover * 0.35, 0.0, 1.0));
        float alpha = clamp(0.06 + edgeGlow * 0.72, 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

// Create a faceted chamfered obsidian monolith geometry (reminiscent of Igloo's carved ice cubes)
function createFacetedMonolithGeometry(w = 3.9, h = 2.6, d = 2.4): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, 4, 3, 3)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const nx = v.x / (w * 0.5)
    const ny = v.y / (h * 0.5)
    const nz = v.z / (d * 0.5)
    const cornerDist = Math.abs(nx) + Math.abs(ny) + Math.abs(nz)
    // Chamfer outer corners for carved mineral look
    if (cornerDist > 2.25) {
      const pull = 1.0 - (cornerDist - 2.25) * 0.18
      v.multiplyScalar(pull)
    }
    // Subtle deterministic crystalline facet displacement
    const chip = (hash2(Math.round(v.x * 11), Math.round(v.y * 13 + v.z * 7)) - 0.5) * 0.11
    v.x += chip * (Math.abs(nx) > 0.7 ? 1 : 0.4)
    v.y += chip * (Math.abs(ny) > 0.7 ? 1 : 0.4)
    v.z += chip * (Math.abs(nz) > 0.7 ? 1 : 0.4)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  const nonIndexed = geo.toNonIndexed()
  nonIndexed.computeVertexNormals()
  geo.dispose()
  return nonIndexed
}

interface FloatingSphereScreen {
  group: THREE.Group
  frontMesh: THREE.Mesh
  frontMat: THREE.ShaderMaterial
  backMat: THREE.MeshStandardMaterial
  orbitRadius: number
  baseY: number
  baseAngle: number
  orbitSpeed: number
  pitch: number
  phase: number
  reelOffset: number
  hoverAmount: number
}

export class ObsidianWorld {
  private container: HTMLElement
  private renderer!: THREE.WebGLRenderer
  private scene!: THREE.Scene
  private camera!: THREE.PerspectiveCamera
  private callbacks: WorldCallbacks
  private monolithConfigs: MonolithConfig[]
  private sphereReels: SphereReelConfig[]

  private rafId = 0
  private disposed = false
  private clock = new THREE.Clock()

  // Scroll & motion state
  private targetProgress = 0
  private currentProgress = 0
  private scrollVelocity = 0
  private lastStage = 0
  private reducedMotion = false
  private lockedForOverlay = false

  // Pointer & raycast state
  private pointerNDC = new THREE.Vector2(99, 99)
  private smoothPointer = new THREE.Vector2(0, 0)
  private raycaster = new THREE.Raycaster()
  private hoveredId: string | null = null
  private hoveredSphere = false
  private sphereHoverAmount = 0
  private activeMonolithId: string | null = null
  private focusedMonolithId: string | null = null

  // Scene objects — Stage 01 "The Sphere" Exosphere
  private heroSpireGroup!: THREE.Group
  private sphereMesh!: THREE.Mesh
  private sphereMat!: THREE.ShaderMaterial
  private sphereAuraMat!: THREE.ShaderMaterial
  private sphereCollarGlowMat!: THREE.MeshBasicMaterial
  private sphereBaseRingMat!: THREE.MeshBasicMaterial
  private sphereHitMesh!: THREE.Mesh
  private summitGlow!: THREE.PointLight
  private sphereBounceLight!: THREE.PointLight
  private hemiLight!: THREE.HemisphereLight
  private rimLight!: THREE.DirectionalLight
  private abyssLight!: THREE.PointLight
  private customSiteAccent: THREE.Color | null = null
  private terrainMat!: THREE.MeshStandardMaterial
  private terrainWireMat!: THREE.MeshBasicMaterial
  private ambientDustMat!: THREE.ShaderMaterial
  private sphereVideos: {
    config: SphereReelConfig
    el: HTMLVideoElement
    tex: THREE.VideoTexture
    ready: boolean
    accentColor: THREE.Color
  }[] = []
  private sphereActiveIdx = 0
  private sphereNextIdx = 0
  private sphereBlend = 0
  private sphereTransitioning = false
  private sphereAutoTimer = 0
  private sphereMode: SphereDisplayMode = 'wrap'
  private sphereModeWeights = { mosaic: 0, strips: 0, hex: 0, floating: 0 }
  private sphereSpinAngle = 0
  private sphereCurrentAccent = new THREE.Color(0x6ce5f5)
  private sphereFloatGroup!: THREE.Group
  private floatingScreens: FloatingSphereScreen[] = []
  private floatingOrbitRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseOpacity: number; speed: number }[] = []
  private hoveredFloatIdx = -1

  private terrainMesh!: THREE.Mesh
  private terrainWire!: THREE.Mesh
  private monoliths: MonolithInstance[] = []
  private tunnelGroup!: THREE.Group
  private tunnelRings: { mesh: THREE.Mesh; baseRot: number; speed: number; idx: number }[] = []
  private particlePoints!: THREE.Points
  private particleMat!: THREE.ShaderMaterial
  private orbitalRings: THREE.Mesh[] = []
  private ambientDust!: THREE.Points
  private targetSculptureMode: SculptureMode = 0
  private currentSculptureMorph = 0

  // Shared loaders & textures
  private texLoader = new THREE.TextureLoader()
  private disposables: { dispose: () => void }[] = []

  // Touch drag support
  private touchStartY = 0
  private lastProjectionEmit = 0

  constructor(
    container: HTMLElement,
    monoliths: MonolithConfig[],
    sphereReels: SphereReelConfig[],
    callbacks: WorldCallbacks,
  ) {
    this.container = container
    this.monolithConfigs = monoliths
    this.sphereReels = sphereReels
    this.callbacks = callbacks
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    try {
      this.initRenderer()
      this.initScene()
      this.buildAmbientDust()
      this.buildSummitScene()
      this.buildMonolithColumn()
      this.buildPortalTunnel()
      this.buildParticleExhibit()
      this.bindEvents()
      this.animate()
    } catch (err) {
      console.error('[ObsidianWorld] WebGL init failed:', err)
      this.callbacks.onWebGLUnavailable?.()
    }
  }

  private initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.container.innerHTML = ''
    this.container.appendChild(this.renderer.domElement)
  }

  private initScene() {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x07090d)
    this.scene.fog = new THREE.FogExp2(0x07090d, 0.0235)

    const w = this.container.clientWidth || window.innerWidth
    const h = this.container.clientHeight || window.innerHeight
    this.camera = new THREE.PerspectiveCamera(46, w / Math.max(h, 1), 0.1, 220)
    this.camera.position.set(0, 5.2, 17.5)

    // Studio three-point obsidian lighting (rich sculpted basalt facets + cryo rim)
    this.hemiLight = new THREE.HemisphereLight(0xbcd6f4, 0x0c111b, 1.35)
    this.scene.add(this.hemiLight)

    const key = new THREE.DirectionalLight(0xe4effc, 2.35)
    key.position.set(16, 26, 20)
    this.scene.add(key)

    this.rimLight = new THREE.DirectionalLight(0x6ce5f5, 1.85)
    this.rimLight.position.set(-18, 8, -16)
    this.scene.add(this.rimLight)

    const backSilver = new THREE.DirectionalLight(0x9fb8d8, 1.1)
    backSilver.position.set(0, 14, -26)
    this.scene.add(backSilver)

    this.summitGlow = new THREE.PointLight(0x6ce5f5, 24, 38, 1.45)
    this.summitGlow.position.set(0, 4.4, 3.2)
    this.scene.add(this.summitGlow)

    this.sphereBounceLight = new THREE.PointLight(0x6ce5f5, 18, 30, 1.55)
    this.sphereBounceLight.position.set(0, -1.6, 2.2)
    this.scene.add(this.sphereBounceLight)

    this.abyssLight = new THREE.PointLight(0x6ce5f5, 28, 70, 1.5)
    this.abyssLight.position.set(0, -108, -14)
    this.scene.add(this.abyssLight)
  }

  // Drifting silver/cryo micro-particles spanning the entire vertical descent
  private buildAmbientDust() {
    const count = 1600
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 62
      positions[i * 3 + 1] = 24 - Math.random() * 170
      positions[i * 3 + 2] = (Math.random() - 0.5) * 70 - 10
      sizes[i] = 0.6 + Math.random() * 2.2
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uColor: { value: new THREE.Color(0xbde0fa) },
      },
      vertexShader: `
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.25 + position.y * 0.2) * 0.45;
          p.y += mod(uTime * 0.35 + position.x * 0.3, 4.0) - 2.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (38.0 / max(-mv.z, 1.0)), 1.0, 7.0);
          vAlpha = smoothstep(55.0, 8.0, -mv.z) * 0.45;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
    })
    this.ambientDustMat = mat
    this.ambientDust = new THREE.Points(geo, mat)
    this.scene.add(this.ambientDust)
    this.disposables.push(geo, mat)
  }

  // SCENE 01: Obsidian Alpine Amphitheater + Full-Coverage LED "The Sphere" Exosphere
  private buildSummitScene() {
    const segX = 110
    const segY = 110
    const terrainGeo = new THREE.PlaneGeometry(98, 88, segX, segY)
    terrainGeo.rotateX(-Math.PI / 2)

    const pos = terrainGeo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      // Basin centered directly underneath The Sphere at local (0, 0) -> world (0, -3.8, -2.5)
      const distCenter = Math.sqrt(x * x + z * z)
      const basinMask = THREE.MathUtils.smoothstep(distCenter, 6.2, 23.5)
      const ridge = fbmRidge(x * 0.075 + 3.1, z * 0.075 - 1.7)
      const peakLift = z < -5 ? THREE.MathUtils.smoothstep(-z, 5, 34) * 6.2 : 0
      const sideWalls = THREE.MathUtils.smoothstep(Math.abs(x), 8.5, 34) * 4.6
      const h = (ridge * 9.6 + peakLift + sideWalls) * basinMask - 2.6
      pos.setY(i, h)
    }
    const flatTerrainGeo = terrainGeo.toNonIndexed()
    flatTerrainGeo.computeVertexNormals()
    terrainGeo.dispose()

    this.terrainMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.76,
      metalness: 0.28,
      flatShading: true,
    })
    this.terrainMesh = new THREE.Mesh(flatTerrainGeo, this.terrainMat)
    this.terrainMesh.position.set(0, -1.2, -2.5)
    this.scene.add(this.terrainMesh)

    // Subtle elevation wireframe glinting along the obsidian ridges
    this.terrainWireMat = new THREE.MeshBasicMaterial({
      color: 0x527494,
      wireframe: true,
      transparent: true,
      opacity: 0.052,
    })
    this.terrainWire = new THREE.Mesh(flatTerrainGeo, this.terrainWireMat)
    this.terrainWire.position.set(0, -1.16, -2.5)
    this.scene.add(this.terrainWire)
    this.disposables.push(flatTerrainGeo, this.terrainMat, this.terrainWireMat)

    // Monumental "The Sphere" Exosphere grounded inside the basalt amphitheater
    this.heroSpireGroup = new THREE.Group()
    this.heroSpireGroup.position.set(0, 0.85, -2.5)

    // Fallback poster texture while MP4 frames buffer
    const fallbackTex = this.texLoader.load('media/reel/hero-disc-poster.jpg')
    fallbackTex.minFilter = THREE.LinearFilter
    fallbackTex.magFilter = THREE.LinearFilter

    // Load all live portfolio video feeds for full-sphere playback
    const reels =
      this.sphereReels.length > 0
        ? this.sphereReels
        : [{ id: 'neon', label: 'NEON CHASE', src: 'media/reel/hero-disc-neon.mp4', accent: '#c060ff' }]

    const firstAccent = reels[0].accent || '#6ce5f5'
    this.sphereCurrentAccent.set(firstAccent)

    this.sphereMat = createSphereExosphereMaterial(fallbackTex, firstAccent)
    this.sphereAuraMat = createSphereAuraMaterial(firstAccent)

    reels.forEach((cfg, idx) => {
      const v = document.createElement('video')
      v.src = cfg.src
      v.muted = true
      v.loop = true
      v.playsInline = true
      v.crossOrigin = 'anonymous'
      v.preload = idx < 2 ? 'auto' : 'metadata'

      const vTex = new THREE.VideoTexture(v)
      // Keep raw sRGB values for our direct-output custom GLSL LED exosphere shader
      vTex.colorSpace = THREE.NoColorSpace
      vTex.minFilter = THREE.LinearFilter
      vTex.magFilter = THREE.LinearFilter
      vTex.wrapS = THREE.ClampToEdgeWrapping
      vTex.wrapT = THREE.ClampToEdgeWrapping

      const entry = {
        config: cfg,
        el: v,
        tex: vTex,
        ready: false,
        accentColor: new THREE.Color(cfg.accent || '#6ce5f5'),
      }

      v.addEventListener('loadeddata', () => {
        if (this.disposed) return
        entry.ready = true
        this.syncSphereTextures()
      })

      if (idx === 0) {
        v.play().catch(() => {})
      }

      this.sphereVideos.push(entry)
      this.disposables.push(vTex)
    })

    // High-resolution smooth Exosphere dome (~76% complete sphere emerging from dark collar drum)
    // phiStart = -PI * 0.5 centers vUv.x = 0.5 directly facing the +Z viewer camera
    const sphereRadius = 4.65
    const sphereGeo = new THREE.SphereGeometry(
      sphereRadius,
      96,
      64,
      -Math.PI * 0.5,
      Math.PI * 2,
      0,
      Math.PI * 0.76,
    )
    this.sphereMesh = new THREE.Mesh(sphereGeo, this.sphereMat)
    this.heroSpireGroup.add(this.sphereMesh)

    // Soft atmospheric volumetric glow shell around The Sphere
    const auraGeo = new THREE.SphereGeometry(sphereRadius * 1.19, 64, 48)
    const auraMesh = new THREE.Mesh(auraGeo, this.sphereAuraMat)
    this.heroSpireGroup.add(auraMesh)

    // Invisible click/hover hit sphere so clicking The Sphere cycles reels
    const sphereHitGeo = new THREE.SphereGeometry(sphereRadius * 1.02, 24, 18)
    const sphereHitMat = new THREE.MeshBasicMaterial({ visible: false })
    this.sphereHitMesh = new THREE.Mesh(sphereHitGeo, sphereHitMat)
    this.sphereHitMesh.userData.isHeroSphere = true
    this.heroSpireGroup.add(this.sphereHitMesh)

    // Architectural dark obsidian concrete podium collar drum (just like Las Vegas Sphere base)
    const collarDrumGeo = new THREE.CylinderGeometry(3.62, 3.94, 1.2, 72)
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x10151e,
      roughness: 0.72,
      metalness: 0.35,
    })
    const collarDrum = new THREE.Mesh(collarDrumGeo, collarMat)
    collarDrum.position.set(0, -3.79, 0)
    this.heroSpireGroup.add(collarDrum)

    // Beveled architectural upper collar lip hugging the sphere seam cleanly
    const collarLipGeo = new THREE.TorusGeometry(3.62, 0.13, 16, 72)
    collarLipGeo.rotateX(Math.PI / 2)
    const collarLipMat = new THREE.MeshStandardMaterial({
      color: 0x1a2332,
      roughness: 0.45,
      metalness: 0.62,
    })
    const collarLip = new THREE.Mesh(collarLipGeo, collarLipMat)
    collarLip.position.set(0, -3.21, 0)
    this.heroSpireGroup.add(collarLip)

    // 28 architectural vertical structural pilasters around the concrete collar drum
    const pilasterGeo = new THREE.BoxGeometry(0.09, 1.12, 0.18)
    const pilasterMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.55,
      metalness: 0.5,
    })
    const pilasterCount = 28
    for (let p = 0; p < pilasterCount; p++) {
      const a = (p / pilasterCount) * Math.PI * 2
      const pil = new THREE.Mesh(pilasterGeo, pilasterMat)
      pil.position.set(Math.cos(a) * 3.82, -3.79, Math.sin(a) * 3.82)
      pil.rotation.y = -a + Math.PI / 2
      this.heroSpireGroup.add(pil)
    }

    // Recessed luminous LED ring tucked directly where The Sphere meets its collar
    const collarGlowGeo = new THREE.TorusGeometry(3.52, 0.042, 12, 72)
    collarGlowGeo.rotateX(Math.PI / 2)
    this.sphereCollarGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(firstAccent),
      transparent: true,
      opacity: 0.78,
    })
    const collarGlow = new THREE.Mesh(collarGlowGeo, this.sphereCollarGlowMat)
    collarGlow.position.set(0, -3.13, 0)
    this.heroSpireGroup.add(collarGlow)

    // Stepped obsidian circular plaza apron resting flush on the basalt basin floor (local y = -4.65)
    const plazaGeo = new THREE.CylinderGeometry(5.2, 5.72, 0.34, 72)
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0x131924,
      roughness: 0.68,
      metalness: 0.32,
    })
    const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat)
    plazaMesh.position.set(0, -4.48, 0)
    this.heroSpireGroup.add(plazaMesh)

    // Subtle luminous ground telemetry rings encircling the obsidian plaza
    const baseRingGeo = new THREE.RingGeometry(6.05, 6.14, 96)
    baseRingGeo.rotateX(-Math.PI / 2)
    this.sphereBaseRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(firstAccent),
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    })
    const baseRing = new THREE.Mesh(baseRingGeo, this.sphereBaseRingMat)
    baseRing.position.set(0, -4.6, 0)
    this.heroSpireGroup.add(baseRing)

    const outerRingGeo = new THREE.RingGeometry(7.55, 7.6, 96)
    outerRingGeo.rotateX(-Math.PI / 2)
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x94a8c4,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    })
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat)
    outerRing.position.set(0, -4.61, 0)
    this.heroSpireGroup.add(outerRing)

    // Floating 3D 16:9 Curved Video Screens Group (emerges cleanly in 'floating' mode around The Sphere)
    this.sphereFloatGroup = new THREE.Group()
    this.sphereFloatGroup.visible = false
    this.heroSpireGroup.add(this.sphereFloatGroup)

    // 8 curved 16:9 screens across 2 staggered counter-orbiting elevation rings (4 lower-mid + 4 upper crown)
    const lowerScreenGeo = createCurvedScreenGeometry(2.68, 1.51, 5.55, 24, 8)
    const lowerBackGeo = createCurvedScreenGeometry(2.72, 1.55, 5.55, 20, 6)
    const upperScreenGeo = createCurvedScreenGeometry(2.18, 1.23, 5.08, 22, 8)
    const upperBackGeo = createCurvedScreenGeometry(2.22, 1.27, 5.08, 18, 6)
    this.disposables.push(lowerScreenGeo, lowerBackGeo, upperScreenGeo, upperBackGeo)

    const screenSpecs = [
      // Lower-mid hero orbital ring (4 curved 16:9 screens at 90° spacing)
      { tier: 'lower', orbitRadius: 5.52, baseY: -0.32, baseAngle: -0.62, orbitSpeed: 0.13, pitch: 0.05, reelOffset: 0, phase: 0.0 },
      { tier: 'lower', orbitRadius: 5.52, baseY: -0.32, baseAngle: 0.95, orbitSpeed: 0.13, pitch: 0.05, reelOffset: 1, phase: 1.57 },
      { tier: 'lower', orbitRadius: 5.52, baseY: -0.32, baseAngle: 2.52, orbitSpeed: 0.13, pitch: 0.05, reelOffset: 2, phase: 3.14 },
      { tier: 'lower', orbitRadius: 5.52, baseY: -0.32, baseAngle: 4.09, orbitSpeed: 0.13, pitch: 0.05, reelOffset: 3, phase: 4.71 },
      // Upper crown orbital ring (4 counter-orbiting 16:9 screens staggered by 45°)
      { tier: 'upper', orbitRadius: 5.04, baseY: 1.88, baseAngle: 0.16, orbitSpeed: -0.10, pitch: -0.28, reelOffset: 4, phase: 0.78 },
      { tier: 'upper', orbitRadius: 5.04, baseY: 1.88, baseAngle: 1.73, orbitSpeed: -0.10, pitch: -0.28, reelOffset: 2, phase: 2.35 },
      { tier: 'upper', orbitRadius: 5.04, baseY: 1.88, baseAngle: 3.30, orbitSpeed: -0.10, pitch: -0.28, reelOffset: 0, phase: 3.92 },
      { tier: 'upper', orbitRadius: 5.04, baseY: 1.88, baseAngle: 4.87, orbitSpeed: -0.10, pitch: -0.28, reelOffset: 3, phase: 5.49 },
    ] as const

    screenSpecs.forEach((spec, idx) => {
      const grp = new THREE.Group()
      const screenAccent = reels[spec.reelOffset % reels.length]?.accent || firstAccent
      const fMat = createFloatingScreenMaterial(fallbackTex, screenAccent)
      const fMesh = new THREE.Mesh(spec.tier === 'lower' ? lowerScreenGeo : upperScreenGeo, fMat)
      fMesh.userData.floatingScreenIdx = idx
      grp.add(fMesh)

      const bMat = new THREE.MeshStandardMaterial({
        color: 0x090d14,
        emissive: new THREE.Color(0x162235),
        emissiveIntensity: 0.08,
        roughness: 0.52,
        metalness: 0.78,
        transparent: true,
        opacity: 0,
        side: THREE.BackSide,
      })
      const bMesh = new THREE.Mesh(spec.tier === 'lower' ? lowerBackGeo : upperBackGeo, bMat)
      bMesh.position.z = -0.025
      grp.add(bMesh)

      this.sphereFloatGroup.add(grp)
      this.floatingScreens.push({
        group: grp,
        frontMesh: fMesh,
        frontMat: fMat,
        backMat: bMat,
        orbitRadius: spec.orbitRadius,
        baseY: spec.baseY,
        baseAngle: spec.baseAngle,
        orbitSpeed: spec.orbitSpeed,
        pitch: spec.pitch,
        phase: spec.phase,
        reelOffset: spec.reelOffset,
        hoverAmount: 0,
      })
      this.disposables.push(fMat, bMat)
    })

    // 2 delicate orbital telemetry rings tracing the floating screens' trajectory
    const orbitSpecs = [
      { radius: 5.58, y: -0.25, tiltX: Math.PI / 2 + 0.04, tiltZ: 0.05, opacity: 0.34, speed: 0.09 },
      { radius: 5.08, y: 1.92, tiltX: Math.PI / 2 - 0.06, tiltZ: -0.07, opacity: 0.24, speed: -0.07 },
    ]
    orbitSpecs.forEach((os) => {
      const oGeo = new THREE.TorusGeometry(os.radius, 0.015, 8, 128)
      const oMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(firstAccent),
        transparent: true,
        opacity: 0,
      })
      const oMesh = new THREE.Mesh(oGeo, oMat)
      oMesh.position.y = os.y
      oMesh.rotation.set(os.tiltX, 0, os.tiltZ)
      this.sphereFloatGroup.add(oMesh)
      this.floatingOrbitRings.push({ mesh: oMesh, mat: oMat, baseOpacity: os.opacity, speed: os.speed })
      this.disposables.push(oGeo, oMat)
    })

    this.scene.add(this.heroSpireGroup)
    this.disposables.push(
      fallbackTex,
      sphereGeo,
      this.sphereMat,
      auraGeo,
      this.sphereAuraMat,
      sphereHitGeo,
      sphereHitMat,
      collarDrumGeo,
      collarMat,
      collarLipGeo,
      collarLipMat,
      pilasterGeo,
      pilasterMat,
      collarGlowGeo,
      this.sphereCollarGlowMat,
      plazaGeo,
      plazaMat,
      baseRingGeo,
      this.sphereBaseRingMat,
      outerRingGeo,
      outerRingMat,
    )
  }

  private syncSphereTextures() {
    if (!this.sphereMat || this.sphereVideos.length === 0) return
    const len = this.sphereVideos.length
    const pickTex = (idx: number) => {
      const entry = this.sphereVideos[((idx % len) + len) % len]
      return entry.ready ? entry.tex : this.sphereMat.uniforms.uTexA.value
    }

    const isMultiFeed = this.sphereMode !== 'wrap'
    if (isMultiFeed) {
      // Multi-feed modes (4X Wall, 16:9 Strips, Hex Dome, Floating): bind 4 distinct live reels simultaneously
      this.sphereMat.uniforms.uTexA.value = pickTex(this.sphereActiveIdx)
      this.sphereMat.uniforms.uTexB.value = pickTex(this.sphereActiveIdx + 1)
      this.sphereMat.uniforms.uTexC.value = pickTex(this.sphereActiveIdx + 2)
      this.sphereMat.uniforms.uTexD.value = pickTex(this.sphereActiveIdx + 3)
    } else {
      // Full-Sphere Wrap mode: A = active reel, B = incoming crossfade reel
      const cur = this.sphereVideos[this.sphereActiveIdx]
      const nxt = this.sphereVideos[this.sphereNextIdx]
      if (cur?.ready) this.sphereMat.uniforms.uTexA.value = cur.tex
      if (nxt?.ready) this.sphereMat.uniforms.uTexB.value = nxt.tex
      else if (cur?.ready) this.sphereMat.uniforms.uTexB.value = cur.tex
      // Keep C & D warm for instant switch to multi-feed modes
      this.sphereMat.uniforms.uTexC.value = pickTex(this.sphereActiveIdx + 2)
      this.sphereMat.uniforms.uTexD.value = pickTex(this.sphereActiveIdx + 3)
    }

    // Bind live textures & accents to all 6 floating 16:9 curved orbital screens
    for (const scr of this.floatingScreens) {
      const vidIdx = (this.sphereActiveIdx + scr.reelOffset) % len
      const entry = this.sphereVideos[vidIdx]
      if (entry?.ready) {
        scr.frontMat.uniforms.uTex.value = entry.tex
      }
      if (entry?.accentColor) {
        scr.frontMat.uniforms.uAccent.value.copy(entry.accentColor)
      }
    }
  }

  // SCENE 02: Floating Faceted Obsidian-Glass Project Monoliths
  private buildMonolithColumn() {
    const sharedShellGeo = createFacetedMonolithGeometry(4.5, 3.0, 2.75)
    const sharedEdgeGeo = new THREE.EdgesGeometry(sharedShellGeo, 18)
    const sharedHitGeo = new THREE.BoxGeometry(5.0, 3.4, 3.2)
    const sharedHitMat = new THREE.MeshBasicMaterial({ visible: false })
    const shardGeo = new THREE.OctahedronGeometry(0.16, 0)
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0x3d556e,
      emissive: 0x163848,
      emissiveIntensity: 0.6,
      roughness: 0.25,
      metalness: 0.8,
      flatShading: true,
    })
    this.disposables.push(sharedShellGeo, sharedEdgeGeo, sharedHitGeo, sharedHitMat, shardGeo, shardMat)

    const count = this.monolithConfigs.length
    const startY = -15.5
    const spacingY = 10.6

    this.monolithConfigs.forEach((cfg, i) => {
      const group = new THREE.Group()
      // Alternate gently left/right across the viewport so the HUD stays balanced on the opposite side
      const xOffset = i % 2 === 0 ? 1.85 : -1.85
      const yPos = startY - i * spacingY
      const zOffset = -3.0 + Math.sin(i * 1.15) * 1.4
      const basePos = new THREE.Vector3(xOffset, yPos, zOffset)
      group.position.copy(basePos)

      // Dark smoked obsidian glass core body
      const glassBodyMat = new THREE.MeshStandardMaterial({
        color: 0x0f1622,
        roughness: 0.16,
        metalness: 0.55,
        transparent: true,
        opacity: 0.34,
        flatShading: true,
      })
      const outerShell = new THREE.Mesh(sharedShellGeo, glassBodyMat)
      group.add(outerShell)

      // Fresnel cryo-cyan crystalline rim layer
      const rimMat = createCrystalRimMaterial(0x6ce5f5)
      const rimMesh = new THREE.Mesh(sharedShellGeo, rimMat)
      rimMesh.scale.setScalar(1.012)
      group.add(rimMesh)

      // Crisp faceted wireframe seams
      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x8edef0,
        transparent: true,
        opacity: 0.28,
      })
      const wireframe = new THREE.LineSegments(sharedEdgeGeo, edgeMat)
      wireframe.scale.setScalar(1.015)
      group.add(wireframe)

      // Real illuminated project video / still screen floating inside the crystal block
      const mediaGeo = new THREE.PlaneGeometry(3.45, 1.94)
      const mediaMat = new THREE.MeshBasicMaterial({
        color: 0xeaf2fb,
        side: THREE.DoubleSide,
      })
      const coverTex = this.texLoader.load(cfg.cover)
      coverTex.colorSpace = THREE.SRGBColorSpace
      mediaMat.map = coverTex

      let videoEl: HTMLVideoElement | undefined
      let videoTex: THREE.VideoTexture | undefined
      if (cfg.videoSrc) {
        const v = document.createElement('video')
        v.src = cfg.videoSrc
        v.muted = true
        v.loop = true
        v.playsInline = true
        v.crossOrigin = 'anonymous'
        v.preload = 'metadata'
        const vt = new THREE.VideoTexture(v)
        vt.colorSpace = THREE.SRGBColorSpace
        vt.minFilter = THREE.LinearFilter
        vt.magFilter = THREE.LinearFilter
        v.addEventListener('loadeddata', () => {
          if (!this.disposed) {
            mediaMat.map = vt
            mediaMat.needsUpdate = true
          }
        })
        videoEl = v
        videoTex = vt
        this.disposables.push(vt)
      }

      const mediaMesh = new THREE.Mesh(mediaGeo, mediaMat)
      group.add(mediaMesh)

      // Subtle inner backing plate so viewing from an angle feels framed
      const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(3.55, 2.04))
      const frameMat = new THREE.LineBasicMaterial({
        color: 0x6ce5f5,
        transparent: true,
        opacity: 0.55,
      })
      const innerFrame = new THREE.LineSegments(frameGeo, frameMat)
      innerFrame.position.z = 0.02
      group.add(innerFrame)

      // Orbiting crystal micro-shards around each monolith
      const shards = new THREE.Group()
      for (let s = 0; s < 5; s++) {
        const m = new THREE.Mesh(shardGeo, shardMat)
        const angle = (s / 5) * Math.PI * 2 + i
        const radius = 2.9 + (s % 2) * 0.55
        m.position.set(
          Math.cos(angle) * radius,
          ((s % 3) - 1) * 1.15,
          Math.sin(angle) * 1.35,
        )
        m.rotation.set(s * 0.8, s * 1.2, s * 0.5)
        m.scale.setScalar(0.55 + (s % 3) * 0.28)
        shards.add(m)
      }
      group.add(shards)

      // Invisible hit target for responsive pointer raycasting
      const hitMesh = new THREE.Mesh(sharedHitGeo, sharedHitMat)
      hitMesh.userData.monolithId = cfg.id
      group.add(hitMesh)

      this.scene.add(group)
      this.disposables.push(glassBodyMat, rimMat, edgeMat, mediaGeo, mediaMat, coverTex, frameGeo, frameMat)

      this.monoliths.push({
        config: cfg,
        group,
        outerShell,
        glassBodyMat,
        wireframe,
        edgeMat,
        frameMat,
        mediaMesh,
        mediaMat,
        rimMat,
        shards,
        hitMesh,
        basePos,
        videoEl,
        videoTex,
        hoverAmount: 0,
        seed: i * 1.7 + 0.4 + count * 0.1,
      })
    })
  }

  // SCENE 03: Kinetic Obsidian & Cryo-Cyan Portal Tunnel (Igloo tunnel descent)
  private buildPortalTunnel() {
    this.tunnelGroup = new THREE.Group()
    this.tunnelGroup.position.set(0, -86, -8)

    const ringCount = 26
    for (let i = 0; i < ringCount; i++) {
      const t = i / (ringCount - 1)
      const radius = 5.4 - Math.sin(t * Math.PI) * 1.15
      const segments = i % 2 === 0 ? 8 : 12
      const ringGeo = new THREE.TorusGeometry(radius, 0.048 + (i % 3) * 0.015, 6, segments)
      const isAccent = i % 4 === 0
      const ringMat = new THREE.MeshStandardMaterial({
        color: isAccent ? 0x203c4c : 0x151c28,
        emissive: isAccent ? 0x6ce5f5 : 0x182536,
        emissiveIntensity: isAccent ? 0.44 : 0.22,
        roughness: 0.32,
        metalness: 0.85,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(ringGeo, ringMat)
      // Tunnel runs straight down along -Y so the vertical descent plunges smoothly through it
      mesh.rotation.x = Math.PI / 2
      mesh.position.y = -i * 1.18
      const baseRot = i * 0.22
      mesh.rotation.z = baseRot
      this.tunnelGroup.add(mesh)
      this.tunnelRings.push({
        mesh,
        baseRot,
        speed: (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 4) * 0.04),
        idx: i,
      })
      this.disposables.push(ringGeo, ringMat)
    }

    this.scene.add(this.tunnelGroup)
  }

  // SCENE 04 & 05: 14,000-Particle GPU Morphing Sculpture + Glowing Concentric Sanctuary Rings
  private buildParticleExhibit() {
    const centerY = -126
    const centerZ = -9.5

    const count = 13500
    const posA = new Float32Array(count * 3) // Mode 0: Faceted Crystal Diamond
    const posB = new Float32Array(count * 3) // Mode 1: Torus Knot Camera/Lens Sculpture
    const posC = new Float32Array(count * 3) // Mode 2: Flowing Motion Wave Ribbon
    const randoms = new Float32Array(count)

    for (let i = 0; i < count; i++) {
      randoms[i] = Math.random()

      // Mode 0: Sculptural double-pyramid obsidian crystal diamond with dense edge ridges
      const u = Math.random()
      const v = Math.random() * Math.PI * 2
      const h = (u - 0.5) * 6.4
      const maxR = (1.0 - Math.abs(h) / 3.3) * 3.1
      // Snap slightly toward 8 facet planes
      const facetAngle = Math.round((v / (Math.PI * 2)) * 8) * ((Math.PI * 2) / 8)
      const angle = THREE.MathUtils.lerp(v, facetAngle, 0.28)
      const rShell = maxR * (0.86 + Math.random() * 0.16)
      posA[i * 3 + 0] = Math.cos(angle) * rShell
      posA[i * 3 + 1] = h
      posA[i * 3 + 2] = Math.sin(angle) * rShell

      // Mode 1: Torus Knot (3, 2) kinetic lens sculpture
      const t = (i / count) * Math.PI * 2 * 3 + Math.random() * 0.08
      const p = 2
      const q = 3
      const rTube = 0.52 * Math.sqrt(Math.random())
      const phi = Math.random() * Math.PI * 2
      const cosQ = Math.cos(q * t)
      const baseR = 2.25 + 0.85 * cosQ
      posB[i * 3 + 0] = (baseR + rTube * Math.cos(phi)) * Math.cos(p * t)
      posB[i * 3 + 1] = 0.95 * Math.sin(q * t) + rTube * Math.sin(phi)
      posB[i * 3 + 2] = (baseR + rTube * Math.cos(phi)) * Math.sin(p * t)

      // Mode 2: Flowing Cinema Ribbon Wave
      const wx = (Math.random() - 0.5) * 7.8
      const wz = (Math.random() - 0.5) * 5.2
      const wy = Math.sin(wx * 0.85) * Math.cos(wz * 0.75) * 1.65 + (Math.random() - 0.5) * 0.35
      posC[i * 3 + 0] = wx
      posC[i * 3 + 1] = wy
      posC[i * 3 + 2] = wz
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(posA, 3))
    geo.setAttribute('aPosB', new THREE.BufferAttribute(posB, 3))
    geo.setAttribute('aPosC', new THREE.BufferAttribute(posC, 3))
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1))

    this.particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 }, // 0..1 = A->B, 1..2 = B->C
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uAccent: { value: new THREE.Color(0x6ce5f5) },
        uInk: { value: new THREE.Color(0xd8e2ee) },
      },
      vertexShader: `
        attribute vec3 aPosB;
        attribute vec3 aPosC;
        attribute float aRandom;
        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform vec2 uPointer;
        varying float vHighlight;
        varying float vAlpha;

        void main() {
          float m1 = clamp(uMorph, 0.0, 1.0);
          float m2 = clamp(uMorph - 1.0, 0.0, 1.0);
          vec3 p = mix(position, aPosB, smoothstep(0.0, 1.0, m1));
          p = mix(p, aPosC, smoothstep(0.0, 1.0, m2));

          // Slow architectural orbital rotation
          float rot = uTime * 0.16 + aRandom * 0.15;
          float c = cos(rot);
          float s = sin(rot);
          p.xz = mat2(c, -s, s, c) * p.xz;

          // Subtle breathing curl
          p.y += sin(uTime * 1.1 + aRandom * 6.2831 + p.x * 0.5) * 0.14;
          p.x += uPointer.x * 0.45 * (0.3 + aRandom * 0.7);
          p.y += uPointer.y * 0.35 * (0.3 + aRandom * 0.7);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;

          float depthScale = 36.0 / max(-mv.z, 1.0);
          gl_PointSize = clamp((0.95 + aRandom * 1.45) * uPixelRatio * depthScale, 1.2, 5.2);
          vHighlight = smoothstep(-2.4, 2.6, p.y) * 0.6 + aRandom * 0.4;
          vAlpha = smoothstep(42.0, 6.0, -mv.z) * (0.24 + aRandom * 0.36);
        }
      `,
      fragmentShader: `
        uniform vec3 uAccent;
        uniform vec3 uInk;
        varying float vHighlight;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.06, d);
          vec3 col = mix(uInk, uAccent, vHighlight * 0.78);
          gl_FragColor = vec4(col, core * vAlpha);
        }
      `,
    })

    this.particlePoints = new THREE.Points(geo, this.particleMat)
    this.particlePoints.position.set(0, centerY + 3.4, centerZ)
    this.scene.add(this.particlePoints)
    this.disposables.push(geo, this.particleMat)

    // Glowing concentric floor rings beneath the particle sculpture (inspired by Igloo finale)
    const ringRadii = [3.6, 5.1, 6.8, 8.9, 11.4]
    ringRadii.forEach((r, idx) => {
      const rGeo = new THREE.RingGeometry(r, r + (idx === 0 ? 0.07 : 0.04), 96)
      rGeo.rotateX(-Math.PI / 2)
      const rMat = new THREE.MeshBasicMaterial({
        color: idx % 2 === 0 ? 0x6ce5f5 : 0x8ea4be,
        transparent: true,
        opacity: 0.34 - idx * 0.052,
        side: THREE.DoubleSide,
      })
      const ring = new THREE.Mesh(rGeo, rMat)
      ring.position.set(0, centerY - 1.1, centerZ)
      this.scene.add(ring)
      this.orbitalRings.push(ring)
      this.disposables.push(rGeo, rMat)
    })
  }

  // Public API for HUD controls
  setSitePalette(palette: SitePalette) {
    if (this.disposed || !this.scene) return

    const voidCol = new THREE.Color(palette.voidHex)
    const accentCol = new THREE.Color(palette.accentHex)
    const inkCol = new THREE.Color(palette.inkHex)
    const mutedCol = new THREE.Color(palette.mutedHex)
    const terrainCol = new THREE.Color(palette.terrainHex)
    const wireCol = new THREE.Color(palette.terrainWireHex)

    // Void background & exponential depth fog
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(voidCol)
    } else {
      this.scene.background = voidCol.clone()
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(voidCol)
    }

    // Lighting rig
    if (this.hemiLight) {
      this.hemiLight.color.copy(palette.isLightBg ? new THREE.Color(0xffffff) : inkCol.clone().lerp(accentCol, 0.25))
      this.hemiLight.groundColor.copy(voidCol)
      this.hemiLight.intensity = palette.isLightBg ? 1.85 : 1.35
    }
    if (this.rimLight) this.rimLight.color.copy(accentCol)
    if (this.abyssLight) this.abyssLight.color.copy(accentCol)

    // Stage 01 Terrain & wireframe
    if (this.terrainMat) this.terrainMat.color.copy(terrainCol)
    if (this.terrainWireMat) {
      this.terrainWireMat.color.copy(wireCol)
      this.terrainWireMat.opacity = palette.isLightBg ? 0.14 : 0.068
    }

    // Ambient micro-dust
    if (this.ambientDustMat) {
      const dustColor = palette.isLightBg
        ? accentCol.clone().lerp(inkCol, 0.35)
        : inkCol.clone().lerp(accentCol, 0.45)
      this.ambientDustMat.uniforms.uColor.value.copy(dustColor)
    }

    // Stage 01 Sphere accent override when user picks a custom color
    if (palette.isCustomAccent) {
      this.customSiteAccent = accentCol.clone()
      this.sphereCurrentAccent.copy(accentCol)
      this.floatingScreens.forEach((scr) => {
        scr.frontMat.uniforms.uAccent.value.copy(accentCol)
      })
    } else {
      this.customSiteAccent = null
      this.floatingScreens.forEach((scr, idx) => {
        const reel = this.sphereVideos[scr.reelOffset % Math.max(this.sphereVideos.length, 1)]
        if (reel) {
          scr.frontMat.uniforms.uAccent.value.copy(reel.accentColor)
        } else if (idx >= 0) {
          scr.frontMat.uniforms.uAccent.value.copy(accentCol)
        }
      })
    }

    // Stage 02 Crystal Monoliths
    const edgeTint = accentCol.clone().lerp(inkCol, 0.32)
    const baseGlass = voidCol.clone().lerp(terrainCol, 0.45)
    for (const m of this.monoliths) {
      m.rimMat.uniforms.uColor.value.copy(accentCol)
      m.rimMat.uniforms.uBaseColor.value.copy(baseGlass)
      m.edgeMat.color.copy(edgeTint)
      m.frameMat.color.copy(accentCol)
      m.glassBodyMat.color.copy(baseGlass)
    }

    // Stage 03 Portal Tunnel Rings
    const darkRingColor = voidCol.clone().lerp(terrainCol, 0.7)
    const accentRingBase = voidCol.clone().lerp(accentCol, 0.28)
    for (const r of this.tunnelRings) {
      const mat = r.mesh.material as THREE.MeshStandardMaterial
      const isAccent = r.idx % 4 === 0
      mat.color.copy(isAccent ? accentRingBase : darkRingColor)
      mat.emissive.copy(isAccent ? accentCol : darkRingColor)
    }

    // Stage 04 & 05 GPU Particle Sculpture + Concentric Floor Rings
    if (this.particleMat) {
      this.particleMat.uniforms.uAccent.value.copy(accentCol)
      this.particleMat.uniforms.uInk.value.copy(palette.isLightBg ? accentCol.clone().lerp(inkCol, 0.5) : inkCol)
    }
    this.orbitalRings.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial
      mat.color.copy(idx % 2 === 0 ? accentCol : mutedCol)
    })
  }

  setTargetProgress(p: number) {
    this.targetProgress = THREE.MathUtils.clamp(p, 0, 1)
  }

  setSculptureMode(mode: SculptureMode) {
    this.targetSculptureMode = mode
  }

  setSphereReel(index: number) {
    if (this.sphereVideos.length <= 1) return
    const len = this.sphereVideos.length
    const target = ((index % len) + len) % len
    this.sphereAutoTimer = 0
    if (this.sphereMode !== 'wrap') {
      this.sphereActiveIdx = target
      this.sphereNextIdx = target
      this.sphereTransitioning = false
      this.sphereBlend = 0
      this.syncSphereTextures()
      this.callbacks.onSphereReelChange?.(target)
      return
    }
    if (target === this.sphereActiveIdx && !this.sphereTransitioning) return
    if (this.sphereTransitioning && target === this.sphereNextIdx) return
    // If mid-transition, snap active to current next before starting new fade
    if (this.sphereTransitioning) {
      this.sphereActiveIdx = this.sphereNextIdx
    }
    this.sphereNextIdx = target
    this.sphereBlend = 0
    this.sphereTransitioning = true
    const nextVid = this.sphereVideos[target]
    if (nextVid) {
      nextVid.el.play().catch(() => {})
    }
    this.syncSphereTextures()
    this.callbacks.onSphereReelChange?.(target)
  }

  nextSphereReel() {
    if (this.sphereVideos.length <= 1) return
    const cur = this.sphereTransitioning ? this.sphereNextIdx : this.sphereActiveIdx
    this.setSphereReel((cur + 1) % this.sphereVideos.length)
  }

  setSphereMode(mode: SphereDisplayMode) {
    this.sphereMode = mode
    this.sphereAutoTimer = 0
    if (mode !== 'wrap') {
      // Wake up simultaneous live feeds right away (up to 5 for floating mode, 4 for shader grids)
      const len = this.sphereVideos.length
      const feedCount = mode === 'floating' ? Math.min(5, len) : Math.min(4, len)
      for (let k = 0; k < feedCount; k++) {
        const entry = this.sphereVideos[(this.sphereActiveIdx + k) % len]
        entry?.el.play().catch(() => {})
      }
    }
    this.syncSphereTextures()
  }

  setOverlayLocked(locked: boolean) {
    this.lockedForOverlay = locked
    if (locked) {
      this.hoveredId = null
      this.hoveredSphere = false
      this.hoveredFloatIdx = -1
      this.callbacks.onHoverChange(null)
    }
  }

  focusMonolith(id: string | null) {
    this.focusedMonolithId = id
    if (id) {
      const idx = this.monoliths.findIndex((m) => m.config.id === id)
      if (idx >= 0) {
        // Snap target progress gently to this monolith's station
        const t = 0.2 + (idx / Math.max(this.monoliths.length - 1, 1)) * 0.4
        this.targetProgress = THREE.MathUtils.clamp(t, 0.19, 0.61)
      }
    }
  }

  // Camera choreography along continuous progress [0..1]
  private updateCamera(progress: number, time: number) {
    const px = this.smoothPointer.x
    const py = this.smoothPointer.y

    const camPos = new THREE.Vector3()
    const lookAt = new THREE.Vector3()

    if (progress < 0.18) {
      // Stage 01: Obsidian Summit framing "The Sphere" Exosphere -> glides down toward Monolith chasm
      const t = progress / 0.18
      const ease = t * t * (3 - 2 * t)
      camPos.set(
        px * 1.45,
        THREE.MathUtils.lerp(3.85, -4.5, ease) + py * 0.65,
        THREE.MathUtils.lerp(16.8, 8.8, ease),
      )
      lookAt.set(px * 0.35, THREE.MathUtils.lerp(0.95, -9.5, ease), -2.5)
    } else if (progress < 0.62) {
      // Stage 02: Vertical descent past all 6 floating obsidian crystal monoliths
      const t = (progress - 0.18) / 0.44
      const y = THREE.MathUtils.lerp(-11.5, -75.5, t)
      const swayX = Math.sin(t * Math.PI * 3.0) * 1.05
      camPos.set(swayX + px * 1.15, y + py * 0.55, 8.4)
      lookAt.set(swayX * 0.25, y - 2.6, -3.2)

      // Pull gently toward a focused monolith when inspector is open
      if (this.focusedMonolithId) {
        const target = this.monoliths.find((m) => m.config.id === this.focusedMonolithId)
        if (target) {
          camPos.x = THREE.MathUtils.lerp(camPos.x, target.basePos.x - 1.6, 0.45)
          camPos.y = THREE.MathUtils.lerp(camPos.y, target.basePos.y + 0.3, 0.5)
          camPos.z = THREE.MathUtils.lerp(camPos.z, 6.2, 0.45)
          lookAt.lerp(target.basePos, 0.55)
        }
      }
    } else if (progress < 0.78) {
      // Stage 03: Plunge down through the 26-ring kinetic portal tunnel
      const t = (progress - 0.62) / 0.16
      const ease = t * t * (3 - 2 * t)
      const y = THREE.MathUtils.lerp(-75.5, -118.0, ease)
      const z = THREE.MathUtils.lerp(8.4, -8.0, Math.sin(ease * Math.PI) * 0.88 + ease * 0.2)
      camPos.set(px * 0.7, y, THREE.MathUtils.lerp(z, -2.5, ease))
      lookAt.set(0, y - 14.0, -8.0)
    } else if (progress < 0.92) {
      // Stage 04: Emerge into the Obsidian Sanctuary facing the morphing particle sculpture
      const t = (progress - 0.78) / 0.14
      const ease = t * t * (3 - 2 * t)
      const orbitAngle = THREE.MathUtils.lerp(-0.22, 0.18, ease) + px * 0.25
      const radius = THREE.MathUtils.lerp(14.5, 13.4, ease)
      camPos.set(
        Math.sin(orbitAngle) * radius,
        THREE.MathUtils.lerp(-118.0, -123.6, ease) + py * 0.7,
        -9.5 + Math.cos(orbitAngle) * radius,
      )
      lookAt.set(0, -124.2, -9.5)
    } else {
      // Stage 05: Calm wide sanctuary horizon for Contact & Resume finale
      const t = (progress - 0.92) / 0.08
      const ease = t * t * (3 - 2 * t)
      const angle = 0.18 + Math.sin(time * 0.15) * 0.08 + px * 0.2
      const radius = THREE.MathUtils.lerp(13.4, 15.6, ease)
      camPos.set(
        Math.sin(angle) * radius,
        THREE.MathUtils.lerp(-123.6, -123.4, ease) + py * 0.5,
        -9.5 + Math.cos(angle) * radius,
      )
      lookAt.set(0, -124.5, -9.5)
    }

    this.camera.position.lerp(camPos, this.reducedMotion ? 0.35 : 0.14)
    this.camera.lookAt(lookAt)
  }

  private getStageIndex(progress: number): number {
    if (progress < 0.18) return 0
    if (progress < 0.62) return 1
    if (progress < 0.78) return 2
    if (progress < 0.92) return 3
    return 4
  }

  private animate = () => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.animate)

    const dt = Math.min(this.clock.getDelta(), 0.05)
    const elapsed = this.clock.getElapsedTime()

    // Spring-damped virtual scroll progress
    const prev = this.currentProgress
    const damp = this.reducedMotion ? 0.35 : 1 - Math.exp(-6.8 * dt)
    this.currentProgress += (this.targetProgress - this.currentProgress) * damp
    this.scrollVelocity = (this.currentProgress - prev) / Math.max(dt, 0.001)

    // Smooth pointer inertia
    const pDamp = 1 - Math.exp(-5.0 * dt)
    const targetPx = Math.abs(this.pointerNDC.x) <= 1.2 ? this.pointerNDC.x : 0
    const targetPy = Math.abs(this.pointerNDC.y) <= 1.2 ? this.pointerNDC.y : 0
    this.smoothPointer.x += (targetPx - this.smoothPointer.x) * pDamp
    this.smoothPointer.y += (targetPy - this.smoothPointer.y) * pDamp

    // Update camera
    this.updateCamera(this.currentProgress, elapsed)

    // Notify React HUD of progress & stage transitions
    const stage = this.getStageIndex(this.currentProgress)
    if (stage !== this.lastStage || Math.abs(this.scrollVelocity) > 0.0004 || elapsed < 0.5) {
      this.lastStage = stage
      this.callbacks.onProgress(this.currentProgress, this.scrollVelocity, stage)
    }

    // Animate ambient dust
    const dustUniforms = (this.ambientDust.material as THREE.ShaderMaterial).uniforms
    dustUniforms.uTime.value = elapsed

    // Animate Stage 01 "The Sphere" Exosphere (5 display modes + dynamic terrain spill lighting)
    if (this.heroSpireGroup && this.sphereMat) {
      const nearSummit = this.currentProgress < 0.27
      // Keep the physical architecture rock-solid while the LED visuals glide smoothly across the curved shell
      this.sphereSpinAngle += dt * (this.reducedMotion ? 0.004 : 0.016)
      this.sphereHoverAmount += ((this.hoveredSphere ? 1 : 0) - this.sphereHoverAmount) * (1 - Math.exp(-7 * dt))

      const modeLerp = 1 - Math.exp(-4.6 * dt)
      this.sphereModeWeights.mosaic += ((this.sphereMode === 'mosaic' ? 1 : 0) - this.sphereModeWeights.mosaic) * modeLerp
      this.sphereModeWeights.strips += ((this.sphereMode === 'strips' ? 1 : 0) - this.sphereModeWeights.strips) * modeLerp
      this.sphereModeWeights.hex += ((this.sphereMode === 'hex' ? 1 : 0) - this.sphereModeWeights.hex) * modeLerp
      this.sphereModeWeights.floating += ((this.sphereMode === 'floating' ? 1 : 0) - this.sphereModeWeights.floating) * modeLerp

      // Smooth crossfade & auto-cycle across portfolio reels when on Stage 01 in Full Wrap mode
      if (nearSummit && !this.lockedForOverlay && this.sphereVideos.length > 1) {
        if (this.sphereTransitioning) {
          this.sphereBlend = Math.min(1, this.sphereBlend + dt * 1.05)
          if (this.sphereBlend >= 1) {
            this.sphereActiveIdx = this.sphereNextIdx
            this.sphereBlend = 0
            this.sphereTransitioning = false
            this.syncSphereTextures()
          }
        } else if (this.sphereMode === 'wrap') {
          this.sphereAutoTimer += dt
          if (this.sphereAutoTimer >= 7.5) {
            this.nextSphereReel()
          }
        }
      }

      // Lazy video play/pause: decode ONLY active Stage 01 sphere feeds while near Summit
      const len = this.sphereVideos.length
      const anyMultiActive =
        this.sphereMode !== 'wrap' ||
        this.sphereModeWeights.mosaic > 0.04 ||
        this.sphereModeWeights.strips > 0.04 ||
        this.sphereModeWeights.hex > 0.04 ||
        this.sphereModeWeights.floating > 0.04
      const activeFeedCount =
        this.sphereMode === 'floating' || this.sphereModeWeights.floating > 0.04
          ? Math.min(5, len)
          : Math.min(4, len)

      for (let i = 0; i < len; i++) {
        const entry = this.sphereVideos[i]
        let shouldPlay = false
        if (nearSummit) {
          if (anyMultiActive) {
            for (let k = 0; k < activeFeedCount; k++) {
              if ((this.sphereActiveIdx + k) % len === i) {
                shouldPlay = true
                break
              }
            }
          } else {
            shouldPlay = i === this.sphereActiveIdx || (this.sphereTransitioning && i === this.sphereNextIdx)
          }
        }
        if (shouldPlay && entry.el.paused) {
          entry.el.play().catch(() => {})
        } else if (!shouldPlay && !entry.el.paused) {
          entry.el.pause()
        }
      }

      // Lerp exosphere accent & real terrain bounce lights toward user custom color or active reel accent
      const accentTargetIdx = this.sphereTransitioning ? this.sphereNextIdx : this.sphereActiveIdx
      const targetAccent = this.customSiteAccent ?? this.sphereVideos[accentTargetIdx]?.accentColor
      if (targetAccent) {
        this.sphereCurrentAccent.lerp(targetAccent, 1 - Math.exp(-3.6 * dt))
      }

      this.sphereMat.uniforms.uBlend.value = this.sphereBlend
      this.sphereMat.uniforms.uWeightMosaic.value = this.sphereModeWeights.mosaic
      this.sphereMat.uniforms.uWeightStrips.value = this.sphereModeWeights.strips
      this.sphereMat.uniforms.uWeightHex.value = this.sphereModeWeights.hex
      this.sphereMat.uniforms.uWeightFloating.value = this.sphereModeWeights.floating
      this.sphereMat.uniforms.uTime.value = elapsed
      this.sphereMat.uniforms.uSpin.value = this.sphereSpinAngle + this.smoothPointer.x * 0.035
      this.sphereMat.uniforms.uWrapDrift.value =
        (this.reducedMotion ? 0 : Math.sin(elapsed * 0.24) * 0.025) + this.smoothPointer.x * 0.035
      this.sphereMat.uniforms.uHover.value = this.sphereHoverAmount
      this.sphereMat.uniforms.uAccent.value.copy(this.sphereCurrentAccent)

      // Animate Floating 3D 16:9 Curved Orbital Screens when 'floating' mode weight > 0
      const floatW = this.sphereModeWeights.floating
      if (this.sphereFloatGroup) {
        const showFloat = floatW > 0.008 && nearSummit
        this.sphereFloatGroup.visible = showFloat
        if (showFloat) {
          const easeOut = 1 - Math.pow(1 - Math.min(floatW, 1), 3)
          const motionScale = this.reducedMotion ? 0.2 : 1
          this.floatingScreens.forEach((scr, idx) => {
            const isHovered = this.hoveredFloatIdx === idx
            scr.hoverAmount += ((isHovered ? 1 : 0) - scr.hoverAmount) * (1 - Math.exp(-9 * dt))

            const angle =
              scr.baseAngle +
              elapsed * scr.orbitSpeed * motionScale +
              this.smoothPointer.x * 0.16
            const r =
              THREE.MathUtils.lerp(4.45, scr.orbitRadius, easeOut) + scr.hoverAmount * 0.34
            const bobY = Math.sin(elapsed * 1.15 + scr.phase) * 0.16 * motionScale
            const x = Math.sin(angle) * r
            const z = Math.cos(angle) * r

            scr.group.position.set(x, scr.baseY + bobY + this.smoothPointer.y * 0.14, z)
            scr.group.rotation.order = 'YXZ'
            scr.group.rotation.y = angle
            scr.group.rotation.x = scr.pitch
            scr.group.scale.setScalar((0.72 + 0.28 * easeOut) * (1 + scr.hoverAmount * 0.06))

            const depthFade = THREE.MathUtils.clamp((z / Math.max(r, 1) + 0.55) / 1.45, 0, 1)
            scr.frontMat.uniforms.uOpacity.value = easeOut * 0.98
            scr.frontMat.uniforms.uHover.value = scr.hoverAmount
            scr.frontMat.uniforms.uDepthFade.value = depthFade
            scr.frontMat.uniforms.uTime.value = elapsed
            scr.backMat.opacity = easeOut * (0.28 + 0.52 * depthFade)
          })

          this.floatingOrbitRings.forEach((ring) => {
            ring.mat.color.copy(this.sphereCurrentAccent)
            ring.mat.opacity = ring.baseOpacity * easeOut
            ring.mesh.rotation.z += dt * ring.speed * motionScale
          })
        }
      }

      this.sphereAuraMat.uniforms.uColor.value.copy(this.sphereCurrentAccent)
      this.sphereAuraMat.uniforms.uHover.value = this.sphereHoverAmount
      this.sphereAuraMat.uniforms.uTime.value = elapsed

      this.sphereCollarGlowMat.color.copy(this.sphereCurrentAccent)
      this.sphereBaseRingMat.color.copy(this.sphereCurrentAccent)
      this.summitGlow.color.copy(this.sphereCurrentAccent)
      this.sphereBounceLight.color.copy(this.sphereCurrentAccent)
    }

    // Raycast against Stage 01 Floating Screens / Sphere OR Stage 02 Monoliths when no modal covers the screen
    if (!this.lockedForOverlay && this.currentProgress <= 0.14 && this.sphereHitMesh) {
      this.raycaster.setFromCamera(this.pointerNDC, this.camera)
      let nextFloatIdx = -1
      if (this.sphereMode === 'floating' && this.sphereModeWeights.floating > 0.35 && this.floatingScreens.length > 0) {
        const floatHits = this.raycaster.intersectObjects(
          this.floatingScreens.map((s) => s.frontMesh),
          false,
        )
        if (floatHits.length > 0) {
          nextFloatIdx = floatHits[0].object.userData.floatingScreenIdx as number
        }
      }
      this.hoveredFloatIdx = nextFloatIdx

      const sphereHits = this.raycaster.intersectObject(this.sphereHitMesh, false)
      const nextSphereHover = sphereHits.length > 0 || nextFloatIdx >= 0
      if (nextSphereHover !== this.hoveredSphere) {
        this.hoveredSphere = nextSphereHover
      }
      this.renderer.domElement.style.cursor = nextSphereHover ? 'pointer' : 'default'
      if (this.hoveredId !== null) {
        this.hoveredId = null
        this.callbacks.onHoverChange(null)
      }
    } else if (!this.lockedForOverlay && this.currentProgress > 0.14 && this.currentProgress < 0.7) {
      if (this.hoveredSphere || this.hoveredFloatIdx >= 0) {
        this.hoveredSphere = false
        this.hoveredFloatIdx = -1
      }
      this.raycaster.setFromCamera(this.pointerNDC, this.camera)
      const hits = this.raycaster.intersectObjects(
        this.monoliths.map((m) => m.hitMesh),
        false,
      )
      const nextHover = hits.length > 0 ? (hits[0].object.userData.monolithId as string) : null
      if (nextHover !== this.hoveredId) {
        this.hoveredId = nextHover
        this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'default'
        this.callbacks.onHoverChange(nextHover)
      }
    } else {
      if (this.hoveredSphere || this.hoveredFloatIdx >= 0) {
        this.hoveredSphere = false
        this.hoveredFloatIdx = -1
        this.renderer.domElement.style.cursor = 'default'
      }
      if (this.hoveredId !== null) {
        this.hoveredId = null
        this.renderer.domElement.style.cursor = 'default'
        this.callbacks.onHoverChange(null)
      }
    }

    // Animate monoliths + manage video playback proximity + determine closest active monolith
    let closestId: string | null = null
    let closestDist = Infinity
    const w = this.renderer.domElement.clientWidth
    const h = this.renderer.domElement.clientHeight
    const emitProj = elapsed - this.lastProjectionEmit > 0.032
    const projections: Record<string, MonolithProjection> = {}

    for (const m of this.monoliths) {
      const isHovered = this.hoveredId === m.config.id || this.focusedMonolithId === m.config.id
      m.hoverAmount += ((isHovered ? 1 : 0) - m.hoverAmount) * (1 - Math.exp(-8 * dt))

      // Graceful floating bob & subtle rotation
      const floatY = Math.sin(elapsed * 0.72 + m.seed) * 0.28
      m.group.position.y = m.basePos.y + floatY

      const baseYaw = m.basePos.x > 0 ? -0.22 : 0.22
      const targetRotY = baseYaw + Math.sin(elapsed * 0.35 + m.seed) * 0.12 + this.smoothPointer.x * 0.14
      const targetRotX = Math.cos(elapsed * 0.28 + m.seed) * 0.05 - this.smoothPointer.y * 0.09
      m.group.rotation.y += (targetRotY - m.group.rotation.y) * 0.08
      m.group.rotation.x += (targetRotX - m.group.rotation.x) * 0.08

      // Orbiting shards spin independently
      m.shards.rotation.y = elapsed * (0.28 + m.hoverAmount * 0.4) + m.seed
      m.shards.rotation.x = Math.sin(elapsed * 0.35 + m.seed) * 0.25

      // Update Fresnel crystal shader & wireframe intensity
      m.rimMat.uniforms.uHover.value = m.hoverAmount
      m.rimMat.uniforms.uTime.value = elapsed
      const wireMat = m.wireframe.material as THREE.LineBasicMaterial
      wireMat.opacity = 0.25 + m.hoverAmount * 0.52

      const scale = 1 + m.hoverAmount * 0.045
      m.group.scale.setScalar(scale)

      // Distance from camera for active-card tracking & lazy video playback
      const dy = Math.abs(this.camera.position.y - m.basePos.y)
      if (dy < closestDist && this.currentProgress >= 0.15 && this.currentProgress <= 0.66) {
        closestDist = dy
        closestId = m.config.id
      }

      if (m.videoEl) {
        const shouldPlay = dy < 17
        if (shouldPlay && m.videoEl.paused) {
          m.videoEl.play().catch(() => {})
        } else if (!shouldPlay && !m.videoEl.paused) {
          m.videoEl.pause()
        }
      }

      // Project monolith screen anchor for crisp HUD reticle
      if (emitProj) {
        const worldAnchor = m.group.position.clone().add(new THREE.Vector3(0, 1.9, 0))
        worldAnchor.project(this.camera)
        const visible = worldAnchor.z < 1 && worldAnchor.z > -1 && dy < 18
        projections[m.config.id] = {
          id: m.config.id,
          x: (worldAnchor.x * 0.5 + 0.5) * w,
          y: (-worldAnchor.y * 0.5 + 0.5) * h,
          visible,
          distance: dy,
        }
      }
    }

    if (closestId !== this.activeMonolithId) {
      this.activeMonolithId = closestId
      this.callbacks.onActiveMonolithChange(closestId)
    }

    if (emitProj) {
      this.lastProjectionEmit = elapsed
      this.callbacks.onProjectedUpdate(projections)
    }

    // Animate Portal Tunnel rings
    for (const r of this.tunnelRings) {
      r.mesh.rotation.z = r.baseRot + elapsed * r.speed + this.currentProgress * 6.5 * (r.idx % 2 === 0 ? 1 : -1)
    }

    // Animate Particle Exhibit + smooth morphing between 3 modes
    const targetMorph = this.targetSculptureMode
    this.currentSculptureMorph += (targetMorph - this.currentSculptureMorph) * (1 - Math.exp(-3.2 * dt))
    this.particleMat.uniforms.uTime.value = elapsed
    this.particleMat.uniforms.uMorph.value = this.currentSculptureMorph
    this.particleMat.uniforms.uPointer.value.set(this.smoothPointer.x, this.smoothPointer.y)

    this.orbitalRings.forEach((ring, idx) => {
      const pulse = 1 + Math.sin(elapsed * 0.9 - idx * 0.6) * 0.018
      ring.scale.setScalar(pulse)
    })

    this.renderer.render(this.scene, this.camera)
  }

  // Event Handlers
  private onWheel = (e: WheelEvent) => {
    if (this.lockedForOverlay) return
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 1 ? 32 : 1)
    this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + delta * 0.00024, 0, 1)
  }

  private onTouchStart = (e: TouchEvent) => {
    if (this.lockedForOverlay || e.touches.length === 0) return
    this.touchStartY = e.touches[0].clientY
  }

  private onTouchMove = (e: TouchEvent) => {
    if (this.lockedForOverlay || e.touches.length === 0) return
    const y = e.touches[0].clientY
    const dy = this.touchStartY - y
    this.touchStartY = y
    this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + dy * 0.00065, 0, 1)
  }

  private onPointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointerNDC.x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1
    this.pointerNDC.y = -((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1
  }

  private onClick = () => {
    if (this.lockedForOverlay) return
    if (this.hoveredFloatIdx >= 0 && this.currentProgress <= 0.14 && this.sphereVideos.length > 0) {
      const scr = this.floatingScreens[this.hoveredFloatIdx]
      if (scr) {
        const targetReel = (this.sphereActiveIdx + scr.reelOffset) % this.sphereVideos.length
        this.setSphereReel(targetReel === this.sphereActiveIdx ? targetReel + 1 : targetReel)
        return
      }
    }
    if (this.hoveredSphere && this.currentProgress <= 0.14) {
      this.nextSphereReel()
      return
    }
    if (this.hoveredId) {
      this.callbacks.onSelectMonolith(this.hoveredId)
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.lockedForOverlay) return
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault()
      this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + 0.085, 0, 1)
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault()
      this.targetProgress = THREE.MathUtils.clamp(this.targetProgress - 0.085, 0, 1)
    } else if (e.key === 'Home') {
      this.targetProgress = 0
    } else if (e.key === 'End') {
      this.targetProgress = 1
    }
  }

  private onResize = () => {
    if (this.disposed) return
    const w = this.container.clientWidth || window.innerWidth
    const h = this.container.clientHeight || window.innerHeight
    this.camera.aspect = w / Math.max(h, 1)
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h)
  }

  private bindEvents() {
    window.addEventListener('wheel', this.onWheel, { passive: false })
    window.addEventListener('touchstart', this.onTouchStart, { passive: true })
    window.addEventListener('touchmove', this.onTouchMove, { passive: true })
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    this.renderer.domElement.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('resize', this.onResize)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.rafId)

    window.removeEventListener('wheel', this.onWheel)
    window.removeEventListener('touchstart', this.onTouchStart)
    window.removeEventListener('touchmove', this.onTouchMove)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('resize', this.onResize)
    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('click', this.onClick)
    }

    for (const sv of this.sphereVideos) {
      sv.el.pause()
      sv.el.src = ''
    }
    this.sphereVideos = []
    for (const m of this.monoliths) {
      if (m.videoEl) {
        m.videoEl.pause()
        m.videoEl.src = ''
      }
    }
    for (const d of this.disposables) {
      try {
        d.dispose()
      } catch {
        // ignore
      }
    }
    this.renderer?.dispose()
  }
}
