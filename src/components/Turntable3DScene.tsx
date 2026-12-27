import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Eye, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

export interface Turntable3DSceneProps {
  isPlaying: boolean;
  hasRecord: boolean;
  rpm: 33 | 45;
  progressRatio: number; // 0..1
  accentColor: string;
  labelArtwork: string | null;
  trackTitle?: string;
  vinylTransitionPhase: "idle" | "ejecting" | "dropping";
  onTogglePlayPause: () => void;
  onSelectRpm: (rpm: 33 | 45) => void;
}

// ============================================================================
// Procedural High-Res PBR Canvas Texture Generators (Zero external assets!)
// ============================================================================

function createWalnutTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#3b261a");
  grad.addColorStop(0.45, "#2b1b12");
  grad.addColorStop(1, "#1e120c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Organic fine American walnut wood grain fibers
  for (let i = 0; i < 240; i++) {
    const y = (i / 240) * 512;
    const alpha = 0.05 + (i % 7) * 0.018;
    ctx.strokeStyle = i % 3 === 0 ? `rgba(12, 6, 3, ${alpha})` : `rgba(110, 68, 40, ${alpha * 0.7})`;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.014 + i * 0.25) * 4.5 + Math.cos(x * 0.032 - i * 0.1) * 1.8;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.28, 0.28);
  return tex;
}

function createBrushedTitaniumTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#262831");
  grad.addColorStop(0.5, "#1a1c24");
  grad.addColorStop(1, "#12131a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const shade = 255 * (y % 4 === 0 ? 0.04 : 0.016);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade + 8}, 0.2)`;
    ctx.fillRect(0, y, 512, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.22, 0.22);
  return tex;
}

function createNameplateTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 72;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 72);

  ctx.fillStyle = "rgba(253, 230, 138, 0.85)";
  ctx.font = "900 28px 'Segoe UI', sans-serif";
  ctx.fillText("MONHUB", 8, 46);

  ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
  ctx.fillStyle = "rgba(251, 191, 36, 0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(154, 16, 224, 38, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(254, 243, 199, 0.92)";
  ctx.font = "800 22px 'Segoe UI', sans-serif";
  ctx.fillText("STUDIO MK-V", 174, 43);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStrobeDotsTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, "#71717a");
  bg.addColorStop(0.14, "#18181b");
  bg.addColorStop(0.86, "#141418");
  bg.addColorStop(1, "#52525b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 128);

  // 3 classic Technics SL-1200 strobe dot rows (large center + 2 fine rows)
  const drawRow = (y: number, radius: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count) * 1024;
      const g = ctx.createRadialGradient(x - 0.5, y - 0.5, 0.5, x, y, radius);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.55, "#d4d4d8");
      g.addColorStop(1, "#3f3f46");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawRow(30, 4.2, 64);
  drawRow(64, 7.2, 64);
  drawRow(98, 4.2, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function createFeltSlipmatTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const cx = 256;
  const cy = 256;

  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 256);
  g.addColorStop(0, "#23232c");
  g.addColorStop(0.75, "#16161d");
  g.addColorStop(1, "#0d0d12");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  for (let r = 24; r < 252; r += 5) {
    ctx.strokeStyle = "rgba(255,255,255,0.025)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("MONHUB HI-FI", cx, cy + 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVinylGrooveMaps(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;

  const cAlb = document.createElement("canvas");
  cAlb.width = size;
  cAlb.height = size;
  const ctxA = cAlb.getContext("2d")!;

  const cBump = document.createElement("canvas");
  cBump.width = size;
  cBump.height = size;
  const ctxB = cBump.getContext("2d")!;

  const cRough = document.createElement("canvas");
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext("2d")!;

  // Base glossy jet-black vinyl
  ctxA.fillStyle = "#08080c";
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = "#808080";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "#323232";
  ctxR.fillRect(0, 0, size, size);

  // Subtle anisotropic dual-bowtie specular highlight baked softly into albedo for classic LP look
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    const sheen = Math.pow(Math.abs(Math.cos(rad - 0.65)), 7);
    if (sheen > 0.04) {
      ctxA.strokeStyle = `rgba(255, 252, 245, ${(sheen * 0.08).toFixed(3)})`;
      ctxA.lineWidth = 4;
      ctxA.beginPath();
      ctxA.moveTo(cx + Math.cos(rad) * 188, cy + Math.sin(rad) * 188);
      ctxA.lineTo(cx + Math.cos(rad) * 498, cy + Math.sin(rad) * 498);
      ctxA.stroke();
    }
  }

  // Concentric micro-grooves + silent track dividers
  const bandGaps = [252, 318, 384, 444];
  for (let r = 192; r < 502; r += 2) {
    const isGap = bandGaps.some((g) => Math.abs(r - g) <= 3);
    const wave = Math.sin(r * 1.45) * 0.5 + 0.5;
    if (isGap) {
      ctxA.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctxA.lineWidth = 2.2;
      ctxB.strokeStyle = "#484848";
      ctxB.lineWidth = 2;
      ctxR.strokeStyle = "#121212"; // glossy mirror gap between songs
      ctxR.lineWidth = 2.5;
    } else {
      const aVal = Math.round(14 + wave * 24);
      ctxA.strokeStyle = `rgba(${aVal}, ${aVal}, ${aVal + 6}, 0.55)`;
      ctxA.lineWidth = 1.1;
      const bVal = Math.round(92 + wave * 118);
      ctxB.strokeStyle = `rgb(${bVal},${bVal},${bVal})`;
      ctxB.lineWidth = 1.1;
      const rVal = Math.round(38 + wave * 42);
      ctxR.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxR.lineWidth = 1.1;
    }
    ctxA.beginPath();
    ctxA.arc(cx, cy, r, 0, Math.PI * 2);
    ctxA.stroke();

    ctxB.beginPath();
    ctxB.arc(cx, cy, r, 0, Math.PI * 2);
    ctxB.stroke();

    ctxR.beginPath();
    ctxR.arc(cx, cy, r, 0, Math.PI * 2);
    ctxR.stroke();
  }

  // Outer raised lead-in rim bevel
  ctxA.strokeStyle = "rgba(255,255,255,0.16)";
  ctxA.lineWidth = 3;
  ctxA.beginPath();
  ctxA.arc(cx, cy, 504, 0, Math.PI * 2);
  ctxA.stroke();

  const albedo = new THREE.CanvasTexture(cAlb);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const bump = new THREE.CanvasTexture(cBump);
  bump.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(cRough);
  roughness.anisotropy = 8;

  return { albedo, bump, roughness };
}

function drawVinylLabelCanvas(
  canvas: HTMLCanvasElement,
  accentColor: string,
  rpm: 33 | 45,
  img?: HTMLImageElement | null,
  title?: string
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const s = canvas.width;
  const cx = s / 2;
  const cy = s / 2;

  ctx.clearRect(0, 0, s, s);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, s / 2 - 2, 0, Math.PI * 2);
  ctx.clip();

  // Base metallic/gradient label background
  const bg = ctx.createRadialGradient(cx * 0.72, cy * 0.65, 12, cx, cy, s / 2);
  bg.addColorStop(0, accentColor);
  bg.addColorStop(0.7, "#18181f");
  bg.addColorStop(1, "#09090d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, s, s);

  if (img && img.naturalWidth > 0) {
    // Center-crop cover art cleanly across the circular center label
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(s / iw, s / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (s - dw) / 2, (s - dh) / 2, dw, dh);

    // Subtle dark vignette around edge for printed rim text legibility
    const vig = ctx.createRadialGradient(cx, cy, s * 0.28, cx, cy, s * 0.5);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(0.75, "rgba(0,0,0,0.22)");
    vig.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, s, s);
  } else if (title) {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "900 26px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title.slice(0, 22), cx, cy - 64);
  }

  // Concentric paper pressing stamp rings
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.145, 0, Math.PI * 2);
  ctx.stroke();

  // Bottom rim stereo badge
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "800 17px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`STEREO • ${rpm === 45 ? "45" : "33⅓"} RPM • MONHUB HI-FI`, cx, s - 34);

  // Clean dark spindle hole center
  ctx.fillStyle = "#08080c";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.055, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawVuMetersCanvas(canvas: HTMLCanvasElement, active: boolean, t: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const drawSingle = (ox: number, label: string, phase: number) => {
    const mw = 148;
    const mh = 96;

    // Warm backlit vintage amber VU housing
    const bg = ctx.createRadialGradient(ox + mw / 2, mh * 0.92, 8, ox + mw / 2, mh * 0.72, 108);
    if (active) {
      bg.addColorStop(0, "#fbbf24");
      bg.addColorStop(0.55, "#b45309");
      bg.addColorStop(1, "#271709");
    } else {
      bg.addColorStop(0, "#5c3912");
      bg.addColorStop(0.6, "#28190b");
      bg.addColorStop(1, "#120c07");
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(ox, 8, mw, mh, 10);
    ctx.fill();

    ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Scale arcs
    const pivotX = ox + mw / 2;
    const pivotY = 98;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(255, 248, 220, 0.78)";
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 64, Math.PI * 1.18, Math.PI * 1.63);
    ctx.stroke();

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 64, Math.PI * 1.63, Math.PI * 1.82);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 250, 230, 0.85)";
    ctx.font = "800 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("-20", ox + 28, 54);
    ctx.fillText("0", ox + mw / 2 + 4, 30);
    ctx.fillStyle = "#fca5a5";
    ctx.fillText("+3", ox + mw - 24, 54);

    ctx.fillStyle = "rgba(255, 245, 210, 0.65)";
    ctx.font = "900 14px 'Segoe UI', sans-serif";
    ctx.fillText(label, pivotX, 82);

    // Animated physical needle angle
    const angle = active
      ? -0.2 +
        Math.sin(t * 5.2 + phase) * 0.28 +
        Math.sin(t * 11.7 + phase * 1.8) * 0.14 +
        Math.cos(t * 3.1 - phase) * 0.12
      : -0.78;
    const clampedAngle = Math.max(-0.82, Math.min(0.68, angle));

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(clampedAngle);
    ctx.strokeStyle = "#fb7185";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -68);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#18181b";
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 10, 0, Math.PI * 2);
    ctx.fill();
  };

  drawSingle(6, "L", 0);
  drawSingle(166, "R", 1.7);
}

// ============================================================================
// Rounded Rectangle Extrude Helper
// ============================================================================

function createRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

// ============================================================================
// Main Volumetric Three.js 3D Turntable Component
// ============================================================================

export function Turntable3DScene(props: Turntable3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [cameraMode, setCameraMode] = useState<"studio" | "closeup">("studio");
  const cameraModeRef = useRef<"studio" | "closeup">("studio");
  cameraModeRef.current = cameraMode;

  const [hoveredControl, setHoveredControl] = useState<string | null>(null);
  const [userOrbited, setUserOrbited] = useState(false);

  // Orbit & zoom offset refs (unrestricted 360° yaw, wide elevation, smooth zoom!)
  const orbitOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const hoverOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const zoomFactorRef = useRef(1.0); // 0.58 (macro) .. 1.38 (wide)
  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Label canvas & texture refs so artwork updates live without rebuilding the 3D scene!
  const labelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelTexRef = useRef<THREE.CanvasTexture | null>(null);
  const loadedArtworkRef = useRef<{ url: string | null; img: HTMLImageElement | null }>({
    url: null,
    img: null,
  });
  const accentLightRef = useRef<THREE.PointLight | null>(null);
  const stylusGlowMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  // Transition animation tracking ref
  const transitionRef = useRef<{
    phase: "idle" | "ejecting" | "dropping";
    startedAt: number;
  }>({ phase: "idle", startedAt: 0 });

  useEffect(() => {
    if (transitionRef.current.phase !== props.vinylTransitionPhase) {
      transitionRef.current = {
        phase: props.vinylTransitionPhase,
        startedAt: performance.now(),
      };
    }
  }, [props.vinylTransitionPhase]);

  // Main Three.js WebGL scene setup & animation loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Procedural Studio Softbox Environment Map for realistic chrome & brushed metal reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 60);

    // ========================================================================
    // Studio Lighting Rig
    // ========================================================================
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.32);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
    keyLight.position.set(4.8, 9.2, 5.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.radius = 3.2;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.05);
    rimLight.position.set(-6.5, 5.0, -5.2);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xfde68a, 1.35, 16, 1.4);
    fillLight.position.set(2.5, 3.8, 3.2);
    scene.add(fillLight);

    const accentLight = new THREE.PointLight(
      new THREE.Color(propsRef.current.accentColor),
      1.1,
      10,
      1.6
    );
    accentLight.position.set(-2.4, 2.2, -2.8);
    scene.add(accentLight);
    accentLightRef.current = accentLight;

    // Warm orange Technics strobe lamp light illuminating spinning platter dots
    const strobeLight = new THREE.PointLight(0xf97316, 2.2, 2.4, 1.8);
    strobeLight.position.set(-2.54, 0.24, 1.22);
    scene.add(strobeLight);

    // Subtle matte studio shadow-catcher plane beneath the feet (large for full 360° orbit)
    const floorGeo = new THREE.PlaneGeometry(28, 28);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.48 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.78;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // ========================================================================
    // Shared Procedural Textures & Materials
    // ========================================================================
    const walnutTex = createWalnutTexture();
    const titaniumTex = createBrushedTitaniumTexture();
    const nameplateTex = createNameplateTexture();
    const strobeTex = createStrobeDotsTexture();
    const slipmatTex = createFeltSlipmatTexture();
    const vinylMaps = createVinylGrooveMaps();

    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 512;
    labelCanvas.height = 512;
    labelCanvasRef.current = labelCanvas;
    drawVinylLabelCanvas(
      labelCanvas,
      propsRef.current.accentColor,
      propsRef.current.rpm,
      loadedArtworkRef.current.img,
      propsRef.current.trackTitle
    );
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    labelTex.anisotropy = 8;
    labelTexRef.current = labelTex;

    const vuCanvas = document.createElement("canvas");
    vuCanvas.width = 320;
    vuCanvas.height = 112;
    drawVuMetersCanvas(vuCanvas, propsRef.current.isPlaying, 0);
    const vuTex = new THREE.CanvasTexture(vuCanvas);
    vuTex.colorSpace = THREE.SRGBColorSpace;

    const walnutMat = new THREE.MeshPhysicalMaterial({
      map: walnutTex,
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      map: titaniumTex,
      roughness: 0.36,
      metalness: 0.78,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.96,
      roughness: 0.11,
    });
    const brushedAluminumMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      metalness: 0.88,
      roughness: 0.24,
    });
    const darkAnodizedMat = new THREE.MeshStandardMaterial({
      color: 0x16171d,
      metalness: 0.72,
      roughness: 0.32,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x2c2e38,
      metalness: 0.82,
      roughness: 0.26,
    });
    const goldAccentMat = new THREE.MeshStandardMaterial({
      color: 0xd4a44a,
      metalness: 0.92,
      roughness: 0.22,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x0e0f13,
      metalness: 0.08,
      roughness: 0.88,
    });

    const deckRoot = new THREE.Group();
    scene.add(deckRoot);

    // ========================================================================
    // 1. EXTRUDED WALNUT CABINET, BRUSHED TITANIUM DECK, FEET & HINGES
    // ========================================================================
    const plinthShape = createRoundedRectShape(8.2, 5.6, 0.28);
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.055,
      bevelSegments: 4,
    });
    plinthGeo.rotateX(Math.PI / 2);
    const plinthMesh = new THREE.Mesh(plinthGeo, walnutMat);
    plinthMesh.position.y = -0.02;
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    deckRoot.add(plinthMesh);

    // Recessed brushed dark-titanium top plate
    const topPlateShape = createRoundedRectShape(7.84, 5.24, 0.22);
    const topPlateGeo = new THREE.ExtrudeGeometry(topPlateShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    topPlateGeo.rotateX(Math.PI / 2);
    const topPlateMesh = new THREE.Mesh(topPlateGeo, titaniumMat);
    topPlateMesh.position.y = 0.04;
    topPlateMesh.receiveShadow = true;
    deckRoot.add(topPlateMesh);

    // Champagne-gold front chamfer trim bar across the walnut skirt
    const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.05, 0.04), goldAccentMat);
    frontTrim.position.set(0, -0.32, 2.85);
    deckRoot.add(frontTrim);

    // 4 Machined Aluminum & Rubber Isolation Feet
    const footPositions: [number, number][] = [
      [-3.44, -2.16],
      [3.44, -2.16],
      [-3.44, 2.16],
      [3.44, 2.16],
    ];
    for (const [fx, fz] of footPositions) {
      const footCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.34, 0.1, 24),
        brushedAluminumMat
      );
      footCollar.position.set(fx, -0.66, fz);
      footCollar.castShadow = true;
      deckRoot.add(footCollar);

      const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.09, 24), rubberMat);
      footPad.position.set(fx, -0.74, fz);
      footPad.castShadow = true;
      deckRoot.add(footPad);
    }

    // 2 Chrome Rear Dust-Cover Hinges + Gold-Plated RCA Phono Output Panel (visible on 360° back view!)
    for (const hx of [-2.28, 2.28]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.14), chromeMat);
      hinge.position.set(hx, 0.04, -2.82);
      hinge.castShadow = true;
      deckRoot.add(hinge);
    }

    const rcaPlate = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.28, 0.04), darkAnodizedMat);
    rcaPlate.position.set(0.35, -0.32, -2.85);
    deckRoot.add(rcaPlate);

    const rcaRedMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.25,
    });
    const rcaWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.35,
      metalness: 0.25,
    });
    for (const [rx, ringMat] of [
      [-0.08, rcaWhiteMat],
      [0.24, rcaRedMat],
    ] as const) {
      const rcaCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.09, 16),
        goldAccentMat
      );
      rcaCollar.rotation.x = Math.PI / 2;
      rcaCollar.position.set(rx, -0.32, -2.91);
      deckRoot.add(rcaCollar);

      const rcaRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.078, 0.078, 0.03, 16),
        ringMat
      );
      rcaRing.rotation.x = Math.PI / 2;
      rcaRing.position.set(rx, -0.32, -2.88);
      deckRoot.add(rcaRing);
    }
    const gndScrew = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.08, 14),
      goldAccentMat
    );
    gndScrew.rotation.x = Math.PI / 2;
    gndScrew.position.set(0.58, -0.32, -2.9);
    deckRoot.add(gndScrew);

    // 4 Corner Brushed-Steel Hex Screws (cleanly outside all deck modules!)
    const screwPositions: [number, number][] = [
      [-3.8, -2.48],
      [3.8, -2.48],
      [-3.8, 2.48],
      [3.8, 2.48],
    ];
    for (const [sx, sz] of screwPositions) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 6), chromeMat);
      screw.position.set(sx, 0.055, sz);
      deckRoot.add(screw);
    }

    // Crisp engraved MONHUB STUDIO MK-V badge cleanly above VU meters
    const nameplateMat = new THREE.MeshBasicMaterial({
      map: nameplateTex,
      transparent: true,
    });
    const nameplateMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.18), nameplateMat);
    nameplateMesh.rotation.x = -Math.PI / 2;
    nameplateMesh.position.set(-3.08, 0.064, -2.42);
    deckRoot.add(nameplateMesh);

    // Twin Warm-Backlit Analog VU Meters (clearance d = 2.55 vs platter well R = 2.12 -> +0.43 units gap!)
    const vuBezel = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.56), darkAnodizedMat);
    vuBezel.position.set(-3.1, 0.05, -2.02);
    vuBezel.castShadow = true;
    deckRoot.add(vuBezel);

    const vuScreenMat = new THREE.MeshStandardMaterial({
      map: vuTex,
      emissiveMap: vuTex,
      emissive: new THREE.Color(0xffd280),
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.1,
    });
    const vuScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.48), vuScreenMat);
    vuScreen.rotation.x = -Math.PI / 2;
    vuScreen.position.set(-3.1, 0.095, -2.02);
    deckRoot.add(vuScreen);

    // ========================================================================
    // 2. HEAVY MACHINED STROBE PLATTER & 12" MICRO-GROOVE VINYL DISC
    // ========================================================================
    const PX = -0.68;
    const PZ = 0.08;

    // Dark recessed platter well trim ring (R_well = 2.12)
    const wellRing = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.12, 0.03, 72),
      darkAnodizedMat
    );
    wellRing.position.set(PX, 0.05, PZ);
    wellRing.receiveShadow = true;
    deckRoot.add(wellRing);

    // Spinning platter assembly (platter + strobe rim + slipmat)
    const platterSpinGroup = new THREE.Group();
    platterSpinGroup.position.set(PX, 0.05, PZ);
    deckRoot.add(platterSpinGroup);

    // Sloped aluminum platter cylinder with Technics strobe dots wrapped on side
    const platterSideMat = new THREE.MeshStandardMaterial({
      map: strobeTex,
      metalness: 0.85,
      roughness: 0.24,
    });
    const platterCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(1.96, 2.04, 0.24, 96, 1, false),
      [platterSideMat, brushedAluminumMat, darkAnodizedMat]
    );
    platterCylinder.position.y = 0.13;
    platterCylinder.castShadow = true;
    platterCylinder.receiveShadow = true;
    platterSpinGroup.add(platterCylinder);

    // Bright machined aluminum outer top bevel lip
    const platterLip = new THREE.Mesh(
      new THREE.TorusGeometry(1.94, 0.032, 16, 96),
      chromeMat
    );
    platterLip.rotation.x = Math.PI / 2;
    platterLip.position.y = 0.248;
    platterSpinGroup.add(platterLip);

    // Dark felt slipmat visible underneath when vinyl is absent/swapping
    const slipmatMat = new THREE.MeshStandardMaterial({
      map: slipmatTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    const slipmatMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.89, 1.89, 0.015, 72), slipmatMat);
    slipmatMesh.position.y = 0.256;
    slipmatMesh.receiveShadow = true;
    platterSpinGroup.add(slipmatMesh);

    // Machined stainless-steel center spindle pin rising cleanly through the vinyl hole!
    const spindleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.04, 24), chromeMat);
    spindleBase.position.set(PX, 0.32, PZ);
    deckRoot.add(spindleBase);

    const spindlePin = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.36, 24), chromeMat);
    spindlePin.position.set(PX, 0.49, PZ);
    spindlePin.castShadow = true;
    deckRoot.add(spindlePin);

    const spindleTip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), chromeMat);
    spindleTip.position.set(PX, 0.67, PZ);
    deckRoot.add(spindleTip);

    // Vinyl Drop/Eject Transform Group -> contains Vinyl Spin Group (top of vinyl at Y = 0.351)
    const vinylMotionGroup = new THREE.Group();
    vinylMotionGroup.position.set(PX, 0.333, PZ);
    deckRoot.add(vinylMotionGroup);

    const vinylSpinGroup = new THREE.Group();
    vinylMotionGroup.add(vinylSpinGroup);

    const vinylTopMat = new THREE.MeshPhysicalMaterial({
      map: vinylMaps.albedo,
      bumpMap: vinylMaps.bump,
      bumpScale: 0.024,
      roughnessMap: vinylMaps.roughness,
      roughness: 0.22,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.09,
    });
    const vinylEdgeMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b10,
      roughness: 0.25,
      metalness: 0.2,
    });
    const vinylDiscMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.86, 1.86, 0.036, 96),
      [vinylEdgeMat, vinylTopMat, vinylEdgeMat]
    );
    vinylDiscMesh.castShadow = true;
    vinylDiscMesh.receiveShadow = true;
    vinylSpinGroup.add(vinylDiscMesh);

    // High-res printed center album label
    const labelMat = new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.45,
      metalness: 0.04,
    });
    const labelMesh = new THREE.Mesh(new THREE.CircleGeometry(0.65, 64), labelMat);
    labelMesh.rotation.x = -Math.PI / 2;
    labelMesh.position.y = 0.021;
    labelMesh.receiveShadow = true;
    vinylSpinGroup.add(labelMesh);

    // Glowing Warm-Orange Technics Strobe Lamp Tower cleanly outside platter well (inner rim d = 2.24 > 2.12)
    const strobeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 20), gunmetalMat);
    strobeHousing.position.set(-2.72, 0.17, 1.34);
    strobeHousing.castShadow = true;
    deckRoot.add(strobeHousing);

    const strobeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 20), chromeMat);
    strobeCap.position.set(-2.72, 0.31, 1.34);
    deckRoot.add(strobeCap);

    const strobeLensMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: new THREE.Color(0xf97316),
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const strobeLens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.05), strobeLensMat);
    strobeLens.position.set(-2.6, 0.22, 1.26);
    strobeLens.rotation.y = Math.PI / 4;
    deckRoot.add(strobeLens);

    // ========================================================================
    // 3. VOLUMETRIC 3D ARTICULATED S-CURVED CHROME TONEARM ASSEMBLY
    //    Gimbal Pivot at (GX = +2.22, GZ = -1.18), Pivot Y = 0.80
    // ========================================================================
    const GX = 2.22;
    const GZ = -1.18;
    const PIVOT_Y = 0.8;

    const gimbalBaseGroup = new THREE.Group();
    gimbalBaseGroup.position.set(GX, 0.04, GZ);
    deckRoot.add(gimbalBaseGroup);

    // Tier 1: Wide anodized base flange with +0.36 unit clearance from platter well
    const baseFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.68, 0.1, 48),
      darkAnodizedMat
    );
    baseFlange.position.y = 0.05;
    baseFlange.castShadow = true;
    baseFlange.receiveShadow = true;
    gimbalBaseGroup.add(baseFlange);

    // Tier 2: Brushed silver VTA height adjustment collar
    const vtaRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.54, 0.14, 48),
      brushedAluminumMat
    );
    vtaRing.position.y = 0.16;
    vtaRing.castShadow = true;
    gimbalBaseGroup.add(vtaRing);

    // Tier 3: Main matte anodized riser pillar rising proudly out of the deck!
    const riserPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.42, 0.24, 40),
      gunmetalMat
    );
    riserPillar.position.y = 0.34;
    riserPillar.castShadow = true;
    gimbalBaseGroup.add(riserPillar);

    // Tier 4: Polished chrome bearing collar ring
    const bearingRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.35, 0.08, 36),
      chromeMat
    );
    bearingRing.position.y = 0.49;
    gimbalBaseGroup.add(bearingRing);

    // Side 3D Anti-Skate Calibration Dial Knob (+X side of pedestal)
    const antiSkateStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 0.16, 24),
      darkAnodizedMat
    );
    antiSkateStem.position.set(0.56, 0.18, -0.08);
    antiSkateStem.castShadow = true;
    gimbalBaseGroup.add(antiSkateStem);

    const antiSkateCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.05, 24),
      chromeMat
    );
    antiSkateCap.position.set(0.56, 0.28, -0.08);
    gimbalBaseGroup.add(antiSkateCap);

    // Animated 3D Chrome Cueing Lever Arm (cleanly +0.34 units outside platter rim!)
    const cueLeverPivot = new THREE.Group();
    cueLeverPivot.position.set(-0.34, 0.3, 0.34);
    cueLeverPivot.rotation.y = 0.72;
    gimbalBaseGroup.add(cueLeverPivot);

    const cueStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 12), chromeMat);
    cueStem.rotation.z = Math.PI / 2;
    cueStem.position.x = -0.13;
    cueLeverPivot.add(cueStem);

    const cueHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.09, 6, 12), darkAnodizedMat);
    cueHandle.rotation.z = Math.PI / 2;
    cueHandle.position.x = -0.27;
    cueLeverPivot.add(cueHandle);

    // 3D Chrome Armrest Cradle Post standing on deck at exact parked S-tube world pos (+2.40, +0.30)
    const armrestGroup = new THREE.Group();
    armrestGroup.position.set(2.4, 0.04, 0.3);
    deckRoot.add(armrestGroup);

    const armrestFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.16, 0.08, 20),
      darkAnodizedMat
    );
    armrestFoot.position.y = 0.04;
    armrestGroup.add(armrestFoot);

    const armrestStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.66, 16),
      chromeMat
    );
    armrestStem.position.y = 0.39;
    armrestStem.castShadow = true;
    armrestGroup.add(armrestStem);

    // Curved U-cradle clip at Y = 0.75 holding the parked S-tube!
    const cradleU = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.022, 10, 20, Math.PI),
      darkAnodizedMat
    );
    cradleU.position.y = 0.75;
    cradleU.rotation.z = Math.PI;
    armrestGroup.add(cradleU);

    // --- HORIZONTAL YAW GROUP (Swings tonearm across vinyl grooves) ---
    const tonearmYawGroup = new THREE.Group();
    tonearmYawGroup.position.set(GX, PIVOT_Y, GZ);
    deckRoot.add(tonearmYawGroup);

    // 3D Machined U-Shaped Gimbal Yoke rotating with yaw!
    const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.24), brushedAluminumMat);
    yokeBase.position.y = -0.26;
    yokeBase.castShadow = true;
    tonearmYawGroup.add(yokeBase);

    for (const side of [-1, 1]) {
      const yokeArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.22), brushedAluminumMat);
      yokeArm.position.set(side * 0.21, -0.06, 0);
      yokeArm.castShadow = true;
      tonearmYawGroup.add(yokeArm);

      // Chrome horizontal bearing pivot screw cap
      const pivotScrew = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.06, 16),
        chromeMat
      );
      pivotScrew.rotation.z = Math.PI / 2;
      pivotScrew.position.set(side * 0.27, 0.0, 0);
      tonearmYawGroup.add(pivotScrew);
    }

    // Top gimbal bridge + central vertical pivot bearing cap
    const yokeTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.22), brushedAluminumMat);
    yokeTop.position.y = 0.16;
    yokeTop.castShadow = true;
    tonearmYawGroup.add(yokeTop);

    const topBearingBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.095, 0.07, 20),
      chromeMat
    );
    topBearingBolt.position.y = 0.22;
    tonearmYawGroup.add(topBearingBolt);

    // --- VERTICAL PITCH GROUP (Lifts & lowers tonearm onto the spinning groove!) ---
    const tonearmPitchGroup = new THREE.Group();
    tonearmYawGroup.add(tonearmPitchGroup);

    // Central horizontal axle housing
    const centerAxle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.36, 20),
      gunmetalMat
    );
    centerAxle.rotation.z = Math.PI / 2;
    centerAxle.castShadow = true;
    tonearmPitchGroup.add(centerAxle);

    // Rear Counterweight Assembly (-Z behind pivot)
    const rearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.88, 16), chromeMat);
    rearShaft.rotation.x = Math.PI / 2;
    rearShaft.position.set(0, 0, -0.44);
    rearShaft.castShadow = true;
    tonearmPitchGroup.add(rearShaft);

    // Black calibrated tracking-force dial ring
    const forceRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.165, 0.12, 28),
      darkAnodizedMat
    );
    forceRing.rotation.x = Math.PI / 2;
    forceRing.position.set(0, 0, -0.42);
    forceRing.castShadow = true;
    tonearmPitchGroup.add(forceRing);

    // Heavy machined brushed-steel counterweight cylinder with grooves
    const counterweight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.36, 32),
      brushedAluminumMat
    );
    counterweight.rotation.x = Math.PI / 2;
    counterweight.position.set(0, 0, -0.66);
    counterweight.castShadow = true;
    tonearmPitchGroup.add(counterweight);

    const cwGroove = new THREE.Mesh(
      new THREE.CylinderGeometry(0.194, 0.194, 0.03, 32),
      darkAnodizedMat
    );
    cwGroove.rotation.x = Math.PI / 2;
    cwGroove.position.set(0, 0, -0.66);
    tonearmPitchGroup.add(cwGroove);

    // TRUE 3D S-CURVED MIRROR-CHROME METAL TUBE!
    const sCurvePoints = [
      new THREE.Vector3(0.0, 0.0, 0.04),
      new THREE.Vector3(0.0, 0.0, 0.65),
      new THREE.Vector3(0.18, 0.0, 1.48),
      new THREE.Vector3(0.08, -0.01, 2.02),
      new THREE.Vector3(-0.14, -0.02, 2.38),
      new THREE.Vector3(-0.34, -0.03, 2.62),
    ];
    const sCurve = new THREE.CatmullRomCurve3(sCurvePoints);
    const tubeGeo = new THREE.TubeGeometry(sCurve, 56, 0.048, 18, false);
    const tonearmTube = new THREE.Mesh(tubeGeo, chromeMat);
    tonearmTube.castShadow = true;
    tonearmPitchGroup.add(tonearmTube);

    // --- 3D HEADSHELL, CARTRIDGE, FINGER LIFT & DIAMOND STYLUS ASSEMBLY ---
    // Positioned at the end of the S-tube (-0.34, -0.03, 2.62), angled inward toward grooves!
    const headshellGroup = new THREE.Group();
    headshellGroup.position.set(-0.34, -0.03, 2.62);
    headshellGroup.rotation.y = -0.4; // -23° offset angle tangent to grooves!
    tonearmPitchGroup.add(headshellGroup);

    // Knurled chrome bayonet locking collar nut
    const lockCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.072, 0.13, 20),
      chromeMat
    );
    lockCollar.rotation.x = Math.PI / 2;
    lockCollar.position.set(0, 0, 0.03);
    lockCollar.castShadow = true;
    headshellGroup.add(lockCollar);

    // Angled anodized aluminum headshell top plate & side skirts
    const hsTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.44), darkAnodizedMat);
    hsTop.position.set(0, 0.015, 0.28);
    hsTop.castShadow = true;
    headshellGroup.add(hsTop);

    // Machined metallic reinforcement bezel on headshell top + 2 silver cartridge screws
    const hsTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.34), gunmetalMat);
    hsTrim.position.set(0, 0.04, 0.29);
    headshellGroup.add(hsTrim);

    for (const sx of [-0.055, 0.055]) {
      const hsScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 12), chromeMat);
      hsScrew.position.set(sx, 0.052, 0.34);
      headshellGroup.add(hsScrew);
    }

    // Curved 3D Chrome Finger-Lift Rod sweeping right of the headshell!
    const liftCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1, 0.01, 0.22),
      new THREE.Vector3(0.25, 0.02, 0.26),
      new THREE.Vector3(0.32, 0.07, 0.36),
    ]);
    const fingerLift = new THREE.Mesh(
      new THREE.TubeGeometry(liftCurve, 16, 0.015, 8, false),
      chromeMat
    );
    fingerLift.castShadow = true;
    headshellGroup.add(fingerLift);

    // Detailed 3D Moving-Magnet Phono Cartridge hanging beneath the headshell!
    const cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.29), gunmetalMat);
    cartBody.position.set(0, -0.095, 0.31);
    cartBody.castShadow = true;
    headshellGroup.add(cartBody);

    // Gold audiophile cartridge side emblem plates
    const cartGold = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.16), goldAccentMat);
    cartGold.position.set(0, -0.085, 0.31);
    headshellGroup.add(cartGold);

    // Colored removable stylus grip nose (front of cartridge)
    const stylusNose = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.11), darkAnodizedMat);
    stylusNose.position.set(0, -0.15, 0.42);
    stylusNose.rotation.x = 0.25;
    headshellGroup.add(stylusNose);

    // Fine silver Cantilever Needle angling down from cartridge to vinyl groove!
    const cantilever = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.011, 0.17, 8),
      chromeMat
    );
    cantilever.position.set(0, -0.24, 0.41);
    cantilever.rotation.x = -0.35;
    headshellGroup.add(cantilever);

    // Glowing Diamond Stylus Tip right at local (0, -0.32, 0.40) -> contacts vinyl top cleanly!
    const stylusTipMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(propsRef.current.accentColor),
      emissiveIntensity: 1.6,
      roughness: 0.1,
      metalness: 0.4,
    });
    stylusGlowMatRef.current = stylusTipMat;
    const stylusDiamond = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 6), stylusTipMat);
    stylusDiamond.rotation.x = Math.PI;
    stylusDiamond.position.set(0, -0.33, 0.4);
    headshellGroup.add(stylusDiamond);

    // ========================================================================
    // 4. INTERACTIVE 3D DECK CONTROLS (START/STOP, 33/45 RPM, PITCH FADER)
    // ========================================================================
    const interactiveMeshes: THREE.Object3D[] = [];

    // Tactile Metallic START / STOP Deck Button (Bottom-Left — +0.75 units clear of platter!)
    const startBezel = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.52), darkAnodizedMat);
    startBezel.position.set(-3.36, 0.06, 2.08);
    deckRoot.add(startBezel);

    const startButtonMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.09, 0.42),
      brushedAluminumMat
    );
    startButtonMesh.position.set(-3.36, 0.1, 2.08);
    startButtonMesh.castShadow = true;
    startButtonMesh.userData = { control: "play_pause" };
    deckRoot.add(startButtonMesh);
    interactiveMeshes.push(startButtonMesh);

    const startLedMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 1.8,
    });
    const startLed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.05), startLedMat);
    startLed.position.set(-3.36, 0.15, 1.97);
    deckRoot.add(startLed);

    // 33 & 45 RPM Illuminated Speed Buttons (d = 2.75 & 2.51 >> R_well 2.12 -> zero clipping!)
    const rpm33Mat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.9,
      metalness: 0.6,
      roughness: 0.3,
    });
    const rpm45Mat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.0,
      metalness: 0.6,
      roughness: 0.3,
    });

    const rpm33Btn = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.22), rpm33Mat);
    rpm33Btn.position.set(-2.66, 0.08, 2.24);
    rpm33Btn.castShadow = true;
    rpm33Btn.userData = { control: "rpm33" };
    deckRoot.add(rpm33Btn);
    interactiveMeshes.push(rpm33Btn);

    const rpm45Btn = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.22), rpm45Mat);
    rpm45Btn.position.set(-2.28, 0.08, 2.24);
    rpm45Btn.castShadow = true;
    rpm45Btn.userData = { control: "rpm45" };
    deckRoot.add(rpm45Btn);
    interactiveMeshes.push(rpm45Btn);

    // Machined 3D Pitch Fader Slot & Sliding Knob cleanly spaced along Right Edge
    const faderTrack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 1.92), darkAnodizedMat);
    faderTrack.position.set(3.46, 0.055, 1.05);
    deckRoot.add(faderTrack);

    const faderSlot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 1.7), rubberMat);
    faderSlot.position.set(3.46, 0.06, 1.05);
    deckRoot.add(faderSlot);

    const faderKnob = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.22), brushedAluminumMat);
    faderKnob.position.set(3.46, 0.13, 1.05);
    faderKnob.castShadow = true;
    deckRoot.add(faderKnob);

    const quartzLed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.04, 12),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 2.2,
      })
    );
    quartzLed.position.set(3.18, 0.06, 1.05);
    deckRoot.add(quartzLed);

    // ========================================================================
    // Pointer Raycasting & Smooth Interactive Orbit Drag / Hover Parallax
    // ========================================================================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      pointerDownPos = { x: e.clientX, y: e.clientY };
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      updateNdc(e);
      if (draggingRef.current.active) {
        const dx = e.clientX - draggingRef.current.lastX;
        const dy = e.clientY - draggingRef.current.lastY;
        draggingRef.current.lastX = e.clientX;
        draggingRef.current.lastY = e.clientY;
        // Unrestricted 360° horizontal orbit + wide vertical tilt inspection!
        orbitOffsetRef.current.yaw -= dx * 0.0068;
        orbitOffsetRef.current.pitch = Math.max(
          -0.66,
          Math.min(0.54, orbitOffsetRef.current.pitch + dy * 0.0052)
        );
        if (
          Math.abs(orbitOffsetRef.current.yaw) > 0.03 ||
          Math.abs(orbitOffsetRef.current.pitch) > 0.03
        ) {
          setUserOrbited(true);
        }
        return;
      }

      // Gentle live 3D hover parallax
      hoverOffsetRef.current.yaw = pointerNdc.x * 0.12;
      hoverOffsetRef.current.pitch = -pointerNdc.y * 0.055;

      // Hit-test interactive 3D deck buttons
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      const hitCtrl = hits[0]?.object?.userData?.control as string | undefined;
      setHoveredControl(hitCtrl || null);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.08 : 0.92;
      zoomFactorRef.current = Math.max(0.58, Math.min(1.38, zoomFactorRef.current * factor));
      setUserOrbited(true);
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasDragging = draggingRef.current.active;
      draggingRef.current.active = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }

      if (wasDragging) {
        const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (dist < 6) {
          updateNdc(e);
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObjects(interactiveMeshes, false);
          const ctrl = hits[0]?.object?.userData?.control as string | undefined;
          if (ctrl === "play_pause") propsRef.current.onTogglePlayPause();
          else if (ctrl === "rpm33") propsRef.current.onSelectRpm(33);
          else if (ctrl === "rpm45") propsRef.current.onSelectRpm(45);
        }
      }
    };

    const onPointerLeave = () => {
      hoverOffsetRef.current.yaw = 0;
      hoverOffsetRef.current.pitch = 0;
      setHoveredControl(null);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    // ResizeObserver for crisp responsive viewport
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // ========================================================================
    // Real-Time 60/144fps Animation Loop (Platter Physics, Articulated Arm, VU)
    // ========================================================================
    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderTime = 0;
    let lastVuDraw = 0;

    // Pre-allocated vectors to avoid per-frame GC allocations
    const vinylRestPos = new THREE.Vector3(PX, 0.333, PZ);

    // Smooth damped animation state
    let currentArmYaw = 0;
    let currentArmPitch = 0;
    let currentCueLever = 0.28;
    let spinVelocity = 0;
    const camPosCur = new THREE.Vector3(0, 8.6, 7.2);
    const camTargetCur = new THREE.Vector3(0, 0.12, 0.16);
    const camPosGoal = new THREE.Vector3();
    const camTargetGoal = new THREE.Vector3();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const p = propsRef.current;
      const isIdle =
        !p.isPlaying &&
        Math.abs(spinVelocity) < 0.002 &&
        transitionRef.current.phase === "idle" &&
        !draggingRef.current.active;
      // Cap at ~60 FPS when spinning/interacting, and drop to ~12 FPS when paused & idle!
      const minFrameMs = isIdle ? 80 : 16;
      if (now - lastRenderTime < minFrameMs) {
        return;
      }
      lastRenderTime = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // 1. Realistic direct-drive quartz platter torque & angular velocity
      const targetRadPerSec = p.isPlaying ? (p.rpm === 45 ? 2.45 : 1.82) : 0;
      spinVelocity += (targetRadPerSec - spinVelocity) * Math.min(1, dt * 6.5);
      platterSpinGroup.rotation.y -= spinVelocity * dt;
      vinylSpinGroup.rotation.y -= spinVelocity * dt;

      // 2. Vinyl Drop / Eject True 3D Physics!
      const tr = transitionRef.current;
      const trElapsed = (now - tr.startedAt) / 1000;
      if (!p.hasRecord) {
        vinylMotionGroup.visible = false;
      } else {
        vinylMotionGroup.visible = true;
        if (tr.phase === "ejecting") {
          const u = Math.min(1, trElapsed / 0.34);
          const ease = u * u;
          vinylMotionGroup.position.set(PX - ease * 1.45, 0.333 + ease * 1.55, PZ - ease * 0.75);
          vinylMotionGroup.rotation.set(ease * 0.34, 0, ease * 0.2);
        } else if (tr.phase === "dropping") {
          const u = Math.min(1, trElapsed / 0.82);
          const inv = 1 - Math.pow(1 - u, 3);
          const rem = 1 - inv;
          vinylMotionGroup.position.set(PX + rem * 1.65, 0.333 + rem * 2.15, PZ + rem * 1.05);
          vinylMotionGroup.rotation.set(rem * 0.42, 0, -rem * 0.22);
        } else {
          vinylMotionGroup.position.lerp(vinylRestPos, Math.min(1, dt * 14));
          vinylMotionGroup.rotation.x += (0 - vinylMotionGroup.rotation.x) * Math.min(1, dt * 14);
          vinylMotionGroup.rotation.z += (0 - vinylMotionGroup.rotation.z) * Math.min(1, dt * 14);
        }
      }

      // 3. Articulated 3D Chrome Tonearm Kinematics (Yaw Sweep + Physical Cue Lift/Drop!)
      const armParked = !p.hasRecord || tr.phase !== "idle";
      // Verified groove angles: 0° = resting in armrest cradle, 24°..41.5° = outer groove -> inner run-out groove
      const targetYawDeg = armParked ? 0 : 24 + p.progressRatio * 17.5;
      const targetYawRad = -(targetYawDeg * Math.PI) / 180;

      // Exact pitch calibration: at +0.020 rad, diamond stylus tip sits cleanly on vinyl top (Y = 0.351)!
      const yawDiff = Math.abs(targetYawRad - currentArmYaw);
      let targetPitchRad = 0;
      if (armParked) {
        targetPitchRad = yawDiff > 0.08 ? -0.085 : 0.0; // lift to clear platter rim, then settle into cradle
      } else if (p.isPlaying && yawDiff < 0.045) {
        targetPitchRad = 0.02; // diamond tip kisses spinning black groove cleanly!
      } else {
        targetPitchRad = -0.055; // cue-lifted visibly above vinyl while paused or gliding into position!
      }

      const armLerp = Math.min(1, dt * 5.2);
      currentArmYaw += (targetYawRad - currentArmYaw) * armLerp;
      currentArmPitch += (targetPitchRad - currentArmPitch) * Math.min(1, dt * 7.5);
      tonearmYawGroup.rotation.y = currentArmYaw;
      tonearmPitchGroup.rotation.x = currentArmPitch;

      // Cueing lever follows lift state!
      const targetCue = targetPitchRad > 0 ? 0.02 : 0.42;
      currentCueLever += (targetCue - currentCueLever) * Math.min(1, dt * 8);
      cueLeverPivot.rotation.z = currentCueLever;

      // 4. Live LEDs & Strobe Glow
      const glowTarget = p.isPlaying ? 2.4 : 0.45;
      strobeLight.intensity += (glowTarget - strobeLight.intensity) * Math.min(1, dt * 8);
      strobeLensMat.emissiveIntensity = p.isPlaying ? 2.4 : 0.5;
      startLedMat.emissiveIntensity = p.isPlaying ? 2.2 : 0.25;
      rpm33Mat.emissiveIntensity = p.rpm === 33 ? 1.15 : 0.0;
      rpm45Mat.emissiveIntensity = p.rpm === 45 ? 1.15 : 0.0;
      stylusTipMat.emissiveIntensity = p.isPlaying && !armParked ? 2.3 : 0.2;

      // 5. Smooth Animated Analog VU Meters (~28fps when active)
      if (now - lastVuDraw > (p.isPlaying ? 36 : 160)) {
        lastVuDraw = now;
        drawVuMetersCanvas(vuCanvas, p.isPlaying, now / 1000);
        vuTex.needsUpdate = true;
      }

      // 6. Camera Framing & Smooth 360° Orbit / Zoom (aspect-aware so rotating NEVER clips!)
      const isCloseup = cameraModeRef.current === "closeup";
      const aspect = Math.max(1.0, camera.aspect);
      const aspectPad = aspect < 1.7 ? 1.7 / aspect : 1.0;
      const baseDist = (isCloseup ? 6.6 : 11.8) * aspectPad * zoomFactorRef.current;
      const baseElev = isCloseup ? 0.46 : 0.86; // ~26° macro vs ~49° studio reference tilt!
      const baseYaw = isCloseup ? 0.42 : 0.0;

      const yaw = baseYaw + orbitOffsetRef.current.yaw + hoverOffsetRef.current.yaw;
      const elev = Math.max(
        0.22,
        Math.min(1.44, baseElev + orbitOffsetRef.current.pitch + hoverOffsetRef.current.pitch)
      );

      if (isCloseup) {
        camTargetGoal.set(0.85, 0.42, 0.22);
      } else {
        camTargetGoal.set(0.0, 0.04, 0.1);
      }

      camPosGoal.set(
        camTargetGoal.x + baseDist * Math.cos(elev) * Math.sin(yaw),
        camTargetGoal.y + baseDist * Math.sin(elev),
        camTargetGoal.z + baseDist * Math.cos(elev) * Math.cos(yaw)
      );

      const camLerp = Math.min(1, dt * 6.5);
      camPosCur.lerp(camPosGoal, camLerp);
      camTargetCur.lerp(camTargetGoal, camLerp);
      camera.position.copy(camPosCur);
      camera.lookAt(camTargetCur);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("wheel", onWheel);

      // Clean full GPU disposal
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      walnutTex.dispose();
      titaniumTex.dispose();
      nameplateTex.dispose();
      strobeTex.dispose();
      slipmatTex.dispose();
      vinylMaps.albedo.dispose();
      vinylMaps.bump.dispose();
      vinylMaps.roughness.dispose();
      labelTex.dispose();
      vuTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  // Update live album cover on the 3D vinyl center label (declared AFTER scene init so refs exist on first mount!)
  useEffect(() => {
    const canvas = labelCanvasRef.current;
    const tex = labelTexRef.current;
    if (!canvas || !tex) return;

    const redraw = (img: HTMLImageElement | null) => {
      drawVinylLabelCanvas(canvas, props.accentColor, props.rpm, img, props.trackTitle);
      tex.needsUpdate = true;
    };

    if (!props.labelArtwork) {
      loadedArtworkRef.current = { url: null, img: null };
      redraw(null);
      return;
    }

    if (loadedArtworkRef.current.url === props.labelArtwork && loadedArtworkRef.current.img) {
      redraw(loadedArtworkRef.current.img);
      return;
    }

    let cancelled = false;
    const img = new Image();
    if (!props.labelArtwork.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (cancelled) return;
      loadedArtworkRef.current = { url: props.labelArtwork, img };
      redraw(img);
    };
    img.onerror = () => {
      if (cancelled) return;
      loadedArtworkRef.current = { url: props.labelArtwork, img: null };
      redraw(null);
    };
    img.src = props.labelArtwork;

    return () => {
      cancelled = true;
    };
  }, [props.labelArtwork, props.accentColor, props.rpm, props.trackTitle]);

  // Update dynamic accent lighting color
  useEffect(() => {
    const col = new THREE.Color(props.accentColor);
    if (accentLightRef.current) accentLightRef.current.color.copy(col);
    if (stylusGlowMatRef.current) {
      stylusGlowMatRef.current.emissive.copy(col);
    }
  }, [props.accentColor]);

  const handleResetView = () => {
    orbitOffsetRef.current = { yaw: 0, pitch: 0 };
    zoomFactorRef.current = 1.0;
    setUserOrbited(false);
    setCameraMode("studio");
  };

  const handleAdjustZoom = (factor: number) => {
    zoomFactorRef.current = Math.max(0.58, Math.min(1.38, zoomFactorRef.current * factor));
    setUserOrbited(true);
  };

  return (
    <div className="relative w-full select-none">
      {/* Full Edge-to-Edge Interactive 3D WebGL PBR Studio Stage (zero inner clipping box!) */}
      <div
        ref={mountRef}
        className={`relative h-[430px] w-full sm:h-[490px] lg:h-[540px] xl:h-[580px] ${
          hoveredControl ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
        }`}
        title="Glisse librement à 360° • Ctrl + Molette pour zoomer • Clique sur START/STOP ou 33/45"
      />

      {/* Minimal Top-Right Camera Angle & Zoom Controls */}
      <div className="absolute right-4 top-4 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleAdjustZoom(0.86)}
          title="Zoomer (ou Ctrl + Molette)"
          className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:bg-black/65 hover:text-white"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => handleAdjustZoom(1.16)}
          title="Dézoomer (ou Ctrl + Molette)"
          className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:bg-black/65 hover:text-white"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            zoomFactorRef.current = 1.0;
            orbitOffsetRef.current = { yaw: 0, pitch: 0 };
            setCameraMode((m) => (m === "studio" ? "closeup" : "studio"));
          }}
          title={
            cameraMode === "studio"
              ? "Zoomer en gros plan sur le bras métallique et la tête de lecture 3D"
              : "Revenir à la vue Studio complète"
          }
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold backdrop-blur-md transition ${
            cameraMode === "closeup"
              ? "border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-lg shadow-amber-500/15"
              : "border-white/12 bg-black/45 text-slate-300 hover:border-white/25 hover:bg-black/65 hover:text-white"
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>{cameraMode === "closeup" ? "Vue Studio" : "Gros plan Bras"}</span>
        </button>

        {(userOrbited || cameraMode === "closeup") && (
          <button
            type="button"
            onClick={handleResetView}
            title="Recentrer la caméra 3D"
            className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:bg-black/65 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Subtle Bottom-Left Hint / Direct Deck Speed Pill */}
      <div className="pointer-events-none absolute bottom-3 left-4 z-20 flex items-center gap-2">
        <div className="pointer-events-auto flex overflow-hidden rounded-lg border border-white/12 bg-black/50 backdrop-blur-md">
          <button
            type="button"
            onClick={() => props.onSelectRpm(33)}
            className={`px-2 py-1 text-[9px] font-black tracking-wider transition ${
              props.rpm === 33
                ? "bg-amber-400/25 text-amber-200"
                : "text-slate-400 hover:text-white"
            }`}
          >
            33⅓
          </button>
          <button
            type="button"
            onClick={() => props.onSelectRpm(45)}
            className={`border-l border-white/10 px-2 py-1 text-[9px] font-black tracking-wider transition ${
              props.rpm === 45
                ? "bg-amber-400/25 text-amber-200"
                : "text-slate-400 hover:text-white"
            }`}
          >
            45
          </button>
        </div>
        <span className="hidden text-[10px] font-medium text-slate-400/80 sm:inline">
          Glisse à 360° pour inspecter la platine • Ctrl + Molette pour zoomer
        </span>
      </div>
    </div>
  );
}
