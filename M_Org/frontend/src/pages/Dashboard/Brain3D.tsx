import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Move3d } from 'lucide-react';

import type { Project } from '@/Interfaces';
import { projectColor } from '@/lib/projectColors';
import { cn } from '@/lib/utils';
import { regionName, useBrainRegions, useBrainStats, useRegionPreview } from './brainData';
import { MoreProjectsPreview, ProjectPreview } from './BrainPreviews';

interface Brain3DProps {
  projects: Project[];
  onNewProject: () => void;
}

function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

function getWireColor(hex: string, darkMode: boolean): THREE.Color {
  const base = new THREE.Color(hex || '#2f65a7');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  if (!darkMode && hsl.l > 0.46) {
    base.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), 0.41);
  } else if (darkMode && hsl.l < 0.42) {
    base.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), 0.56);
  }
  return base;
}

function deformCerebrumVertex(ux: number, uy: number, uz: number): THREE.Vector3 {
  let x = ux * 1.46;
  let y = uy * 0.96;
  let z = uz * 0.98;

  const dorsalArch = Math.max(0, uy) * 0.14 * Math.exp(-Math.pow((x - 0.08) / 0.95, 2));
  y += dorsalArch;

  if (x < 0) {
    const ft = Math.min(1, -x / 1.46);
    y *= 1 - 0.1 * ft * ft;
    z *= 1 - 0.16 * ft;
    if (uy < -0.15) y += 0.16 * (-uy - 0.15) * ft;
  } else {
    const ot = Math.min(1, x / 1.46);
    z *= 1 - 0.14 * ot;
    if (uy < 0) y += 0.34 * -uy * Math.pow(ot, 0.85);
  }

  const tempBulge = Math.exp(-Math.pow((x + 0.12) / 0.62, 2) - Math.pow((y + 0.42) / 0.4, 2));
  const lateral = Math.min(1, Math.abs(uz) * 1.25);
  z += Math.sign(uz || 1) * 0.14 * tempBulge * lateral;
  y -= 0.18 * tempBulge * (0.45 + 0.55 * lateral);

  const sylvian =
    Math.exp(-Math.pow((y + 0.12 + 0.24 * x) / 0.13, 2)) *
    Math.exp(-Math.pow((x + 0.28) / 0.68, 2)) *
    lateral;
  const rLen = Math.hypot(x, y, z) || 1;
  x -= (x / rLen) * 0.09 * sylvian;
  y -= (y / rLen) * 0.09 * sylvian;
  z -= (z / rLen) * 0.09 * sylvian;

  if (uy > 0.2) {
    y -= 0.038 * Math.exp(-Math.pow(z / 0.16, 2)) * (uy - 0.2);
  }

  return new THREE.Vector3(x, y, z);
}

/** Unified 3D wireframe plexus Project Brain with color-coded project clusters, neural pulses, and pinch-zoom. */
export default function Brain3D({ projects, onNewProject }: Brain3DProps) {
  const dark = useIsDark();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const items = useBrainRegions(projects);
  const { todoCounts, nextDeadlines } = useBrainStats();
  const { active, show, hide, scheduleHide, cancelHide, openPath, activate } = useRegionPreview(items, onNewProject);

  const [hoveredIdx, setHoveredIdx] = useState<number>(-1);
  const activeIndex = useMemo(() => items.findIndex((i) => i.key === active), [items, active]);

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const hoveredIdxRef = useRef(hoveredIdx);
  hoveredIdxRef.current = hoveredIdx;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const showRef = useRef(show);
  showRef.current = show;
  const activateRef = useRef(activate);
  activateRef.current = activate;
  const scheduleHideRef = useRef(scheduleHide);
  scheduleHideRef.current = scheduleHide;

  const controlsApiRef = useRef<{ zoomBy: (delta: number) => void; reset: () => void; restyle: () => void } | null>(null);

  useEffect(() => {
    controlsApiRef.current?.restyle();
  }, [activeIndex, hoveredIdx]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const n = Math.max(items.length, 1);
    const width = container.clientWidth || 560;
    const height = container.clientHeight || 360;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);

    const dom = renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.display = 'block';
    dom.style.touchAction = 'none';
    dom.style.cursor = 'grab';
    container.innerHTML = '';
    container.appendChild(dom);

    const scene = new THREE.Scene();
    const fogHex = dark ? 0x09172b : 0xd8e2ee;
    scene.fog = new THREE.Fog(fogHex, 4.3, 8.6);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    const DEFAULT_Z = 5.25;
    camera.position.set(0, 0.04, DEFAULT_Z);

    const brainGroup = new THREE.Group();
    brainGroup.position.set(0, 0.22, 0);
    scene.add(brainGroup);

    type PlexusNode = { pos: THREE.Vector3; region: number; part: 'cerebrum' | 'cerebellum' | 'stem'; adj: number[] };
    const nodes: PlexusNode[] = [];
    const edges: [number, number][] = [];
    const edgeSet = new Set<string>();

    function addEdge(a: number, b: number) {
      if (a === b) return;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      edges.push([a, b]);
      nodes[a].adj.push(b);
      nodes[b].adj.push(a);
    }

    function addMeshToPlexus(
      geo: THREE.BufferGeometry,
      part: 'cerebrum' | 'cerebellum' | 'stem',
      transformFn: (x: number, y: number, z: number) => THREE.Vector3,
      regionFn: (v: THREE.Vector3) => number,
    ) {
      const pos = geo.attributes.position;
      const localToGlobal = new Int32Array(pos.count);
      const posMap = new Map<string, number>();

      for (let i = 0; i < pos.count; i++) {
        const rx = pos.getX(i);
        const ry = pos.getY(i);
        const rz = pos.getZ(i);
        const k = `${Math.round(rx * 1000)}_${Math.round(ry * 1000)}_${Math.round(rz * 1000)}`;
        const existing = posMap.get(k);
        if (existing !== undefined) {
          localToGlobal[i] = existing;
        } else {
          const v = transformFn(rx, ry, rz);
          const gIdx = nodes.length;
          nodes.push({ pos: v, region: regionFn(v), part, adj: [] });
          posMap.set(k, gIdx);
          localToGlobal[i] = gIdx;
        }
      }

      const idxAttr = geo.index;
      if (idxAttr) {
        for (let i = 0; i < idxAttr.count; i += 3) {
          const a = localToGlobal[idxAttr.getX(i)];
          const b = localToGlobal[idxAttr.getX(i + 1)];
          const c = localToGlobal[idxAttr.getX(i + 2)];
          addEdge(a, b);
          addEdge(b, c);
          addEdge(c, a);
        }
      } else {
        for (let i = 0; i < pos.count; i += 3) {
          const a = localToGlobal[i];
          const b = localToGlobal[i + 1];
          const c = localToGlobal[i + 2];
          addEdge(a, b);
          addEdge(b, c);
          addEdge(c, a);
        }
      }
      return localToGlobal;
    }

    const cerebrumGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const cerebrumStart = nodes.length;
    const cerebrumMap = addMeshToPlexus(
      cerebrumGeo,
      'cerebrum',
      (x, y, z) => deformCerebrumVertex(x, y, z),
      (v) => {
        const wobble = 0.08 * Math.sin(v.y * 3.4 + v.z * 2.6);
        const t = Math.max(0, Math.min(0.9999, (v.x + 1.42 + wobble) / 2.84));
        return Math.floor(t * n);
      },
    );
    const cerebrumEnd = nodes.length;

    const hitGeo = cerebrumGeo.clone();
    const hitPos = hitGeo.attributes.position;
    const hitVertexRegion = new Uint8Array(hitPos.count);
    for (let i = 0; i < hitPos.count; i++) {
      const gNode = nodes[cerebrumMap[i]];
      hitPos.setXYZ(i, gNode.pos.x, gNode.pos.y, gNode.pos.z);
      hitVertexRegion[i] = gNode.region;
    }
    hitGeo.computeVertexNormals();
    const hitMesh = new THREE.Mesh(
      hitGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    brainGroup.add(hitMesh);

    const cereGeo = new THREE.IcosahedronGeometry(0.47, 1);
    const cereStart = nodes.length;
    addMeshToPlexus(
      cereGeo,
      'cerebellum',
      (x, y, z) => new THREE.Vector3(x * 1.15 + 0.68, y * 0.72 - 0.66, z * 1.32),
      () => n - 1,
    );
    const cereEnd = nodes.length;

    const stemGeo = new THREE.CylinderGeometry(0.22, 0.11, 0.74, 7, 2, true);
    const stemStart = nodes.length;
    addMeshToPlexus(
      stemGeo,
      'stem',
      (x, y, z) => {
        const p = new THREE.Vector3(x, y, z);
        p.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.24);
        p.x += 0.2;
        p.y -= 0.96;
        return p;
      },
      () => Math.min(n - 1, Math.floor(n / 2)),
    );
    const stemEnd = nodes.length;

    function stitchGroups(fromStart: number, fromEnd: number, toStart: number, toEnd: number, maxDist: number, maxPerNode: number) {
      for (let i = fromStart; i < fromEnd; i++) {
        const a = nodes[i].pos;
        const cands: [number, number][] = [];
        for (let j = toStart; j < toEnd; j++) {
          const d = a.distanceTo(nodes[j].pos);
          if (d <= maxDist) cands.push([d, j]);
        }
        cands.sort((p, q) => p[0] - q[0]);
        for (let k = 0; k < Math.min(maxPerNode, cands.length); k++) {
          addEdge(i, cands[k][1]);
        }
      }
    }
    stitchGroups(cereStart, cereEnd, cerebrumStart, cerebrumEnd, 0.52, 2);
    stitchGroups(stemStart, stemEnd, cerebrumStart, cerebrumEnd, 0.52, 2);
    stitchGroups(stemStart, stemEnd, cereStart, cereEnd, 0.48, 2);

    const linePositions = new Float32Array(edges.length * 6);
    const lineColors = new Float32Array(edges.length * 6);
    for (let i = 0; i < edges.length; i++) {
      const [u, v] = edges[i];
      linePositions[i * 6] = nodes[u].pos.x;
      linePositions[i * 6 + 1] = nodes[u].pos.y;
      linePositions[i * 6 + 2] = nodes[u].pos.z;
      linePositions[i * 6 + 3] = nodes[v].pos.x;
      linePositions[i * 6 + 4] = nodes[v].pos.y;
      linePositions[i * 6 + 5] = nodes[v].pos.z;
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: dark ? 0.72 : 0.56,
      fog: true,
    });
    brainGroup.add(new THREE.LineSegments(lineGeo, lineMat));

    const nodeGeo = new THREE.SphereGeometry(0.032, 12, 10);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
    const nodeInst = new THREE.InstancedMesh(nodeGeo, nodeMat, nodes.length);
    const dummy = new THREE.Object3D();
    brainGroup.add(nodeInst);

    const itemColors = items.map((item) =>
      getWireColor(item.kind === 'project' ? projectColor(item.project) : '#2f65a7', dark),
    );
    const mutedBase = new THREE.Color(dark ? '#274060' : '#94a7c2');
    const tmpA = new THREE.Color();
    const tmpB = new THREE.Color();

    function restyle() {
      const sel = activeIndexRef.current;
      const hov = hoveredIdxRef.current;
      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        const baseCol = itemColors[nd.region] || getWireColor('#2f65a7', dark);
        const isSel = nd.region === sel;
        const isHov = nd.region === hov;
        const isSupport = nd.part !== 'cerebrum';
        const strength = isSupport ? (isSel ? 0.72 : 0.48) : isSel || isHov ? 1.0 : 0.68;

        tmpA.copy(mutedBase).lerp(baseCol, strength);
        nodeInst.setColorAt(i, tmpA);

        const scale = isSupport ? 0.88 : isSel ? 1.2 : isHov ? 1.15 : 0.94;
        dummy.position.copy(nd.pos);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        nodeInst.setMatrixAt(i, dummy.matrix);
      }
      if (nodeInst.instanceColor) nodeInst.instanceColor.needsUpdate = true;
      nodeInst.instanceMatrix.needsUpdate = true;

      const cAttr = lineGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < edges.length; i++) {
        const [u, v] = edges[i];
        const nu = nodes[u];
        const nv = nodes[v];
        const colU = itemColors[nu.region] || getWireColor('#2f65a7', dark);
        const colV = itemColors[nv.region] || getWireColor('#2f65a7', dark);
        const strU = nu.part !== 'cerebrum' ? 0.55 : nu.region === sel || nu.region === hov ? 1.0 : 0.62;
        const strV = nv.part !== 'cerebrum' ? 0.55 : nv.region === sel || nv.region === hov ? 1.0 : 0.62;

        tmpA.copy(mutedBase).lerp(colU, strU);
        tmpB.copy(mutedBase).lerp(colV, strV);
        cAttr.setXYZ(i * 2, tmpA.r, tmpA.g, tmpA.b);
        cAttr.setXYZ(i * 2 + 1, tmpB.r, tmpB.g, tmpB.b);
      }
      cAttr.needsUpdate = true;
    }
    restyle();

    const PULSE_COUNT = 26;
    const pulseCoreGeo = new THREE.SphereGeometry(0.026, 10, 8);
    const pulseCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, fog: false });
    const pulseHaloGeo = new THREE.SphereGeometry(0.062, 10, 8);
    const pulseHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: dark ? 0.34 : 0.24,
      depthWrite: false,
      fog: false,
    });
    const pulseCoreInst = new THREE.InstancedMesh(pulseCoreGeo, pulseCoreMat, PULSE_COUNT);
    const pulseHaloInst = new THREE.InstancedMesh(pulseHaloGeo, pulseHaloMat, PULSE_COUNT);
    brainGroup.add(pulseCoreInst);
    brainGroup.add(pulseHaloInst);

    const pulses = Array.from({ length: PULSE_COUNT }, () => {
      const e = edges[Math.floor(Math.random() * edges.length)];
      return { from: e[0], to: e[1], t: Math.random(), speed: 0.35 + Math.random() * 0.45 };
    });
    const pulsePos = new THREE.Vector3();
    const pulseCol = new THREE.Color();
    const brightCol = new THREE.Color(dark ? '#ffcb05' : '#ffffff');

    function stepPulses(dt: number) {
      for (let i = 0; i < PULSE_COUNT; i++) {
        const p = pulses[i];
        p.t += dt * p.speed;
        if (p.t >= 1) {
          const neighbors = nodes[p.to].adj;
          if (neighbors.length && Math.random() < 0.78) {
            p.from = p.to;
            p.to = neighbors[Math.floor(Math.random() * neighbors.length)];
          } else {
            const e = edges[Math.floor(Math.random() * edges.length)];
            p.from = e[0];
            p.to = e[1];
          }
          p.t = 0;
        }
        const ease = p.t * p.t * (3 - 2 * p.t);
        pulsePos.lerpVectors(nodes[p.from].pos, nodes[p.to].pos, ease);
        const env = Math.sin(p.t * Math.PI);

        dummy.position.copy(pulsePos);
        dummy.scale.setScalar(0.55 + 0.65 * env);
        dummy.updateMatrix();
        pulseCoreInst.setMatrixAt(i, dummy.matrix);

        dummy.scale.setScalar(0.6 + 0.9 * env);
        dummy.updateMatrix();
        pulseHaloInst.setMatrixAt(i, dummy.matrix);

        const baseCol = itemColors[nodes[p.from].region] || getWireColor('#2f65a7', dark);
        pulseCol.copy(baseCol).lerp(brightCol, dark ? 0.42 : 0.32);
        pulseCoreInst.setColorAt(i, pulseCol);
        pulseHaloInst.setColorAt(i, baseCol);
      }
      pulseCoreInst.instanceMatrix.needsUpdate = true;
      pulseHaloInst.instanceMatrix.needsUpdate = true;
      if (pulseCoreInst.instanceColor) pulseCoreInst.instanceColor.needsUpdate = true;
      if (pulseHaloInst.instanceColor) pulseHaloInst.instanceColor.needsUpdate = true;
    }

    let targetRotY = 0.24;
    let targetRotX = 0.08;
    let targetZoom = DEFAULT_Z;
    brainGroup.rotation.set(targetRotX, targetRotY, 0);

    const clampZoom = (z: number) => Math.max(2.9, Math.min(7.0, z));
    let isDragging = false;
    let dragDist = 0;
    let prevX = 0;
    let prevY = 0;
    let lastInteraction = 0;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist: number | null = null;

    controlsApiRef.current = {
      zoomBy: (delta) => {
        targetZoom = clampZoom(targetZoom + delta);
        lastInteraction = performance.now();
      },
      reset: () => {
        targetRotY = 0.24;
        targetRotX = 0.08;
        targetZoom = DEFAULT_Z;
        lastInteraction = performance.now();
      },
      restyle,
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    function raycastRegion(clientX: number, clientY: number): number {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return -1;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(hitMesh);
      if (hits.length && hits[0].face) {
        return hitVertexRegion[hits[0].face.a];
      }
      return -1;
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetZoom = clampZoom(targetZoom + e.deltaY * 0.0025);
      lastInteraction = performance.now();
    };
    const onPointerDown = (e: PointerEvent) => {
      dom.setPointerCapture?.(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        isDragging = true;
        dragDist = 0;
        prevX = e.clientX;
        prevY = e.clientY;
        dom.style.cursor = 'grabbing';
      } else if (activePointers.size === 2) {
        isDragging = false;
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (lastPinchDist !== null) {
            targetZoom = clampZoom(targetZoom - (dist - lastPinchDist) * 0.012);
            lastInteraction = performance.now();
          }
          lastPinchDist = dist;
          return;
        }
        if (isDragging) {
          const dx = e.clientX - prevX;
          const dy = e.clientY - prevY;
          dragDist += Math.hypot(dx, dy);
          targetRotY += dx * 0.0085;
          targetRotX = Math.max(-0.55, Math.min(0.55, targetRotX + dy * 0.0065));
          prevX = e.clientX;
          prevY = e.clientY;
          lastInteraction = performance.now();
          return;
        }
      }
      if (e.pointerType === 'mouse') {
        const idx = raycastRegion(e.clientX, e.clientY);
        if (idx !== hoveredIdxRef.current) {
          setHoveredIdx(idx);
          if (idx >= 0 && itemsRef.current[idx]) {
            dom.style.cursor = 'pointer';
            showRef.current(itemsRef.current[idx].key);
          } else {
            dom.style.cursor = 'grab';
            scheduleHideRef.current();
          }
        }
      }
    };
    const onPointerLeave = () => {
      setHoveredIdx(-1);
      scheduleHideRef.current();
    };
    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      if (!isDragging) return;
      isDragging = false;
      dom.style.cursor = hoveredIdxRef.current >= 0 ? 'pointer' : 'grab';
      if (dragDist < 7) {
        const idx = raycastRegion(e.clientX, e.clientY);
        if (idx >= 0 && itemsRef.current[idx]) {
          activateRef.current(itemsRef.current[idx].key);
        }
      }
    };

    let lastW = 0;
    let lastH = 0;
    const syncSize = () => {
      const w = Math.max(100, Math.round(container.clientWidth));
      const h = Math.max(100, Math.round(container.clientHeight));
      if (w !== lastW || h !== lastH) {
        lastW = w;
        lastH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(container);

    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('pointerleave', onPointerLeave);

    let rafId = 0;
    let lastFrame = performance.now();
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      syncSize();
      stepPulses(dt);
      if (!isDragging && activePointers.size === 0 && now - lastInteraction > 2400) {
        targetRotY += 0.0022;
      }
      brainGroup.rotation.y += (targetRotY - brainGroup.rotation.y) * 0.1;
      brainGroup.rotation.x += (targetRotX - brainGroup.rotation.x) * 0.1;
      camera.position.z += (targetZoom - camera.position.z) * 0.12;
      brainGroup.position.y = 0.22 + Math.sin(now * 0.0014) * 0.02;
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      controlsApiRef.current = null;
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('pointerleave', onPointerLeave);
      renderer.dispose();
    };
  }, [items, dark]);

  let preview: React.ReactNode = null;
  if (activeIndex >= 0) {
    const item = items[activeIndex];
    if (item.kind === 'project') {
      preview = (
        <ProjectPreview
          project={item.project}
          todos={todoCounts.get(item.project.id)}
          nextDeadline={nextDeadlines.get(item.project.id)}
          onOpen={(path) => openPath(path)}
        />
      );
    } else if (item.kind === 'more') {
      preview = (
        <MoreProjectsPreview
          projects={item.projects}
          onOpen={(path) => openPath(path)}
        />
      );
    }
  }

  return (
    <div className="relative flex flex-col">
      <div
        className="relative h-[340px] sm:h-[380px] w-full overflow-hidden rounded-lg border border-[var(--c3-style-basic-border-border)]"
        style={{
          background: dark
            ? 'radial-gradient(circle at 50% 46%, #112642 0%, #09172b 66%, #050d1a 100%)'
            : 'radial-gradient(circle at 50% 46%, #e4ebf4 0%, #d8e2ee 65%, #cbd7e6 100%)',
        }}
      >
        <div ref={containerRef} className="h-full w-full" />

        {/* Zoom & Reset HUD */}
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => controlsApiRef.current?.zoomBy(-0.55)}
            className="h-7 w-7 rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)]/90 text-xs font-bold shadow-sm hover:bg-[var(--c3-style-basic-bg-secondary)]"
            title="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => controlsApiRef.current?.zoomBy(0.55)}
            className="h-7 w-7 rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)]/90 text-xs font-bold shadow-sm hover:bg-[var(--c3-style-basic-bg-secondary)]"
            title="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => controlsApiRef.current?.reset()}
            className="h-7 rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)]/90 px-2 text-[11px] font-semibold shadow-sm hover:bg-[var(--c3-style-basic-bg-secondary)]"
            title="Reset view"
          >
            Reset
          </button>
        </div>

        {/* Hover preview card */}
        {preview ? (
          <div
            role="region"
            aria-label="Preview"
            onPointerEnter={cancelHide}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') scheduleHide();
            }}
            onFocusCapture={cancelHide}
            onBlurCapture={scheduleHide}
            className="z-20 sm:absolute sm:right-3 sm:top-3 sm:w-[290px] rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] shadow-lg"
          >
            {preview}
          </div>
        ) : null}
      </div>

      {/* Project quick-select pills */}
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
        {items.map((item, idx) => {
          const color = item.kind === 'project' ? projectColor(item.project) : '#2f65a7';
          const isAct = activeIndex === idx;
          return (
            <button
              key={item.key}
              type="button"
              onMouseEnter={() => show(item.key)}
              onMouseLeave={() => scheduleHide()}
              onClick={() => activate(item.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition',
                isAct
                  ? 'border-[#ffcb05] bg-[#00274c] text-white'
                  : 'border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] text-[var(--c3-style-basic-fg-primary)] hover:bg-[var(--c3-style-basic-bg-secondary)]',
              )}
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
              {regionName(item)}
            </button>
          );
        })}
      </div>

      <p className="mt-2 flex items-center justify-center gap-1.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
        <Move3d aria-hidden="true" className="size-3.5" />
        Drag to orbit, scroll or pinch to zoom, hover to preview, and click a region to open it.
      </p>
    </div>
  );
}
