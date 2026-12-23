/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/*
 * Geometry of the Home page brain: an anatomical line drawing in side view (front of the head on the left), in SVG
 * user units. Our own drawing in the style of a classic brain illustration: lumpy outlines where the gyri meet the
 * surface, winding sulci with short side branches, a striped cerebellum, and the brain stem.
 *
 * The upper cerebrum (frontal, parietal, and occipital lobes) is split into one region per project. Regions fan
 * out from a point below it, are sized by area, and are separated by winding seams that read like extra sulci. The
 * temporal lobe, cerebellum, and brain stem are decoration.
 *
 * Everything "random" uses a fixed seed, so the drawing is the same on every load.
 */

export type Point = [number, number];

/** A cubic Bézier: start, two control points, end. */
type Cubic = [Point, Point, Point, Point];

/** A line of the drawing and how heavy it is. */
export interface BrainStroke {
  d: string;
  width: number;
}

/** The drawing's viewBox: x, y, width, height. */
export const BRAIN_VIEWBOX = { x: 40, y: 22, width: 920, height: 760 } as const;

// ---- Small geometry helpers ------------------------------------------------------------------------------------

/** A seeded pseudo-random generator (mulberry32), so generated detail never changes between loads. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function format([x, y]: Point): string {
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

function bezierPoint([p0, p1, p2, p3]: Cubic, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

/** Chains end points into cubic segments: each entry is [control 1, control 2, end]. */
function chain(start: Point, rest: [Point, Point, Point][]): Cubic[] {
  const segments: Cubic[] = [];
  let from = start;
  rest.forEach(([c1, c2, end]) => {
    segments.push([from, c1, c2, end]);
    from = end;
  });
  return segments;
}

/** A smooth path through points (Catmull-Rom converted to cubic Béziers). */
function smoothPath(points: Point[], closed: boolean): string {
  if (points.length < 2) return '';
  const at = (index: number): Point => {
    if (closed) return points[(index + points.length) % points.length];
    return points[Math.min(points.length - 1, Math.max(0, index))];
  };
  const count = closed ? points.length : points.length - 1;
  let d = `M ${format(points[0])}`;
  for (let i = 0; i < count; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${format(c1)} ${format(c2)} ${format(p2)}`;
  }
  return closed ? `${d} Z` : d;
}

/** Points every `spacing` units along a polyline, with the distance travelled to each. */
function resample(points: Point[], spacing: number): { point: Point; distance: number }[] {
  const out: { point: Point; distance: number }[] = [{ point: points[0], distance: 0 }];
  let travelled = 0;
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    let along = spacing - carry;
    while (along <= length) {
      const t = along / length;
      out.push({ point: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], distance: travelled + along });
      along += spacing;
    }
    carry = length - (along - spacing);
    travelled += length;
  }
  const last = points[points.length - 1];
  if (out[out.length - 1].point !== last) out.push({ point: last, distance: travelled });
  return out;
}

/** Unit normal of a polyline at each resampled point (left of the direction of travel, in screen coordinates). */
function normals(points: Point[]): Point[] {
  return points.map((_, index) => {
    const a = points[Math.max(0, index - 1)];
    const b = points[Math.min(points.length - 1, index + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    return [dy / length, -dx / length];
  });
}

/**
 * Makes a line wind like a sulcus: resamples it and pushes each point sideways by two mixed waves with seeded
 * phases. The wiggle fades out at the line's ends.
 */
function meander(points: Point[], seed: number, amplitude: number, wavelength: number): Point[] {
  const rand = random(seed);
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const samples = resample(points, 5);
  const total = samples[samples.length - 1].distance || 1;
  const sideways = normals(samples.map((sample) => sample.point));
  return samples.map(({ point, distance }, index) => {
    const fade = Math.min(1, distance / 30, (total - distance) / 30);
    // A main wave plus a slower one, so lines swing in broad S-curves instead of jittering.
    const wave =
      0.7 * Math.sin((2 * Math.PI * distance) / wavelength + phaseA) +
      0.3 * Math.sin((2 * Math.PI * distance) / (wavelength * 2.4) + phaseB);
    const offset = amplitude * wave * Math.max(0, fade);
    return [point[0] + sideways[index][0] * offset, point[1] + sideways[index][1] * offset];
  });
}

/** Densely samples a chain of cubic segments. */
function sampleSegments(segments: Cubic[], perSegment = 60): Point[] {
  return segments.flatMap((segment) =>
    Array.from({ length: perSegment }, (_, index) => bezierPoint(segment, index / perSegment)),
  );
}

/**
 * Gives part of an outline the lumpy edge of a real brain: bulges where gyri reach the surface and small notches
 * between them. `lumpy(t)` says, for each point (by its share of the outline, 0–1), whether it gets the bumps.
 */
function lumpyOutline(segments: Cubic[], bumpLength: number, depth: number, lumpy: (t: number) => boolean): Point[] {
  const dense = sampleSegments(segments);
  const samples = resample([...dense, dense[0]], 4);
  const total = samples[samples.length - 1].distance;
  const outward = normals(samples.map((sample) => sample.point));
  const rand = random(7);
  // Vary each bump's size a little so the edge does not look machine-made.
  const sizes = Array.from({ length: Math.ceil(total / bumpLength) + 2 }, () => 0.6 + rand() * 0.8);
  return samples.slice(0, -1).map(({ point, distance }, index) => {
    if (!lumpy(distance / total)) return point;
    const bump = distance / bumpLength;
    const which = Math.floor(bump);
    const shape = Math.pow(Math.abs(Math.sin(Math.PI * bump)), 0.55) - 0.35;
    const offset = depth * shape * sizes[which];
    return [point[0] + outward[index][0] * offset, point[1] + outward[index][1] * offset];
  });
}

// ---- Shapes -----------------------------------------------------------------------------------------------------

const UPPER_SEGMENTS = chain(
  [168, 482],
  [
    [
      [92, 436],
      [66, 336],
      [100, 246],
    ],
    [
      [136, 146],
      [252, 66],
      [398, 54],
    ],
    [
      [524, 42],
      [658, 52],
      [758, 102],
    ],
    [
      [868, 158],
      [936, 262],
      [920, 376],
    ],
    [
      [912, 450],
      [878, 506],
      [818, 534],
    ],
    [
      [760, 552],
      [700, 540],
      [656, 516],
    ],
    // The lateral sulcus, back to front: the upper cerebrum's lower edge.
    [
      [598, 488],
      [532, 452],
      [462, 452],
    ],
    [
      [382, 452],
      [302, 488],
      [232, 494],
    ],
    [
      [208, 496],
      [186, 492],
      [168, 482],
    ],
  ],
);

// The first six segments are the outer surface; the rest is the lateral sulcus, which stays smooth.
const UPPER_POLYGON = lumpyOutline(UPPER_SEGMENTS, 46, 9, (t) => t < 0.79);

/** The upper cerebrum: the area split between projects. */
export const UPPER_CEREBRUM = smoothPath(UPPER_POLYGON, true);

const TEMPORAL_SEGMENTS = chain(
  [236, 496],
  [
    [
      [302, 482],
      [384, 454],
      [462, 456],
    ],
    [
      [534, 458],
      [596, 490],
      [658, 518],
    ],
    [
      [674, 566],
      [628, 626],
      [546, 646],
    ],
    [
      [462, 664],
      [362, 650],
      [302, 608],
    ],
    [
      [256, 576],
      [222, 534],
      [236, 496],
    ],
  ],
);

/** The temporal lobe, under the lateral sulcus (lumpy along its lower edge). */
export const TEMPORAL_LOBE = smoothPath(
  lumpyOutline(TEMPORAL_SEGMENTS, 40, 7, (t) => t > 0.42 && t < 0.97),
  true,
);

const CEREBELLUM_SEGMENTS = chain(
  [608, 592],
  [
    [
      [634, 546],
      [760, 530],
      [848, 548],
    ],
    [
      [910, 564],
      [922, 634],
      [872, 674],
    ],
    [
      [812, 720],
      [688, 714],
      [628, 676],
    ],
    [
      [592, 650],
      [592, 614],
      [608, 592],
    ],
  ],
);

/** The cerebellum, at the very bottom (finely scalloped, like its folia). */
export const CEREBELLUM = smoothPath(
  lumpyOutline(CEREBELLUM_SEGMENTS, 18, 3.5, (t) => t > 0.2 && t < 0.95),
  true,
);

/** The brain stem (pons and medulla), below the cerebellum. */
export const BRAIN_STEM =
  'M 572 610 C 606 628 624 664 622 704 C 620 728 616 748 620 772 L 676 772 C 672 744 676 718 684 694 ' +
  'C 694 664 700 640 704 624 Z';

/** About where the lateral sulcus runs; project previews open just below it. */
export const SULCUS_Y = 470;

// ---- Line work --------------------------------------------------------------------------------------------------

/** Main sulci of the upper cerebrum, as rough skeletons that are then made to wind. */
const CEREBRUM_SKELETONS: Point[][] = [
  // Central sulcus, with the precentral and postcentral sulci on either side.
  [
    [566, 58],
    [552, 120],
    [534, 178],
    [522, 236],
    [500, 296],
    [488, 354],
    [470, 414],
    [452, 452],
  ],
  [
    [474, 64],
    [458, 128],
    [442, 190],
    [428, 250],
    [408, 312],
    [392, 372],
    [374, 444],
  ],
  [
    [648, 72],
    [632, 134],
    [616, 196],
    [604, 258],
    [588, 320],
    [574, 382],
    [560, 446],
  ],
  // Frontal lobe: superior, middle, and inferior frontal sulci, plus the orbital surface.
  [
    [432, 146],
    [372, 136],
    [312, 148],
    [254, 172],
    [196, 204],
    [144, 246],
  ],
  [
    [402, 232],
    [344, 224],
    [286, 238],
    [228, 262],
    [172, 292],
    [118, 322],
  ],
  [
    [396, 318],
    [340, 304],
    [282, 312],
    [226, 330],
    [168, 354],
    [112, 382],
  ],
  [
    [344, 418],
    [292, 404],
    [238, 418],
    [188, 440],
  ],
  // Parietal lobe: intraparietal sulcus, the superior parietal lobule, and the supramarginal / angular gyri.
  [
    [604, 250],
    [664, 244],
    [724, 258],
    [782, 288],
    [834, 328],
    [878, 372],
  ],
  [
    [690, 116],
    [740, 156],
    [790, 196],
    [842, 240],
  ],
  [
    [808, 140],
    [826, 204],
    [856, 258],
    [898, 296],
  ],
  [
    [646, 440],
    [688, 400],
    [736, 380],
    [786, 392],
    [824, 420],
  ],
  [
    [702, 330],
    [744, 344],
    [776, 374],
    [790, 420],
  ],
  // Occipital lobe.
  [
    [884, 312],
    [872, 368],
    [844, 414],
    [800, 456],
  ],
  [
    [770, 488],
    [818, 494],
    [866, 478],
    [902, 444],
  ],
];

/** Shorter secondary sulci that fill the gaps between the main ones, so the folds look dense. */
// prettier-ignore
const CEREBRUM_MINOR_SKELETONS: Point[][] = [
  [[340, 86], [304, 116], [266, 108], [226, 132]],
  [[250, 92], [214, 128], [172, 158]],
  [[104, 300], [138, 288], [162, 256]],
  [[124, 430], [160, 404], [204, 398]],
  [[384, 198], [352, 186], [318, 202], [292, 196]],
  [[300, 270], [262, 286], [236, 270]],
  [[702, 186], [664, 198], [640, 232]],
  [[762, 230], [792, 262], [826, 252]],
  [[684, 300], [646, 320], [622, 362]],
  [[858, 178], [884, 228], [900, 260]],
  [[826, 380], [866, 410], [906, 400]],
  [[730, 76], [706, 108], [716, 140]],
  [[560, 480], [600, 470], [628, 482]],
];

/** Short extra sulci of the temporal lobe. */
// prettier-ignore
const TEMPORAL_MINOR_SKELETONS: Point[][] = [
  [[258, 572], [296, 556], [318, 566]],
  [[596, 582], [630, 568], [652, 556]],
];

/** Sulci of the temporal lobe. */
const TEMPORAL_SKELETONS: Point[][] = [
  [
    [268, 540],
    [330, 520],
    [400, 510],
    [470, 514],
    [540, 528],
    [604, 548],
    [648, 540],
  ],
  [
    [300, 590],
    [370, 582],
    [442, 588],
    [512, 598],
    [578, 604],
  ],
  [
    [352, 628],
    [420, 628],
    [492, 632],
    [552, 626],
  ],
];

/** Short side branches off a sulcus, curling a little, so the folds look convoluted rather than parallel. */
function branches(skeleton: Point[], seed: number, count: number): Point[][] {
  const rand = random(seed * 31 + 5);
  const samples = resample(skeleton, 6).map((sample) => sample.point);
  const sideways = normals(samples);
  return Array.from({ length: count }, () => {
    const index = Math.floor((0.12 + rand() * 0.76) * (samples.length - 1));
    const [x, y] = samples[index];
    const side = rand() < 0.5 ? -1 : 1;
    const [nx, ny] = sideways[index];
    const tilt = (rand() - 0.5) * 0.9;
    const dx = nx * side * Math.cos(tilt) - ny * side * Math.sin(tilt);
    const dy = ny * side * Math.cos(tilt) + nx * side * Math.sin(tilt);
    const length = 30 + rand() * 44;
    const curl = (rand() < 0.5 ? -1 : 1) * (14 + rand() * 22);
    // Out from the sulcus, bending to one side, ending in a small hook like the rounded end of a gyrus.
    return [
      [x, y],
      [x + dx * length * 0.45 - dy * curl * 0.25, y + dy * length * 0.45 + dx * curl * 0.25],
      [x + dx * length * 0.85 - dy * curl * 0.7, y + dy * length * 0.85 + dx * curl * 0.7],
      [x + dx * length * 0.95 - dy * curl * 1.25, y + dy * length * 0.95 + dx * curl * 1.25],
    ];
  });
}

function sulci(skeletons: Point[][], seedBase: number, branchCount: number): BrainStroke[] {
  return skeletons.flatMap((skeleton, index) => {
    const seed = seedBase + index * 17;
    const main = { d: smoothPath(meander(skeleton, seed, 9, 92), false), width: 5 };
    const side = branches(skeleton, seed, branchCount).map((branch) => ({
      d: smoothPath(
        resample(branch, 6).map((sample) => sample.point),
        false,
      ),
      width: 3.8,
    }));
    return [main, ...side];
  });
}

/** Winding sulci (with side branches) of the upper cerebrum; drawn clipped to it. */
export const CEREBRUM_SULCI: BrainStroke[] = [
  ...sulci(CEREBRUM_SKELETONS, 101, 5),
  ...sulci(CEREBRUM_MINOR_SKELETONS, 301, 1),
];

/** Sulci of the temporal lobe; drawn clipped to it. */
export const TEMPORAL_SULCI: BrainStroke[] = [
  ...sulci(TEMPORAL_SKELETONS, 503, 3),
  ...sulci(TEMPORAL_MINOR_SKELETONS, 701, 1),
];

/** The cerebellum's fine parallel folia; drawn clipped to it. */
export const CEREBELLUM_FOLIA: BrainStroke[] = Array.from({ length: 11 }, (_, index) => {
  const y = 552 + index * 15;
  const sag = 26 - index * 1.5;
  const line: Point[] = [
    [590, y + 18],
    [680, y - sag * 0.6],
    [770, y - sag],
    [860, y - sag * 0.4],
    [940, y + 22],
  ];
  return { d: smoothPath(meander(line, 900 + index, 1.4, 140), false), width: index % 3 === 0 ? 3 : 2.2 };
});

/** A few lines on the brain stem. */
export const BRAIN_STEM_LINES: BrainStroke[] = [
  { d: 'M 604 640 C 630 652 660 652 690 640', width: 3 },
  { d: 'M 648 676 C 646 712 644 740 646 770', width: 2.4 },
];

// ---- Project regions --------------------------------------------------------------------------------------------

/** The point the project regions fan out from (below the upper cerebrum, so every ray crosses it once). */
const FAN_CENTER: Point = [480, 640];

/**
 * Angles (degrees, counter-clockwise from the +x axis, y up) the fan spans, front to back. It reaches past the
 * horizontal on both sides so it covers the whole upper cerebrum; regions are then sized by area, not angle.
 */
const FAN_FROM = 188;
const FAN_TO = -8;

/** Far enough that every ray leaves the cerebrum before it ends. */
const RAY_LENGTH = 900;

function polar(angle: number, radius: number): Point {
  const radians = (angle * Math.PI) / 180;
  return [FAN_CENTER[0] + radius * Math.cos(radians), FAN_CENTER[1] - radius * Math.sin(radians)];
}

/** A boundary ray's gentle curve: it leaves the fan center leaning back and bends forward. */
function boundary(angle: number): { control: Point; end: Point } {
  return { control: polar(angle - 11, RAY_LENGTH * 0.42), end: polar(angle + 4, RAY_LENGTH) };
}

function quadPoint(control: Point, end: Point, t: number): Point {
  const u = 1 - t;
  return [
    u * u * FAN_CENTER[0] + 2 * u * t * control[0] + t * t * end[0],
    u * u * FAN_CENTER[1] + 2 * u * t * control[1] + t * t * end[1],
  ];
}

function quadTangent(control: Point, end: Point, t: number): Point {
  return [
    2 * (1 - t) * (control[0] - FAN_CENTER[0]) + 2 * t * (end[0] - control[0]),
    2 * (1 - t) * (control[1] - FAN_CENTER[1]) + 2 * t * (end[1] - control[1]),
  ];
}

/** Whether a point is inside the upper cerebrum (even-odd ray casting against its lumpy outline). */
function insideCerebrum([x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = UPPER_POLYGON.length - 1; i < UPPER_POLYGON.length; j = i, i += 1) {
    const [xi, yi] = UPPER_POLYGON[i];
    const [xj, yj] = UPPER_POLYGON[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Angle step (degrees) and radius step used to measure how much cerebrum lies along each ray. */
const AREA_ANGLE_STEP = 1;
const AREA_RADIUS_STEP = 10;

let cumulativeArea: { angle: number; area: number }[] | null = null;

/** Cumulative cerebrum area from {@link FAN_FROM} per {@link AREA_ANGLE_STEP} (polar area: sum of r·dr·dθ), built once. */
function areaTable(): { angle: number; area: number }[] {
  if (cumulativeArea) return cumulativeArea;
  const rows: { angle: number; area: number }[] = [];
  let area = 0;
  for (let angle = FAN_FROM; angle >= FAN_TO; angle -= AREA_ANGLE_STEP) {
    for (let radius = AREA_RADIUS_STEP; radius < RAY_LENGTH; radius += AREA_RADIUS_STEP) {
      if (insideCerebrum(polar(angle, radius))) area += radius * AREA_RADIUS_STEP;
    }
    rows.push({ angle, area });
  }
  cumulativeArea = rows;
  return rows;
}

/** The angle by which a share (0–1) of the cerebrum's area has been covered, front to back. */
function angleAtShare(share: number): number {
  if (share <= 0) return FAN_FROM;
  if (share >= 1) return FAN_TO;
  const table = areaTable();
  const target = share * table[table.length - 1].area;
  const row = table.find((entry) => entry.area >= target);
  return row ? row.angle : FAN_TO;
}

/** A boundary between two regions as a winding polyline from the fan center outward. */
function seamLine(angle: number, seed: number): Point[] {
  const { control, end } = boundary(angle);
  const curve = Array.from({ length: 48 }, (_, index) => quadPoint(control, end, index / 47));
  return meander(curve, seed, 10, 120);
}

const SAMPLES = 160;

/** One project region: its fill path, the seam on its front edge, and where (and how) its label fits. */
export interface BrainRegion {
  path: string;
  /** The winding seam between this region and the one in front of it; empty for the front-most region. */
  seam: string;
  /** The label's center, on the region's centerline. */
  label: Point;
  /** Rotation (degrees) that runs the label along the region; 0 for horizontal labels. */
  labelAngle: number;
  /** About how long the label may be, in user units. */
  labelWidth: number;
  /** About how thick the region is at the label, in user units (limits the font size of rotated labels). */
  labelThickness: number;
}

/** Above this many regions, labels run along their region instead of across it. */
export const ROTATE_LABELS_ABOVE = 5;

/** Splits the upper cerebrum into `count` regions of about equal area, front of the brain first. */
export function brainRegions(count: number): BrainRegion[] {
  const total = Math.max(1, count);
  const rotate = total > ROTATE_LABELS_ABOVE;
  const angles = Array.from({ length: total + 1 }, (_, index) => angleAtShare(index / total));
  // The outermost edges are outside the cerebrum, so they need no winding; inner seams get their own seed.
  const lines = angles.map((angle, index) =>
    index === 0 || index === total
      ? (() => {
          const { control, end } = boundary(angle);
          return Array.from({ length: 24 }, (_, step) => quadPoint(control, end, step / 23));
        })()
      : seamLine(angle, 1000 + index * 37),
  );

  return Array.from({ length: total }, (_, index) => {
    const start = angles[index];
    const end = angles[index + 1];
    const front = lines[index];
    const back = lines[index + 1];
    const path = [
      `M ${format(front[0])}`,
      ...front.slice(1).map((point) => `L ${format(point)}`),
      // Close over the top with an arc at the rays' length, so even a single wide region is the right shape.
      `A ${RAY_LENGTH} ${RAY_LENGTH} 0 ${start - end > 180 ? 1 : 0} 1 ${format(back[back.length - 1])}`,
      ...back
        .slice(0, -1)
        .reverse()
        .map((point) => `L ${format(point)}`),
      'Z',
    ].join(' ');

    // Walk the region's centerline and find the stretch that is inside the cerebrum.
    const middle = boundary(angleAtShare((index + 0.5) / total));
    let firstInside = -1;
    let lastInside = -1;
    for (let i = 0; i <= SAMPLES; i += 1) {
      if (insideCerebrum(quadPoint(middle.control, middle.end, i / SAMPLES))) {
        if (firstInside < 0) firstInside = i;
        lastInside = i;
      }
    }
    const seam = index === 0 ? '' : smoothPath(front, false);
    if (firstInside < 0) {
      return {
        path,
        seam,
        label: quadPoint(middle.control, middle.end, 0.4),
        labelAngle: 0,
        labelWidth: 80,
        labelThickness: 20,
      };
    }
    const t0 = firstInside / SAMPLES;
    const t1 = lastInside / SAMPLES;
    const t = t0 + (t1 - t0) * (total === 1 ? 0.5 : 0.52);
    const label = quadPoint(middle.control, middle.end, t);
    const from = quadPoint(middle.control, middle.end, t0);
    const to = quadPoint(middle.control, middle.end, t1);
    const insideLength = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const a = quadPoint(boundary(start).control, boundary(start).end, t);
    const b = quadPoint(boundary(end).control, boundary(end).end, t);
    const thickness = Math.hypot(a[0] - b[0], a[1] - b[1]);

    let labelAngle = 0;
    if (rotate) {
      const [dx, dy] = quadTangent(middle.control, middle.end, t);
      labelAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (labelAngle > 90) labelAngle -= 180;
      if (labelAngle <= -90) labelAngle += 180;
    }
    return {
      path,
      seam,
      label,
      labelAngle,
      labelWidth: rotate ? insideLength * 0.8 : Math.min(thickness * 0.95, 520),
      labelThickness: thickness,
    };
  });
}

/** A point of the drawing as a percentage of the drawing's width and height (for HTML overlays). */
export function toPercent([x, y]: Point): { left: number; top: number } {
  return {
    left: ((x - BRAIN_VIEWBOX.x) / BRAIN_VIEWBOX.width) * 100,
    top: ((y - BRAIN_VIEWBOX.y) / BRAIN_VIEWBOX.height) * 100,
  };
}
