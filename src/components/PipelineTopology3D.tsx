import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ArrowLeft, ChevronDown, ChevronUp, Eye, Layers, RotateCcw } from 'lucide-react';
import type { DeploymentStatusResponse, GitHubStatusResponse, JenkinsStatusResponse, ThemePreset } from '../types/devops';

export type CameraFocusId = 'overview' | 'github' | 'jenkins' | 'windows';

interface PipelineTopology3DProps {
  github: GitHubStatusResponse | null;
  jenkins: JenkinsStatusResponse | null;
  deployments: DeploymentStatusResponse | null;
  theme: ThemePreset;
  onExit: () => void;
  onNavigateTab: (tab: 'github' | 'jenkins' | 'deployments') => void;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _mat4 = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

const CAMERA_PRESETS: Record<CameraFocusId, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  overview: { pos: [0, 7.2, 14.2], target: [0, 1.3, 0], label: 'Overview' },
  github: { pos: [-5.6, 3.6, 5.4], target: [-5.6, 1.4, 0], label: 'GitHub Node' },
  jenkins: { pos: [0, 3.8, 5.6], target: [0, 1.5, 0], label: 'Jenkins Core' },
  windows: { pos: [5.6, 3.7, 5.5], target: [5.6, 1.5, 0], label: 'Windows Host' },
};

function createProceduralBrushedTexture(baseHex: string, lineHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 1;
  for (let y = 0; y < 512; y += 2) {
    ctx.globalAlpha = 0.04 + ((y * 17) % 10) * 0.008;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createFloorGridTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isDark ? '#0c0c10' : '#eceef2';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBeveledHexShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function makeGearShape(teeth: number, innerR: number, outerR: number): THREE.Shape {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / (teeth * 2);
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a0 = i * step;
    const a1 = a0 + step * 0.65;
    if (i === 0) shape.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    else shape.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    shape.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR * 0.42, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

export function PipelineTopology3D({
  github,
  jenkins,
  deployments,
  theme,
  onExit,
  onNavigateTab,
}: PipelineTopology3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [focusId, setFocusId] = useState<CameraFocusId>('overview');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const focusTargetRef = useRef<CameraFocusId | null>(null);
  const explodeTargetRef = useRef(0);
  const statusRef = useRef({ github, jenkins, deployments, theme });

  useEffect(() => {
    statusRef.current = { github, jenkins, deployments, theme };
  }, [github, jenkins, deployments, theme]);

  useEffect(() => {
    explodeTargetRef.current = explodeFactor;
  }, [explodeFactor]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectPreset = (id: CameraFocusId) => {
    setFocusId(id);
    focusTargetRef.current = id;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isDark = theme.endsWith('dark');
    const isGold = theme.startsWith('gold');
    const accentHex = isGold ? 0xd4af37 : 0xdc2626;
    const bgHex = isDark ? 0x09090b : 0xe8eaef;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.024);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 120);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.addEventListener('start', () => {
      focusTargetRef.current = null;
    });

    // 3-Point Studio Rig + Hemisphere Fill
    const hemi = new THREE.HemisphereLight(0x88aadd, isDark ? 0x16161c : 0x444854, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(7, 13, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffcfb3, 0.75);
    rimLight.position.set(-8, 6, -9);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.5, 14, 3);
      softbox.position.set(0, 7.5, 0);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    // Procedural Textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createFloorGridTexture(isDark);
    floorTex.anisotropy = maxAniso;

    const metalTex = createProceduralBrushedTexture(isDark ? '#27272a' : '#d4d4d8', isDark ? '#52525b' : '#a1a1aa');
    metalTex.anisotropy = maxAniso;

    const shadowTex = createContactShadowTexture();

    // Ground Plane
    const floorGeo = new THREE.PlaneGeometry(80, 80);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.85,
      metalness: 0.15,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Instanced Floor Matrix Pips (>20 repeated items -> InstancedMesh)
    const pipGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.02, 8);
    const pipMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x3f3f46 : 0x94a3b8,
      roughness: 0.4,
      metalness: 0.7,
    });
    const gridCount = 11 * 11;
    const gridInst = new THREE.InstancedMesh(pipGeo, pipMat, gridCount);
    let idx = 0;
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        _vec3A.set(gx * 2, 0.01, gz * 2);
        _mat4.compose(_vec3A, _quat.identity(), _scale);
        gridInst.setMatrixAt(idx++, _mat4);
      }
    }
    gridInst.instanceMatrix.needsUpdate = true;
    gridInst.computeBoundingSphere();
    scene.add(gridInst);

    // Shared Materials (varied roughness & metalness across adjacent parts)
    const darkMatteMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x18181b : 0x27272a,
      roughness: 0.78,
      metalness: 0.18,
    });
    const brushedSteelMat = new THREE.MeshPhysicalMaterial({
      map: metalTex,
      color: isDark ? 0x9ca3af : 0x71717a,
      roughness: 0.28,
      metalness: 0.88,
      anisotropy: 0.8,
    });
    const accentMetalMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      roughness: 0.18,
      metalness: 0.92,
      anisotropy: 0.75,
      clearcoat: 0.6,
    });
    const glassDomeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef6ff,
      metalness: 0.0,
      roughness: 0.06,
      transmission: isSoftwareGl ? 0 : 0.86,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 1.0,
      ior: 1.52,
      thickness: 0.8,
      clearcoat: 1.0,
      depthWrite: false,
    });

    const githubStatusMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.4,
    });
    const jenkinsStatusMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.4,
    });
    const windowsStatusMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      emissive: 0xeab308,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.4,
    });

    const shadowPlaneGeo = new THREE.PlaneGeometry(4.4, 4.4);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });

    // Helper to track explodable parts (mesh, baseY, explodeOffsetY)
    const explodableParts: Array<{ obj: THREE.Object3D; baseY: number; deltaY: number }> = [];
    const clickableMeshes: THREE.Object3D[] = [];

    // =========================================================================
    // 1. GITHUB SOURCE REPOSITORY STATION (Composite 6-Part Group)
    // =========================================================================
    const githubGroup = new THREE.Group();
    githubGroup.position.set(-5.6, 0, 0);
    scene.add(githubGroup);

    const ghShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    ghShadow.position.y = 0.015;
    githubGroup.add(ghShadow);

    const ghPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.72, 0.34, 8), darkMatteMat);
    ghPlinth.position.y = 0.17;
    ghPlinth.castShadow = true;
    ghPlinth.receiveShadow = true;
    githubGroup.add(ghPlinth);

    const ghCollarGeo = new THREE.ExtrudeGeometry(makeBeveledHexShape(1.18), {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 3,
    });
    ghCollarGeo.rotateX(-Math.PI / 2);
    const ghCollar = new THREE.Mesh(ghCollarGeo, brushedSteelMat);
    ghCollar.position.y = 0.35;
    ghCollar.castShadow = true;
    githubGroup.add(ghCollar);
    explodableParts.push({ obj: ghCollar, baseY: 0.35, deltaY: 0.35 });

    const ghCoreGeo = new THREE.ExtrudeGeometry(makeBeveledHexShape(0.84), {
      depth: 1.45,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    ghCoreGeo.rotateX(-Math.PI / 2);
    const ghCore = new THREE.Mesh(ghCoreGeo, darkMatteMat);
    ghCore.position.y = 0.62;
    ghCore.castShadow = true;
    ghCore.userData.station = 'github';
    githubGroup.add(ghCore);
    clickableMeshes.push(ghCore);
    explodableParts.push({ obj: ghCore, baseY: 0.62, deltaY: 0.85 });

    const ghOrbitalRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.055, 16, 48), accentMetalMat);
    ghOrbitalRing.position.y = 1.45;
    ghOrbitalRing.rotation.x = Math.PI * 0.38;
    ghOrbitalRing.castShadow = true;
    githubGroup.add(ghOrbitalRing);
    explodableParts.push({ obj: ghOrbitalRing, baseY: 1.45, deltaY: 1.35 });

    const spirePoints = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.38, 0),
      new THREE.Vector2(0.26, 0.28),
      new THREE.Vector2(0.08, 0.72),
      new THREE.Vector2(0.01, 0.85),
    ];
    const ghSpire = new THREE.Mesh(new THREE.LatheGeometry(spirePoints, 24), brushedSteelMat);
    ghSpire.position.y = 2.12;
    ghSpire.castShadow = true;
    githubGroup.add(ghSpire);
    explodableParts.push({ obj: ghSpire, baseY: 2.12, deltaY: 1.8 });

    const ghBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), githubStatusMat);
    ghBeacon.position.y = 3.08;
    githubGroup.add(ghBeacon);
    explodableParts.push({ obj: ghBeacon, baseY: 3.08, deltaY: 2.2 });

    // =========================================================================
    // 2. JENKINS CI/CD ENGINE (Composite 8-Part Group)
    // =========================================================================
    const jenkinsGroup = new THREE.Group();
    jenkinsGroup.position.set(0, 0, 0);
    scene.add(jenkinsGroup);

    const jkShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    jkShadow.position.y = 0.015;
    jenkinsGroup.add(jkShadow);

    const jkBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.92, 0.4, 16), darkMatteMat);
    jkBase.position.y = 0.2;
    jkBase.castShadow = true;
    jkBase.receiveShadow = true;
    jenkinsGroup.add(jkBase);

    const jkTrimRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.06, 16, 48), accentMetalMat);
    jkTrimRing.rotation.x = Math.PI / 2;
    jkTrimRing.position.y = 0.42;
    jenkinsGroup.add(jkTrimRing);
    explodableParts.push({ obj: jkTrimRing, baseY: 0.42, deltaY: 0.28 });

    const jkStanchionGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.35, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const stanchion = new THREE.Mesh(jkStanchionGeo, brushedSteelMat);
      stanchion.position.set(Math.cos(a) * 1.28, 1.08, Math.sin(a) * 1.28);
      stanchion.castShadow = true;
      jenkinsGroup.add(stanchion);
      explodableParts.push({ obj: stanchion, baseY: 1.08, deltaY: 0.65 });
    }

    // Turbine Rotor Assembly (Spindle + Beveled Gear)
    const turbineGroup = new THREE.Group();
    turbineGroup.position.y = 1.05;
    jenkinsGroup.add(turbineGroup);
    explodableParts.push({ obj: turbineGroup, baseY: 1.05, deltaY: 1.05 });

    const gearGeo = new THREE.ExtrudeGeometry(makeGearShape(10, 0.72, 0.98), {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    gearGeo.rotateX(-Math.PI / 2);
    const jkGear = new THREE.Mesh(gearGeo, accentMetalMat);
    jkGear.position.y = -0.11;
    jkGear.castShadow = true;
    turbineGroup.add(jkGear);

    const spindlePts = [
      new THREE.Vector2(0.01, -0.45),
      new THREE.Vector2(0.32, -0.4),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.36, 0.32),
      new THREE.Vector2(0.14, 0.65),
      new THREE.Vector2(0.01, 0.72),
    ];
    const jkSpindle = new THREE.Mesh(new THREE.LatheGeometry(spindlePts, 28), brushedSteelMat);
    jkSpindle.castShadow = true;
    turbineGroup.add(jkSpindle);

    const jkCoreGlow = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 16, 36), jenkinsStatusMat);
    jkCoreGlow.rotation.x = Math.PI / 2;
    jkCoreGlow.position.y = 0.25;
    turbineGroup.add(jkCoreGlow);

    // Optical Glass Inspection Dome + Crown Cap
    const jkDome = new THREE.Mesh(new THREE.SphereGeometry(1.16, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), glassDomeMat);
    jkDome.position.y = 1.15;
    jkDome.renderOrder = 2;
    jkDome.userData.station = 'jenkins';
    jenkinsGroup.add(jkDome);
    clickableMeshes.push(jkDome);
    explodableParts.push({ obj: jkDome, baseY: 1.15, deltaY: 1.65 });

    const jkCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 0.24, 16), darkMatteMat);
    jkCrown.position.y = 2.28;
    jkCrown.castShadow = true;
    jenkinsGroup.add(jkCrown);
    explodableParts.push({ obj: jkCrown, baseY: 2.28, deltaY: 2.15 });

    // =========================================================================
    // 3. LOCAL WINDOWS HOST SERVER (Composite 7-Part Group)
    // =========================================================================
    const windowsGroup = new THREE.Group();
    windowsGroup.position.set(5.6, 0, 0);
    scene.add(windowsGroup);

    const winShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    winShadow.position.y = 0.015;
    windowsGroup.add(winShadow);

    const winBase = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 2.3), darkMatteMat);
    winBase.position.y = 0.14;
    winBase.castShadow = true;
    winBase.receiveShadow = true;
    windowsGroup.add(winBase);

    // 3 Stacked Blade Chassis Modules
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.92, -0.82);
    bladeShape.lineTo(0.92, -0.82);
    bladeShape.lineTo(0.92, 0.82);
    bladeShape.lineTo(-0.92, 0.82);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    bladeGeo.rotateX(-Math.PI / 2);

    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, b === 1 ? brushedSteelMat : darkMatteMat);
      const baseY = 0.32 + b * 0.56;
      blade.position.y = baseY;
      blade.castShadow = true;
      blade.userData.station = 'windows';
      windowsGroup.add(blade);
      clickableMeshes.push(blade);
      explodableParts.push({ obj: blade, baseY, deltaY: 0.45 * (b + 1) });
    }

    const winStatusBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.08), windowsStatusMat);
    winStatusBar.position.set(0, 1.98, 0.86);
    windowsGroup.add(winStatusBar);
    explodableParts.push({ obj: winStatusBar, baseY: 1.98, deltaY: 1.65 });

    const dishPts = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.28, 0.04),
      new THREE.Vector2(0.56, 0.18),
      new THREE.Vector2(0.76, 0.42),
    ];
    const winDish = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 28), brushedSteelMat);
    winDish.position.set(0, 2.08, 0);
    winDish.rotation.x = 0.25;
    winDish.castShadow = true;
    windowsGroup.add(winDish);
    explodableParts.push({ obj: winDish, baseY: 2.08, deltaY: 2.15 });

    // =========================================================================
    // 4. PIPELINE CONDUIT SPLINES & INSTANCED DATA PACKETS
    // =========================================================================
    const curveLeft = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.2, 0.85, 0),
      new THREE.Vector3(-2.8, 1.45, 0.45),
      new THREE.Vector3(-1.55, 0.95, 0),
    ]);
    const curveRight = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.55, 0.95, 0),
      new THREE.Vector3(2.8, 1.45, -0.45),
      new THREE.Vector3(4.2, 0.95, 0),
    ]);

    const conduitGeoL = new THREE.TubeGeometry(curveLeft, 44, 0.08, 12, false);
    const conduitGeoR = new THREE.TubeGeometry(curveRight, 44, 0.08, 12, false);
    const conduitMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x3f3f46 : 0x64748b,
      roughness: 0.35,
      metalness: 0.78,
    });
    const conduitMeshL = new THREE.Mesh(conduitGeoL, conduitMat);
    const conduitMeshR = new THREE.Mesh(conduitGeoR, conduitMat);
    scene.add(conduitMeshL, conduitMeshR);

    const packetCount = 24;
    const packetGeo = new THREE.CapsuleGeometry(0.085, 0.22, 4, 8);
    packetGeo.rotateZ(Math.PI / 2);
    const packetMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.5,
    });
    const packetInst = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
    packetInst.frustumCulled = false;
    scene.add(packetInst);

    // Raycasting for clicking stations directly in 3D space
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const station = hits[0].object.userData.station as CameraFocusId | undefined;
        if (station) selectPreset(station);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize listener
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Continuous Animation Loop with Software-WebGL Pacing
    const clock = new THREE.Clock();
    let currentExplode = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const { github: gh, jenkins: jk, deployments: dep } = statusRef.current;

      // Update live semantic colors on station beacons
      const ghColor = gh?.connected ? 0x22c55e : 0xef4444;
      githubStatusMat.color.setHex(ghColor);
      githubStatusMat.emissive.setHex(ghColor);

      const jkBuilding = Boolean(jk?.stats.buildingCount && jk.stats.buildingCount > 0);
      const jkColor = !jk?.connected ? 0xef4444 : jkBuilding ? 0xeab308 : 0x22c55e;
      jenkinsStatusMat.color.setHex(jkColor);
      jenkinsStatusMat.emissive.setHex(jkColor);

      const winColor = dep?.hasIndexHtml ? 0x22c55e : 0xf59e0b;
      windowsStatusMat.color.setHex(winColor);
      windowsStatusMat.emissive.setHex(winColor);

      // Smooth mechanical rotations
      ghOrbitalRing.rotation.z = elapsed * 0.55;
      ghBeacon.rotation.y = elapsed * 0.9;
      const turbineSpeed = jkBuilding ? 3.2 : jk?.connected ? 1.1 : 0.25;
      turbineGroup.rotation.y += dt * turbineSpeed;

      // Smooth Exploded-View Damping
      currentExplode = THREE.MathUtils.damp(currentExplode, explodeTargetRef.current, 6.5, dt);
      for (let i = 0; i < explodableParts.length; i++) {
        const p = explodableParts[i];
        p.obj.position.y = p.baseY + p.deltaY * currentExplode;
      }

      // Smooth Camera Preset Damping
      const targetPresetId = focusTargetRef.current;
      if (targetPresetId) {
        const preset = CAMERA_PRESETS[targetPresetId];
        const dampLambda = 5.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, preset.pos[0], dampLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, preset.pos[1], dampLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, preset.pos[2], dampLambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, preset.target[0], dampLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, preset.target[1], dampLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, preset.target[2], dampLambda, dt);

        if (
          Math.abs(camera.position.x - preset.pos[0]) < 0.02 &&
          Math.abs(camera.position.y - preset.pos[1]) < 0.02 &&
          Math.abs(camera.position.z - preset.pos[2]) < 0.02
        ) {
          focusTargetRef.current = null;
        }
      }

      controls.update();

      // Update Instanced Data Packets along Left & Right Conduit Curves
      const packetSpeed = jkBuilding ? 0.42 : 0.18;
      const half = packetCount / 2;
      for (let i = 0; i < packetCount; i++) {
        const isLeft = i < half;
        const curve = isLeft ? curveLeft : curveRight;
        const t = ((i % half) / half + elapsed * packetSpeed) % 1;
        curve.getPointAt(t, _vec3A);
        curve.getTangentAt(t, _vec3B);
        _quat.setFromUnitVectors(_up, _vec3B.normalize());
        _scale.setScalar(1);
        _mat4.compose(_vec3A, _quat, _scale);
        packetInst.setMatrixAt(i, _mat4);
      }
      packetInst.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
      floorTex.dispose();
      metalTex.dispose();
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [theme]);

  const activeDetails = (() => {
    if (focusId === 'github') {
      return {
        title: 'GitHub Source Repository',
        subtitle: github?.repo?.fullName || 'Unconfigured Repository',
        metric: github?.headCommit ? `HEAD ${github.headCommit.shortSha} · ${github.branch}` : github?.error || 'Checking status',
        tab: 'github' as const,
      };
    }
    if (focusId === 'jenkins') {
      return {
        title: 'Jenkins CI/CD Automation Core',
        subtitle: jenkins?.connected ? `Jenkins ${jenkins.version || 'Online'} · ${jenkins.jobName}` : 'Jenkins Offline',
        metric: jenkins?.connected
          ? `${jenkins.stats.totalBuilds} builds · ${jenkins.stats.successRate ?? 0}% pass rate`
          : jenkins?.error || 'Start Jenkins container to execute pipelines',
        tab: 'jenkins' as const,
      };
    }
    if (focusId === 'windows') {
      return {
        title: 'Local Windows Host Target',
        subtitle: deployments?.deployDir || './deployed-site',
        metric: deployments?.hasIndexHtml
          ? `${deployments.fileCount} deployed files · ${(deployments.totalBytes / 1024).toFixed(1)} KB`
          : 'No website bundle deployed yet',
        tab: 'deployments' as const,
      };
    }
    return {
      title: 'Automated Deployment Topology',
      subtitle: 'GitHub → Jenkins Docker → Local Host Directory',
      metric: 'Click any 3D station or select a camera focus below',
      tab: null,
    };
  })();

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[var(--bg-canvas)] select-none">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/85 text-white z-30">
          <div className="text-center max-w-md px-6">
            <h2 className="text-xl font-semibold mb-2">WebGL Context Interrupted</h2>
            <p className="text-sm text-zinc-400 mb-4">Your browser temporarily reclaimed the GPU context. Reload or return to the console.</p>
            <button
              onClick={onExit}
              className="px-4 py-2 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700"
            >
              Return to Console
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Navigation & Active Station Readout */}
      <div className="absolute top-5 left-5 z-20 flex flex-col gap-2 max-w-md pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            onClick={onExit}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 bg-zinc-950/90 text-zinc-100 hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Exit 3D View
          </button>
          <span className="text-xs font-mono text-zinc-400 bg-zinc-950/85 border border-white/10 px-3 py-2 rounded-lg whitespace-nowrap">
            Drag to Orbit · Scroll to Zoom · Click Station
          </span>
        </div>

        <div className="px-4 py-3 rounded-lg border border-white/12 bg-zinc-950/90 text-zinc-100">
          <div className="text-sm font-semibold font-display">{activeDetails.title}</div>
          <div className="text-xs text-zinc-400 font-mono mt-0.5 truncate">{activeDetails.subtitle}</div>
          <div className="text-xs text-zinc-300 mt-1.5 flex items-center justify-between gap-3">
            <span className="truncate">{activeDetails.metric}</span>
            {activeDetails.tab && (
              <button
                onClick={() => onNavigateTab(activeDetails.tab!)}
                className="text-xs font-medium text-red-400 hover:text-red-300 whitespace-nowrap shrink-0 underline underline-offset-4"
              >
                Inspect Module
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (No backdrop-filter over WebGL) */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-20 w-[min(900px,94vw)] transition-transform duration-300 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%+20px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-2">
          <button
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-t-md border border-b-0 border-white/15 bg-zinc-950/95 text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
          </button>
        </div>

        <div className="px-4 py-3 rounded-xl border border-white/15 bg-zinc-950/95 text-zinc-100 flex flex-wrap items-center justify-between gap-4">
          {/* Camera Focus Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-xs text-zinc-400 mr-1.5 whitespace-nowrap">
              <Eye className="w-3.5 h-3.5" />
              Camera
            </span>
            {(Object.keys(CAMERA_PRESETS) as CameraFocusId[]).map((id) => (
              <button
                key={id}
                onClick={() => selectPreset(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  focusId === id
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-white/10'
                }`}
              >
                {CAMERA_PRESETS[id].label}
              </button>
            ))}
          </div>

          {/* Exploded Assembly Slider */}
          <div className="flex items-center gap-3">
            <label htmlFor="explode-range" className="inline-flex items-center gap-1.5 text-xs text-zinc-300 whitespace-nowrap">
              <Layers className="w-3.5 h-3.5" />
              Explode Assembly
            </label>
            <input
              id="explode-range"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              className="w-28 accent-[var(--accent)] cursor-pointer"
            />
            <span className="text-xs font-mono tabular-nums text-zinc-400 w-10 text-right">
              {Math.round(explodeFactor * 100)}%
            </span>
            <button
              onClick={() => {
                setExplodeFactor(0);
                selectPreset('overview');
              }}
              title="Reset camera and assembly"
              className="p-1.5 rounded-md bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white hover:bg-zinc-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsed Dock Restore Button */}
      {dockCollapsed && (
        <button
          onClick={() => setDockCollapsed(false)}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-white/15 bg-zinc-950/95 text-zinc-200 hover:text-white transition-colors whitespace-nowrap"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          Show 3D Controls (H)
        </button>
      )}
    </div>
  );
}
