// Dimension annotations for the preview: a width, depth and height line with a
// text label for each part. Input boxes are in model space (Z up); the lines are
// built directly in scene space (Y up).

import { DECIMAL_SEPARATOR } from '../ui/strings';
import * as THREE from 'three';
import type { Aabb } from '../geometry/analysis';

const LINE_COLOR = 0x9fc1ff;
/** Distance between the part and its dimension lines, mm. */
const OFFSET = 7;
/** Half length of the end ticks, mm. */
const TICK = 2;
/** Label height as a fraction of the viewport height. */
const LABEL_SCALE = 0.022;

export type DimensionAxis = 'x' | 'y' | 'z';

/** What a label measures; stored in the label sprite's userData for dragging. */
export interface DimensionHandle {
  /** Index of the part in the list given to buildDimensions. */
  part: number;
  /** Model axis the dimension runs along. */
  axis: DimensionAxis;
  /** Measured value in mm. */
  value: number;
  /** End points of the dimension line in scene space; the value grows from a towards b. */
  a: THREE.Vector3;
  b: THREE.Vector3;
  /** For the handle of a dividing wall: which wall it moves, counted along the axis. */
  wall?: number;
}

/** A dividing wall that can be dragged sideways. Model space, Z up. */
export interface WallHandle {
  /** Index of the part the wall belongs to. */
  part: number;
  /** The axis the wall moves along. */
  axis: 'x' | 'y';
  /** Which wall along that axis. */
  index: number;
  /** Where the handle sits: on top of the wall. */
  position: readonly [number, number, number];
  /** The wall's place along the axis, measured from the middle of the box. */
  value: number;
}

/** A measurement shown as a label only, e.g. the inside width of a compartment. Model space, Z up. */
export interface DimensionNote {
  position: readonly [number, number, number];
  value: number;
}

/** Half the length of the invisible line a wall handle is dragged along, mm. */
const HANDLE_REACH = 5;

/** "70 mm", "66,8 mm": one decimal only when it is needed. */
export function formatDimension(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', DECIMAL_SEPARATOR);
  return `${text} mm`;
}

function makeLabel(text: string, quiet = false): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const height = 64;
  const font = '600 40px system-ui, -apple-system, "Segoe UI", sans-serif';
  const measure = canvas.getContext('2d');
  if (!measure) return new THREE.Sprite();
  measure.font = font;
  canvas.width = Math.ceil(measure.measureText(text).width) + 28;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Sprite();
  // A quiet label is a note beside the real dimensions: lighter, so it does not compete.
  ctx.fillStyle = quiet ? 'rgba(20, 22, 26, 0.55)' : 'rgba(20, 22, 26, 0.82)';
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, height, 14);
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = '#dbe7ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    depthTest: false,
    // Constant size on screen, whatever the zoom.
    sizeAttenuation: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(material);
  const scale = quiet ? LABEL_SCALE * 0.82 : LABEL_SCALE;
  sprite.scale.set((scale * canvas.width) / height, scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/** Builds the annotation group for the given parts. Dispose with `disposeDimensions`. */
export function buildDimensions(
  parts: readonly Aabb[],
  walls: readonly WallHandle[] = [],
  notes: readonly DimensionNote[] = [],
): THREE.Group {
  const group = new THREE.Group();
  // Plain labels: nothing to drag, so they carry no handle.
  for (const note of notes) {
    const [x, y, z] = note.position;
    const label = makeLabel(formatDimension(note.value).replace(' mm', ''), true);
    label.position.set(x, z, -y);
    group.add(label);
  }
  // Handles of the dividing walls: a small arrow label on top of each wall.
  for (const wall of walls) {
    const [x, y, z] = wall.position;
    // Model (x, y, z) → scene (x, z, −y).
    const at = new THREE.Vector3(x, z, -y);
    const along = wall.axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, -1);
    const label = makeLabel('↔');
    label.position.copy(at);
    const handle: DimensionHandle = {
      part: wall.part,
      axis: wall.axis,
      value: wall.value,
      a: at.clone().addScaledVector(along, -HANDLE_REACH),
      b: at.clone().addScaledVector(along, HANDLE_REACH),
      wall: wall.index,
    };
    label.userData = handle;
    group.add(label);
  }
  const points: number[] = [];
  const segment = (a: THREE.Vector3, b: THREE.Vector3): void => {
    points.push(a.x, a.y, a.z, b.x, b.y, b.z);
  };
  /** A dimension line from a to b with end ticks along `tick` and a centred label. */
  const dimension = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    tick: THREE.Vector3,
    value: number,
    part: number,
    axis: DimensionAxis,
  ): void => {
    segment(a, b);
    for (const end of [a, b]) {
      segment(end.clone().addScaledVector(tick, -TICK), end.clone().addScaledVector(tick, TICK));
    }
    const label = makeLabel(formatDimension(value));
    label.position.copy(a).add(b).multiplyScalar(0.5);
    const handle: DimensionHandle = { part, axis, value, a: a.clone(), b: b.clone() };
    label.userData = handle;
    group.add(label);
  };

  parts.forEach(({ min, max }, index) => {
    // Model (x, y, z) → scene (x, z, −y). The camera looks from the model's −Y side.
    const front = -min[1] + OFFSET;
    const back = -max[1];
    // The first part is measured on its left; later parts on their right, so the
    // annotations of parts lying side by side do not collide.
    const side = index === 0 ? min[0] - OFFSET : max[0] + OFFSET;
    const right = max[0];
    const floor = min[2];
    const top = max[2];
    const z = new THREE.Vector3(0, 0, 1);
    const x = new THREE.Vector3(1, 0, 0);

    // Width along X, in front of the part.
    dimension(new THREE.Vector3(min[0], floor, front), new THREE.Vector3(right, floor, front), z, max[0] - min[0], index, 'x');
    // Depth along model Y, beside the part.
    dimension(new THREE.Vector3(side, floor, -min[1]), new THREE.Vector3(side, floor, back), x, max[1] - min[1], index, 'y');
    // Height, at the front corner on the same side.
    dimension(new THREE.Vector3(side, floor, front), new THREE.Vector3(side, top, front), x, top - floor, index, 'z');
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: LINE_COLOR, depthTest: false, transparent: true, opacity: 0.9 }),
  );
  lines.renderOrder = 9;
  group.add(lines);
  return group;
}

export function disposeDimensions(group: THREE.Group): void {
  group.traverse((object) => {
    if (object instanceof THREE.Sprite) {
      object.material.map?.dispose();
      object.material.dispose();
    } else if (object instanceof THREE.LineSegments) {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
  });
}
