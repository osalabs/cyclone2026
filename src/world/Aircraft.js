import * as THREE from '../../vendor/three.module.min.js';
import { CONFIG } from '../config.js';
import { Model } from './Model.js';

const red = '#f64022', scarlet = '#cd231d', white = '#fff7df', ink = '#142537', steel = '#425666';
const gold = '#ffbe2d', glass = '#174566', shine = '#57afc9';

function shell(m) {
  // Station profiles run from the tail boom to the chin. The canopy
  // shares vertices with the skin, including around the compound nose.
  const profile = [[0, 1], [0.71, 0.9], [0.99, 0.53], [1, -0.13], [0.84, -0.68], [0.5, -0.97],
    [0, -1], [-0.5, -0.97], [-0.84, -0.68], [-1, -0.13], [-0.99, 0.53], [-0.71, 0.9]];
  const rings = [
    [-1.62, 0.3, 0.26, 0.27], [-1.04, 0.69, 0.57, 0.13], [-0.54, 0.9, 0.79, 0.08],
    [0.32, 0.96, 0.88, 0.1], [1.07, 0.94, 0.86, 0.09], [1.62, 0.83, 0.73, 0.02],
    [2.07, 0.65, 0.49, -0.09], [2.32, 0.3, 0.26, -0.14], [2.36, 0, 0, -0.17],
  ].map(([z, w, h, base]) => profile.map(([x, y]) => [w * x, base + y * h, z]));
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < 12; j++) {
      const k = (j + 1) % 12, side = Math.min(j, 11 - j);
      let color = side > 3 ? white : side === 3 ? scarlet : red;
      if (i > 1 && i < 5 && side === 2) color = i === 3 ? '#123548' : glass;
      if (i === 4 && side === 1) color = '#316782';
      if (i >= 5 && i <= 7 && side <= (i === 7 ? 1 : 2)) {
        color = [i === 5 ? shine : '#337993', glass, '#142f46'][side];
      }
      m.face(color, rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j]);
    }
  }
  for (const s of [-1, 1]) {
    for (const i of [2, 3, 4]) {
      const a = rings[i][s > 0 ? 2 : 10], b = rings[i][s > 0 ? 3 : 9];
      m.link(i === 3 ? red : ink, 0.052, a, b);
    }
    for (let i = 3; i <= 6; i++) {
      const j = s > 0 ? 3 : 9;
      m.link(ink, 0.032, rings[i - 1][j], rings[i][j]);
    }
    m.box(white, [0.05, 0.1, 1.29], [0.918 * s, -0.17, 0.28], [0, 0, s * 0.34]);
    m.box(ink, [0.06, 0.054, 0.16], [0.963 * s, -0.084, 0.18]);
    // Rescue cross on the rear quarter panel.
    for (const [height, depth] of [[0.48, 0.15], [0.15, 0.48]]) {
      m.box(white, [0.05, height, depth], [0.78 * s, 0.22, -0.857], [0, s * 0.45, 0]);
    }
    m.rock(white, [0.17, 0.12, 0.15], [s * 0.39, -0.245, 2.24]);
    m.link(steel, 0.043, [0.57 * s, 0.76, 1.05], [s * 0.22, 0.11, 2.27]);
  }
  for (let i = 4; i < 7; i++) m.link(ink, 0.038, rings[i][0], rings[i + 1][0]);
  // White turbine fairing, exhausts and cooler louvers.
  m.rock(red, [0.79, 0.38, 1.16], [0, 0.83, -0.2]);
  for (const s of [-1, 1]) {
    m.box(white, [0.31, 0.3, 1.28], [s * 0.53, 0.88, -0.36], [-0.14, 0, 0]);
    m.link(steel, 0.175, [s * 0.49, 0.83, -0.85], [s * 0.5, 0.8, -1.34]);
    m.link(ink, 0.136, [s * 0.5, 0.8, -1.34], [s * 0.5, 0.8, -1.36]);
    for (let i = 0; i < 5; i++) m.box(ink, [0.035, 0.2, 0.042], [0.686 * s, 0.86 + i * 0.014, -0.56 + 0.1 * i], [0.19, 0, 0]);
  }
}

function tail(m) {
  const point = z => [0, 0.29 + (z - 1.4) * 0.109, -z];
  const sections = [[1.34, 0.39], [1.96, 0.31], [2.98, 0.22], [3.21, 0.20], [3.39, 0.19], [3.62, 0.18], [4.94, 0.1]];
  for (let i = 1; i < sections.length; i++) {
    const [z, r] = sections[i], [prev, start] = sections[i - 1];
    m.link([3, 5].includes(i) ? white : red, start, point(prev), point(z), r);
  }
  m.box(red, [0.19, 1.87, 0.55], [0, 0.95, -4.71], [-0.41, 0, 0]);
  m.box(white, [0.2, 0.28, 0.56], [0, 1.57, -4.98], [-0.41, 0, 0]);
  m.box(gold, [0.21, 0.095, 0.56], [0, 1.8, -5.08], [-0.41, 0, 0]);
  m.box(scarlet, [2.02, 0.074, 0.49], [0, 0.64, -3.88]);
  for (const s of [-1, 1]) {
    m.box(white, [0.18, 0.09, 0.51], [0.94 * s, 0.64, -3.88]);
    m.box(red, [0.06, 0.34, 0.53], [s, 0.69, -3.88], [-0.3, 0, 0]);
  }
  m.link(steel, 0.09, [-0.32, 0.86, -4.72], [0.29, 0.86, -4.72]);
}

// A faint trailing arc makes fast rotation readable even when the frame
// rate approaches the blade-passage rate. The opaque blades stay sharp.
function rotorSweep() {
  const geometry = new THREE.BufferGeometry();
  const points = [], colors = [], indices = [];
  const shade = new THREE.Color(ink), tip = new THREE.Color(gold);
  for (let i = 0; i < CONFIG.rotor.blades; i++) {
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      const angle = i * 2 * Math.PI / CONFIG.rotor.blades - t * 0.93;
      const alpha = (1 - t) ** 1.5;
      for (const r of [0.82, 4.42, 4.63]) {
        const color = r > 4.42 ? tip : shade;
        points.push(Math.cos(angle) * r, 0, -Math.sin(angle) * r);
        colors.push(color.r, color.g, color.b, alpha);
      }
      if (!j) continue;
      const k = points.length / 3 - 6;
      for (const a of [k, k + 1]) indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    transparent: true, side: THREE.DoubleSide, vertexColors: true, depthWrite: false, fog: false,
  }));
  mesh.visible = false;
  return mesh;
}

export function createHelicopter() {
  const m = new Model();
  shell(m);
  tail(m);
  for (const s of [-1, 1]) {
    for (const z of [-0.63, 1.22]) m.link(steel, 0.058, [s * 0.49, -0.37, z], [s, -0.96, z]);
    m.link(ink, 0.078, [s, -0.96, -1.16], [s, -0.96, 1.66]);
    m.link(ink, 0.078, [s, -0.96, 1.66], [s * 0.93, -0.81, 2.05], 0.064);
    m.link(steel, 0.055, [s, -0.96, -1.16], [s, -0.93, -1.29]);
    m.rock(s < 0 ? '#46ffa7' : '#fe1e26', [0.08, 0.08, 0.1], [s * 1.02, 0.76, -3.8]);
  }
  m.tube(steel, 0.105, 0.18, 0.46, [0, 1.24, 0.14]);
  m.tube(ink, 0.3, 0.29, 0.16, [0, 1.44, 0.14]);
  m.tube(scarlet, 0.19, 0.25, 0.1, [0, 1.56, 0.14]);
  // A braced outboard hoist keeps the load clear of the skids.
  const { sideOffset, mountY } = CONFIG.rope;
  m.link(steel, 0.093, [-0.53, 0.86, 0], [-sideOffset, mountY + 0.16, 0]);
  m.link(ink, 0.054, [-0.87, 0.07, 0], [-sideOffset, mountY + 0.12, 0]);
  m.box(gold, [0.46, 0.32, 0.38], [-sideOffset, mountY + 0.17, 0]);
  m.box(ink, [0.13, 0.35, 0.41], [-sideOffset, mountY + 0.17, 0]);
  const body = m.mesh();
  const blades = new Model();
  for (let i = 0; i < CONFIG.rotor.blades; i++) {
    const a = i * 2 * Math.PI / CONFIG.rotor.blades;
    const strip = (color, r, w, d) => blades.box(color, [w, 0.045, d], [Math.cos(a) * r, 0, -Math.sin(a) * r], [0, a, 0]);
    strip(steel, 0.46, 0.7, 0.13);
    strip(ink, 2.58, 3.78, 0.21);
    strip(gold, 4.55, 0.18, 0.21);
    if (!i) strip(white, 4.02, 0.59, 0.22);
  }
  const rotor = blades.mesh();
  const sweep = rotorSweep();
  rotor.add(sweep);
  rotor.position.set(0, 1.45, 0.14);
  const fan = new Model();
  for (let i = 0; i < 2; i++) {
    const a = Math.PI * i / 2;
    fan.box(ink, [0.058, 1.4, 0.106], [0, 0, 0], [a, 0, 0]);
    for (const s of [-0.66, 0.66]) fan.box(white, [0.069, 0.1, 0.11], [0, s * Math.cos(a), s * Math.sin(a)], [a, 0, 0]);
  }
  const tailRotor = fan.mesh();
  tailRotor.position.set(0.27, 0.86, -4.72);
  body.add(rotor, tailRotor);
  for (const part of [body, rotor, tailRotor]) part.material.fog = false;
  return { body, rotor, tailRotor, sweep };
}

export function createPlane() {
  const m = new Model();
  m.link(white, 0.19, [-3.5, 0.17, 0], [0.4, 0, 0], 0.52);
  m.link(gold, 0.52, [0.4, 0, 0], [2.6, 0, 0], 0.41);
  m.rock(ink, [0.97, 0.48, 0.46], [0.83, 0.32, 0]);
  m.box(gold, [1.6, 0.13, 8.2], [0.1, -0.12, 0]);
  m.box(ink, [0.86, 0.08, 3], [-2.64, 0.16, 0]);
  m.box(gold, [0.93, 1.03, 0.16], [-2.89, 0.58, 0], [0, 0, 0.33]);
  for (const s of [-1, 1]) m.box(ink, [1.61, 0.14, 0.38], [0.1, -0.12, 3.73 * s]);
  const body = m.mesh();
  const blades = new Model();
  blades.box(ink, [0.06, 2.21, 0.13], [0, 0, 0]);
  blades.link(red, 0.26, [-0.05, 0, 0], [0.48, 0, 0], 0.025);
  const prop = blades.mesh();
  prop.position.x = 2.7;
  body.add(prop);
  return { body, prop };
}
