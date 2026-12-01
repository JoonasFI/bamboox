// Small still pictures of a model, for the library. One WebGL renderer is created
// on first use and shared by all pictures.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MeshData } from '../geometry/mesh';
import { flatGeometry } from './scene';

export interface ThumbnailOptions {
  /** Filament colour, #RRGGBB. */
  color: string;
  /** Surface roughness, 0 glossy … 1 matte. */
  roughness: number;
  /** 1 for an opaque filament, less for a translucent one. */
  opacity?: number;
  /** Size of the picture in CSS pixels; it is rendered at twice that. */
  width: number;
  height: number;
}

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  material: THREE.MeshStandardMaterial;
  holder: THREE.Group;
}

let stage: Stage | null = null;

function createStage(): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 0.9);
  key.position.set(200, 400, 250);
  scene.add(key, new THREE.HemisphereLight(0xffffff, 0x30343a, 0.25));
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.6,
    metalness: 0,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  // Z-up model → Y-up scene, as in the main preview.
  const holder = new THREE.Group();
  holder.rotation.x = -Math.PI / 2;
  scene.add(holder);
  return { renderer, scene, camera: new THREE.PerspectiveCamera(30, 1, 1, 6000), material, holder };
}

/**
 * Renders the mesh (Z up, millimetres) from an oblique angle, framed to fill the
 * picture, on a transparent background. Returns a PNG data URL.
 */
export function renderThumbnail(mesh: MeshData, options: ThumbnailOptions): string {
  stage ??= createStage();
  const { renderer, scene, camera, material, holder } = stage;
  renderer.setPixelRatio(2);
  renderer.setSize(options.width, options.height, false);
  material.color.set(options.color);
  material.roughness = options.roughness;
  const opacity = options.opacity ?? 1;
  material.transparent = opacity < 1;
  material.opacity = opacity;
  material.depthWrite = opacity >= 1;
  material.needsUpdate = true;

  const geometry = flatGeometry(mesh);
  const object = new THREE.Mesh(geometry, material);
  holder.add(object);
  scene.updateMatrixWorld(true);

  // Frame the bounding sphere: far enough that it fits both ways.
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  camera.aspect = options.width / options.height;
  const vertical = THREE.MathUtils.degToRad(camera.fov) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
  const distance = (sphere.radius * 1.04) / Math.sin(Math.min(vertical, horizontal));
  const direction = new THREE.Vector3(0.72, 0.52, 1).normalize();
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  camera.near = Math.max(1, distance - sphere.radius * 2);
  camera.far = distance + sphere.radius * 2;
  camera.lookAt(sphere.center);
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  holder.remove(object);
  geometry.dispose();
  return url;
}
