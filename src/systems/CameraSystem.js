import * as THREE from '../../vendor/three.module.min.js';
import { clamp } from './utils.js';
import { CONFIG } from '../config.js';

export class CameraSystem {
  tilt = CONFIG.camera.tilt;
  north = true;
  focus = new THREE.Vector3();
  offset = new THREE.Vector3();
  direction = new THREE.Vector3();
  initialized = false;
  viewportHeight = 768;

  flight(camera, heli, dt) {
    const angle = this.tilt * Math.PI / 180;
    const sign = this.north ? 1 : -1;
    // Nearby land must not translate the camera or change the zoom.
    const height = Math.max(0, heli.alt - CONFIG.clearance);
    const distance = (37 + height * 1.06) * Math.max(1, Math.min(1.42, 0.95 / camera.aspect));
    const portrait = camera.aspect < 0.85;
    const lead = clamp(heli.speed * 0.22, -4.4, 4.4) * (portrait ? 0.55 : 1);
    this.direction.set(Math.sin(heli.heading) * lead, -height * 0.42, -Math.cos(heli.heading) * lead);
    if (!this.initialized || this.focus.distanceTo(heliPosition(heli)) > 38) {
      this.offset.copy(this.direction);
      this.initialized = true;
    }
    // Smooth only the look-ahead. Filtering absolute world coordinates
    // changes the helicopter's screen position when frame durations vary.
    this.offset.lerp(this.direction, 1 - Math.exp(-14 * dt));
    this.focus.copy(heliPosition(heli)).add(this.offset);
    camera.position.copy(this.focus);
    camera.position.y += Math.sin(angle) * distance;
    camera.position.z += Math.cos(angle) * distance * sign;
    camera.lookAt(this.focus);
    // Allow for the map and thumb controls below short portrait views.
    if (portrait) camera.translateY(-distance * 0.055 * clamp((752 - this.viewportHeight) / 182));
    camera.updateMatrixWorld();
  }

  title(camera, aircraft, t) {
    const aspect = camera.aspect;
    const portrait = aspect < 0.85;
    camera.position.set(portrait ? 1.7 : -12.5, 18, 38);
    camera.rotation.set(-0.164, 0, 0);
    camera.updateMatrixWorld();
    const width = portrait ? 11.6 : Math.max(18.9, aspect * 9.6);
    const depth = width / (2 * Math.tan(camera.fov * Math.PI / 360) * aspect);
    const x = portrait ? 0 : 0.202 * width;
    const y = width / aspect * (portrait ? 0.227 : 0.1);
    aircraft.body.position.set(x, y + Math.sin(t * 1.48) * 0.085, -depth).applyMatrix4(camera.matrixWorld);
    aircraft.body.rotation.set(0.09, -1.04 + Math.sin(t * 0.4) * 0.038, -0.042, 'YXZ');
    aircraft.rotor.rotation.y = 0.47 + t * 2.75;
    aircraft.tailRotor.rotation.x = t * 9;
  }

  preview(camera, aircraft, orbit) {
    aircraft.body.position.set(0, 19, 0);
    aircraft.body.rotation.set(0, 0, 0);
    aircraft.rotor.rotation.y = 0.52;
    aircraft.tailRotor.rotation.x = 0.67;
    const { yaw, pitch, distance } = orbit;
    const radius = Math.cos(pitch) * distance;
    camera.position.set(Math.sin(yaw) * radius, 19 + Math.sin(pitch) * distance, Math.cos(yaw) * radius);
    camera.lookAt(0, 19, -0.7);
  }
}

const position = new THREE.Vector3();
function heliPosition(h) {
  return position.set(h.x, h.alt, h.z);
}
