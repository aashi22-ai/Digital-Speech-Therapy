import React, { Component, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

const SEGMENT_COUNT = 128;

const COLOR_BLUE = new THREE.Color("#4285FF");
const COLOR_CYAN = new THREE.Color("#35E5E5");
const COLOR_VIOLET = new THREE.Color("#9B6DFF");

const STRAND_CONFIGS = [
  { z: 0.4, y: -0.15, width: 0.24, speed: 0.9, freq: 0.72, amp: 0.95, phase: 0.0, opacity: 0.52 },
  { z: -0.2, y: 0.1, width: 0.28, speed: 0.72, freq: 0.58, amp: 1.12, phase: 1.4, opacity: 0.44 },
  { z: -0.9, y: -0.05, width: 0.34, speed: 0.58, freq: 0.48, amp: 1.25, phase: 2.7, opacity: 0.34 },
  { z: 0.9, y: -0.28, width: 0.16, speed: 1.08, freq: 0.88, amp: 0.72, phase: 4.1, opacity: 0.56 },
  { z: -1.5, y: 0.22, width: 0.4, speed: 0.45, freq: 0.4, amp: 1.38, phase: 5.2, opacity: 0.26 },
];

const RIBBON_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vColor;
  void main() {
    vUv = uv;
    vColor = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAGMENT_SHADER = `
  uniform float uOpacity;
  uniform float uGlow;
  varying vec2 vUv;
  varying vec3 vColor;
  void main() {
    float edgeDist = abs(vUv.y - 0.5) * 2.0;
    float radial = smoothstep(1.0, 0.0, edgeDist);
    float core = pow(radial, 1.65) * 0.8 + pow(radial, 4.0) * 0.75;
    float edgeFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    float alpha = core * edgeFade * uOpacity * uGlow;
    gl_FragColor = vec4(vColor * (0.95 + 0.35 * uGlow), clamp(alpha, 0.0, 1.0));
  }
`;

function createSoftCircleTexture() {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.65)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function buildRibbonGeometry(widthSegments) {
  const vertexCount = (widthSegments + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = [];

  const tmpColor = new THREE.Color();

  for (let i = 0; i <= widthSegments; i++) {
    const u = i / widthSegments;
    const x = (u - 0.5) * 16;

    // Electric Blue -> Neon Cyan -> Violet gradient along length
    if (u < 0.5) {
      tmpColor.copy(COLOR_BLUE).lerp(COLOR_CYAN, u * 2);
    } else {
      tmpColor.copy(COLOR_CYAN).lerp(COLOR_VIOLET, (u - 0.5) * 2);
    }

    for (let j = 0; j < 2; j++) {
      const idx = i * 2 + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = 0;

      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = j;
    }

    if (i < widthSegments) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function buildCoreLineGeometry(widthSegments) {
  const positions = new Float32Array((widthSegments + 1) * 3);
  const colors = new Float32Array((widthSegments + 1) * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= widthSegments; i++) {
    const u = i / widthSegments;
    const x = (u - 0.5) * 16;
    if (u < 0.5) {
      tmpColor.copy(COLOR_BLUE).lerp(COLOR_CYAN, u * 2);
    } else {
      tmpColor.copy(COLOR_CYAN).lerp(COLOR_VIOLET, (u - 0.5) * 2);
    }
    positions[i * 3] = x;
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function WaveformRibbons({ mouseRef, isInputFocused, isSubmitting, submitPulseId }) {
  const groupRef = useRef();
  const pulseRingRef = useRef();
  const stateRef = useRef({
    entryFade: 0,
    focusBoost: 0,
    loadingBoost: 0,
    pulseProgress: 1,
    lastPulseId: 0,
    smoothMouseX: 0,
    smoothMouseY: 0,
  });

  const strands = useMemo(() => {
    return STRAND_CONFIGS.map((cfg) => {
      const ribbonGeo = buildRibbonGeometry(SEGMENT_COUNT);
      const lineGeo = buildCoreLineGeometry(SEGMENT_COUNT);
      const ribbonMat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERTEX_SHADER,
        fragmentShader: RIBBON_FRAGMENT_SHADER,
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uOpacity: { value: cfg.opacity },
          uGlow: { value: 0.0 },
        },
      });
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const lineObject = new THREE.Line(lineGeo, lineMat);
      return { cfg, ribbonGeo, lineGeo, ribbonMat, lineMat, lineObject };
    });
  }, []);

  const pulseRingAssets = useMemo(() => {
    const geo = new THREE.RingGeometry(0.45, 0.54, 72);
    const mat = new THREE.MeshBasicMaterial({
      color: "#35E5E5",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { geo, mat };
  }, []);

  useEffect(() => {
    return () => {
      strands.forEach(({ ribbonGeo, lineGeo, ribbonMat, lineMat }) => {
        ribbonGeo.dispose();
        lineGeo.dispose();
        ribbonMat.dispose();
        lineMat.dispose();
      });
      pulseRingAssets.geo.dispose();
      pulseRingAssets.mat.dispose();
    };
  }, [strands, pulseRingAssets]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = stateRef.current;

    // 1. Initial load smooth fade-in
    s.entryFade = Math.min(1, s.entryFade + delta * 0.85);

    // 2. Smooth state transitions (focus glow, loading cadence, login pulse)
    const targetFocus = isInputFocused ? 1 : 0;
    const targetLoading = isSubmitting ? 1 : 0;
    s.focusBoost += (targetFocus - s.focusBoost) * Math.min(1, delta * 5.5);
    s.loadingBoost += (targetLoading - s.loadingBoost) * Math.min(1, delta * 5.0);

    if (submitPulseId !== s.lastPulseId) {
      s.lastPulseId = submitPulseId;
      s.pulseProgress = 0;
    }
    if (s.pulseProgress < 1) {
      s.pulseProgress = Math.min(1, s.pulseProgress + delta * 0.95);
    }

    // 3. Mouse parallax smoothing
    const targetMX = mouseRef.current?.x || 0;
    const targetMY = mouseRef.current?.y || 0;
    s.smoothMouseX += (targetMX - s.smoothMouseX) * Math.min(1, delta * 4.5);
    s.smoothMouseY += (targetMY - s.smoothMouseY) * Math.min(1, delta * 4.5);

    if (groupRef.current) {
      groupRef.current.rotation.y = s.smoothMouseX * 0.16 + Math.sin(t * 0.25) * 0.04;
      groupRef.current.rotation.x = -s.smoothMouseY * 0.1 + Math.cos(t * 0.2) * 0.03;
      groupRef.current.position.y = Math.sin(t * 0.65) * 0.16;
    }

    const activeGlow =
      s.entryFade * (0.95 + s.focusBoost * 0.35 + s.loadingBoost * 0.3 + Math.sin(s.pulseProgress * Math.PI) * 0.45);
    const ampScale =
      1 + s.focusBoost * 0.16 + s.loadingBoost * (0.25 + 0.12 * Math.sin(t * 9.0));
    const pulseRadius = s.pulseProgress * 9.5;
    const pulseActive = s.pulseProgress < 1;

    // Update sound-wave expanding ring on login submission
    if (pulseRingRef.current) {
      if (pulseActive) {
        pulseRingRef.current.visible = true;
        const scale = 0.6 + s.pulseProgress * 12.0;
        pulseRingRef.current.scale.set(scale, scale, 1);
        pulseRingAssets.mat.opacity = (1 - s.pulseProgress) * 0.42;
      } else {
        pulseRingRef.current.visible = false;
      }
    }

    const cursorWorldX = s.smoothMouseX * 5.5;
    const cursorWorldY = s.smoothMouseY * 2.2;

    strands.forEach(({ cfg, ribbonGeo, lineGeo, ribbonMat, lineMat }) => {
      const posAttr = ribbonGeo.attributes.position;
      const lineAttr = lineGeo.attributes.position;
      const posArr = posAttr.array;
      const lineArr = lineAttr.array;

      ribbonMat.uniforms.uGlow.value = activeGlow;
      lineMat.opacity = Math.min(0.85, cfg.opacity * 1.45 * activeGlow);

      const flowSpeed = cfg.speed * (1 + s.loadingBoost * 0.9);
      const timePhase = t * flowSpeed + cfg.phase;

      for (let i = 0; i <= SEGMENT_COUNT; i++) {
        const u = i / SEGMENT_COUNT;
        const x = (u - 0.5) * 16;

        // Taper smoothly toward viewport edges
        const envelope = Math.exp(-(x * x) / 34);

        // Multi-harmonic organic wave synthesis
        const w1 = Math.sin(x * cfg.freq - timePhase);
        const w2 = Math.cos(x * (cfg.freq * 1.65) + timePhase * 0.72) * 0.48;
        const w3 = Math.sin(x * (cfg.freq * 2.75) - timePhase * 1.35) * 0.22;

        // Subtle cursor bend attraction
        const dx = x - cursorWorldX;
        const mouseBend = Math.exp(-(dx * dx) / 7.5) * cursorWorldY * 0.45;

        // Submission expanding pulse ripple along the wave
        const distFromCenter = Math.abs(x);
        const pulseEnvelope = pulseActive
          ? Math.exp(-Math.pow(distFromCenter - pulseRadius, 2) / 1.8) * (1 - s.pulseProgress)
          : 0;
        const pulseWave = pulseEnvelope * Math.sin(distFromCenter * 3.0 - t * 14.0) * 0.75;

        const centerY =
          cfg.y +
          (w1 + w2 + w3) * cfg.amp * ampScale * envelope +
          mouseBend * envelope +
          pulseWave;

        const centerZ =
          cfg.z +
          Math.cos(x * 0.42 + timePhase * 0.6) * 0.48 * envelope +
          pulseEnvelope * 0.45;

        const dynamicHalfWidth = cfg.width * (0.75 + 0.35 * envelope) * (1 + s.focusBoost * 0.15);

        const idxTop = i * 2;
        const idxBot = i * 2 + 1;

        posArr[idxTop * 3] = x;
        posArr[idxTop * 3 + 1] = centerY + dynamicHalfWidth;
        posArr[idxTop * 3 + 2] = centerZ;

        posArr[idxBot * 3] = x;
        posArr[idxBot * 3 + 1] = centerY - dynamicHalfWidth;
        posArr[idxBot * 3 + 2] = centerZ;

        lineArr[i * 3] = x;
        lineArr[i * 3 + 1] = centerY;
        lineArr[i * 3 + 2] = centerZ + 0.01;
      }

      posAttr.needsUpdate = true;
      lineAttr.needsUpdate = true;
    });
  });

  return (
    <group ref={groupRef} position={[-0.7, -0.1, 0]}>
      {strands.map((strand, idx) => (
        <group key={idx}>
          <mesh geometry={strand.ribbonGeo} material={strand.ribbonMat} />
          <primitive object={strand.lineObject} />
        </group>
      ))}
      <mesh
        ref={pulseRingRef}
        geometry={pulseRingAssets.geo}
        material={pulseRingAssets.mat}
        position={[0, 0, -0.5]}
        visible={false}
      />
    </group>
  );
}

function FloatingParticles({ mouseRef, isInputFocused }) {
  const pointsRef = useRef();
  const count = 140;

  const { geometry, material, texture, seeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const seedArr = [];
    const palette = [COLOR_BLUE, COLOR_CYAN, COLOR_VIOLET];

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 16;
      const y = (Math.random() - 0.5) * 8.5;
      const z = (Math.random() - 0.5) * 6 - 1;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const c = palette[i % palette.length];
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;

      seedArr.push({
        baseX: x,
        baseY: y,
        speed: 0.25 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));

    const tex = createSoftCircleTexture();
    const mat = new THREE.PointsMaterial({
      size: 0.14,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    return { geometry: geo, material: mat, texture: tex, seeds: seedArr };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      if (texture) texture.dispose();
    };
  }, [geometry, material, texture]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const posAttr = geometry.attributes.position;
    const arr = posAttr.array;

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      arr[i * 3] = s.baseX + Math.sin(t * s.speed + s.phase) * 0.22;
      arr[i * 3 + 1] = s.baseY + Math.cos(t * s.speed * 0.8 + s.phase) * 0.25;
    }
    posAttr.needsUpdate = true;

    const targetOpacity = isInputFocused ? 0.78 : 0.52;
    material.opacity += (targetOpacity - material.opacity) * Math.min(1, delta * 4);

    if (pointsRef.current) {
      const mx = mouseRef.current?.x || 0;
      const my = mouseRef.current?.y || 0;
      pointsRef.current.rotation.y += (mx * 0.08 - pointsRef.current.rotation.y) * Math.min(1, delta * 3);
      pointsRef.current.rotation.x += (-my * 0.06 - pointsRef.current.rotation.x) * Math.min(1, delta * 3);
    }
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_50%,rgba(66,133,255,0.22),transparent_60%),radial-gradient(ellipse_at_75%_35%,rgba(155,109,255,0.18),transparent_55%)]" />
      );
    }
    return this.props.children;
  }
}

export default function Waveform3DCanvas({
  mouseRef,
  isInputFocused,
  isSubmitting,
  submitPulseId,
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <WebGLErrorBoundary>
        <Canvas
          camera={{ position: [0, 0.2, 6.4], fov: 46 }}
          dpr={[1, 2]}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: "high-performance",
          }}
        >
          <FloatingParticles mouseRef={mouseRef} isInputFocused={isInputFocused} />
          <WaveformRibbons
            mouseRef={mouseRef}
            isInputFocused={isInputFocused}
            isSubmitting={isSubmitting}
            submitPulseId={submitPulseId}
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
