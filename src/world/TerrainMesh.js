import * as THREE from '../../vendor/three.module.min.js';
import { RNG } from '../engine/RNG.js';
import { clamp, TAU } from '../systems/utils.js';
import { instances, Model } from './Model.js';
import { groundAt, nearestIsland } from './Surface.js';

function land(world, rng, tile, material) {
  const { n, size, h } = world, step = size / (n - 1);
  const points = [], colors = [];
  const sand = new THREE.Color('#ffd88e'), turf = new THREE.Color('#a5ce4b');
  const green = new THREE.Color('#58b74a'), rock = new THREE.Color('#958471');
  const hue = new THREE.Color();
  function facet(a, b, c) {
    if (h[a] < 0 && h[b] < 0 && h[c] < 0) return;
    const height = (h[a] + h[b] + h[c]) / 3;
    const slope = Math.max(h[a], h[b], h[c]) - Math.min(h[a], h[b], h[c]);
    hue.copy(sand).lerp(turf, clamp((height - 0.84) / 0.59));
    hue.lerp(green, clamp((height - 1.5) / 3));
    hue.lerp(rock, clamp((slope - 0.94) * 2.6));
    hue.multiplyScalar(rng.range(0.925, 1.06));
    for (const i of [a, b, c]) {
      points.push((i % n) * step - size / 2, h[i], Math.floor(i / n) * step - size / 2);
      colors.push(hue.r, hue.g, hue.b);
    }
  }
  for (let z = tile.z; z < tile.z + tile.rows; z++) {
    for (let x = tile.x; x < tile.x + tile.cols; x++) {
      const i = z * n + x;
      facet(i, i + n, i + 1);
      facet(i + n + 1, i + 1, i + n);
    }
  }
  if (!points.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function waterMaterial(time) {
  const water = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  // Depth is interpolated on precisely the same triangles as the coast.
  // Bands of surf follow the shoreline without a second collision mask.
  water.onBeforeCompile = shader => {
    shader.uniforms.seaTime = time;
    shader.vertexShader = 'attribute float depth; varying vec3 sea;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nsea = vec3(position.xz, -depth);');
    shader.fragmentShader = 'uniform float seaTime; varying vec3 sea;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `
        vec2 p = sea.xy;
        float t = seaTime * 1.25;
        // Bend the short wave crests around slower swells so long
        // crossings have moving landmarks without a repeating dot grid.
        float drift = sin(p.y*0.032 + 1.4*cos(p.x*0.049) - t*0.13);
        float swell = 0.8*drift + 0.7*sin(dot(p, vec2(0.073, 0.14)) + 3.1*drift - 0.36*t)
          + 0.5*sin(dot(p, vec2(-0.17, 0.058)) + 1.6*sin(p.y*0.21) + 0.23*t);
        p += vec2(sin(p.y*0.43 + swell), sin(p.x*0.34 + t*0.52)) * 0.57;
        p.y += 0.65 * swell;
        float wave = sin(p.x * 0.82 + t) + sin(p.y * 1.7 + p.x * 0.4 - t);
        float depth = sea.z + wave * 0.05;
        vec3 deep = mix(vec3(0.005,0.125,0.32), vec3(0.009,0.235,0.44), 0.5 + swell*0.25);
        vec3 blue = mix(vec3(0.01,0.48,0.58), deep, smoothstep(1.2,6.,depth));
        vec3 lagoon = mix(vec3(0.27,0.89,0.68), blue, smoothstep(0.0,2.2,depth));
        float foam = 1. - smoothstep(0.06,0.19,depth);
        foam += 0.6 * (1. - smoothstep(0.0,0.042,abs(depth - 0.43 + sin(t + wave)*0.14)));
        float ripple = sin(4.9*p.y + wave*1.3 + t) + sin(p.x*1.49 - t) + sin(3.7*p.y - p.x*0.39);
        float glint = smoothstep(2.47,2.96,ripple + swell*0.12);
        diffuseColor.rgb = mix(lagoon * (1.0 + ripple * 0.033),vec3(0.81,1.0,1.0),clamp(foam + glint*0.6,0.,1.));
      `);
  };
  return water;
}

function ocean({ size, n, h }, { x, z, cols, rows }, water) {
  const step = size / (n - 1);
  // Skip the dense coastal tessellation in tiles of constant depth.
  const depth = new Float32Array((cols + 1) * (rows + 1));
  for (let i = 0; i <= rows; i++) {
    const start = (z + i) * n + x;
    depth.set(h.subarray(start, start + cols + 1), i * (cols + 1));
  }
  const deep = depth.every(y => y === depth[0]);
  const geo = new THREE.PlaneGeometry(cols * step, rows * step, deep ? 1 : cols, deep ? 1 : rows);
  geo.rotateX(-Math.PI / 2);
  geo.translate((x + cols / 2) * step - size / 2, 0, (z + rows / 2) * step - size / 2);
  geo.setAttribute('depth', new THREE.BufferAttribute(deep ? depth.slice(0, 4) : depth, 1));
  const mesh = new THREE.Mesh(geo, water);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTerrain(world, time) {
  const group = new THREE.Group();
  const rng = new RNG(world.seed + '/scenery');
  const water = waterMaterial(time);
  const ground = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Tile along shared cell boundaries. Three can reject distant tiles
  // before submitting the whole archipelago to the GPU on every frame.
  const cells = world.n - 1, stride = 40;
  for (let z = 0; z < cells; z += stride) {
    for (let x = 0; x < cells; x += stride) {
      const tile = { x, z, cols: Math.min(cells - x, stride), rows: Math.min(cells - z, stride) };
      const terrain = land(world, rng, tile, ground);
      if (terrain) group.add(terrain);
      group.add(ocean(world, tile, water));
    }
  }
  const horizon = new THREE.Mesh(new THREE.PlaneGeometry(2 * world.size, 2 * world.size).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#145f95' }));
  horizon.position.y = -0.09;
  group.add(horizon);
  // Small shoreline clusters with their foundations below the surface.
  const stone = new Model(), placements = [];
  stone.rock('#82766b', [0.88, 0.57, 0.76], [0, 0, 0]);
  stone.rock('#b0a089', [0.61, 0.42, 0.48], [0.79, -0.04, 0.34]);
  stone.rock('#a48f7a', [0.42, 0.33, 0.4], [0.08, 0, 0.78]);
  for (const island of world.islands) {
    for (let i = 0; i < 64; i++) {
      const a = rng.range(0, TAU), r = island.radius * rng.range(0.37, 1);
      const x = island.x + Math.cos(a) * r, z = island.z + Math.sin(a) * r;
      const y = groundAt(world, x, z);
      if (y < -0.7 || y > 0.77 || nearestIsland(world, { x, z }) !== island) continue;
      placements.push({ x, y: Math.max(-0.28, y - 0.14), z, rotation: a, scale: rng.range(0.44, 1.35) });
    }
  }
  group.add(instances(stone, placements));
  return group;
}

export function createSky(seed) {
  const model = new Model();
  const rng = new RNG(seed + '/sky');
  for (let i = 0; i < 34; i++) {
    const a = i / 34 * TAU, r = rng.range(108, 152), y = rng.range(8, 34);
    for (let k = 0; k < 6; k++) {
      const radius = rng.range(3, 8);
      model.rock('#fff7ee', [radius * 1.5, radius * 0.65, radius],
        [Math.cos(a) * r + k * 3, y + rng.range(-2, 2), Math.sin(a) * r]);
    }
  }
  const clouds = model.mesh();
  clouds.material.emissive.set('#92a5b3');
  clouds.castShadow = clouds.receiveShadow = false;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying float v;
      void main() {
        v = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `varying float v;
      void main() {
        gl_FragColor = vec4(mix(vec3(0.503,0.776,0.847),vec3(0.015,0.37,0.89),smoothstep(0.,0.26,v)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -1;
  dome.add(clouds);
  return dome;
}
