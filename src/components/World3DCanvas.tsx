import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WorldHealthVitality } from '../utils/worldVitality';

export type CameraPreset = 'overview' | 'canopy' | 'forest' | 'sky';

export interface WorldLandmarkInfo {
  name: string;
  unlockDay: number;
  description: string;
}

interface World3DCanvasProps {
  worldDay: number; // 0..365 strictly driven by daily task streak
  todayTasksDone: number; // number of completed tasks today -> lotus blossoms & lantern glow
  vitality: WorldHealthVitality; // live Health & Fitness telemetry
  cameraPreset: CameraPreset;
  collapseActive?: boolean;
  collapseTriggerKey?: number;
  onSelectLandmark?: (info: WorldLandmarkInfo | null) => void;
}

// Pre-allocated math helpers (zero GC in render loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _ashColor = new THREE.Color(0x3f3a3c);
const _healthyCanopyColor = new THREE.Color(0x10b981);
const _magicCanopyColor = new THREE.Color(0x14b8a6);
const _targetCamPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _mouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function groundHeightAt(x: number, z: number): number {
  const r = Math.sqrt(x * x + z * z);
  const centralMound = Math.exp(-(r * r) / 48) * 1.15;
  const hills =
    Math.sin(x * 0.14) * Math.cos(z * 0.14) * 0.85 +
    Math.sin(x * 0.07 + 1.2) * 0.6;
  const riverZ = Math.sin(x * 0.14) * 3.6 - 5.2;
  const distToRiver = Math.abs(z - riverZ);
  const riverCarve =
    distToRiver < 2.4 ? -Math.cos((distToRiver / 2.4) * (Math.PI / 2)) * 0.95 : 0;
  const outerRim = r > 22 ? Math.pow((r - 22) / 10, 1.5) * 1.8 : 0;
  return centralMound + hills * (r < 4 ? 0.25 : 0.8) + riverCarve + outerRim;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getPresetTargets(preset: CameraPreset): { pos: THREE.Vector3; look: THREE.Vector3 } {
  switch (preset) {
    case 'canopy':
      return { pos: new THREE.Vector3(6.8, 6.6, 8.8), look: new THREE.Vector3(0, 3.8, 0) };
    case 'forest':
      return { pos: new THREE.Vector3(-8.4, 2.7, 9.6), look: new THREE.Vector3(0, 1.9, -2.5) };
    case 'sky':
      return { pos: new THREE.Vector3(17.5, 14.2, 20.5), look: new THREE.Vector3(0, 5.6, 0) };
    case 'overview':
    default:
      return { pos: new THREE.Vector3(13.8, 8.8, 16.8), look: new THREE.Vector3(0, 2.3, 0) };
  }
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function World3DCanvas({
  worldDay,
  todayTasksDone,
  vitality,
  cameraPreset,
  collapseActive = false,
  collapseTriggerKey = 0,
  onSelectLandmark,
}: World3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldDayRef = useRef(worldDay);
  worldDayRef.current = worldDay;
  const todayTasksDoneRef = useRef(todayTasksDone);
  todayTasksDoneRef.current = todayTasksDone;
  const vitalityRef = useRef(vitality);
  vitalityRef.current = vitality;
  const collapseActiveRef = useRef(collapseActive);
  collapseActiveRef.current = collapseActive;
  const collapseSeqRef = useRef<{ playing: boolean; timer: number; lastKey: number }>({
    playing: Boolean(collapseActive),
    timer: 0,
    lastKey: collapseTriggerKey,
  });
  const onSelectRef = useRef(onSelectLandmark);
  onSelectRef.current = onSelectLandmark;

  const cameraMoveRef = useRef<{ active: boolean; preset: CameraPreset }>({
    active: false,
    preset: cameraPreset,
  });

  useEffect(() => {
    cameraMoveRef.current = { active: true, preset: cameraPreset };
  }, [cameraPreset]);

  useEffect(() => {
    if (collapseActive || collapseTriggerKey !== collapseSeqRef.current.lastKey) {
      collapseSeqRef.current.lastKey = collapseTriggerKey;
      if (collapseActive || collapseTriggerKey > 0) {
        collapseSeqRef.current.playing = true;
        collapseSeqRef.current.timer = 0;
      }
    }
  }, [collapseActive, collapseTriggerKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(120, container.clientWidth);
    const height = Math.max(100, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060A14');
    scene.fog = new THREE.FogExp2('#060C18', 0.0155);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 220);
    const initial = getPresetTargets(cameraPreset);
    camera.position.copy(initial.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(initial.look);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 44;
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.minPolarAngle = 0.14;
    controls.addEventListener('start', () => {
      cameraMoveRef.current.active = false;
    });

    // 3-Point Warm/Cool Atmospheric Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.84);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.95);
    sunLight.position.set(16, 25, 14);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 62;
      const d = 22;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.82);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    const coreGlowLight = new THREE.PointLight(0xfbbf24, 1.8, 24, 1.5);
    coreGlowLight.position.set(0, 2.8, 0);
    scene.add(coreGlowLight);

    const disposables: Array<{ dispose: () => void }> = [envTexture];
    const clickables: THREE.Object3D[] = [];
    const registerClickable = (obj: THREE.Object3D, info: WorldLandmarkInfo) => {
      obj.userData.landmark = info;
      clickables.push(obj);
    };

    // 1. Gradient Sky Dome + Starfield + Celestial Backdrop Moon & Drifting Clouds
    const skyGeo = new THREE.SphereGeometry(115, 32, 22);
    const skyPos = skyGeo.attributes.position;
    const skyCols = new Float32Array(skyPos.count * 3);
    for (let i = 0; i < skyPos.count; i++) {
      const y = skyPos.getY(i);
      const t = THREE.MathUtils.clamp((y + 12) / 96, 0, 1);
      _color.setRGB(
        THREE.MathUtils.lerp(0.06, 0.014, t),
        THREE.MathUtils.lerp(0.13, 0.028, t),
        THREE.MathUtils.lerp(0.24, 0.09, t)
      );
      skyCols[i * 3] = _color.r;
      skyCols[i * 3 + 1] = _color.g;
      skyCols[i * 3 + 2] = _color.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCols, 3));
    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));
    disposables.push(skyGeo, skyMat);

    // Overhead Starfield Dome (380 stars)
    const STAR_COUNT = 380;
    const starPos = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = seededRand(i * 3) * Math.PI * 2;
      const phi = seededRand(i * 7 + 2) * Math.PI * 0.45;
      const r = 92;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 4;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.45,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.88,
      fog: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
    disposables.push(starGeo, starMat);

    // Distant Great Moon & Corona Backdrop
    const moonBackdropGroup = new THREE.Group();
    moonBackdropGroup.position.set(-28, 30, -52);
    const bigMoonGeo = new THREE.SphereGeometry(5.2, 24, 24);
    const bigMoonMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false });
    const bigMoon = new THREE.Mesh(bigMoonGeo, bigMoonMat);
    const moonGlowGeo = new THREE.RingGeometry(5.4, 8.6, 36);
    const moonGlowMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const moonGlow = new THREE.Mesh(moonGlowGeo, moonGlowMat);
    moonGlow.lookAt(0, 0, 1);
    moonBackdropGroup.add(bigMoon, moonGlow);
    scene.add(moonBackdropGroup);
    disposables.push(bigMoonGeo, bigMoonMat, moonGlowGeo, moonGlowMat);

    // Drifting Volumetric Clouds across the Backdrop Horizon
    const cloudGroup = new THREE.Group();
    const cloudPuffGeo = new THREE.SphereGeometry(1, 10, 8);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      emissive: 0x1e293b,
      emissiveIntensity: 0.45,
      roughness: 0.95,
      transparent: true,
      opacity: 0.42,
    });
    const cloudClusters: Array<{ group: THREE.Group; baseAng: number; rad: number; y: number; speed: number }> = [];
    for (let c = 0; c < 8; c++) {
      const cl = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(cloudPuffGeo, cloudMat);
        puff.position.set((p - 1.5) * 1.4, (p % 2) * 0.45, seededRand(c * 13 + p) * 0.8);
        puff.scale.set(1.8 + (p === 1 || p === 2 ? 0.8 : 0), 0.72, 1.25);
        cl.add(puff);
      }
      const ang = (c / 8) * Math.PI * 2;
      const rad = 36 + seededRand(c * 17) * 14;
      const y = 14 + seededRand(c * 23) * 8;
      cl.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      cloudGroup.add(cl);
      cloudClusters.push({ group: cl, baseAng: ang, rad, y, speed: 0.018 + seededRand(c * 29) * 0.015 });
    }
    scene.add(cloudGroup);
    disposables.push(cloudPuffGeo, cloudMat);

    // 2. Terrain Mesh with Dynamic Vertex Colors
    const terrainGeo = new THREE.PlaneGeometry(92, 92, 74, 74);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    const terrainColors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      posAttr.setY(i, groundHeightAt(x, z));
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);
    disposables.push(terrainGeo, terrainMat);

    const updateTerrainColors = (day: number) => {
      const colAttr = terrainGeo.attributes.color as THREE.BufferAttribute;
      const isAsh = day === 0;
      const lushFactor = Math.min(1, day / 70);
      const magicFactor = Math.max(0, Math.min(1, (day - 75) / 140));

      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        const y = posAttr.getY(i);
        const r = Math.sqrt(x * x + z * z);

        if (isAsh) {
          const ember = r < 2.4 ? 0.14 : 0.0;
          _color.setRGB(0.08 + ember, 0.06, 0.08);
        } else {
          const soilR = THREE.MathUtils.lerp(0.11, 0.05, lushFactor);
          const soilG = THREE.MathUtils.lerp(0.10, 0.27, lushFactor) + magicFactor * 0.05;
          const soilB = THREE.MathUtils.lerp(0.08, 0.15, lushFactor) + magicFactor * 0.14;
          const heightTint = THREE.MathUtils.clamp((y - 0.5) * 0.045, -0.04, 0.1);
          _color.setRGB(
            Math.max(0.04, soilR + heightTint),
            Math.max(0.05, soilG + heightTint),
            Math.max(0.05, soilB + heightTint)
          );
        }
        colAttr.setXYZ(i, _color.r, _color.g, _color.b);
      }
      colAttr.needsUpdate = true;
    };

    // 3. Multi-Ring Distant Alpine Mountains & Valley Crags
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x172236,
      roughness: 0.92,
      metalness: 0.05,
      flatShading: true,
    });
    const innerCrags = new THREE.InstancedMesh(rockGeo, rockMat, 30);
    for (let i = 0; i < 30; i++) {
      const ang = (i / 30) * Math.PI * 2 + seededRand(i) * 0.14;
      const rad = 28 + seededRand(i + 50) * 7;
      const mx = Math.cos(ang) * rad;
      const mz = Math.sin(ang) * rad;
      const my = groundHeightAt(mx, mz) - 0.5;
      _dummy.position.set(mx, my, mz);
      _dummy.rotation.set(seededRand(i) * 0.3, seededRand(i + 9) * Math.PI, 0);
      _dummy.scale.set(
        3.5 + seededRand(i + 20) * 2.8,
        4.4 + seededRand(i + 30) * 5.6,
        3.5 + seededRand(i + 40) * 2.8
      );
      _dummy.updateMatrix();
      innerCrags.setMatrixAt(i, _dummy.matrix);
    }
    innerCrags.instanceMatrix.needsUpdate = true;
    innerCrags.computeBoundingSphere();

    // Outer Alpine Ridge Peaks
    const peakGeo = new THREE.ConeGeometry(1, 1.8, 5);
    const peakMat = new THREE.MeshStandardMaterial({
      color: 0x0f1a2d,
      roughness: 0.95,
      flatShading: true,
    });
    const outerPeaks = new THREE.InstancedMesh(peakGeo, peakMat, 36);
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + seededRand(i * 3) * 0.1;
      const rad = 43 + seededRand(i + 90) * 11;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      _dummy.position.set(px, 3.2, pz);
      _dummy.rotation.set(0, seededRand(i * 5) * Math.PI, 0);
      _dummy.scale.set(5.5 + seededRand(i * 7) * 4.5, 6.5 + seededRand(i * 11) * 7.5, 5.5 + seededRand(i * 13) * 4.5);
      _dummy.updateMatrix();
      outerPeaks.setMatrixAt(i, _dummy.matrix);
    }
    outerPeaks.instanceMatrix.needsUpdate = true;
    outerPeaks.computeBoundingSphere();
    scene.add(innerCrags, outerPeaks);
    disposables.push(rockGeo, rockMat, peakGeo, peakMat);

    // Drifting Valley Mist Ring
    const mistRingGeo = new THREE.TorusGeometry(21, 1.35, 8, 48);
    mistRingGeo.rotateX(Math.PI / 2);
    const mistRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const mistRing = new THREE.Mesh(mistRingGeo, mistRingMat);
    mistRing.position.y = 1.6;
    scene.add(mistRing);
    disposables.push(mistRingGeo, mistRingMat);

    // 4. Crystal Brook (Day 13+), Wooden Lantern Footbridge (Day 22+), & Stepping Stones
    const riverPoints: THREE.Vector3[] = [];
    for (let x = -29; x <= 29; x += 2) {
      const z = Math.sin(x * 0.14) * 3.6 - 5.2;
      const y = groundHeightAt(x, z) + 0.18;
      riverPoints.push(new THREE.Vector3(x, y, z));
    }
    const riverCurve = new THREE.CatmullRomCurve3(riverPoints);
    const riverGeo = new THREE.TubeGeometry(riverCurve, 72, 1.02, 8, false);
    riverGeo.scale(1, 0.16, 1);
    const riverMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    const riverMesh = new THREE.Mesh(riverGeo, riverMat);
    scene.add(riverMesh);
    registerClickable(riverMesh, {
      name: 'Crystal Brook',
      unlockDay: 13,
      description: 'Carved across the valley at Day 13; sparkles brighter with workouts and today’s lotus blooms.',
    });
    disposables.push(riverGeo, riverMat);

    // Wooden Lantern Footbridge (Day 22+)
    const bridgeGroup = new THREE.Group();
    const bridgeX = 1.8;
    const bridgeZ = Math.sin(bridgeX * 0.14) * 3.6 - 5.2;
    bridgeGroup.position.set(bridgeX, groundHeightAt(bridgeX, bridgeZ) + 0.45, bridgeZ);
    bridgeGroup.rotation.y = -0.14;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.86 });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    const plankGeo = new THREE.BoxGeometry(1.45, 0.1, 0.34);
    for (let p = -4; p <= 4; p++) {
      const plank = new THREE.Mesh(plankGeo, woodMat);
      const arcY = Math.cos((p / 4.5) * (Math.PI / 2)) * 0.4;
      plank.position.set(0, arcY, p * 0.42);
      plank.rotation.x = -p * 0.05;
      plank.castShadow = true;
      bridgeGroup.add(plank);
    }
    const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.08, 6);
    const lanternGeo = new THREE.OctahedronGeometry(0.15, 0);
    for (const sx of [-0.7, 0.7]) {
      for (const sz of [-1.5, 1.5]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(sx, 0.56, sz);
        bridgeGroup.add(post);
        if (sz === 1.5 || sz === -1.5) {
          const lant = new THREE.Mesh(lanternGeo, lanternGlassMat);
          lant.position.set(sx, 1.16, sz);
          bridgeGroup.add(lant);
        }
      }
    }
    scene.add(bridgeGroup);
    registerClickable(bridgeGroup, {
      name: 'Lantern Footbridge',
      unlockDay: 22,
      description: 'Crossed by the Keeper and Spirit Fox along the valley path from Day 22 onward.',
    });
    disposables.push(woodMat, lanternGlassMat, plankGeo, postGeo, lanternGeo);

    // 5. Vitality Sanctuary Braziers (lit by Health & Fitness workouts!) + Stepping Stones
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.12 });
    const brazierGroup = new THREE.Group();
    const brazierBowlGeo = new THREE.CylinderGeometry(0.28, 0.18, 0.48, 8);
    const flameGeo = new THREE.ConeGeometry(0.18, 0.52, 7);
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const flameMeshes: THREE.Mesh[] = [];
    const brazierOffsets = [
      [-2.35, 2.0],
      [2.35, 2.0],
      [-2.35, -2.0],
      [2.35, -2.0],
    ];
    for (const [bx, bz] of brazierOffsets) {
      const by = groundHeightAt(bx, bz);
      const pillar = new THREE.Group();
      pillar.position.set(bx, by, bz);
      const pedestal = new THREE.Mesh(brazierBowlGeo, stoneMat);
      pedestal.position.y = 0.24;
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 0.68;
      pillar.add(pedestal, flame);
      brazierGroup.add(pillar);
      flameMeshes.push(flame);
    }
    scene.add(brazierGroup);
    registerClickable(brazierGroup, {
      name: 'Vitality Sanctuary Braziers',
      unlockDay: 4,
      description: 'Ignited by your Workouts & Physical Training logs in Health & Fitness.',
    });
    disposables.push(stoneMat, brazierBowlGeo, flameGeo, flameMat);

    // Today's Luminous Lotus Blooms along the Brook (reflects todayTasksDone!)
    const lotusGroup = new THREE.Group();
    const lotusPadGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.03, 12);
    const lotusPadMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.65 });
    const lotusFlowerGeo = new THREE.OctahedronGeometry(0.17, 1);
    const lotusFlowerMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    const lotusNodes: Array<{ group: THREE.Group; baseY: number }> = [];
    for (let i = 0; i < 6; i++) {
      const lx = -6 + i * 2.5;
      const lz = Math.sin(lx * 0.14) * 3.6 - 5.2;
      const ly = groundHeightAt(lx, lz) + 0.35;
      const g = new THREE.Group();
      g.position.set(lx, ly, lz);
      const pad = new THREE.Mesh(lotusPadGeo, lotusPadMat);
      const fl = new THREE.Mesh(lotusFlowerGeo, lotusFlowerMat);
      fl.position.y = 0.14;
      g.add(pad, fl);
      lotusGroup.add(g);
      lotusNodes.push({ group: g, baseY: ly });
    }
    scene.add(lotusGroup);
    disposables.push(lotusPadGeo, lotusPadMat, lotusFlowerGeo, lotusFlowerMat);

    // 6. Day 0 Dormant Seed Crater
    const centerY = groundHeightAt(0, 0);
    const collapsedGroup = new THREE.Group();
    collapsedGroup.position.set(0, centerY, 0);
    const craterGeo = new THREE.TorusGeometry(1.2, 0.18, 8, 22);
    craterGeo.rotateX(Math.PI / 2);
    const craterMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 });
    collapsedGroup.add(new THREE.Mesh(craterGeo, craterMat));
    const huskGeo = new THREE.OctahedronGeometry(0.32, 1);
    const huskMat = new THREE.MeshStandardMaterial({
      color: 0x44403c,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.6,
      roughness: 0.8,
    });
    const huskMesh = new THREE.Mesh(huskGeo, huskMat);
    huskMesh.position.y = 0.24;
    collapsedGroup.add(huskMesh);
    scene.add(collapsedGroup);
    registerClickable(collapsedGroup, {
      name: 'Dormant Seed Crater',
      unlockDay: 0,
      description: 'Streak collapsed. Complete a daily task to plant a new Seed (Day 1).',
    });
    disposables.push(craterGeo, craterMat, huskGeo, huskMat);

    // 7. Stage 1: Primordial Seed & Twin Sprout (Days 1..3)
    const sproutGroup = new THREE.Group();
    sproutGroup.position.set(0, centerY, 0);
    const seedCoreGeo = new THREE.SphereGeometry(0.28, 16, 16);
    seedCoreGeo.scale(1, 1.35, 1);
    const seedCoreMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.3,
      metalness: 0.4,
    });
    const seedCore = new THREE.Mesh(seedCoreGeo, seedCoreMat);
    seedCore.position.y = 0.22;
    sproutGroup.add(seedCore);
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.25, 0),
      new THREE.Vector3(0.06, 0.78, 0.03),
      new THREE.Vector3(0, 1.32, 0),
    ]);
    const stemGeo = new THREE.TubeGeometry(stemCurve, 12, 0.055, 8, false);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.5 });
    sproutGroup.add(new THREE.Mesh(stemGeo, stemMat));
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.28, 0.16, 0.56, 0);
    leafShape.quadraticCurveTo(0.28, -0.16, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x15803d,
      emissiveIntensity: 0.32,
      roughness: 0.42,
    });
    const leafL = new THREE.Mesh(leafGeo, leafMat);
    leafL.position.set(0, 1.24, 0);
    leafL.rotation.set(0.2, 0.3, 0.35);
    const leafR = new THREE.Mesh(leafGeo, leafMat);
    leafR.position.set(0, 1.2, 0);
    leafR.rotation.set(-0.2, Math.PI - 0.3, 0.35);
    sproutGroup.add(leafL, leafR);
    scene.add(sproutGroup);
    registerClickable(sproutGroup, {
      name: 'Primordial Seed Sprout',
      unlockDay: 1,
      description: 'Days 1–3: A single daily task completion awakens living growth.',
    });
    disposables.push(seedCoreGeo, seedCoreMat, stemGeo, stemMat, leafGeo, leafMat);

    // 8. Sculpted Hero World Tree (Days 4..365) — Curved Tube Limbs, Swaying Canopy, Harvest Fruits & Heartwood Crystal
    const heroTreeGroup = new THREE.Group();
    heroTreeGroup.position.set(0, centerY, 0);
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x064e3b,
      emissiveIntensity: 0.22,
      roughness: 0.58,
      metalness: 0.05,
      flatShading: true,
      transparent: true,
      opacity: 1,
    });
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.3,
    });
    const fruitMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.45,
    });

    const rootGeo = new THREE.CylinderGeometry(0.13, 0.36, 1.2, 7);
    for (let r = 0; r < 6; r++) {
      const ang = (r / 6) * Math.PI * 2 + 0.25;
      const root = new THREE.Mesh(rootGeo, barkMat);
      root.position.set(Math.cos(ang) * 0.48, 0.36, Math.sin(ang) * 0.48);
      root.rotation.set(Math.sin(ang) * 0.58, 0, -Math.cos(ang) * 0.58);
      root.castShadow = true;
      heroTreeGroup.add(root);
    }

    const lowerTrunkGeo = new THREE.CylinderGeometry(0.34, 0.58, 2.3, 10);
    const lowerTrunk = new THREE.Mesh(lowerTrunkGeo, barkMat);
    lowerTrunk.position.y = 1.1;
    lowerTrunk.castShadow = true;
    heroTreeGroup.add(lowerTrunk);

    const upperTrunkGeo = new THREE.CylinderGeometry(0.18, 0.35, 1.95, 9);
    const upperTrunk = new THREE.Mesh(upperTrunkGeo, barkMat);
    upperTrunk.position.y = 2.8;
    upperTrunk.castShadow = true;
    heroTreeGroup.add(upperTrunk);

    // Heartwood Crystal at Trunk Base
    const heartGeo = new THREE.OctahedronGeometry(0.24, 0);
    heartGeo.scale(0.7, 1.45, 0.7);
    const heartCrystal = new THREE.Mesh(heartGeo, blossomMat);
    heartCrystal.position.set(0, 1.15, 0.42);
    heroTreeGroup.add(heartCrystal);

    const crownGeo = new THREE.IcosahedronGeometry(1.12, 1);
    const orbGeo = new THREE.OctahedronGeometry(0.15, 0);
    const fruitGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const branchAngles = [0.15, 1.2, 2.25, 3.3, 4.35, 5.4];
    const canopyClusters: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number }> = [];
    const blossomNodes: THREE.Mesh[] = [];
    const harvestFruits: THREE.Mesh[] = [];

    for (let b = 0; b < branchAngles.length; b++) {
      const ang = branchAngles[b];
      const hOff = (b % 2) * 0.42;
      const limbCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.16, 2.3 + hOff * 0.5, Math.sin(ang) * 0.16),
        new THREE.Vector3(Math.cos(ang) * 0.82, 3.05 + hOff, Math.sin(ang) * 0.82),
        new THREE.Vector3(Math.cos(ang) * 1.48, 3.55 + hOff, Math.sin(ang) * 1.48),
      ]);
      const limbGeo = new THREE.TubeGeometry(limbCurve, 10, 0.11, 7, false);
      disposables.push(limbGeo);
      const limb = new THREE.Mesh(limbGeo, barkMat);
      limb.castShadow = true;
      heroTreeGroup.add(limb);

      const cx = Math.cos(ang) * 1.44;
      const cy = 3.72 + hOff;
      const cz = Math.sin(ang) * 1.44;
      const cr = new THREE.Mesh(crownGeo, canopyMat);
      cr.position.set(cx, cy, cz);
      cr.scale.set(1.08, 0.82, 1.08);
      cr.castShadow = true;
      heroTreeGroup.add(cr);
      canopyClusters.push({ mesh: cr, baseX: cx, baseY: cy, baseZ: cz });

      const orb = new THREE.Mesh(orbGeo, blossomMat);
      orb.position.set(Math.cos(ang) * 1.65, 3.25 + hOff, Math.sin(ang) * 1.65);
      heroTreeGroup.add(orb);
      blossomNodes.push(orb);

      const fruit = new THREE.Mesh(fruitGeo, fruitMat);
      fruit.position.set(Math.cos(ang + 0.2) * 1.32, 3.1 + hOff, Math.sin(ang + 0.2) * 1.32);
      heroTreeGroup.add(fruit);
      harvestFruits.push(fruit);
    }

    const apexCrown = new THREE.Mesh(crownGeo, canopyMat);
    apexCrown.position.set(0, 4.7, 0);
    apexCrown.scale.set(1.42, 1.1, 1.42);
    apexCrown.castShadow = true;
    heroTreeGroup.add(apexCrown);
    canopyClusters.push({ mesh: apexCrown, baseX: 0, baseY: 4.7, baseZ: 0 });

    const topTierCrown = new THREE.Mesh(crownGeo, canopyMat);
    topTierCrown.position.set(0, 5.45, 0);
    topTierCrown.scale.set(0.95, 0.8, 0.95);
    heroTreeGroup.add(topTierCrown);
    canopyClusters.push({ mesh: topTierCrown, baseX: 0, baseY: 5.45, baseZ: 0 });

    scene.add(heroTreeGroup);
    registerClickable(heroTreeGroup, {
      name: 'Ancient Mother Tree',
      unlockDay: 4,
      description: 'Heart of your 3D world — grows taller with golden harvest fruits from daily nutrition and unbroken tasks.',
    });
    disposables.push(
      barkMat,
      canopyMat,
      blossomMat,
      fruitMat,
      rootGeo,
      lowerTrunkGeo,
      upperTrunkGeo,
      heartGeo,
      crownGeo,
      orbGeo,
      fruitGeo
    );

    // 9. Wildflower Meadow (160 Instanced Flowers)
    const MAX_FLOWERS = 160;
    const flowerGeo = new THREE.OctahedronGeometry(0.11, 0);
    flowerGeo.translate(0, 0.14, 0);
    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x0f172a,
      emissiveIntensity: 0.28,
      roughness: 0.4,
      transparent: true,
      opacity: 1,
    });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, MAX_FLOWERS);
    flowers.frustumCulled = false;
    const flowerSpecs = Array.from({ length: MAX_FLOWERS }, (_, i) => {
      const ang = seededRand(i * 19) * Math.PI * 2;
      const rad = 2.0 + seededRand(i * 29) * 16.5;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      return {
        x: fx,
        y: groundHeightAt(fx, fz),
        z: fz,
        s: 0.72 + seededRand(i * 37) * 0.72,
        unlockDay: 6 + Math.floor(i * 0.6),
      };
    });
    for (let i = 0; i < MAX_FLOWERS; i++) {
      const pick = i % 4;
      _color.setHex(
        pick === 0 ? 0x38bdf8 : pick === 1 ? 0xfbbf24 : pick === 2 ? 0x34d399 : 0xf472b6
      );
      flowers.setColorAt(i, _color);
    }
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    scene.add(flowers);
    disposables.push(flowerGeo, flowerMat);

    // 10. Dual-Archetype Mini Trees Grove (42 Pine + 42 Broadleaf/Blossom = 84 trees!)
    const HALF_TREES = 42;
    const pineTrunkGeo = new THREE.CylinderGeometry(0.1, 0.18, 1.15, 6);
    pineTrunkGeo.translate(0, 0.58, 0);
    const pineCrownGeo = new THREE.ConeGeometry(0.76, 1.75, 7);
    pineCrownGeo.translate(0, 1.75, 0);

    const oakTrunkGeo = new THREE.CylinderGeometry(0.11, 0.2, 1.05, 6);
    oakTrunkGeo.translate(0, 0.52, 0);
    const oakCrownGeo = new THREE.IcosahedronGeometry(0.82, 1);
    oakCrownGeo.translate(0, 1.58, 0);

    const miniTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x3f2d21,
      roughness: 0.9,
      transparent: true,
      opacity: 1,
    });
    const miniCrownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.6,
      flatShading: true,
      transparent: true,
      opacity: 1,
    });

    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, miniTrunkMat, HALF_TREES);
    const pineCrowns = new THREE.InstancedMesh(pineCrownGeo, miniCrownMat, HALF_TREES);
    const oakTrunks = new THREE.InstancedMesh(oakTrunkGeo, miniTrunkMat, HALF_TREES);
    const oakCrowns = new THREE.InstancedMesh(oakCrownGeo, miniCrownMat, HALF_TREES);

    for (const m of [pineTrunks, pineCrowns, oakTrunks, oakCrowns]) {
      m.castShadow = !isSoftwareGl;
      m.frustumCulled = false;
    }

    const makeTreeSpecs = (offset: number) =>
      Array.from({ length: HALF_TREES }, (_, i) => {
        const idx = i + offset;
        let tx = 0;
        let tz = 0;
        for (let attempt = 0; attempt < 8; attempt++) {
          const ang = seededRand(idx * 11 + attempt) * Math.PI * 2;
          const rad = 4.5 + seededRand(idx * 17 + attempt + 5) * 18;
          tx = Math.cos(ang) * rad;
          tz = Math.sin(ang) * rad;
          const riverZ = Math.sin(tx * 0.14) * 3.6 - 5.2;
          if (Math.abs(tz - riverZ) > 2.4) break;
        }
        return {
          x: tx,
          y: groundHeightAt(tx, tz),
          z: tz,
          baseScale: 0.72 + seededRand(idx * 23) * 0.82,
          unlockDay: 25 + idx * 2,
          rotY: seededRand(idx * 7) * Math.PI * 2,
        };
      });

    const pineSpecs = makeTreeSpecs(0);
    const oakSpecs = makeTreeSpecs(HALF_TREES);

    for (let i = 0; i < HALF_TREES; i++) {
      const tint = seededRand(i * 31);
      _color.setHSL(0.41 + tint * 0.08, 0.65, 0.34 + tint * 0.14);
      pineCrowns.setColorAt(i, _color);

      const oakTint = seededRand(i * 43);
      if (i % 5 === 0) {
        _color.setHSL(0.92, 0.72, 0.66); // Sakura/Blossom highlight
      } else {
        _color.setHSL(0.36 + oakTint * 0.12, 0.62, 0.38 + oakTint * 0.15);
      }
      oakCrowns.setColorAt(i, _color);
    }
    if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
    if (oakCrowns.instanceColor) oakCrowns.instanceColor.needsUpdate = true;
    scene.add(pineTrunks, pineCrowns, oakTrunks, oakCrowns);
    disposables.push(pineTrunkGeo, pineCrownGeo, oakTrunkGeo, oakCrownGeo, miniTrunkMat, miniCrownMat);

    // 11. Waystone Torii Arch, Mushrooms, Mana Crystals & Rising Sky-Lanterns (Days 76+)
    const toriiGroup = new THREE.Group();
    const toriiX = -4.4;
    const toriiZ = 3.8;
    toriiGroup.position.set(toriiX, groundHeightAt(toriiX, toriiZ), toriiZ);
    toriiGroup.rotation.y = 0.55;
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const pillarGeo = new THREE.CylinderGeometry(0.14, 0.2, 2.6, 8);
    const pLeft = new THREE.Mesh(pillarGeo, stoneMat);
    pLeft.position.set(-0.98, 1.3, 0);
    const pRight = new THREE.Mesh(pillarGeo, stoneMat);
    pRight.position.set(0.98, 1.3, 0);
    const lintelGeo = new THREE.BoxGeometry(2.8, 0.22, 0.34);
    const topLintel = new THREE.Mesh(lintelGeo, stoneMat);
    topLintel.position.set(0, 2.6, 0);
    const subLintelGeo = new THREE.BoxGeometry(2.15, 0.14, 0.2);
    const subLintel = new THREE.Mesh(subLintelGeo, stoneMat);
    subLintel.position.set(0, 2.15, 0);
    const keystoneGeo = new THREE.OctahedronGeometry(0.18, 0);
    const keystone = new THREE.Mesh(keystoneGeo, runeMat);
    keystone.position.set(0, 2.35, 0);
    toriiGroup.add(pLeft, pRight, topLintel, subLintel, keystone);
    scene.add(toriiGroup);
    registerClickable(toriiGroup, {
      name: 'Ancient Waystone Arch',
      unlockDay: 76,
      description: 'Marks entry into the Bioluminescent Magical Forest at Day 76.',
    });
    disposables.push(runeMat, pillarGeo, lintelGeo, subLintelGeo, keystoneGeo);

    const magicPropsGroup = new THREE.Group();
    const mushCapGeo = new THREE.SphereGeometry(0.22, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const mushStemGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.28, 6);
    const mushCapMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.15,
      roughness: 0.3,
    });
    const crystalGeo = new THREE.OctahedronGeometry(0.32, 0);
    crystalGeo.scale(0.65, 1.7, 0.65);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x67e8f9,
      emissive: 0x0891b2,
      emissiveIntensity: 0.85,
      roughness: 0.1,
      metalness: 0.3,
      clearcoat: 1.0,
    });
    for (let m = 0; m < 16; m++) {
      const ang = (m / 16) * Math.PI * 2 + 0.3;
      const rad = 2.8 + (m % 3) * 2.1;
      const mx = Math.cos(ang) * rad;
      const mz = Math.sin(ang) * rad;
      const my = groundHeightAt(mx, mz);
      const cluster = new THREE.Group();
      cluster.position.set(mx, my, mz);
      if (m % 2 === 0) {
        const stem = new THREE.Mesh(mushStemGeo, barkMat);
        stem.position.y = 0.14;
        const cap = new THREE.Mesh(mushCapGeo, mushCapMat);
        cap.position.y = 0.25;
        cluster.add(stem, cap);
      } else {
        const cr = new THREE.Mesh(crystalGeo, crystalMat);
        cr.position.y = 0.4;
        cr.rotation.z = ((m % 3) - 1) * 0.18;
        cluster.add(cr);
      }
      magicPropsGroup.add(cluster);
    }
    scene.add(magicPropsGroup);
    disposables.push(mushCapGeo, mushStemGeo, mushCapMat, crystalGeo, crystalMat);

    // Rising Sky-Lanterns (Days 76+)
    const skyLanternsGroup = new THREE.Group();
    const skyLanternGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.26, 6);
    const skyLanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const skyLanterns: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];
    for (let i = 0; i < 18; i++) {
      const ang = seededRand(i * 41) * Math.PI * 2;
      const rad = 3.5 + seededRand(i * 43) * 12;
      const mesh = new THREE.Mesh(skyLanternGeo, skyLanternMat);
      skyLanternsGroup.add(mesh);
      skyLanterns.push({
        mesh,
        baseX: Math.cos(ang) * rad,
        baseZ: Math.sin(ang) * rad,
        phase: seededRand(i * 47) * 10,
      });
    }
    scene.add(skyLanternsGroup);
    disposables.push(skyLanternGeo, skyLanternMat);

    // 12. Animated Characters & Wildlife (Composite 5-10 part Articulated Groups)
    // A) The Keeper / Wanderer Avatar (Day 1+)
    const keeperGroup = new THREE.Group();
    const robeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
    const cloakMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.65 });
    const keeperSkinMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.45 });
    const keeperCoreMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    const legGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.45, 7);
    legGeo.translate(0, -0.22, 0);
    const kLegL = new THREE.Mesh(legGeo, robeMat);
    kLegL.position.set(-0.1, 0.46, 0);
    const kLegR = new THREE.Mesh(legGeo, robeMat);
    kLegR.position.set(0.1, 0.46, 0);

    const torsoGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.58, 8);
    const kTorso = new THREE.Mesh(torsoGeo, cloakMat);
    kTorso.position.y = 0.74;
    kTorso.castShadow = true;

    const kChestOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), keeperCoreMat);
    kChestOrb.position.set(0, 0.82, 0.19);
    disposables.push(kChestOrb.geometry);

    const armGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.42, 6);
    armGeo.translate(0, -0.18, 0);
    const kArmL = new THREE.Mesh(armGeo, cloakMat);
    kArmL.position.set(-0.23, 0.94, 0);
    const kArmR = new THREE.Mesh(armGeo, cloakMat);
    kArmR.position.set(0.23, 0.94, 0);

    const headGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const kHead = new THREE.Mesh(headGeo, keeperSkinMat);
    kHead.position.y = 1.18;

    const hoodGeo = new THREE.ConeGeometry(0.2, 0.3, 8);
    const kHood = new THREE.Mesh(hoodGeo, robeMat);
    kHood.position.set(0, 1.25, -0.02);

    const scarfGeo = new THREE.BoxGeometry(0.1, 0.05, 0.55);
    scarfGeo.translate(0, 0, -0.25);
    const kScarf = new THREE.Mesh(scarfGeo, keeperCoreMat);
    kScarf.position.set(0, 1.0, -0.12);

    keeperGroup.add(kLegL, kLegR, kTorso, kChestOrb, kArmL, kArmR, kHead, kHood, kScarf);
    scene.add(keeperGroup);
    registerClickable(keeperGroup, {
      name: 'The World Keeper',
      unlockDay: 1,
      description: 'Walks your living valley daily—glows emerald from steady tasks and golden when energized by a workout.',
    });
    disposables.push(robeMat, cloakMat, keeperSkinMat, keeperCoreMat, legGeo, torsoGeo, armGeo, headGeo, hoodGeo, scarfGeo);

    // B) Companion Spirit Fox (Day 4+)
    const foxGroup = new THREE.Group();
    const foxBodyMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.65 });
    const foxTipMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.4,
    });
    const foxBodyGeo = new THREE.BoxGeometry(0.24, 0.22, 0.5);
    const foxBody = new THREE.Mesh(foxBodyGeo, foxBodyMat);
    foxBody.position.y = 0.28;
    const foxHeadGeo = new THREE.ConeGeometry(0.14, 0.26, 6);
    foxHeadGeo.rotateX(Math.PI / 2);
    const foxHead = new THREE.Mesh(foxHeadGeo, foxBodyMat);
    foxHead.position.set(0, 0.4, 0.3);
    const foxEarGeo = new THREE.ConeGeometry(0.05, 0.13, 4);
    const foxEarL = new THREE.Mesh(foxEarGeo, foxBodyMat);
    foxEarL.position.set(-0.07, 0.52, 0.22);
    const foxEarR = new THREE.Mesh(foxEarGeo, foxBodyMat);
    foxEarR.position.set(0.07, 0.52, 0.22);
    const foxTailGeo = new THREE.ConeGeometry(0.09, 0.42, 6);
    foxTailGeo.rotateX(-Math.PI * 0.4);
    foxTailGeo.translate(0, 0.08, -0.18);
    const foxTail = new THREE.Mesh(foxTailGeo, foxTipMat);
    foxTail.position.set(0, 0.32, -0.22);
    const foxLegGeo = new THREE.CylinderGeometry(0.035, 0.025, 0.22, 6);
    foxLegGeo.translate(0, -0.11, 0);
    const foxLegs = [
      [-0.08, 0.22, 0.16],
      [0.08, 0.22, 0.16],
      [-0.08, 0.22, -0.16],
      [0.08, 0.22, -0.16],
    ].map(([lx, ly, lz]) => {
      const m = new THREE.Mesh(foxLegGeo, foxBodyMat);
      m.position.set(lx, ly, lz);
      foxGroup.add(m);
      return m;
    });
    foxGroup.add(foxBody, foxHead, foxEarL, foxEarR, foxTail);
    scene.add(foxGroup);
    registerClickable(foxGroup, {
      name: 'Companion Spirit Fox',
      unlockDay: 4,
      description: 'Joined your valley when the Mother Tree sprouted on Day 4 and follows the Keeper everywhere.',
    });
    disposables.push(foxBodyMat, foxTipMat, foxBodyGeo, foxHeadGeo, foxEarGeo, foxTailGeo, foxLegGeo);

    // C) Guardian Spirit Stag / Deer (Day 10+, powered by Health & Fitness Vitality)
    const deerGroup = new THREE.Group();
    const deerCoatMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55 });
    const antlerMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const deerTorsoGeo = new THREE.BoxGeometry(0.36, 0.38, 0.88);
    const deerTorso = new THREE.Mesh(deerTorsoGeo, deerCoatMat);
    deerTorso.position.y = 0.78;
    deerTorso.castShadow = true;

    const deerNeckPivot = new THREE.Group();
    deerNeckPivot.position.set(0, 0.88, 0.34);
    const deerNeckGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.48, 7);
    const deerNeck = new THREE.Mesh(deerNeckGeo, deerCoatMat);
    deerNeck.position.set(0, 0.22, 0.1);
    deerNeck.rotation.x = 0.42;
    const deerHeadGeo = new THREE.ConeGeometry(0.14, 0.34, 7);
    deerHeadGeo.rotateX(Math.PI / 2);
    const deerHead = new THREE.Mesh(deerHeadGeo, deerCoatMat);
    deerHead.position.set(0, 0.44, 0.24);
    const antlerStemGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.46, 5);
    const antL = new THREE.Mesh(antlerStemGeo, antlerMat);
    antL.position.set(-0.1, 0.66, 0.12);
    antL.rotation.z = 0.35;
    const antR = new THREE.Mesh(antlerStemGeo, antlerMat);
    antR.position.set(0.1, 0.66, 0.12);
    antR.rotation.z = -0.35;
    deerNeckPivot.add(deerNeck, deerHead, antL, antR);

    const deerLegGeo = new THREE.CylinderGeometry(0.045, 0.032, 0.62, 6);
    deerLegGeo.translate(0, -0.31, 0);
    const deerLegs = [
      [-0.12, 0.62, 0.3],
      [0.12, 0.62, 0.3],
      [-0.12, 0.62, -0.32],
      [0.12, 0.62, -0.32],
    ].map(([lx, ly, lz]) => {
      const m = new THREE.Mesh(deerLegGeo, deerCoatMat);
      m.position.set(lx, ly, lz);
      deerGroup.add(m);
      return m;
    });
    deerGroup.add(deerTorso, deerNeckPivot);
    scene.add(deerGroup);
    registerClickable(deerGroup, {
      name: 'Guardian Spirit Stag',
      unlockDay: 10,
      description: 'Appears by the Crystal Brook once your streak reaches Day 10 and your Health & Fitness vitality thrives.',
    });
    disposables.push(deerCoatMat, antlerMat, deerTorsoGeo, deerNeckGeo, deerHeadGeo, antlerStemGeo, deerLegGeo);

    // D) Soaring Animated Birds (7 flocks, Day 18+)
    const birdsGroup = new THREE.Group();
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.4 });
    const birdBodyGeo = new THREE.ConeGeometry(0.05, 0.26, 5);
    birdBodyGeo.rotateX(Math.PI / 2);
    const birdWingGeo = new THREE.BoxGeometry(0.32, 0.02, 0.12);
    const birdNodes: Array<{ group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; rad: number; speed: number; h: number; phase: number }> = [];
    for (let i = 0; i < 7; i++) {
      const bg = new THREE.Group();
      const body = new THREE.Mesh(birdBodyGeo, birdMat);
      const wingL = new THREE.Mesh(birdWingGeo, birdMat);
      wingL.geometry.translate(-0.16, 0, 0);
      const wingR = new THREE.Mesh(birdWingGeo, birdMat);
      const wingRGeo = birdWingGeo.clone();
      wingRGeo.translate(0.16, 0, 0);
      wingR.geometry = wingRGeo;
      disposables.push(wingRGeo);
      bg.add(body, wingL, wingR);
      birdsGroup.add(bg);
      birdNodes.push({
        group: bg,
        wingL,
        wingR,
        rad: 5.5 + (i % 4) * 2.2,
        speed: 0.28 + (i % 3) * 0.08,
        h: 6.2 + (i % 3) * 1.6,
        phase: (i / 7) * Math.PI * 2,
      });
    }
    scene.add(birdsGroup);
    disposables.push(birdMat, birdBodyGeo, birdWingGeo);

    // E) Dewlight Spirit Butterflies (12 butterflies unlocked via Skincare & Sleep Recovery, Day 6+)
    const butterfliesGroup = new THREE.Group();
    const bflyMat = new THREE.MeshStandardMaterial({
      color: 0xf9a8d4,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.1,
      side: THREE.DoubleSide,
      roughness: 0.3,
    });
    const bflyWingGeo = new THREE.PlaneGeometry(0.16, 0.2);
    const bflyNodes: Array<{ group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const wingL = new THREE.Mesh(bflyWingGeo, bflyMat);
      wingL.position.x = -0.08;
      const wingR = new THREE.Mesh(bflyWingGeo, bflyMat);
      wingR.position.x = 0.08;
      g.add(wingL, wingR);
      butterfliesGroup.add(g);
      const ang = (i / 12) * Math.PI * 2;
      const rad = 2.4 + (i % 3) * 2.1;
      bflyNodes.push({
        group: g,
        wingL,
        wingR,
        baseX: Math.cos(ang) * rad,
        baseZ: Math.sin(ang) * rad,
        phase: i * 0.9,
      });
    }
    scene.add(butterfliesGroup);
    disposables.push(bflyMat, bflyWingGeo);

    // 13. Skyward Floating Islands with Cascading Waterfalls (Days 151..365)
    const islandsGroup = new THREE.Group();
    const islandSpecs = [
      { x: -9.5, y: 7.4, z: -6.5, s: 1.15 },
      { x: 9.8, y: 8.6, z: -5.2, s: 1.0 },
      { x: -7.5, y: 9.5, z: 7.5, s: 0.9 },
      { x: 8.4, y: 7.0, z: 8.2, s: 1.05 },
    ];
    const islePoints = [
      new THREE.Vector2(0.01, -1.8),
      new THREE.Vector2(0.7, -0.8),
      new THREE.Vector2(1.45, -0.1),
      new THREE.Vector2(1.5, 0.15),
      new THREE.Vector2(0.01, 0.18),
    ];
    const isleBodyGeo = new THREE.LatheGeometry(islePoints, 9);
    const isleCapGeo = new THREE.CylinderGeometry(1.52, 1.48, 0.22, 9);
    const isleGrassMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.7 });
    const waterfallGeo = new THREE.CylinderGeometry(0.11, 0.18, 6.2, 8);
    const waterfallMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.68,
      transparent: true,
      opacity: 0.58,
      roughness: 0.15,
    });
    const isleNodes: THREE.Group[] = [];
    for (let i = 0; i < islandSpecs.length; i++) {
      const sp = islandSpecs[i];
      const isle = new THREE.Group();
      isle.position.set(sp.x, sp.y, sp.z);
      isle.scale.setScalar(sp.s);
      isle.add(new THREE.Mesh(isleBodyGeo, stoneMat));
      const topCap = new THREE.Mesh(isleCapGeo, isleGrassMat);
      topCap.position.y = 0.14;
      const tTrunk = new THREE.Mesh(pineTrunkGeo, barkMat);
      tTrunk.position.set(0.2, 0.22, -0.1);
      tTrunk.scale.setScalar(0.8);
      const tCrown = new THREE.Mesh(pineCrownGeo, isleGrassMat);
      tCrown.position.set(0.2, 0.22, -0.1);
      tCrown.scale.setScalar(0.8);
      const fall = new THREE.Mesh(waterfallGeo, waterfallMat);
      fall.position.set(0.95, -2.9, 0.2);
      isle.add(topCap, tTrunk, tCrown, fall);
      islandsGroup.add(isle);
      isleNodes.push(isle);
    }
    scene.add(islandsGroup);
    registerClickable(islandsGroup, {
      name: 'Skyward Floating Islands',
      unlockDay: 151,
      description: 'Levitating sanctuaries with cascading skyfalls rising after Day 150.',
    });
    disposables.push(isleBodyGeo, isleCapGeo, isleGrassMat, waterfallGeo, waterfallMat);

    // 14. Celestial Sanctuary: Aurora Ribbon, Astral Halo & Orbiting Moons (Days 241..365)
    const celestialGroup = new THREE.Group();
    const haloGeo = new THREE.TorusGeometry(6.8, 0.08, 12, 72);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.95,
      metalness: 0.75,
      roughness: 0.2,
    });
    const haloRing = new THREE.Mesh(haloGeo, haloMat);
    haloRing.position.set(0, 7.8, 0);
    haloRing.rotation.x = Math.PI * 0.42;
    celestialGroup.add(haloRing);

    const auroraCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-24, 16, -20),
      new THREE.Vector3(-8, 21, -24),
      new THREE.Vector3(7, 19, -21),
      new THREE.Vector3(22, 22, -15),
    ]);
    const auroraGeo = new THREE.TubeGeometry(auroraCurve, 40, 0.58, 6, false);
    auroraGeo.scale(1, 3.2, 0.2);
    const auroraMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
    celestialGroup.add(auroraMesh);

    const moonGeo = new THREE.SphereGeometry(0.46, 16, 16);
    const moonMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.4,
    });
    const moons: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(moonGeo, moonMat);
      celestialGroup.add(m);
      moons.push(m);
    }
    scene.add(celestialGroup);
    registerClickable(celestialGroup, {
      name: 'Celestial Sanctuary & Aurora',
      unlockDay: 241,
      description: 'The luminous crown uniting 365 days of unbroken discipline and vitality.',
    });
    disposables.push(haloGeo, haloMat, auroraGeo, auroraMat, moonGeo, moonMat);

    // 15. Fireflies / Mana Particles (260 luminous particles)
    const PARTICLE_COUNT = 260;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pSeeds = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const ang = seededRand(i * 5) * Math.PI * 2;
      const rad = 1.4 + seededRand(i * 7 + 1) * 19.0;
      pPositions[i * 3] = Math.cos(ang) * rad;
      pPositions[i * 3 + 1] = 0.8 + seededRand(i * 13) * 8.5;
      pPositions[i * 3 + 2] = Math.sin(ang) * rad;
      pSeeds[i * 3] = ang;
      pSeeds[i * 3 + 1] = rad;
      pSeeds[i * 3 + 2] = seededRand(i * 19) * Math.PI * 2;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particleMat = new THREE.PointsMaterial({
      size: 0.16,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const fireflies = new THREE.Points(particleGeo, particleMat);
    scene.add(fireflies);
    disposables.push(particleGeo, particleMat);

    // Raycast on click
    const onPointerClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_mouse, camera);
      const hits = _raycaster.intersectObjects(clickables, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.landmark) {
          obj = obj.parent;
        }
        if (obj?.userData?.landmark && onSelectRef.current) {
          onSelectRef.current(obj.userData.landmark as WorldLandmarkInfo);
        }
      }
    };
    renderer.domElement.addEventListener('click', onPointerClick);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => onResize())
        : null;
    resizeObserver?.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let smoothDay = collapseSeqRef.current.playing ? Math.max(18, worldDayRef.current) : worldDayRef.current;
    let lastColoredDay = -1;
    let lastCollapseTint = -1;
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || gl.isContextLost()) return;
      const sync = typeof gl.fenceSync === 'function'
        ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        : null;
      if (!sync) {
        frameId = window.setTimeout(() => {
          if (!disposed) cb();
        }, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed || gl.isContextLost()) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(() => {
            if (!disposed) cb();
          }, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updateScene = (dt: number, elapsed: number) => {
      const targetDay = worldDayRef.current;
      const vit = vitalityRef.current;

      // WorldCollapse Animation State (desaturate colors + fade out foliage + ash embers)
      let collapseFade = targetDay === 0 && !collapseSeqRef.current.playing ? 1 : 0;
      if (collapseSeqRef.current.playing) {
        collapseSeqRef.current.timer += dt;
        const p = THREE.MathUtils.clamp(collapseSeqRef.current.timer / 3.0, 0, 1);
        collapseFade = p;
        if (collapseSeqRef.current.timer < 0.25 && smoothDay < 12) {
          smoothDay = 18;
        }
        if (p >= 1) {
          collapseSeqRef.current.playing = false;
        }
      }

      const effectiveTargetDay =
        collapseSeqRef.current.playing && collapseFade < 0.45
          ? THREE.MathUtils.lerp(18, 0, collapseFade / 0.45)
          : targetDay;
      const collapsing = effectiveTargetDay === 0 && smoothDay > 0.5;
      smoothDay = THREE.MathUtils.damp(
        smoothDay,
        effectiveTargetDay,
        collapsing ? 2.6 : 4.2,
        dt
      );
      const roundedDay = Math.round(smoothDay);
      const desaturate = collapseSeqRef.current.playing
        ? THREE.MathUtils.clamp(collapseFade * 1.35, 0, 1)
        : smoothDay < 0.8
          ? 1
          : 0;
      const foliageFade = collapseSeqRef.current.playing
        ? THREE.MathUtils.clamp(1 - Math.max(0, collapseFade - 0.15) / 0.72, 0, 1)
        : smoothDay < 0.5
          ? 0
          : 1;

      if (Math.abs(roundedDay - lastColoredDay) >= 1 || Math.abs(desaturate - lastCollapseTint) > 0.04) {
        updateTerrainColors(roundedDay);
        if (desaturate > 0.01) {
          const colAttr = terrainGeo.attributes.color as THREE.BufferAttribute;
          for (let i = 0; i < colAttr.count; i++) {
            const r = colAttr.getX(i);
            const g = colAttr.getY(i);
            const b = colAttr.getZ(i);
            const luma = r * 0.3 + g * 0.59 + b * 0.11;
            const ashR = luma * 0.72 + 0.03;
            const ashG = luma * 0.62 + 0.015;
            const ashB = luma * 0.65 + 0.02;
            colAttr.setXYZ(
              i,
              THREE.MathUtils.lerp(r, ashR, desaturate),
              THREE.MathUtils.lerp(g, ashG, desaturate),
              THREE.MathUtils.lerp(b, ashB, desaturate)
            );
          }
          colAttr.needsUpdate = true;
        }
        lastColoredDay = roundedDay;
        lastCollapseTint = desaturate;
      }

      const isCollapsed = smoothDay < 0.5 || desaturate > 0.8;
      const magicBlend = THREE.MathUtils.clamp((smoothDay - 50) / 140, 0, 1);
      if (scene.fog instanceof THREE.FogExp2) {
        _color.setHex(0x060c18).lerp(_ashColor, desaturate);
        scene.fog.color.copy(_color);
        const sleepCalmFactor = vit.latestSleepHours >= 7 ? 0.0135 : 0.0165;
        scene.fog.density = THREE.MathUtils.lerp(sleepCalmFactor, 0.036, desaturate);
      }

      // Desaturate lights during collapse
      sunLight.intensity = THREE.MathUtils.lerp(1.95, 0.65, desaturate);
      hemiLight.intensity = THREE.MathUtils.lerp(0.84, 0.38, desaturate);

      // Sky & Backdrop Rotation & Clouds
      stars.rotation.y = elapsed * 0.008;
      moonBackdropGroup.visible = !isCollapsed && foliageFade > 0.25;
      mistRing.visible = smoothDay >= 10 && foliageFade > 0.15;
      mistRing.rotation.y = elapsed * 0.04;
      for (const cl of cloudClusters) {
        const a = cl.baseAng + elapsed * cl.speed;
        cl.group.position.set(Math.cos(a) * cl.rad, cl.y, Math.sin(a) * cl.rad);
        cl.group.rotation.y = -a;
      }

      // Day 0 Dormant Seed Crater
      collapsedGroup.visible = smoothDay < 0.8 || desaturate > 0.45;

      // Stage 1: Primordial Seed & Sprout
      sproutGroup.visible = smoothDay >= 0.4 && smoothDay < 4.5 && foliageFade > 0.05;
      sproutGroup.scale.setScalar(THREE.MathUtils.clamp(smoothDay / 2.2, 0.2, 1.35) * foliageFade);
      sproutGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.07;

      // Central Ancient Mother Tree + Wind Sway + Foliage Desaturation & Fade Out
      heroTreeGroup.visible = smoothDay >= 3.2 && foliageFade > 0.02;
      const treeGrowth =
        (THREE.MathUtils.clamp((smoothDay - 3) / 60, 0.25, 1.55) +
          THREE.MathUtils.clamp((smoothDay - 60) / 305, 0, 0.55)) *
        THREE.MathUtils.lerp(1, 0.45, 1 - foliageFade);
      heroTreeGroup.scale.setScalar(Math.max(0.01, treeGrowth));
      _color.copy(smoothDay > 120 ? _magicCanopyColor : _healthyCanopyColor).lerp(_ashColor, desaturate);
      canopyMat.color.copy(_color);
      canopyMat.emissiveIntensity = (0.18 + magicBlend * 0.26) * (1 - desaturate);
      canopyMat.opacity = foliageFade;
      miniCrownMat.color.setHex(0xffffff).lerp(_ashColor, desaturate * 0.85);
      miniCrownMat.opacity = foliageFade;
      miniTrunkMat.opacity = foliageFade;
      flowerMat.opacity = foliageFade;

      heartCrystal.rotation.y = elapsed * 0.85;
      for (let i = 0; i < canopyClusters.length; i++) {
        const cl = canopyClusters[i];
        const wiltDrop = (1 - foliageFade) * 0.9;
        cl.mesh.position.x = cl.baseX + Math.sin(elapsed * 1.15 + i * 1.2) * 0.06 * foliageFade;
        cl.mesh.position.y = cl.baseY - wiltDrop + Math.cos(elapsed * 0.9 + i) * 0.04 * foliageFade;
      }
      for (const orb of blossomNodes) {
        orb.visible = smoothDay >= 65 && foliageFade > 0.3;
        orb.rotation.y = elapsed * 1.2;
      }
      for (let i = 0; i < harvestFruits.length; i++) {
        harvestFruits[i].visible = smoothDay >= 13 && i < vit.harvestFruitsCount && foliageFade > 0.35;
        harvestFruits[i].rotation.y = elapsed * 0.7;
      }

      coreGlowLight.color.setHex(
        isCollapsed ? 0xf43f5e : vit.todayWorkoutMin > 0 ? 0xfbbf24 : smoothDay < 30 ? 0x34d399 : 0x38bdf8
      );
      coreGlowLight.intensity = isCollapsed ? 0.8 : 1.5 + (vit.overallScore / 100) * 0.9 + magicBlend * 0.8;

      // Crystal Brook, Bridge & Vitality Braziers
      riverMesh.visible = smoothDay >= 12 && foliageFade > 0.05;
      riverMat.opacity = THREE.MathUtils.clamp((smoothDay - 12) / 10, 0, 0.88) * foliageFade;
      riverMat.emissiveIntensity = (0.4 + Math.sin(elapsed * 1.6) * 0.08 + (vit.todayWorkoutMin > 0 ? 0.18 : 0)) * (1 - desaturate);
      bridgeGroup.visible = smoothDay >= 21 && foliageFade > 0.05;
      bridgeGroup.scale.setScalar(THREE.MathUtils.clamp((smoothDay - 20) / 5, 0.01, 1) * foliageFade);

      brazierGroup.visible = smoothDay >= 4 && foliageFade > 0.1;
      for (let i = 0; i < flameMeshes.length; i++) {
        const fm = flameMeshes[i];
        fm.visible = vit.sanctuaryFlamesLit && foliageFade > 0.25;
        if (fm.visible) {
          const flicker = 0.85 + Math.sin(elapsed * 7.5 + i * 1.7) * 0.22;
          fm.scale.set(0.95, flicker * (vit.todayWorkoutMin > 0 ? 1.3 : 0.9), 0.95);
          fm.rotation.y = elapsed * 2.1 + i;
        }
      }

      // Today's Lotus Blooms on the brook (lights up per task completed today!)
      const lotusCount = smoothDay >= 13 ? Math.min(lotusNodes.length, todayTasksDoneRef.current) : 0;
      for (let i = 0; i < lotusNodes.length; i++) {
        lotusNodes[i].group.visible = i < lotusCount;
        lotusNodes[i].group.position.y = lotusNodes[i].baseY + Math.sin(elapsed * 1.8 + i) * 0.035;
        lotusNodes[i].group.rotation.y = elapsed * 0.35 + i;
      }

      // Wildflowers
      for (let i = 0; i < MAX_FLOWERS; i++) {
        const sp = flowerSpecs[i];
        const grow = THREE.MathUtils.clamp((smoothDay - sp.unlockDay) / 6, 0, 1);
        const s = grow > 0.01 ? sp.s * grow : 0.0001;
        _dummy.position.set(sp.x, sp.y, sp.z);
        _dummy.rotation.set(Math.sin(elapsed * 1.5 + i) * 0.08, i * 0.7, 0);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        flowers.setMatrixAt(i, _dummy.matrix);
      }
      flowers.instanceMatrix.needsUpdate = true;

      // Dual-Archetype Mini Trees Grove with Gentle Wind Sway
      const updateTreeBatch = (
        specs: typeof pineSpecs,
        trunks: THREE.InstancedMesh,
        crowns: THREE.InstancedMesh
      ) => {
        for (let i = 0; i < HALF_TREES; i++) {
          const sp = specs[i];
          const grow = THREE.MathUtils.clamp((smoothDay - sp.unlockDay) / 14, 0, 1);
          const s = grow > 0.01 ? sp.baseScale * grow : 0.0001;
          const sway = Math.sin(elapsed * 1.1 + sp.x * 0.35) * 0.025;
          _dummy.position.set(sp.x, sp.y, sp.z);
          _dummy.rotation.set(sway, sp.rotY, sway * 0.6);
          _dummy.scale.setScalar(s);
          _dummy.updateMatrix();
          trunks.setMatrixAt(i, _dummy.matrix);
          crowns.setMatrixAt(i, _dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;
      };
      updateTreeBatch(pineSpecs, pineTrunks, pineCrowns);
      updateTreeBatch(oakSpecs, oakTrunks, oakCrowns);

      // Animated Characters: Keeper, Spirit Fox, Guardian Spirit Stag, Birds, Butterflies
      keeperGroup.visible = smoothDay >= 1;
      if (keeperGroup.visible) {
        const walkSpeed = vit.todayWorkoutMin > 0 ? 0.36 : 0.24;
        const t = elapsed * walkSpeed;
        const kx = Math.sin(t) * 4.8;
        const kz = Math.cos(t * 0.5) * 4.2 + 0.8;
        const dx = Math.cos(t) * 4.8 * walkSpeed;
        const dz = -Math.sin(t * 0.5) * 2.1 * walkSpeed;
        keeperGroup.position.set(kx, groundHeightAt(kx, kz), kz);
        keeperGroup.rotation.y = Math.atan2(dx, dz);

        const stride = Math.sin(elapsed * (vit.todayWorkoutMin > 0 ? 7.2 : 4.8));
        kLegL.rotation.x = stride * 0.52;
        kLegR.rotation.x = -stride * 0.52;
        kArmL.rotation.x = -stride * 0.45;
        kArmR.rotation.x = stride * 0.45;
        kScarf.rotation.x = Math.sin(elapsed * 4.5) * 0.14;
        keeperCoreMat.color.setHex(vit.todayWorkoutMin > 0 ? 0xfbbf24 : 0x34d399);
        keeperCoreMat.emissive.setHex(vit.todayWorkoutMin > 0 ? 0xd97706 : 0x10b981);
      }

      foxGroup.visible = smoothDay >= 4;
      if (foxGroup.visible) {
        const ft = elapsed * 0.24 - 0.38;
        const fx = Math.sin(ft) * 4.8 + Math.cos(elapsed * 1.4) * 0.9;
        const fz = Math.cos(ft * 0.5) * 4.2 + 0.8 + Math.sin(elapsed * 1.4) * 0.9;
        const fdx = Math.cos(ft) * 1.15 - Math.sin(elapsed * 1.4) * 1.26;
        const fdz = -Math.sin(ft * 0.5) * 0.5 + Math.cos(elapsed * 1.4) * 1.26;
        foxGroup.position.set(fx, groundHeightAt(fx, fz), fz);
        foxGroup.rotation.y = Math.atan2(fdx, fdz);
        const fStride = Math.sin(elapsed * 8.5);
        foxLegs[0].rotation.x = fStride * 0.45;
        foxLegs[1].rotation.x = -fStride * 0.45;
        foxLegs[2].rotation.x = -fStride * 0.45;
        foxLegs[3].rotation.x = fStride * 0.45;
        foxTail.rotation.y = Math.sin(elapsed * 5.2) * 0.35;
      }

      deerGroup.visible = smoothDay >= 10 && vit.spiritDeerActive;
      if (deerGroup.visible) {
        const dtArg = elapsed * 0.16;
        const rx = -5.6 + Math.cos(dtArg) * 2.8;
        const rz = -3.8 + Math.sin(dtArg) * 1.8;
        const rdx = -Math.sin(dtArg) * 2.8;
        const rdz = Math.cos(dtArg) * 1.8;
        deerGroup.position.set(rx, groundHeightAt(rx, rz), rz);
        deerGroup.rotation.y = Math.atan2(rdx, rdz);
        const dStride = Math.sin(elapsed * 4.2);
        deerLegs[0].rotation.x = dStride * 0.34;
        deerLegs[1].rotation.x = -dStride * 0.34;
        deerLegs[2].rotation.x = -dStride * 0.34;
        deerLegs[3].rotation.x = dStride * 0.34;
        deerNeckPivot.rotation.x = Math.max(0, Math.sin(elapsed * 0.65)) * 0.32;
      }

      birdsGroup.visible = smoothDay >= 18;
      if (birdsGroup.visible) {
        for (const b of birdNodes) {
          const ang = elapsed * b.speed + b.phase;
          const bx = Math.cos(ang) * b.rad;
          const bz = Math.sin(ang) * b.rad;
          const by = b.h + Math.sin(elapsed * 1.3 + b.phase) * 0.55;
          b.group.position.set(bx, by, bz);
          b.group.rotation.y = -ang;
          const flap = Math.sin(elapsed * 9.5 + b.phase) * 0.58;
          b.wingL.rotation.z = flap;
          b.wingR.rotation.z = -flap;
        }
      }

      butterfliesGroup.visible = smoothDay >= 6 && vit.butterfliesActive;
      if (butterfliesGroup.visible) {
        for (const bf of bflyNodes) {
          const bx = bf.baseX + Math.sin(elapsed * 1.4 + bf.phase) * 0.9;
          const bz = bf.baseZ + Math.cos(elapsed * 1.2 + bf.phase) * 0.9;
          const by = groundHeightAt(bx, bz) + 0.85 + Math.sin(elapsed * 2.5 + bf.phase) * 0.35;
          bf.group.position.set(bx, by, bz);
          bf.group.rotation.y = elapsed * 1.2 + bf.phase;
          const flap = Math.sin(elapsed * 15 + bf.phase) * 0.72;
          bf.wingL.rotation.y = flap;
          bf.wingR.rotation.y = -flap;
        }
      }

      // Waystone Arch, Mushrooms, & Sky Lanterns
      const magicScale = THREE.MathUtils.clamp((smoothDay - 72) / 12, 0, 1);
      toriiGroup.visible = magicScale > 0.01;
      toriiGroup.scale.setScalar(Math.max(0.01, magicScale));
      magicPropsGroup.visible = magicScale > 0.01;
      magicPropsGroup.scale.setScalar(Math.max(0.01, magicScale));

      skyLanternsGroup.visible = magicScale > 0.05;
      for (const l of skyLanterns) {
        const cycle = (elapsed * 0.45 + l.phase) % 10;
        l.mesh.position.set(
          l.baseX + Math.sin(elapsed * 0.6 + l.phase) * 0.6,
          1.4 + cycle * 1.15,
          l.baseZ + Math.cos(elapsed * 0.5 + l.phase) * 0.6
        );
        l.mesh.scale.setScalar(magicScale * (1 - cycle / 12));
      }

      // Floating Islands
      const islandAppear = THREE.MathUtils.clamp((smoothDay - 148) / 22, 0, 1);
      islandsGroup.visible = islandAppear > 0.01;
      for (let i = 0; i < isleNodes.length; i++) {
        const sp = islandSpecs[i];
        isleNodes[i].position.y =
          sp.y * islandAppear + Math.sin(elapsed * 0.9 + i * 1.4) * 0.35;
        isleNodes[i].scale.setScalar(sp.s * Math.max(0.01, islandAppear));
        isleNodes[i].rotation.y = elapsed * 0.08 * (i % 2 === 0 ? 1 : -1);
      }

      // Celestial Halo & Aurora & Moons
      const celestialAppear = THREE.MathUtils.clamp((smoothDay - 238) / 25, 0, 1);
      celestialGroup.visible = celestialAppear > 0.01;
      celestialGroup.scale.setScalar(Math.max(0.01, celestialAppear));
      haloRing.rotation.z = elapsed * 0.12;
      auroraMat.opacity = 0.22 + 0.1 * Math.sin(elapsed * 0.7);
      for (let i = 0; i < moons.length; i++) {
        const ang = elapsed * (0.35 + i * 0.12) + (i * Math.PI * 2) / 3;
        const r = 6.8 + i * 1.6;
        moons[i].position.set(
          Math.cos(ang) * r,
          7.6 + Math.sin(ang * 1.5) * 0.8,
          Math.sin(ang) * r
        );
      }

      // Fireflies (turn into falling crimson/ash embers during collapse!)
      fireflies.visible = smoothDay >= 5 || desaturate > 0.2;
      particleMat.color.setHex(desaturate > 0.35 ? 0xf43f5e : 0x7dd3fc);
      particleMat.opacity = THREE.MathUtils.lerp(0.88, 0.55, desaturate);
      const pPos = particleGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const ang = pSeeds[i * 3] + elapsed * 0.08;
        const rad = pSeeds[i * 3 + 1];
        const phase = pSeeds[i * 3 + 2];
        const yPos =
          desaturate > 0.35
            ? 8.5 - ((phase + elapsed * 0.9) % 8.0)
            : 1.2 + ((phase + elapsed * 0.3) % 7.5);
        pPos.setXYZ(i, Math.cos(ang) * rad, yPos, Math.sin(ang) * rad);
      }
      pPos.needsUpdate = true;

      // Smooth Camera Preset Transition
      if (cameraMoveRef.current.active) {
        const targets = getPresetTargets(cameraMoveRef.current.preset);
        _targetCamPos.copy(targets.pos);
        _targetLook.copy(targets.look);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.5, dt);
        if (camera.position.distanceTo(_targetCamPos) < 0.08) {
          cameraMoveRef.current.active = false;
        }
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      updateScene(dt, elapsed);
      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('click', onPointerClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full" />;
}
