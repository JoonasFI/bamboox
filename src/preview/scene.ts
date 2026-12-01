// Three.js preview. The model is Z up (as in the slicer); Three.js is Y up, so the
// conversion happens here only, by rotating the model group.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Aabb, BuildVolume } from '../geometry/analysis';
import type { MeshData } from '../geometry/mesh';
import { buildDimensions, disposeDimensions, type DimensionAxis, type DimensionHandle, type DimensionNote, type WallHandle } from './dimensions';

const GRID_SIZE_MM = 400;
const GRID_CELL_MM = 10;

/** A drag on a dimension label. `deltaMm` is the pointer travel along the dimension since the start. */
export interface DimensionDrag {
  phase: 'start' | 'move' | 'end';
  part: number;
  axis: DimensionAxis;
  /** The value the label showed when the drag started, mm. */
  startValue: number;
  deltaMm: number;
  /** Set when a dividing wall is dragged instead of a dimension: which wall along the axis. */
  wall?: number;
}

/** Below this many screen pixels per mm the dimension points at the camera and cannot be dragged. */
const MIN_PIXELS_PER_MM = 0.05;

/** How strongly the grain tilts the shading normal at full strength. */
const GRAIN_STRENGTH = 1.1;
/** Coarse grain cells per millimetre. */
const GRAIN_CELLS_PER_MM = 2.5;

/** Preset camera angles. */
export type CameraView = 'iso' | 'front' | 'side' | 'top';

/**
 * Direction from the model towards the camera for each preset, in scene space
 * (Y up; the model's front faces +Z). Front and side sit slightly above the
 * horizon, and top is a hair off vertical so the orbit controls keep a stable up.
 */
const VIEW_DIRECTIONS: Record<CameraView, [number, number, number]> = {
  iso: [0.75, 0.6, 0.9],
  front: [0, 0.12, 1],
  side: [1, 0.12, 0],
  top: [0, 1, 0.02],
};

/** How long a camera move takes, ms. */
const VIEW_GLIDE_MS = 350;
/** How long the lid takes to close or open, ms. */
const ASSEMBLY_MS = 900;
/** How faint the surface is under the lines of the wireframe view. */
const WIREFRAME_OPACITY = 0.1;
/** Edges sharper than this many degrees are drawn in the wireframe view. */
const WIREFRAME_ANGLE = 20;
/** Zoom change per press of a zoom button. */
const ZOOM_STEP = 1.3;

/** The two pieces of a box and how the lid goes onto the body. Model space, Z up. */
export interface AssemblyModel {
  /** Both meshes as laid out for printing: side by side, the lid upside down. */
  body: MeshData;
  /** Null for an open tray. */
  lid: MeshData | null;
  /** X of each piece's centre in the print layout. */
  bodyX: number;
  lidX: number;
  /** Y of the body's and the lid's centre in the print layout. */
  rowY: number;
  /** Height of the closed box: where the lid's top face ends up. */
  closedHeight: number;
  /**
   * The divider insert, if the box has one: its mesh as laid out for printing, where
   * its centre is on the plate, and the height of the body's floor it comes to stand on.
   */
  divider: { mesh: MeshData; x: number; y: number; floor: number } | null;
}

/** How much of the filament's colour the sunk letters of a lid keep, so they read from any angle. */
const SHADED_TINT = 0.55;

/**
 * Flat-shaded geometry: every triangle gets its own vertices, so edges stay crisp.
 * It carries a tint per vertex (for a material with `vertexColors`): white, and
 * darker over the mesh's shaded run.
 */
export function flatGeometry(mesh: MeshData): THREE.BufferGeometry {
  const positions = new Float32Array(mesh.indices.length * 3);
  for (let k = 0; k < mesh.indices.length; k++) {
    const v = mesh.indices[k] * 3;
    positions[k * 3] = mesh.positions[v];
    positions[k * 3 + 1] = mesh.positions[v + 1];
    positions[k * 3 + 2] = mesh.positions[v + 2];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const tint = new Float32Array(positions.length).fill(1);
  if (mesh.shaded) tint.fill(SHADED_TINT, mesh.shaded.start * 3, (mesh.shaded.start + mesh.shaded.count) * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class PreviewScene {
  /** Called while the user drags a dimension label. */
  onDimensionDrag: ((drag: DimensionDrag) => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly modelGroup = new THREE.Group();

  /** Roughness of the chosen filament, before the grain makes the surface matte. */
  private baseRoughness = 0.6;
  /** Opacity of the chosen filament: below 1 for a translucent one. */
  private baseOpacity = 1;
  /** Shader uniform: grain strength, 0 when off. */
  private readonly grain = { value: 0 };
  /** Matte opaque plastic; colour and roughness follow the chosen filament. */
  private readonly material = new THREE.MeshStandardMaterial({
    color: 0xc4cad3,
    roughness: 0.6,
    metalness: 0,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  private dimensions: THREE.Group | null = null;
  private buildBox: THREE.LineSegments | null = null;
  private buildBoxKey = '';
  private bodyMesh: THREE.Mesh | null = null;
  private lidMesh: THREE.Mesh | null = null;
  private dividerMesh: THREE.Mesh | null = null;
  /** Whether the model is drawn as its edges over a faint, see-through body. */
  private wireframe = false;
  private readonly edgeMaterial = new THREE.LineBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.9 });
  /** The lid turns over about this group's origin, which sits at the lid's centre. */
  private readonly lidPivot = new THREE.Group();
  private model: AssemblyModel | null = null;
  /** Half the lid's size along X: how much room it needs to turn over. */
  private lidHalfWidth = 0;
  /** 0 = print layout, 1 = lid closed on the body; in between while animating. */
  private closedness = 0;
  private assemblyAnimation: { from: number; to: number; start: number; duration: number } | null = null;
  private framed = false;
  /** Width in pixels of the panel that overlays the right edge of the view. */
  private rightInset = 0;
  private viewAnimation: {
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    start: number;
    duration: number;
  } | null = null;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x1d1f23);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(200, 400, 250);
    this.scene.add(key, new THREE.HemisphereLight(0xffffff, 0x30343a, 0.25));

    const grid = new THREE.GridHelper(GRID_SIZE_MM, GRID_SIZE_MM / GRID_CELL_MM, 0x6b7280, 0x363a41);
    this.scene.add(grid);

    // Z-up model → Y-up scene (a proper rotation, so triangle winding is preserved).
    this.modelGroup.rotation.x = -Math.PI / 2;
    this.modelGroup.add(this.lidPivot);
    this.scene.add(this.modelGroup);

    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 6000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.95;
    this.controls.minDistance = 30;
    this.controls.maxDistance = 2500;

    this.installGrainShader();
    this.installDimensionDragging();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => {
      this.stepViewAnimation();
      this.stepAssemblyAnimation();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  /**
   * Replaces the displayed model. The pieces keep their current pose (open, closed
   * or part-way), so edits while the box is shown closed stay closed. `height` is the
   * height in mm of what is shown, for framing the view.
   */
  setModel(model: AssemblyModel, height: number): void {
    this.disposeMeshes();
    this.model = model;
    this.bodyMesh = new THREE.Mesh(flatGeometry(model.body), this.material);
    this.modelGroup.add(this.bodyMesh);
    if (model.lid) {
      this.lidMesh = new THREE.Mesh(flatGeometry(model.lid), this.material);
      // Inside the pivot the lid is centred on the origin, so it turns about its own middle.
      this.lidMesh.position.x = -model.lidX;
      this.lidMesh.position.y = -model.rowY;
      this.lidMesh.geometry.computeBoundingBox();
      const box = this.lidMesh.geometry.boundingBox;
      this.lidHalfWidth = box ? (box.max.x - box.min.x) / 2 : 0;
      this.lidPivot.add(this.lidMesh);
    }
    if (model.divider) {
      this.dividerMesh = new THREE.Mesh(flatGeometry(model.divider.mesh), this.material);
      this.modelGroup.add(this.dividerMesh);
    }
    this.applyWireframe();
    this.applyPose();

    // Keep the view steady when the height changes: move the camera with the target.
    const lift = height / 2 - this.controls.target.y;
    this.controls.target.y += lift;
    if (this.framed) this.camera.position.y += lift;
    if (!this.framed) {
      this.frame(height);
      this.framed = true;
    }
  }

  /**
   * Shows the box closed or laid out for printing. With `animate`, the body and the
   * lid glide together while the lid turns over and settles onto the body; people
   * who prefer reduced motion get the end state at once.
   */
  setClosed(closed: boolean, animate = true): void {
    const to = closed ? 1 : 0;
    if (to === (this.assemblyAnimation?.to ?? this.closedness)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animate || reduced) {
      this.assemblyAnimation = null;
      this.closedness = to;
      this.applyPose();
      if (this.dimensions) this.dimensions.visible = true;
      return;
    }
    // Reversing part-way takes proportionally less time.
    const distance = Math.abs(to - this.closedness);
    this.assemblyAnimation = { from: this.closedness, to, start: performance.now(), duration: ASSEMBLY_MS * distance };
    // Measurements would not match the moving pieces; they return when it settles.
    if (this.dimensions) this.dimensions.visible = false;
    // The camera follows along, so the new arrangement ends up framed.
    this.glideToFit(this.camera.position.clone().sub(this.controls.target), ASSEMBLY_MS * distance, to);
  }

  private stepAssemblyAnimation(): void {
    const a = this.assemblyAnimation;
    if (!a) return;
    const t = a.duration === 0 ? 1 : Math.min(1, (performance.now() - a.start) / a.duration);
    this.closedness = a.from + (a.to - a.from) * t;
    this.applyPose();
    if (t >= 1) {
      this.assemblyAnimation = null;
      if (this.dimensions) this.dimensions.visible = true;
    }
  }

  /**
   * Shows the model as a wireframe: only the edges where the surface turns, over a
   * faint see-through body, so what is inside (dividers, the catch, the lid's mark)
   * can be seen through the walls.
   */
  setWireframe(on: boolean): void {
    if (on === this.wireframe) return;
    this.wireframe = on;
    this.applyWireframe();
  }

  /** Adds or removes the edge lines of every piece and makes the surface faint to match. */
  private applyWireframe(): void {
    this.applyOpacity();
    for (const mesh of [this.bodyMesh, this.lidMesh, this.dividerMesh]) {
      if (!mesh) continue;
      for (const child of [...mesh.children]) {
        mesh.remove(child);
        (child as THREE.LineSegments).geometry.dispose();
      }
      if (!this.wireframe) continue;
      // Only edges where the surface turns by more than the angle: the outline of
      // the shape, not every triangle of its rounded corners.
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, WIREFRAME_ANGLE), this.edgeMaterial));
    }
  }

  /** Places the body and the lid for the current `closedness`. */
  private applyPose(): void {
    const model = this.model;
    if (!model || !this.bodyMesh) return;
    // With a divider insert the closing has two acts: the insert drops into the body
    // first, and the lid follows once it is on its way down.
    const staged = this.dividerMesh !== null && model.divider !== null;
    const within = (from: number, to: number): number =>
      smooth(Math.min(1, Math.max(0, (this.closedness - from) / (to - from))));
    const k = smooth(this.closedness);
    // Without a lid there is no second act: the insert takes the whole time.
    const lidK = staged && this.lidMesh ? within(0.35, 1) : k;
    const insertEnd = this.lidMesh ? 0.65 : 1;
    // All pieces move to the centre; the lid turns over on the way.
    this.bodyMesh.position.x = -model.bodyX * k;
    this.bodyMesh.position.y = -model.rowY * k;
    this.lidPivot.position.x = model.lidX * (1 - lidK);
    this.lidPivot.position.y = model.rowY * (1 - lidK);
    this.lidPivot.rotation.y = Math.PI * lidK;
    // The lid rises in an arc, high enough to clear the body while it is on edge.
    const arc = this.lidHalfWidth + model.closedHeight / 2 + 5;
    this.lidPivot.position.z = model.closedHeight * lidK + Math.sin(Math.PI * lidK) * arc;
    if (this.dividerMesh && model.divider) {
      // Three moves, so the insert never passes through the body's wall: straight
      // up, across to above the body, and down into it.
      const up = within(0, 0.3 * insertEnd);
      const across = within(0.2 * insertEnd, 0.75 * insertEnd);
      const down = within(0.7 * insertEnd, insertEnd);
      // "Above the body" follows the body, which is itself on its way to the centre.
      const bodyX = model.bodyX * (1 - k);
      const bodyY = model.rowY * (1 - k);
      this.dividerMesh.position.x = bodyX + (model.divider.x - model.bodyX) * (1 - across) - model.divider.x;
      this.dividerMesh.position.y = bodyY + (model.divider.y - model.rowY) * (1 - across) - model.divider.y;
      const lift = model.closedHeight + 8;
      this.dividerMesh.position.z = lift * (up - down) + model.divider.floor * down;
    }
  }

  /** The dimension label under the pointer, if any. */
  private pickDimension(event: PointerEvent): DimensionHandle | null {
    if (!this.dimensions) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    // Only labels that carry a handle can be dragged; plain notes are skipped.
    const labels = this.dimensions.children.filter(
      (child) => child instanceof THREE.Sprite && (child.userData as Partial<DimensionHandle>).axis !== undefined,
    );
    const hit = raycaster.intersectObjects(labels, false)[0];
    return hit ? (hit.object.userData as DimensionHandle) : null;
  }

  /** Lets the user drag a dimension label along its line to change the measured size. */
  private installDimensionDragging(): void {
    const canvas = this.renderer.domElement;
    let drag: {
      handle: DimensionHandle;
      startX: number;
      startY: number;
      /** Unit direction of the dimension on screen and its scale. */
      dirX: number;
      dirY: number;
      pixelsPerMm: number;
    } | null = null;

    const toPixels = (point: THREE.Vector3): THREE.Vector2 => {
      const rect = canvas.getBoundingClientRect();
      const ndc = point.clone().project(this.camera);
      return new THREE.Vector2(((ndc.x + 1) / 2) * rect.width, ((1 - ndc.y) / 2) * rect.height);
    };
    const emit = (phase: DimensionDrag['phase'], event: PointerEvent): void => {
      if (!drag) return;
      const along = (event.clientX - drag.startX) * drag.dirX + (event.clientY - drag.startY) * drag.dirY;
      this.onDimensionDrag?.({
        phase,
        part: drag.handle.part,
        axis: drag.handle.axis,
        startValue: drag.handle.value,
        deltaMm: along / drag.pixelsPerMm,
        wall: drag.handle.wall,
      });
    };

    // Capture phase: decide before OrbitControls sees the event.
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0) return;
        const handle = this.pickDimension(event);
        if (!handle) return;
        const a = toPixels(handle.a);
        const b = toPixels(handle.b);
        const length = a.distanceTo(b);
        const pixelsPerMm = length / handle.a.distanceTo(handle.b);
        if (!(pixelsPerMm > MIN_PIXELS_PER_MM)) return;
        drag = {
          handle,
          startX: event.clientX,
          startY: event.clientY,
          dirX: (b.x - a.x) / length,
          dirY: (b.y - a.y) / length,
          pixelsPerMm,
        };
        this.controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = 'grabbing';
        emit('start', event);
      },
      { capture: true },
    );
    canvas.addEventListener('pointermove', (event) => {
      if (drag) emit('move', event);
      else canvas.style.cursor = this.pickDimension(event) ? 'grab' : '';
    });
    const finish = (event: PointerEvent): void => {
      if (!drag) return;
      emit('end', event);
      drag = null;
      this.controls.enabled = true;
      canvas.style.cursor = '';
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
  }

  /** Shows width, depth and height annotations for the given parts; null hides them. */
  setDimensions(
    parts: readonly Aabb[] | null,
    walls: readonly WallHandle[] = [],
    notes: readonly DimensionNote[] = [],
  ): void {
    if (this.dimensions) {
      this.scene.remove(this.dimensions);
      disposeDimensions(this.dimensions);
      this.dimensions = null;
    }
    if (!parts || parts.length === 0) return;
    this.dimensions = buildDimensions(parts, walls, notes);
    // While the lid is moving the measurements stay hidden.
    this.dimensions.visible = this.assemblyAnimation === null;
    this.scene.add(this.dimensions);
  }

  /** Shows the printer's build volume as a wireframe box; red when the model does not fit. */
  setBuildVolume(volume: BuildVolume, fits: boolean): void {
    const key = `${volume.width}/${volume.depth}/${volume.height}/${fits}`;
    if (key === this.buildBoxKey) return;
    this.buildBoxKey = key;
    if (this.buildBox) {
      this.scene.remove(this.buildBox);
      this.buildBox.geometry.dispose();
      (this.buildBox.material as THREE.Material).dispose();
    }
    // Scene axes: X = model X, Y = model Z (up), Z = model Y.
    const box = new THREE.BoxGeometry(volume.width, volume.height, volume.depth);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    const material = new THREE.LineBasicMaterial({
      color: fits ? 0x4f8cff : 0xff4433,
      transparent: true,
      opacity: fits ? 0.35 : 0.9,
    });
    this.buildBox = new THREE.LineSegments(edges, material);
    this.buildBox.position.y = volume.height / 2;
    this.scene.add(this.buildBox);
  }

  /** Sets the filament colour (#RRGGBB) and surface roughness (0 glossy … 1 matte). */
  setFilament(hex: string, roughness: number, opacity = 1): void {
    this.material.color.set(hex);
    this.baseRoughness = roughness;
    this.baseOpacity = opacity;
    this.applyRoughness();
    this.applyOpacity();
  }

  /** How see-through the surface is: faint in the wireframe view, else as the filament. */
  private applyOpacity(): void {
    const opacity = this.wireframe ? WIREFRAME_OPACITY : this.baseOpacity;
    const seeThrough = opacity < 1;
    if (this.material.transparent !== seeThrough) this.material.needsUpdate = true;
    this.material.transparent = seeThrough;
    this.material.opacity = opacity;
    // A see-through surface must not hide what lies behind it.
    this.material.depthWrite = !seeThrough;
  }

  /**
   * Shows a grain on the walls as a preview of the slicer's fuzzy skin; `strength`
   * runs from 0 (off) to 1 (coarsest). It only shades the surface; the mesh itself
   * stays smooth.
   */
  setGrain(strength: number): void {
    this.grain.value = Math.max(0, Math.min(1, strength)) * GRAIN_STRENGTH;
    this.applyRoughness();
  }

  /** A fuzzy surface scatters light, so it is always matte. */
  private applyRoughness(): void {
    this.material.roughness = this.grain.value > 0 ? Math.max(this.baseRoughness, 0.9) : this.baseRoughness;
  }

  /** Adds the grain to the standard material's shader: per-cell jitter of the surface normal. */
  private installGrainShader(): void {
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrain = this.grain;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrainPos;')
        .replace(
          '#include <begin_vertex>',
          // Object space, so the grain stays put on a piece while the piece moves.
          '#include <begin_vertex>\nvGrainPos = transformed;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uGrain;
varying vec3 vGrainPos;
float grainHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
vec3 grainJitter(vec3 cell) {
  return vec3(grainHash(cell), grainHash(cell + 17.0), grainHash(cell + 43.0)) - 0.5;
}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
if (uGrain > 0.0) {
  // Two sizes of grain, about 0.4 mm and 0.15 mm (scene units are millimetres).
  vec3 jitter = grainJitter(floor(vGrainPos * ${GRAIN_CELLS_PER_MM.toFixed(1)})) +
    0.6 * grainJitter(floor(vGrainPos * ${(GRAIN_CELLS_PER_MM * 2.7).toFixed(1)}));
  // Fuzzy skin roughens walls only; flat top and bottom faces stay smooth.
  vec3 grainWorldNormal = inverseTransformDirection(normal, viewMatrix);
  float wall = 1.0 - smoothstep(0.6, 0.95, abs(grainWorldNormal.y));
  normal = normalize(normal + jitter * uGrain * wall);
}`,
        );
    };
  }

  /**
   * Moves the camera to a preset angle and fits the whole model in view. The move
   * is a short glide, or a jump for people who prefer reduced motion.
   */
  setView(view: CameraView): void {
    this.glideToFit(new THREE.Vector3(...VIEW_DIRECTIONS[view]), VIEW_GLIDE_MS);
  }

  /** Fits the whole model in view without changing the viewing direction. */
  fit(duration = VIEW_GLIDE_MS): void {
    this.glideToFit(this.camera.position.clone().sub(this.controls.target), duration);
  }

  /**
   * Starts a camera move that ends looking at the model from `direction` (model
   * towards camera), far enough to see all of it in its pose at `closedness`.
   */
  private glideToFit(direction: THREE.Vector3, duration: number, closedness = this.closedness): void {
    if (!this.bodyMesh) return;
    // Measure the pose the model is heading for, then put the current pose back.
    const current = this.closedness;
    this.closedness = closedness;
    this.applyPose();
    this.modelGroup.updateMatrixWorld(true);
    const sphere = new THREE.Box3().setFromObject(this.modelGroup).getBoundingSphere(new THREE.Sphere());
    this.closedness = current;
    this.applyPose();

    // Far enough for the bounding sphere to fit the narrower of the two view angles.
    const vertical = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    // Only the part of the view that is not covered by the panel counts.
    const visibleAspect = Math.max(0.2, (this.container.clientWidth - this.rightInset) / this.container.clientHeight);
    const horizontal = Math.atan(Math.tan(vertical) * visibleAspect);
    const distance = (sphere.radius / Math.sin(Math.min(vertical, horizontal))) * 1.15;
    const position = sphere.center.clone().addScaledVector(direction.normalize(), distance);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.viewAnimation = {
      fromPosition: this.camera.position.clone(),
      toPosition: position,
      fromTarget: this.controls.target.clone(),
      toTarget: sphere.center,
      start: performance.now(),
      duration: reduced ? 0 : duration,
    };
  }

  private stepViewAnimation(): void {
    const a = this.viewAnimation;
    if (!a) return;
    const t = a.duration === 0 ? 1 : Math.min(1, (performance.now() - a.start) / a.duration);
    // Ease in and out.
    const k = smooth(t);
    this.camera.position.lerpVectors(a.fromPosition, a.toPosition, k);
    this.controls.target.lerpVectors(a.fromTarget, a.toTarget, k);
    if (t >= 1) this.viewAnimation = null;
  }

  /** Moves the camera closer (`direction` 1) or further away (−1) by one step. */
  zoom(direction: 1 | -1): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const wanted = offset.length() * (direction === 1 ? 1 / ZOOM_STEP : ZOOM_STEP);
    const distance = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, wanted));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.viewAnimation = {
      fromPosition: this.camera.position.clone(),
      toPosition: this.controls.target.clone().add(offset.setLength(distance)),
      fromTarget: this.controls.target.clone(),
      toTarget: this.controls.target.clone(),
      start: performance.now(),
      duration: reduced ? 0 : 180,
    };
  }

  private frame(height: number): void {
    const d = Math.max(160, height * 1.9);
    this.camera.position.set(d * 0.75, height * 0.5 + d * 0.45, d * 0.9);
    this.controls.update();
  }

  /**
   * Tells the scene that a panel covers this many pixels of its right edge. The
   * picture is shifted so the model stays centred in the part that is not covered,
   * while the scene still extends underneath the panel.
   */
  setRightInset(pixels: number): void {
    if (pixels === this.rightInset) return;
    this.rightInset = pixels;
    this.resize();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Shift the view by half the covered width; a zero inset clears the offset.
    const inset = Math.min(this.rightInset, w - 1);
    if (inset > 0) this.camera.setViewOffset(w, h, inset / 2, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private disposeMeshes(): void {
    // The wireframe's lines are children of the meshes.
    for (const mesh of [this.bodyMesh, this.lidMesh, this.dividerMesh]) {
      for (const child of mesh ? [...mesh.children] : []) {
        mesh?.remove(child);
        (child as THREE.LineSegments).geometry.dispose();
      }
    }
    if (this.bodyMesh) {
      this.modelGroup.remove(this.bodyMesh);
      this.bodyMesh.geometry.dispose();
      this.bodyMesh = null;
    }
    if (this.lidMesh) {
      this.lidPivot.remove(this.lidMesh);
      this.lidMesh.geometry.dispose();
      this.lidMesh = null;
    }
    if (this.dividerMesh) {
      this.modelGroup.remove(this.dividerMesh);
      this.dividerMesh.geometry.dispose();
      this.dividerMesh = null;
    }
  }
}
