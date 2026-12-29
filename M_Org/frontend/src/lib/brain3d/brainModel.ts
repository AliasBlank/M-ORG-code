/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/*
 * The 3D project brain, generated in code (no model files). Axes: +x is the front of the head, +y is up, +z is the
 * right side.
 *
 * Each hemisphere starts as a finely subdivided sphere, is shaped into a cerebrum (flat medial wall, drooping
 * occipital pole, temporal lobe bulging below), and is folded with winding gyri and sulci from seeded noise, plus the
 * deeper central and lateral sulci. Every vertex is classified into a classic lobe (frontal, parietal, occipital,
 * temporal); project regions are lobes, merged or split as the number of projects requires. The left hemisphere is a
 * mirror of the right, so a project's region sits on both sides.
 *
 * Every vertex also gets an "ink" value (1 in the bottom of a sulcus or on a region boundary), used to draw the folds
 * as dark lines in the toon-shaded, ink-outlined style.
 */

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { createNoise3D } from './noise';

/** The classic lobes, in the order projects fill them (front to back, then the temporal lobe). */
export const LOBES = ['frontal', 'parietal', 'occipital', 'temporal'] as const;
export type Lobe = (typeof LOBES)[number];

/** Gap between each hemisphere's medial wall and the midline (the longitudinal fissure). */
const MIDLINE_GAP = 0.045;

/** Each vertex's neighbors (compressed: neighbors of vertex i are list[offset[i] .. offset[i + 1])). */
interface Neighbors {
  offset: Uint32Array;
  list: Uint32Array;
}

function neighborsOf(geometry: THREE.BufferGeometry): Neighbors {
  const count = geometry.getAttribute('position').count;
  const index = geometry.getIndex();
  const sets: Set<number>[] = Array.from({ length: count }, () => new Set<number>());
  if (index) {
    const array = index.array;
    for (let t = 0; t < array.length; t += 3) {
      const a = array[t];
      const b = array[t + 1];
      const c = array[t + 2];
      sets[a].add(b).add(c);
      sets[b].add(a).add(c);
      sets[c].add(a).add(b);
    }
  }
  const offset = new Uint32Array(count + 1);
  sets.forEach((set, i) => (offset[i + 1] = offset[i] + set.size));
  const list = new Uint32Array(offset[count]);
  sets.forEach((set, i) => {
    let k = offset[i];
    set.forEach((n) => (list[k++] = n));
  });
  return { offset, list };
}

/** Averages a per-vertex value with its neighbors, `passes` times, so ink edges are smooth instead of stepped. */
function blur(values: Float32Array, neighbors: Neighbors, passes: number): Float32Array {
  let current = values;
  for (let pass = 0; pass < passes; pass += 1) {
    const next = new Float32Array(current.length);
    for (let i = 0; i < current.length; i += 1) {
      let sum = current[i] * 2;
      let weight = 2;
      for (let k = neighbors.offset[i]; k < neighbors.offset[i + 1]; k += 1) {
        sum += current[neighbors.list[k]];
        weight += 1;
      }
      next[i] = sum / weight;
    }
    current = next;
  }
  return current;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Height of the lateral (Sylvian) sulcus at a front-back position: it rises toward the back. */
function lateralSulcusY(x: number): number {
  return -0.3 + (0.55 - x) * 0.26;
}

/** Front-back position of the central sulcus at a height: it slopes forward as it goes down. */
function centralSulcusX(y: number): number {
  return 0.36 - (y + 0.15) * 0.32;
}

/** Which lobe a point belongs to. `wobble` bends the boundaries so they wind like real sulci. */
function lobeAt(x: number, y: number, lateral: number, wobble: number): number {
  if (x + wobble < -0.92 + 0.12 * y) return 2; // occipital
  if (lateral > -0.25 && y + wobble < lateralSulcusY(x) && x > -0.72 && x < 0.78) return 3; // temporal
  if (x + wobble > centralSulcusX(y)) return 0; // frontal
  return 1; // parietal
}

/** The right hemisphere: geometry, each vertex's lobe and base position, and how lateral each vertex is. */
interface Hemisphere {
  geometry: THREE.BufferGeometry;
  lobe: Uint8Array;
  /** Base (unfolded) front-back and height of each vertex, used to split lobes. */
  baseX: Float32Array;
  baseY: Float32Array;
  /** How much each vertex faces sideways (1 = straight out to the side, -1 = the medial wall). */
  lateral: Float32Array;
  ink: Float32Array;
  neighbors: Neighbors;
}

function buildHemisphere(): Hemisphere {
  const noise = createNoise3D(11);
  const warpX = createNoise3D(23);
  const warpY = createNoise3D(37);
  const warpZ = createNoise3D(41);
  const fine = createNoise3D(53);
  const bend = createNoise3D(67);

  let geometry: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 72);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry = mergeVertices(geometry, 1e-5);

  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = position.count;
  const lobe = new Uint8Array(count);
  const baseX = new Float32Array(count);
  const baseY = new Float32Array(count);
  const lateral = new Float32Array(count);
  const ink = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const ux = position.getX(i);
    const uy = position.getY(i);
    const uz = position.getZ(i);

    // An ellipsoid: longer toward the back, flatter underneath, and a flat medial wall.
    let x = ux * (ux > 0 ? 1.2 : 1.32);
    let y = uy * (uy > 0 ? 0.92 : 0.6);
    let z = uz >= 0 ? uz * 0.64 : uz * 0.02;
    // The occipital pole droops a little; the frontal pole is full and round.
    y -= 0.12 * Math.max(0, -ux) ** 2;
    // The temporal lobe bulges down and out below the lateral sulcus.
    const tx = (x - 0.16) / 0.6;
    const ty = (y + 0.36) / 0.34;
    const temporal = Math.exp(-(tx * tx + ty * ty)) * Math.max(0, uz);
    y -= 0.24 * temporal;
    z += 0.1 * temporal;

    const wobble = 0.05 * bend(x * 2.4, y * 2.4, z * 2.4);
    baseX[i] = x + wobble * 0.6;
    baseY[i] = y + wobble * 0.6;
    lateral[i] = uz;
    lobe[i] = lobeAt(x, y, uz, wobble);

    // Push along the shape's normal (the ellipsoid gradient is close enough for small folds).
    const nx = x / (1.25 * 1.25);
    const ny = y / (0.8 * 0.8);
    const nz = uz >= 0 ? z / (0.64 * 0.64) : -1.8;
    const nLength = Math.hypot(nx, ny, nz) || 1;

    // Winding gyri: zero-crossings of domain-warped noise are the sulci between them.
    const wx = x * 1.4;
    const wy = y * 1.4;
    const wz = z * 1.4;
    const qx = x * 2.3 + 0.7 * warpX(wx, wy, wz);
    const qy = y * 2.3 + 0.7 * warpY(wx, wy, wz);
    const qz = z * 2.3 + 0.7 * warpZ(wx, wy, wz);
    const n1 = noise(qx, qy, qz);
    const sulcus = 1 - smoothstep(0.02, 0.17, Math.abs(n1));
    const gyrus = smoothstep(0.1, 0.6, Math.abs(n1));
    const n2 = fine(qx * 1.9 + 7.3, qy * 1.9, qz * 1.9);
    const minor = (1 - smoothstep(0.01, 0.11, Math.abs(n2))) * smoothstep(0.25, 0.5, Math.abs(n1));

    // The deeper central and lateral sulci, on the outer surface.
    const outer = smoothstep(-0.25, 0.1, uz);
    const central =
      Math.exp(-((Math.abs(x + wobble - centralSulcusX(y)) / 0.03) ** 2)) * smoothstep(-0.3, -0.1, y) * outer;
    const lateralSulcus =
      Math.exp(-((Math.abs(y + wobble - lateralSulcusY(x)) / 0.032) ** 2)) *
      smoothstep(-0.72, -0.5, x) *
      (1 - smoothstep(0.62, 0.78, x)) *
      smoothstep(-0.1, 0.25, uz);

    const medialCalm = uz < 0 ? 0.55 : 1;
    const displacement =
      medialCalm * (0.03 * gyrus - 0.045 * sulcus - 0.018 * minor) - 0.06 * central - 0.07 * lateralSulcus;

    position.setXYZ(
      i,
      x + (nx / nLength) * displacement,
      y + (ny / nLength) * displacement,
      z + (nz / nLength) * displacement + MIDLINE_GAP,
    );
    ink[i] = Math.max(sulcus, minor * 0.85, central, lateralSulcus);
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const neighbors = neighborsOf(geometry);
  return { geometry, lobe, baseX, baseY, lateral, ink: blur(ink, neighbors, 1), neighbors };
}

/** The left hemisphere: the right one mirrored across the midline, with its triangles turned to face out again. */
function mirror(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = geometry.clone();
  const position = copy.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) position.setZ(i, -position.getZ(i));
  const index = copy.getIndex();
  if (index) {
    const array = index.array as Uint32Array | Uint16Array;
    for (let i = 0; i < array.length; i += 3) {
      const b = array[i + 1];
      array[i + 1] = array[i + 2];
      array[i + 2] = b;
    }
    index.needsUpdate = true;
  }
  copy.computeVertexNormals();
  return copy;
}

/** The cerebellum: tucked under the occipital lobes, with fine horizontal folia. */
function buildCerebellum(): { geometry: THREE.BufferGeometry; ink: Float32Array } {
  const warp = createNoise3D(71);
  let geometry: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 36);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry = mergeVertices(geometry, 1e-5);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const ink = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const ux = position.getX(i);
    const uy = position.getY(i);
    const uz = position.getZ(i);
    // Two lobes joined by the narrower vermis in the middle.
    const vermis = 1 - 0.16 * Math.exp(-((uz / 0.18) ** 2)) * Math.max(0, uy);
    const x = ux * 0.46 * vermis;
    const y = uy * 0.3;
    const z = uz * 0.66;
    const stripe = Math.sin((y + 0.12 * x + 0.03 * warp(x * 3, y * 3, z * 3)) * 62);
    const groove = 1 - smoothstep(0, 0.32, Math.abs(stripe));
    const scale = 1 - 0.035 * groove;
    position.setXYZ(i, x * scale - 0.74, y * scale - 0.62, z * scale);
    ink[i] = groove;
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return { geometry, ink };
}

/** The brain stem: a tapered tube from under the cerebrum down and slightly back. */
function buildBrainStem(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.15, 0.1, 0.62, 40, 10);
  // A bulge for the pons near the top.
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const bulge = 1 + 0.35 * Math.exp(-(((y - 0.12) / 0.13) ** 2));
    position.setX(i, position.getX(i) * bulge);
    position.setZ(i, position.getZ(i) * bulge);
  }
  geometry.rotateZ(-0.3);
  geometry.translate(-0.4, -0.86, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** The parts of the brain that do not depend on the projects. Built once, on first use. */
export interface BrainShapes {
  right: THREE.BufferGeometry;
  left: THREE.BufferGeometry;
  hemisphere: Omit<Hemisphere, 'geometry'>;
  cerebellum: THREE.BufferGeometry;
  cerebellumInk: Float32Array;
  stem: THREE.BufferGeometry;
}

let shapes: BrainShapes | null = null;

export function brainShapes(): BrainShapes {
  if (shapes) return shapes;
  const { geometry, ...hemisphere } = buildHemisphere();
  const cerebellum = buildCerebellum();
  shapes = {
    right: geometry,
    left: mirror(geometry),
    hemisphere,
    cerebellum: cerebellum.geometry,
    cerebellumInk: cerebellum.ink,
    stem: buildBrainStem(),
  };
  return shapes;
}

/** How a number of project regions map onto lobes: each region is one or more whole lobes, or part of one. */
interface RegionPlan {
  /** For each lobe, the regions it is split into (front to back), or one region it belongs to entirely. */
  lobeRegions: number[][];
}

function planRegions(count: number, lobeSizes: number[]): RegionPlan {
  if (count <= 1) return { lobeRegions: [[0], [0], [0], [0]] };
  if (count === 2) return { lobeRegions: [[0], [1], [1], [0]] };
  if (count === 3) return { lobeRegions: [[0], [1], [1], [2]] };
  // Four or more: every lobe gets at least one region; the rest go to the largest lobes (largest remainder).
  const total = lobeSizes.reduce((sum, size) => sum + size, 0);
  const extra = count - 4;
  const ideal = lobeSizes.map((size) => (size / total) * extra);
  const parts = ideal.map((value) => 1 + Math.floor(value));
  let left = count - parts.reduce((sum, value) => sum + value, 0);
  const order = ideal
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest);
  for (let k = 0; left > 0; k += 1, left -= 1) parts[order[k % order.length].index] += 1;
  let next = 0;
  return {
    lobeRegions: parts.map((partCount) => Array.from({ length: partCount }, () => next++)),
  };
}

/** Where a region's label floats, on each hemisphere: a point just off the surface, and the outward direction. */
export interface RegionAnchor {
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

/** The project regions for a number of projects: a region per vertex, and label anchors per region. */
export interface RegionLayout {
  /** Region index of each hemisphere vertex (the same for both hemispheres). */
  region: Int16Array;
  /** How close each vertex is to a boundary between two regions (0–1, smoothed; drawn as ink). */
  boundary: Float32Array;
  /** Label anchors per region: [right hemisphere, left hemisphere]. */
  anchors: [RegionAnchor, RegionAnchor][];
  /** Which lobe(s) each region covers, for screen-reader descriptions. */
  lobes: Lobe[][];
}

export function regionLayout(count: number): RegionLayout {
  const { hemisphere, right, left } = brainShapes();
  const { lobe, baseX, baseY, lateral } = hemisphere;
  const vertexCount = lobe.length;
  const lobeSizes = [0, 0, 0, 0];
  for (let i = 0; i < vertexCount; i += 1) lobeSizes[lobe[i]] += 1;
  const plan = planRegions(Math.max(1, count), lobeSizes);

  const region = new Int16Array(vertexCount);
  plan.lobeRegions.forEach((regions, lobeIndex) => {
    const members: number[] = [];
    for (let i = 0; i < vertexCount; i += 1) if (lobe[i] === lobeIndex) members.push(i);
    if (regions.length === 1) {
      members.forEach((i) => (region[i] = regions[0]));
      return;
    }
    // Split along the lobe's long axis, front to back (the occipital lobe top to bottom), into equal parts.
    const key = (i: number) => (lobeIndex === 2 ? -baseY[i] : -baseX[i]);
    members.sort((a, b) => key(a) - key(b));
    members.forEach((i, rank) => {
      region[i] = regions[Math.min(regions.length - 1, Math.floor((rank / members.length) * regions.length))];
    });
  });

  const edge = new Float32Array(vertexCount);
  const index = right.getIndex();
  if (index) {
    const array = index.array;
    for (let t = 0; t < array.length; t += 3) {
      const a = array[t];
      const b = array[t + 1];
      const c = array[t + 2];
      if (region[a] !== region[b] || region[b] !== region[c]) {
        edge[a] = 1;
        edge[b] = 1;
        edge[c] = 1;
      }
    }
  }
  const boundary = blur(edge, hemisphere.neighbors, 2);

  const regionCount = Math.max(1, count);
  const anchorFor = (geometry: THREE.BufferGeometry): RegionAnchor[] => {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
    const sums = Array.from({ length: regionCount }, () => ({ p: new THREE.Vector3(), n: new THREE.Vector3(), k: 0 }));
    const fallback = Array.from({ length: regionCount }, () => ({
      p: new THREE.Vector3(),
      n: new THREE.Vector3(),
      k: 0,
    }));
    for (let i = 0; i < vertexCount; i += 1) {
      const target = lateral[i] > 0.35 ? sums[region[i]] : fallback[region[i]];
      target.p.x += position.getX(i);
      target.p.y += position.getY(i);
      target.p.z += position.getZ(i);
      target.n.x += normal.getX(i);
      target.n.y += normal.getY(i);
      target.n.z += normal.getZ(i);
      target.k += 1;
    }
    return sums.map((sum, r) => {
      const use = sum.k > 20 ? sum : fallback[r];
      const center = use.p.divideScalar(Math.max(1, use.k));
      const direction = use.n.normalize();
      return { position: center.clone().addScaledVector(direction, 0.16), normal: direction };
    });
  };
  const rightAnchors = anchorFor(right);
  const leftAnchors = anchorFor(left);

  return {
    region,
    boundary,
    anchors: rightAnchors.map((anchor, r) => [anchor, leftAnchors[r]] as [RegionAnchor, RegionAnchor]),
    lobes: Array.from({ length: regionCount }, (_, r) =>
      LOBES.filter((_, lobeIndex) => plan.lobeRegions[lobeIndex].includes(r)),
    ),
  };
}
