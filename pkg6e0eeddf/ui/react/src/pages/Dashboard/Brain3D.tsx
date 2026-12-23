/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Move3d } from 'lucide-react';

import type { Project } from '@/Interfaces';
import { brainShapes, regionLayout, RegionLayout } from '@/lib/brain3d/brainModel';
import { projectColor } from '@/lib/projectColors';
import { cn } from '@/lib/utils';
import { RegionItem, regionName, useBrainRegions, useBrainStats, useRegionPreview } from './brainData';
import { MoreProjectsPreview, ProjectPreview } from './BrainPreviews';

/**
 * Toon colors for each theme: paper, ink, and how strongly regions take their project's color. In dark mode the
 * ink is white and project colors are softened (see {@link softProjectColor}) so they read gently on navy.
 */
const PALETTE = {
  light: { paper: '#f4f7fb', ink: '#0b1f36', tint: 0.62, active: 0.92, dim: 0.28 },
  dark: { paper: '#2c4b6e', ink: '#ffffff', tint: 0.5, active: 0.78, dim: 0.22 },
} as const;

/**
 * A project color as the dark-mode brain shows it: less saturated, and lifted to at least a medium lightness so a
 * navy project still stands out from the navy brain.
 */
function softProjectColor(color: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, hsl.s * 0.62, Math.min(0.74, Math.max(0.56, hsl.l * 0.85 + 0.18)));
}

/** Radians per second of the idle spin, and how long after the last interaction it resumes. */
const SPIN_SPEED = 0.16;
const RESUME_AFTER_MS = 2500;
/** How far the brain may tilt up or down (radians). */
const MAX_TILT = 0.32;
/** Thickness of the ink outline around each part. */
const OUTLINE = 0.014;

/** Whether the app is in dark mode (the `dark` class on the document), kept up to date. */
function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return undefined;
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** A three-step light ramp, which gives MeshToonMaterial its flat, cartoon bands. */
function useToonRamp(): THREE.DataTexture {
  return useMemo(() => {
    const texture = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }, []);
}

/** An inverted-hull outline: the back faces of the mesh, pushed out along their normals and drawn in ink. */
function useOutlineMaterial(color: string): THREE.ShaderMaterial {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(color) }, thickness: { value: OUTLINE } },
        vertexShader:
          'uniform float thickness; void main() { vec3 p = position + normal * thickness; ' +
          'gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
        fragmentShader: 'uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }',
        side: THREE.BackSide,
      }),
    // The color is updated below without rebuilding the material.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    (material.uniforms.color.value as THREE.Color).set(color);
  }, [color, material]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Writes each vertex's color: the region's tint on paper, with ink in the sulci and on region boundaries. */
function paintHemisphere(
  geometry: THREE.BufferGeometry,
  layout: RegionLayout,
  ink: Float32Array,
  regionColors: (THREE.Color | null)[],
  activeRegion: number,
  dark: boolean,
) {
  const palette = dark ? PALETTE.dark : PALETTE.light;
  const paper = new THREE.Color(palette.paper);
  const inkColor = new THREE.Color(palette.ink);
  const count = layout.region.length;
  let attribute = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!attribute || attribute.count !== count) {
    attribute = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('color', attribute);
  }
  const tints = regionColors.map((color, r) => {
    const amount = activeRegion < 0 ? palette.tint : r === activeRegion ? palette.active : palette.dim;
    if (!color) return paper.clone();
    return paper.clone().lerp(dark ? softProjectColor(color) : color, amount);
  });
  const mixed = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    const amount = Math.max(smoothstep(0.32, 0.6, layout.boundary[i]), smoothstep(0.5, 0.82, ink[i]));
    mixed.copy(tints[layout.region[i]] ?? paper).lerp(inkColor, amount);
    attribute.setXYZ(i, mixed.r, mixed.g, mixed.b);
  }
  attribute.needsUpdate = true;
}

function paintInk(geometry: THREE.BufferGeometry, ink: Float32Array | null, dark: boolean) {
  const palette = dark ? PALETTE.dark : PALETTE.light;
  const paper = new THREE.Color(palette.paper);
  const inkColor = new THREE.Color(palette.ink);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const mixed = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    mixed.copy(paper).lerp(inkColor, ink ? smoothstep(0.5, 0.85, ink[i]) : 0);
    colors[i * 3] = mixed.r;
    colors[i * 3 + 1] = mixed.g;
    colors[i * 3 + 2] = mixed.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Screen positions of region labels, written every frame by the scene and read by the overlay. */
interface LabelStore {
  elements: (HTMLDivElement | null)[];
  screen: { x: number; y: number; visible: number }[];
}

interface SceneProps {
  layout: RegionLayout;
  regionColors: (THREE.Color | null)[];
  activeRegion: number;
  dark: boolean;
  spin: boolean;
  labels: React.MutableRefObject<LabelStore>;
  onHover: (region: number | null, pointerType: string) => void;
  onSelect: (region: number, pointerType: string) => void;
}

function BrainScene({ layout, regionColors, activeRegion, dark, spin, labels, onHover, onSelect }: SceneProps) {
  const shapes = useMemo(() => brainShapes(), []);
  const ramp = useToonRamp();
  const palette = dark ? PALETTE.dark : PALETTE.light;
  const outline = useOutlineMaterial(palette.ink);
  const group = useRef<THREE.Group>(null);
  const { camera, gl, invalidate, size } = useThree();

  // Turning: yaw (left/right) is free; tilt is limited. Starts showing the left side, front of the head to the left.
  const yaw = useRef(Math.PI);
  const tilt = useRef(0.08);
  const lastInteraction = useRef(0);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pointerType = useRef('mouse');

  useEffect(() => {
    paintHemisphere(shapes.right, layout, shapes.hemisphere.ink, regionColors, activeRegion, dark);
    paintHemisphere(shapes.left, layout, shapes.hemisphere.ink, regionColors, activeRegion, dark);
    invalidate();
  }, [shapes, layout, regionColors, activeRegion, dark, invalidate]);

  useEffect(() => {
    paintInk(shapes.cerebellum, shapes.cerebellumInk, dark);
    paintInk(shapes.stem, null, dark);
    invalidate();
  }, [shapes, dark, invalidate]);

  useEffect(() => {
    const element = gl.domElement;
    const onDown = (event: PointerEvent) => {
      pointerType.current = event.pointerType;
      drag.current = { x: event.clientX, y: event.clientY, moved: false };
    };
    const onMove = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      if (!current.moved && Math.hypot(dx, dy) < 5) return;
      current.moved = true;
      current.x = event.clientX;
      current.y = event.clientY;
      yaw.current += dx * 0.009;
      tilt.current = Math.max(-MAX_TILT, Math.min(MAX_TILT, tilt.current + dy * 0.006));
      lastInteraction.current = performance.now();
      element.style.cursor = 'grabbing';
      invalidate();
    };
    const onUp = () => {
      if (drag.current?.moved) lastInteraction.current = performance.now();
      window.setTimeout(() => (drag.current = null), 0);
      element.style.cursor = '';
    };
    element.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [gl, invalidate]);

  const worldPosition = useMemo(() => new THREE.Vector3(), []);
  const worldNormal = useMemo(() => new THREE.Vector3(), []);
  const toCamera = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const node = group.current;
    if (!node) return;
    const idle = performance.now() - lastInteraction.current > RESUME_AFTER_MS;
    const turning = spin && idle && activeRegion < 0 && !drag.current?.moved;
    if (turning) yaw.current += Math.min(delta, 0.05) * SPIN_SPEED;
    node.rotation.set(tilt.current, yaw.current, 0);
    node.updateMatrixWorld();

    // Float each label over whichever hemisphere's copy of its region faces the camera more.
    layout.anchors.forEach((pair, r) => {
      let best = { x: 0, y: 0, facing: -2 };
      pair.forEach((anchor) => {
        worldPosition.copy(anchor.position).applyMatrix4(node.matrixWorld);
        worldNormal.copy(anchor.normal).transformDirection(node.matrixWorld);
        toCamera.copy(camera.position).sub(worldPosition).normalize();
        const facing = worldNormal.dot(toCamera);
        if (facing > best.facing) {
          const projected = worldPosition.clone().project(camera);
          best = { x: ((projected.x + 1) / 2) * size.width, y: ((1 - projected.y) / 2) * size.height, facing };
        }
      });
      labels.current.screen[r] = { x: best.x, y: best.y, visible: smoothstep(-0.05, 0.4, best.facing) };
    });

    // Place labels most-visible first (the highlighted one always first); hide any that would overlap one already
    // placed, so names never pile up on top of each other.
    const order = labels.current.screen
      .map((point, r) => ({ r, priority: (r === activeRegion ? 10 : 0) + point.visible }))
      .sort((a, b) => b.priority - a.priority);
    const placed: { left: number; top: number; right: number; bottom: number }[] = [];
    order.forEach(({ r }) => {
      const point = labels.current.screen[r];
      const element = labels.current.elements[r];
      if (!element) return;
      const halfWidth = element.offsetWidth / 2 + 4;
      const halfHeight = element.offsetHeight / 2 + 2;
      const box = {
        left: point.x - halfWidth,
        top: point.y - halfHeight,
        right: point.x + halfWidth,
        bottom: point.y + halfHeight,
      };
      const overlaps =
        point.visible > 0.05 &&
        placed.some(
          (other) =>
            box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
        );
      const opacity = overlaps ? 0 : point.visible;
      if (opacity > 0.05) placed.push(box);
      element.style.transform = `translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px) translate(-50%, -50%)`;
      element.style.opacity = opacity.toFixed(2);
    });

    if (turning || (spin && !idle)) invalidate();
  });

  const regionOf = (event: ThreeEvent<PointerEvent | MouseEvent>) => {
    const face = event.face;
    return face ? layout.region[face.a] : -1;
  };

  const hemisphereEvents = {
    onPointerMove: (event: ThreeEvent<PointerEvent>) => {
      if (drag.current?.moved) return;
      event.stopPropagation();
      onHover(regionOf(event), event.nativeEvent.pointerType);
    },
    onPointerOut: (event: ThreeEvent<PointerEvent>) => onHover(null, event.nativeEvent.pointerType),
    onClick: (event: ThreeEvent<MouseEvent>) => {
      if (event.delta > 6 || drag.current?.moved) return;
      event.stopPropagation();
      const region = regionOf(event);
      if (region >= 0) onSelect(region, pointerType.current);
    },
  };

  // three.js scene elements take props (geometry, intensity, …) that the DOM-attribute lint rule does not know.
  /* eslint-disable react/no-unknown-property */
  return (
    <>
      <ambientLight intensity={1.35} />
      <directionalLight position={[2.5, 3.5, 4]} intensity={2.1} />
      <directionalLight position={[-3, -1, -2]} intensity={0.5} />
      <group ref={group} position={[0, 0.2, 0]}>
        <mesh geometry={shapes.stem} renderOrder={0}>
          <meshToonMaterial vertexColors gradientMap={ramp} />
        </mesh>
        <mesh geometry={shapes.stem} material={outline} />
        <mesh geometry={shapes.cerebellum}>
          <meshToonMaterial vertexColors gradientMap={ramp} />
        </mesh>
        <mesh geometry={shapes.cerebellum} material={outline} />
        <mesh geometry={shapes.right} {...hemisphereEvents}>
          <meshToonMaterial vertexColors gradientMap={ramp} />
        </mesh>
        <mesh geometry={shapes.right} material={outline} />
        <mesh geometry={shapes.left} {...hemisphereEvents}>
          <meshToonMaterial vertexColors gradientMap={ramp} />
        </mesh>
        <mesh geometry={shapes.left} material={outline} />
      </group>
    </>
  );
  /* eslint-enable react/no-unknown-property */
}

/** Lines the preview card up with a label's height on screen; the card sits at the side away from the label. */
function cardStyle(point: { x: number; y: number }, height: number): React.CSSProperties {
  // The card's position follows the rotating model; it reaches CSS through a custom property.
  const y = Math.min(height - 150, Math.max(150, point.y));
  return { '--brain-card-y': `${Math.round(y)}px` } as React.CSSProperties;
}

interface Brain3DProps {
  projects: Project[];
  onNewProject: () => void;
}

/**
 * The 3D project brain: a generated, toon-shaded brain with ink outlines whose lobes are the user's active projects.
 * It turns slowly on its own; drag to turn it. Hover (or tap) a region to preview the project and click (or tap
 * again) to open it. Labels float over the side of each region facing the viewer.
 */
export default function Brain3D({ projects, onNewProject }: Brain3DProps) {
  const dark = useIsDark();
  const reducedMotion = useReducedMotion();
  const items = useBrainRegions(projects);
  const layout = useMemo(() => regionLayout(items.length), [items.length]);
  const { todoCounts, nextDeadlines } = useBrainStats();
  const { active, show, scheduleHide, cancelHide, hide, openPath, activate } = useRegionPreview(items, onNewProject);
  const container = useRef<HTMLDivElement>(null);
  const labels = useRef<LabelStore>({ elements: [], screen: [] });
  const [cardAnchor, setCardAnchor] = useState<{ x: number; y: number } | null>(null);
  const [onScreen, setOnScreen] = useState(true);

  // Pause the idle spin while the brain is scrolled out of view.
  useEffect(() => {
    const element = container.current;
    if (!element || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.05 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const regionColors = useMemo(
    () => items.map((item) => (item.kind === 'project' ? new THREE.Color(projectColor(item.project)) : null)),
    [items],
  );
  const activeIndex = items.findIndex((item) => item.key === active);

  // Anchor the preview at the active region's label when it opens.
  useEffect(() => {
    if (activeIndex < 0) {
      setCardAnchor(null);
      return;
    }
    const point = labels.current.screen[activeIndex];
    if (point) setCardAnchor({ x: point.x, y: point.y });
  }, [activeIndex]);

  const onHover = (region: number | null, pointerType: string) => {
    if (pointerType !== 'mouse') return;
    if (region == null || region < 0) scheduleHide();
    else show(items[region].key);
  };

  const onSelect = (region: number, pointerType: string) => {
    const key = items[region].key;
    if (pointerType !== 'mouse' && active !== key) {
      show(key);
      return;
    }
    activate(key);
  };

  let preview: React.ReactNode = null;
  const activeItem: RegionItem | undefined = items[activeIndex];
  if (activeItem?.kind === 'project') {
    preview = (
      <ProjectPreview
        project={activeItem.project}
        todos={todoCounts.get(activeItem.project.id)}
        nextDeadline={nextDeadlines.get(activeItem.project.id)}
        onOpen={openPath}
      />
    );
  } else if (activeItem?.kind === 'more') {
    preview = <MoreProjectsPreview projects={activeItem.projects} onOpen={openPath} />;
  }

  const width = container.current?.clientWidth ?? 800;
  const height = container.current?.clientHeight ?? 660;
  const cardOnLeft = cardAnchor ? cardAnchor.x > width / 2 : false;

  return (
    <div className="brain3d relative mx-auto w-full max-w-[820px]">
      <div
        ref={container}
        className="relative aspect-[920/760] w-full cursor-grab touch-pan-y select-none"
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') scheduleHide();
        }}
      >
        <Canvas
          frameloop="demand"
          dpr={[1, 2]}
          gl={{ antialias: true, alpha: true }}
          camera={{ position: [0, 0, 5.1], fov: 30 }}
          aria-hidden="true"
        >
          <BrainScene
            layout={layout}
            regionColors={regionColors}
            activeRegion={activeIndex}
            dark={dark}
            spin={!reducedMotion && onScreen}
            labels={labels}
            onHover={onHover}
            onSelect={onSelect}
          />
        </Canvas>

        {/* Region labels, positioned every frame by the scene. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {items.map((item, index) => {
            const counts = item.kind === 'project' ? todoCounts.get(item.project.id) : undefined;
            return (
              <div
                key={item.key}
                ref={(element) => {
                  labels.current.elements[index] = element;
                }}
                className={cn(
                  'brain3d__label absolute left-0 top-0 flex max-w-[180px] flex-col items-center text-center transition-[filter] duration-150',
                  activeIndex === index && 'brain3d__label--active',
                )}
              >
                <span className="text-c3-bold-label-l1 leading-tight">{regionName(item)}</span>
                {counts?.open ? (
                  <span className="text-c3-regular-label-l4">
                    {counts.open} to-do{counts.open === 1 ? '' : 's'}
                  </span>
                ) : item.kind === 'empty' ? (
                  <span className="text-c3-regular-label-l4">Click to start</span>
                ) : null}
              </div>
            );
          })}
        </div>

        {preview && cardAnchor ? (
          <div
            role="region"
            aria-label="Preview"
            style={cardStyle(cardAnchor, height)}
            onPointerEnter={cancelHide}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') scheduleHide();
            }}
            onFocusCapture={cancelHide}
            onBlurCapture={scheduleHide}
            className={cn(
              'z-20 mt-4 w-full cursor-auto rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] shadow-lg animate-in fade-in zoom-in-95 duration-150',
              // The card opens at the edge away from the highlighted region, so the region stays in view.
              'sm:absolute sm:mt-0 sm:w-[300px] sm:top-[var(--brain-card-y)] sm:-translate-y-1/2',
              cardOnLeft ? 'sm:left-0' : 'sm:right-0',
            )}
          >
            {preview}
          </div>
        ) : null}
      </div>

      <p className="mt-2 flex items-center justify-center gap-1.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
        <Move3d aria-hidden="true" className="size-3.5" />
        Drag to turn the brain. Hover over a region to preview it, and click to open it.
      </p>

      {/* Keyboard and screen-reader access to every region. */}
      <ul className="sr-only" aria-label="Brain regions">
        {items.map((item, index) => (
          <li key={item.key}>
            <button
              type="button"
              onFocus={() => show(item.key)}
              onBlur={scheduleHide}
              onKeyDown={(event) => {
                if (event.key === 'Escape') hide();
              }}
              onClick={() => activate(item.key)}
            >
              {regionName(item)} ({layout.lobes[index]?.join(' and ')} lobe
              {(layout.lobes[index]?.length ?? 0) > 1 ? 's' : ''})
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
