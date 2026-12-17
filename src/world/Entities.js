import * as THREE from '../../vendor/three.module.min.js';
import { CONFIG } from '../config.js';
import { TAU } from '../systems/utils.js';
import { Model } from './Model.js';

const cream = '#fff4d5', ink = '#17344c', gold = '#ffb82d', red = '#fa4c2d';

export function createHook() {
  // The origin is the eye where the sling meets the hook.
  const m = new Model();
  m.tube(ink, 0.1, 0.22, 0.16, [0, 0.64, 0]);
  m.tube(gold, 0.22, 0.24, 0.38, [0, 0.37, 0]);
  m.tube(ink, 0.235, 0.24, 0.1, [0, 0.38, 0]);
  m.link(ink, 0.068, [0, 0.18, 0], [0, -0.06, 0]);
  m.link(ink, 0.068, [-0.04, -0.06, 0], [0.17, -0.06, 0]);
  m.link(ink, 0.068, [0.14, -0.06, 0], [0.19, 0.09, 0], 0.042);
  return m.mesh();
}

export function createSling(kind) {
  const m = new Model();
  const h = CONFIG.rope.hookHeight[kind];
  for (const s of [-1, 1]) {
    if (kind === 'crate') {
      for (const z of [-0.58, 0.58]) m.link(ink, 0.036, [s * 0.73, 1.42 - h, z], [0, 0, 0]);
    } else {
      m.link(ink, 0.033, [s * 0.29, 1.04 - h, 0], [s * 0.39, -0.32, 0]);
      m.link(ink, 0.033, [s * 0.39, -0.32, 0], [0, 0, 0]);
    }
  }
  return m.mesh();
}

export function createCrate() {
  const m = new Model();
  m.box('#e17720', [1.92, 1.34, 1.62], [0, 0.67, 0]);
  m.box(gold, [2, 0.24, 1.7], [0, 1.27, 0]);
  m.box(ink, [1.99, 0.15, 1.69], [0, 0.12, 0]);
  for (const s of [-1, 1]) {
    m.box(ink, [0.144, 1.42, 1.73], [s * 0.73, 0.72, 0]);
    m.box(cream, [0.88, 0.82, 0.04], [0, 0.68, s * 0.81]);
    for (const [w, h] of [[0.58, 0.18], [0.18, 0.58]]) {
      m.box(red, [w, h, 0.045], [0, 0.68, 0.834 * s]);
    }
  }
  m.box(cream, [1.08, 0.06, 1.17], [0, 1.4, 0]);
  m.box(red, [0.81, 0.07, 0.26], [0, 1.415, 0]);
  m.box(red, [0.26, 0.07, 0.81], [0, 1.415, 0]);
  return m.mesh();
}

export function createPad({ radius: r, kind }) {
  const m = new Model();
  const color = kind === 'base' ? '#ff8f26' : '#5ef1db';
  m.tube(ink, r, r + 0.16, 0.56, [0, -0.11, 0], 32);
  m.tube('#456170', r * 0.96, r * 0.96, 0.05, [0, 0.19, 0], 32);
  m.part(new THREE.RingGeometry(r * 0.71, r * 0.79, 40), color, [0, CONFIG.padHeight, 0], [1, 1, 1], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 16; i++) {
    const a = i * TAU / 16;
    m.box(i % 4 === 0 ? color : cream, [0.62, 0.03, 0.16],
      [Math.sin(a) * r * 0.9, 0.22, Math.cos(a) * r * 0.9], [0, a, 0]);
  }
  for (const s of [-1, 1]) m.box(cream, [r * 0.17, 0.025, r * 0.89], [s * r * 0.25, 0.22, 0]);
  m.box(cream, [r * 0.5, 0.025, r * 0.18], [0, 0.22, 0]);
  return m.mesh();
}

export function treeModel(kind) {
  const m = new Model();
  const wood = '#80492e';
  if (kind === 'palm') {
    m.link(wood, 0.23, [0, -0.42, 0], [0.39, 2.4, 0], 0.15);
    m.link('#98633b', 0.16, [0.39, 2.37, 0], [0.73, 4, 0], 0.12);
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10;
      const pt = (r, y, w = 0) => [0.73 + r * Math.cos(a) - w * Math.sin(a), y, r * Math.sin(a) + w * Math.cos(a)];
      const top = i % 2 ? 4.42 : 4.94;
      const leaf = pt(1.04, top);
      const tip = pt(i % 2 ? 2.25 : 1.57, i % 2 ? 3.28 : 4.26);
      for (const s of [-1, 1]) {
        const color = s < 0 ? '#8ac63e' : i % 2 ? '#278955' : '#48ac45';
        m.face(color, pt(0, 3.93), pt(0.87, top - 0.23, s * 0.4), leaf);
        m.face(color, pt(0.87, top - 0.23, s * 0.4), tip, leaf);
      }
    }
    m.rock(wood, [0.38, 0.26, 0.36], [0.72, 3.92, 0]);
  } else if (kind === 'pine') {
    m.tube(wood, 0.14, 0.25, 2.7, [0, 0.89, 0]);
    for (const [i, color] of ['#156450', '#24874f', '#58aa53'].entries()) {
      m.tube(color, 0, 1.34 - i * 0.23, 2.36, [0, 2.18 + i * 0.82, 0], 7);
    }
  } else {
    m.tube(wood, 0.12, 0.27, 2.97, [0, 1.1, 0]);
    m.link(wood, 0.13, [0, 0.9, 0], [-0.78, 2.04, 0]);
    m.rock('#278d51', [1.46, 1.2, 1.36], [0.18, 2.55, 0]);
    m.rock('#69b943', [1, 0.86, 1.19], [-0.85, 2.26, 0.04]);
    m.rock('#93c849', [0.97, 0.99, 1.12], [0.27, 2.94, -0.21]);
  }
  return m;
}

function tower(m) {
  m.tube('#65717b', 1.44, 1.88, 1.3, [0, 0.05, 0], 10);
  for (let i = 0; i < 4; i++) {
    m.tube(i % 2 ? red : cream, 1.29 - i * 0.14, 1.43 - i * 0.14, 1.4, [0, 1.39 + i * 1.4, 0], 10);
  }
  m.tube(ink, 1.4, 1.13, 0.34, [0, 6.37, 0], 10);
  m.tube('#ffcd52', 0.86, 0.86, 1.01, [0, 7.04, 0], 10);
  m.tube(red, 0.09, 1.18, 0.86, [0, 7.97, 0], 10);
  m.tube(ink, 0.06, 0.07, 0.46, [0, 8.4, 0]);
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6;
    m.tube(ink, 0.055, 0.055, 1.08, [Math.sin(a) * 0.86, 7.05, Math.cos(a) * 0.86], 5);
  }
  m.box(ink, [0.72, 1.64, 0.24], [0, 0.82, 1.39]);
}

// Low hipped roof, shaded porch and a compact footprint.
function cottage(m, { width: w, depth: d, height }, wall, roof) {
  const x = w / 2 + 0.28, z = d / 2 + 0.28;
  const corners = [[x, 2.1, z], [x, 2.1, -z], [-x, 2.1, -z], [-x, 2.1, z]];
  m.box('#775a44', [w, 0.78, d], [0, -0.12, 0]);
  m.box(wall, [w, 1.92, d - 0.55], [0, 1.16, -0.275]);
  m.box(cream, [2 * x, 0.13, 2 * z], [0, 2.04, 0]);
  for (let i = 0; i < 4; i++) m.face(roof, corners[i], corners[(i + 1) % 4], [0, height, 0]);
  for (const side of [-1, 1]) {
    m.box('#895639', [0.13, 2, 0.13], [side * 1.36, 1.02, d / 2]);
    m.box(ink, [0.1, 0.74, 1.18], [side * w / 2, 1.21, -0.3]);
    m.box(cream, [0.23, 0.11, 1.35], [side * w / 2, 0.84, -0.3]);
  }
  m.box(ink, [0.78, 1.65, 0.09], [-0.63, 1.08, d / 2 - 0.55]);
  m.box('#28778c', [0.82, 0.72, 0.09], [0.64, 1.23, d / 2 - 0.55]);
  m.box(cream, [w, 0.18, 0.84], [0, 0.22, d / 2 - 0.19]);
}

// A two-storey waterfront lodge with a recessed balcony, roof terrace
// and a shaded stairwell. The railing stays inside the collision footprint.
function lodge(m, { width: w, depth: d, height }, wall, roof) {
  const front = d / 2;
  m.box('#7e6559', [w, 0.8, d], [0, -0.16, 0]);
  m.box(cream, [w, 2.55, d], [0, 1.36, 0]);
  m.box(wall, [w, 2.45, d - 0.8], [0, 3.85, -0.4]);
  for (const y of [2.63, 5.11]) {
    m.box(roof, [w + 0.34, 0.22, d + 0.3], [0, y, 0]);
    for (const s of [-1, 1]) {
      for (const x of [-1.67, 0, 1.67]) {
        const z = s * front - (s > 0 && y > 4 ? 0.8 : 0);
        const door = !x && s > 0;
        m.box(ink, [1.08, door ? 2.01 : 1.06, 0.11], [x, y - (door ? 1.39 : 1), z]);
        m.box('#61afbc', [0.9, 0.33, 0.13], [x, y - 0.72, z]);
        if (!door) m.box(cream, [1.25, 0.12, 0.19], [x, y - 1.55, z]);
      }
      m.box(ink, [0.13, 1, 1.84], [s * w / 2, y - 1.04, -0.29]);
      m.box(cream, [0.15, 1.08, 0.12], [s * w / 2, y - 1.04, -0.29]);
    }
  }
  m.box(cream, [w, 0.13, 0.13], [0, 3.58, front]);
  for (let i = -4; i <= 4; i++) {
    const pillar = Math.abs(i) === 4;
    m.box(cream, [0.13, pillar ? 2.38 : 0.82, 0.13], [i * 0.62, pillar ? 3.84 : 3.13, front]);
  }
  m.box('#efdcb1', [w - 0.27, 0.08, d - 0.29], [0, 5.22, 0]);
  m.box(wall, [2.11, 0.77, 1.58], [1.14, 5.61, -0.86]);
  m.box(roof, [2.38, 0.17, 1.82], [1.14, height - 0.085, -0.86]);
  for (const s of [-1, 1]) {
    m.box(cream, [w, 0.37, 0.16], [0, 5.38, s * (front - 0.08)]);
    m.box(cream, [0.17, 0.37, d], [s * (w / 2 - 0.085), 5.38, 0]);
  }
}

export function createBuilding(b) {
  const m = new Model();
  if (b.kind === 'tower') {
    tower(m);
    return m.mesh();
  }
  const hangar = b.kind === 'hangar';
  const wall = hangar ? '#d7e2dc' : [cream, '#f2c36b', '#abe1dc', '#ffdcaa'][b.style];
  const roof = hangar ? '#277288' : ['#ec5940', '#13737b', '#da4223', '#ef7730'][b.style];
  if (b.kind === 'cottage' || b.kind === 'lodge') {
    const build = b.kind === 'cottage' ? cottage : lodge;
    build(m, b, wall, roof);
    return m.mesh();
  }
  const { width: w, depth: d } = b;
  const y = b.height - 1.25;
  m.box('#736357', [w + 0.06, 0.79, d + 0.06], [0, -0.19, 0]);
  m.box(wall, [w, y, d], [0, y * 0.5, 0]);
  for (const s of [-1, 1]) {
    const end = s * d / 2;
    m.face(wall, [-w / 2, y, end], [w / 2, y, end], [0, y + 1.11, end]);
    const pitch = Math.atan2(1.32, 0.5 * w + 0.36);
    m.box(roof, [Math.hypot(w * 0.5 + 0.4, 1.32), 0.2, d + 0.75],
      [s * (w / 4 + 0.17), y + 0.45, 0], [0, 0, -s * pitch]);
    m.box(cream, [0.18, 0.22, d + 0.72], [s * (w / 2 + 0.34), y - 0.23, 0]);
    for (const z of [-0.83, 0.83]) {
      m.box(ink, [0.12, 0.83, 0.86], [s * w / 2, 1.5, z]);
      m.box('#6cb5be', [0.14, 0.24, 0.7], [s * w / 2, 1.71, z]);
      m.box(cream, [0.23, 0.1, 1], [s * w / 2, 1.04, z]);
    }
    for (const x of [-w * 0.3, w * 0.3]) {
      if (hangar && s > 0) continue;
      m.box(ink, [0.84, 0.91, 0.14], [x, 1.44, end]);
      m.box('#6cb5be', [0.7, 0.32, 0.15], [x, 1.66, end]);
      m.box(cream, [1, 0.1, 0.28], [x, 0.96, end]);
    }
  }
  m.box(roof, [0.22, 0.21, d + 0.83], [0, b.height - 0.1, 0]);
  if (hangar) {
    m.box(ink, [w * 0.8, y * 0.87, 0.14], [0, y * 0.42, d / 2]);
    for (const s of [-1, 1]) m.box(red, [0.84, y * 0.86, 0.14], [s * w * 0.37, y * 0.43, d / 2 + 0.08]);
    m.box(cream, [1.57, 1.09, 0.14], [0, y + 0.11, d / 2]);
    m.box(red, [0.8, 0.26, 0.16], [0, y + 0.11, d / 2]);
    m.box(red, [0.26, 0.8, 0.17], [0, y + 0.11, d / 2]);
  } else {
    m.box('#754636', [0.88, 1.86, 0.18], [0, 0.93, d / 2]);
    m.box(cream, [1.2, 0.21, 0.54], [0, 0.11, d / 2 + 0.19]);
    m.box('#ffb746', [1.52, 0.15, 0.7], [0, 2.02, d / 2 + 0.22], [0.22, 0, 0]);
    m.box('#aa5b3e', [0.56, 1.35, 0.55], [-w / 4, y + 0.7, -0.76]);
  }
  return m.mesh();
}

export function createPerson(style) {
  const m = new Model();
  const skin = ['#ffc898', '#aa6342', '#e59762', '#864933'][style % 4];
  const shirt = ['#198bc5', '#cb3759', '#eea823', '#41b5bd'][style % 4];
  m.box(shirt, [0.56, 0.63, 0.35], [0, 0.91, 0]);
  m.rock(skin, [0.31, 0.346, 0.29], [0, 1.51, 0]);
  m.rock(style % 3 ? '#412d2a' : '#95572f', [0.338, 0.2, 0.31], [0, 1.69, -0.044]);
  if (style >= 4) m.box(gold, [0.58, 0.093, 0.5], [0, 1.72, 0.11]);
  const arms = [];
  for (const s of [-1, 1]) {
    m.box(ink, [0.21, 0.59, 0.26], [s * 0.145, 0.39, 0]);
    m.box('#312f38', [0.23, 0.16, 0.36], [s * 0.145, 0.08, 0.04]);
    m.box('#ff5721', [0.21, 0.48, 0.43], [s * 0.172, 0.99, 0]);
    m.box(cream, [0.2, 0.084, 0.46], [s * 0.172, 1.06, 0]);
    m.box(ink, [0.059, 0.072, 0.06], [s * 0.104, 1.51, 0.247]);
    const arm = new Model();
    arm.link(shirt, 0.123, [0, 0, 0], [0, -0.28, 0]);
    arm.link(skin, 0.093, [0, -0.26, 0], [0, -0.57, 0.1]);
    arm.rock(skin, [0.11, 0.13, 0.11], [0, -0.62, 0.1]);
    const joint = arm.mesh();
    joint.position.set(s * 0.34, 1.13, 0);
    arms.push(joint);
  }
  const body = m.mesh();
  body.add(...arms);
  return { body, arms };
}
