import * as THREE from '../../vendor/three.module.min.js';

// Bake rigid parts into one vertex-coloured draw. Articulated parts (rotors,
// arms, etc.) are separate models with an origin at the joint.
const up = new THREE.Vector3(0, 1, 0);
const unitBox = new THREE.BoxGeometry();
const stone = new THREE.DodecahedronGeometry(1);
const palette = new Map();

function pigment(hex) {
  if (!palette.has(hex)) palette.set(hex, new THREE.Color(hex));
  return palette.get(hex);
}

export class Model {
  points = [];
  colors = [];

  part(geometry, color, position, scale, rotation = [0, 0, 0]) {
    const q = rotation.isQuaternion ? rotation : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...position), q, new THREE.Vector3(...scale));
    const v = new THREE.Vector3();
    const p = geometry.attributes.position;
    const index = geometry.index;
    const { r, g, b } = pigment(color);
    for (let i = 0; i < (index ? index.count : p.count); i++) {
      v.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(matrix);
      this.points.push(v.x, v.y, v.z);
      this.colors.push(r, g, b);
    }
  }

  box(color, size, pos, rotation) {
    this.part(unitBox, color, pos, size, rotation);
  }

  rock(color, size, pos, rotation) {
    this.part(stone, color, pos, size, rotation);
  }

  tube(color, top, bottom, height, pos, sides = 8, rotation) {
    this.part(new THREE.CylinderGeometry(top, bottom, height, sides), color, pos, [1, 1, 1], rotation);
  }

  link(color, radius, start, end, tip = radius) {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
    const d = b.clone().sub(a);
    this.tube(color, tip, radius, d.length(), a.lerp(b, 0.5).toArray(), 6,
      new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
  }

  face(color, a, b, c, d) {
    const { r, g, b: blue } = pigment(color);
    this.points.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.colors.push(r, g, blue);
    if (d) this.face(color, a, c, d);
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  mesh() {
    const mesh = new THREE.Mesh(this.geometry(), new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide,
    }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

export function instances(model, data) {
  const template = model.mesh();
  const mesh = new THREE.InstancedMesh(template.geometry, template.material, data.length);
  mesh.castShadow = mesh.receiveShadow = true;
  const part = new THREE.Object3D();
  for (const [i, item] of data.entries()) {
    part.position.set(item.x, item.y, item.z);
    part.rotation.y = item.rotation || 0;
    part.scale.setScalar(item.scale || 1);
    part.updateMatrix();
    mesh.setMatrixAt(i, part.matrix);
  }
  return mesh;
}
