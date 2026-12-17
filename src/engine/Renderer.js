import * as THREE from '../../vendor/three.module.min.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { clamp } from '../systems/utils.js';

export class Renderer {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.25, 520);
  view = new CameraSystem();
  sun = new THREE.DirectionalLight('#fff0da', 1.86);
  fill = new THREE.DirectionalLight('#fff1df', 0.81);

  constructor(canvas) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    this.scene.fog = new THREE.Fog('#bce4ed', 52, 209);
    this.fill.position.set(-1, 0.34, 0.68);
    this.scene.add(new THREE.HemisphereLight('#fff9f1', '#b0dcf5', 1.78), this.fill, this.sun, this.sun.target);
    this.sun.castShadow = true;
    // A vertical shadow is the pilot's aiming reference. Keep the light
    // camera's up vector perpendicular to its straight-down view.
    this.sun.shadow.camera.up.set(0, 0, -1);
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.normalBias = 0.026;
    this.sun.shadow.bias = -0.00024;
    Object.assign(this.sun.shadow.camera, { left: -43, right: 43, top: 43, bottom: -43, near: 2, far: 190 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  resize(w, h) {
    if (!w || !h) return;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.view.viewportHeight = h;
    this.camera.updateProjectionMatrix();
  }

  render(focus, wind) {
    this.sun.target.position.set(focus.x, 0, focus.z);
    this.sun.position.set(focus.x, 72, focus.z);
    this.sun.intensity = 1.86 - 1.32 * wind;
    this.fill.intensity = 0.81 - 0.49 * wind;
    this.scene.fog.near = 48 - 14 * wind;
    this.scene.fog.far = 214 - 112 * wind;
    this.scene.fog.color.set('#bce4ed').lerp(stormColor, clamp(wind));
    this.gl.render(this.scene, this.camera);
  }
}

const stormColor = new THREE.Color('#546b88');

export function disposeGroup(group) {
  const resources = new Set();
  group.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.geometry) resources.add(node.geometry);
    if (node.material) resources.add(node.material);
  });
  group.removeFromParent();
  for (const resource of resources) resource.dispose();
}
