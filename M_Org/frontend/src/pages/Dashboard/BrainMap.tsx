import React, { useEffect, useMemo, useState } from 'react';

import type { Project } from '@/Interfaces';
import { projectColor } from '@/lib/projectColors';
import { cn } from '@/lib/utils';
import { regionName, useBrainRegions, useBrainStats, useRegionPreview } from './brainData';
import { MoreProjectsPreview, ProjectPreview } from './BrainPreviews';

interface BrainMapProps {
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

function adjustWireHex(hex: string, darkMode: boolean): string {
  const fallback = darkMode ? '#60a5fa' : '#2f65a7';
  const h = (hex || fallback).replace('#', '');
  if (h.length !== 6) return fallback;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let l = (max + min) / 2;
  let s = 0;
  let hue = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) hue = ((b - r) / d + 2) / 6;
    else hue = ((r - g) / d + 4) / 6;
  }
  if (!darkMode && l > 0.46) l = 0.4;
  if (darkMode && l < 0.44) {
    l = 0.58;
    s = Math.min(1, s * 1.15);
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return `rgb(${Math.round(hue2rgb(p, q, hue + 1 / 3) * 255)},${Math.round(hue2rgb(p, q, hue) * 255)},${Math.round(hue2rgb(p, q, hue - 1 / 3) * 255)})`;
}

const CEREBRUM_POLY: [number, number][] = [
  [78, 134], [84, 102], [104, 72], [136, 48], [176, 34], [220, 28],
  [266, 30], [310, 42], [350, 64], [382, 96], [400, 134], [398, 170],
  [378, 196], [344, 206], [306, 204], [274, 212], [238, 224], [198, 226],
  [160, 218], [136, 198], [148, 176], [118, 178], [92, 164],
];
const CEREBELLUM_POLY: [number, number][] = [
  [286, 210], [322, 206], [358, 212], [374, 232], [362, 256], [332, 266], [298, 260], [278, 240],
];
const STEM_POLY: [number, number][] = [
  [236, 218], [272, 214], [282, 246], [292, 276], [298, 294], [274, 296], [262, 272], [244, 246],
];
const INTERIOR_CEREBRUM: [number, number][] = [
  [116, 114], [138, 86], [174, 66], [216, 56], [260, 58], [302, 70], [342, 92], [368, 124],
  [108, 148], [144, 134], [182, 108], [224, 96], [268, 98], [312, 112], [352, 142], [372, 168],
  [170, 152], [208, 138], [250, 138], [294, 148], [332, 174],
  [172, 192], [210, 182], [248, 180], [288, 182],
];
const INTERIOR_CEREBELLUM: [number, number][] = [[314, 232], [344, 236]];
const INTERIOR_STEM: [number, number][] = [[266, 244], [278, 272]];

function pointInPoly(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Unified 2D SVG wireframe plexus Project Brain matching the 3D wireframe model. */
export default function BrainMap({ projects, onNewProject }: BrainMapProps) {
  const dark = useIsDark();
  const items = useBrainRegions(projects);
  const { todoCounts, nextDeadlines } = useBrainStats();
  const { active, show, scheduleHide, cancelHide, openPath, activate } = useRegionPreview(items, onNewProject);
  const activeIndex = items.findIndex((i) => i.key === active);

  const mesh = useMemo(() => {
    const n = Math.max(items.length, 1);
    const pts: { x: number; y: number; part: 'cerebrum' | 'cerebellum' | 'stem'; region: number }[] = [];
    const pushPts = (arr: [number, number][], part: 'cerebrum' | 'cerebellum' | 'stem') => {
      arr.forEach(([x, y]) => {
        const wobble = 6 * Math.sin(y * 0.05);
        const t = Math.max(0, Math.min(0.9999, (x - 76 + wobble) / 326));
        const region =
          part === 'cerebellum' ? n - 1 : part === 'stem' ? Math.min(n - 1, Math.floor(n / 2)) : Math.floor(t * n);
        pts.push({ x, y, part, region });
      });
    };
    pushPts(CEREBRUM_POLY, 'cerebrum');
    pushPts(INTERIOR_CEREBRUM, 'cerebrum');
    pushPts(CEREBELLUM_POLY, 'cerebellum');
    pushPts(INTERIOR_CEREBELLUM, 'cerebellum');
    pushPts(STEM_POLY, 'stem');
    pushPts(INTERIOR_STEM, 'stem');

    const all = [...pts, { x: -1000, y: -1000 }, { x: 2000, y: -1000 }, { x: 500, y: 2000 }];
    let tris: [number, number, number][] = [[pts.length, pts.length + 1, pts.length + 2]];

    const inCircumcircle = (
      p: { x: number; y: number },
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number },
    ) => {
      const ax = a.x - p.x;
      const ay = a.y - p.y;
      const bx = b.x - p.x;
      const by = b.y - p.y;
      const cx = c.x - p.x;
      const cy = c.y - p.y;
      const det =
        (ax * ax + ay * ay) * (bx * cy - cx * by) -
        (bx * bx + by * by) * (ax * cy - cx * ay) +
        (cx * cx + cy * cy) * (ax * by - bx * ay);
      const orient = (a.x - c.x) * (b.y - c.y) - (a.y - c.y) * (b.x - c.x);
      return orient > 0 ? det > 0 : det < 0;
    };

    for (let i = 0; i < pts.length; i++) {
      const p = all[i];
      const bad: [number, number, number][] = [];
      const good: [number, number, number][] = [];
      for (const tri of tris) {
        if (inCircumcircle(p, all[tri[0]], all[tri[1]], all[tri[2]])) bad.push(tri);
        else good.push(tri);
      }
      const edgeCount = new Map<string, number>();
      for (const [a, b, c] of bad) {
        (
          [
            [a, b],
            [b, c],
            [c, a],
          ] as [number, number][]
        ).forEach(([u, v]) => {
          const key = u < v ? `${u}_${v}` : `${v}_${u}`;
          edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
        });
      }
      tris = good;
      for (const [a, b, c] of bad) {
        (
          [
            [a, b],
            [b, c],
            [c, a],
          ] as [number, number][]
        ).forEach(([u, v]) => {
          const key = u < v ? `${u}_${v}` : `${v}_${u}`;
          if (edgeCount.get(key) === 1) tris.push([u, v, i]);
        });
      }
    }

    const filteredTris = tris.filter(([a, b, c]) => {
      if (a >= pts.length || b >= pts.length || c >= pts.length) return false;
      const pa = pts[a];
      const pb = pts[b];
      const pc = pts[c];
      const mx = (pa.x + pb.x + pc.x) / 3;
      const my = (pa.y + pb.y + pc.y) / 3;
      const maxEdge = Math.max(
        Math.hypot(pa.x - pb.x, pa.y - pb.y),
        Math.hypot(pb.x - pc.x, pb.y - pc.y),
        Math.hypot(pc.x - pa.x, pc.y - pa.y),
      );
      if (maxEdge > 74) return false;
      return (
        pointInPoly(mx, my, CEREBRUM_POLY) ||
        pointInPoly(mx, my, CEREBELLUM_POLY) ||
        pointInPoly(mx, my, STEM_POLY)
      );
    });

    const edgeSet = new Set<string>();
    const edges: [number, number][] = [];
    filteredTris.forEach(([a, b, c]) => {
      (
        [
          [a, b],
          [b, c],
          [c, a],
        ] as [number, number][]
      ).forEach(([u, v]) => {
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          edges.push([u, v]);
        }
      });
    });

    const centroids = Array.from({ length: n }, () => ({ x: 0, y: 0, count: 0 }));
    pts.forEach((pt) => {
      if (pt.part === 'cerebrum') {
        centroids[pt.region].x += pt.x;
        centroids[pt.region].y += pt.y;
        centroids[pt.region].count += 1;
      }
    });

    return { pts, tris: filteredTris, edges, centroids };
  }, [items.length]);

  const wireColors = useMemo(
    () => items.map((item) => adjustWireHex(item.kind === 'project' ? projectColor(item.project) : '#2f65a7', dark)),
    [items, dark],
  );
  const mutedCol = dark ? '#334e70' : '#8da2be';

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

  const pulseStep = Math.max(1, Math.floor(mesh.edges.length / 16));

  return (
    <div className="relative flex flex-col">
      <div
        className="relative flex h-[340px] sm:h-[380px] w-full items-center justify-center overflow-hidden rounded-lg border border-[var(--c3-style-basic-border-border)]"
        style={{
          background: dark
            ? 'radial-gradient(circle at 50% 46%, #112642 0%, #09172b 66%, #050d1a 100%)'
            : 'radial-gradient(circle at 50% 46%, #e4ebf4 0%, #d8e2ee 65%, #cbd7e6 100%)',
        }}
      >
        <svg viewBox="0 0 480 315" className="h-full w-full max-w-lg select-none" role="img" aria-label="2D Wireframe Project Brain">
          <g>
            {mesh.tris.map(([a, b, c], idx) => {
              const pa = mesh.pts[a];
              const pb = mesh.pts[b];
              const pc = mesh.pts[c];
              const reg = pa.part === 'cerebrum' ? pa.region : pb.part === 'cerebrum' ? pb.region : pc.region;
              const item = items[reg];
              if (!item) return null;
              const isSel = reg === activeIndex;
              return (
                <polygon
                  key={idx}
                  points={`${pa.x},${pa.y} ${pb.x},${pb.y} ${pc.x},${pc.y}`}
                  fill={wireColors[reg] || mutedCol}
                  fillOpacity={isSel ? (dark ? 0.14 : 0.09) : 0.001}
                  className="cursor-pointer transition-opacity duration-150"
                  onMouseEnter={() => show(item.key)}
                  onMouseLeave={() => scheduleHide()}
                  onClick={() => activate(item.key)}
                />
              );
            })}
          </g>
          <g className="pointer-events-none">
            {mesh.edges.map(([u, v], idx) => {
              const pu = mesh.pts[u];
              const pv = mesh.pts[v];
              const reg = pu.part === 'cerebrum' ? pu.region : pv.region;
              const isSel = reg === activeIndex;
              const isSupport = pu.part !== 'cerebrum' && pv.part !== 'cerebrum';
              return (
                <line
                  key={idx}
                  x1={pu.x}
                  y1={pu.y}
                  x2={pv.x}
                  y2={pv.y}
                  stroke={wireColors[reg] || mutedCol}
                  strokeOpacity={isSupport ? (isSel ? 0.58 : 0.38) : isSel ? 0.9 : 0.48}
                  strokeWidth={isSel && !isSupport ? 1.4 : 0.95}
                  strokeLinecap="round"
                />
              );
            })}
          </g>
          <g className="pointer-events-none">
            {mesh.edges.map(([u, v], idx) => {
              if (idx % pulseStep !== 0) return null;
              const pu = mesh.pts[u];
              const pv = mesh.pts[v];
              const col = wireColors[pu.region] || mutedCol;
              const dur = `${(1.9 + (idx % 5) * 0.45).toFixed(2)}s`;
              const begin = `${((idx % 7) * 0.35).toFixed(2)}s`;
              const pathD = `M ${pu.x} ${pu.y} L ${pv.x} ${pv.y}`;
              return (
                <g key={idx}>
                  <circle r="3.4" fill={col} fillOpacity="0.28">
                    <animateMotion dur={dur} begin={begin} repeatCount="indefinite" path={pathD} />
                  </circle>
                  <circle r="1.7" fill={dark ? '#ffcb05' : '#ffffff'} fillOpacity="0.92">
                    <animateMotion dur={dur} begin={begin} repeatCount="indefinite" path={pathD} />
                  </circle>
                </g>
              );
            })}
          </g>
          <g className="pointer-events-none">
            {mesh.pts.map((pt, idx) => {
              const isSel = pt.region === activeIndex;
              const isSupport = pt.part !== 'cerebrum';
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={isSupport ? (isSel ? 2.8 : 2.3) : isSel ? 3.5 : 2.6}
                  fill={wireColors[pt.region] || mutedCol}
                  fillOpacity={isSupport ? (isSel ? 0.82 : 0.58) : isSel ? 1 : 0.74}
                />
              );
            })}
          </g>
          <g>
            {items.map((item, idx) => {
              const c = mesh.centroids[idx];
              if (!c || !c.count) return null;
              const cx = c.x / c.count;
              const cy = c.y / c.count;
              const isSel = idx === activeIndex;
              const rawName = regionName(item);
              const shortName = rawName.length > 16 ? `${rawName.slice(0, 15)}…` : rawName;
              const pillW = Math.max(68, shortName.length * 6.2 + 20);
              const dotCol = item.kind === 'project' ? projectColor(item.project) : '#2f65a7';
              return (
                <g
                  key={item.key}
                  className="cursor-pointer"
                  onMouseEnter={() => show(item.key)}
                  onMouseLeave={() => scheduleHide()}
                  onClick={() => activate(item.key)}
                >
                  <rect
                    x={cx - pillW / 2}
                    y={cy - 11}
                    width={pillW}
                    height={22}
                    rx={11}
                    fill={isSel ? '#00274c' : dark ? 'rgba(12,33,58,0.88)' : 'rgba(255,255,255,0.88)'}
                    stroke={isSel ? '#ffcb05' : wireColors[idx] || mutedCol}
                    strokeWidth={isSel ? 1.6 : 1.1}
                  />
                  <circle cx={cx - pillW / 2 + 10} cy={cy} r={3} fill={dotCol} />
                  <text
                    x={cx + 4}
                    y={cy + 3.5}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="600"
                    fill={isSel ? '#ffffff' : dark ? '#e2ecfa' : '#0f172a'}
                  >
                    {shortName}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {preview ? (
          <div
            role="region"
            aria-label="Preview"
            onPointerEnter={cancelHide}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') scheduleHide();
            }}
            className="z-20 sm:absolute sm:right-3 sm:top-3 sm:w-[290px] rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] shadow-lg"
          >
            {preview}
          </div>
        ) : null}
      </div>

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
    </div>
  );
}
