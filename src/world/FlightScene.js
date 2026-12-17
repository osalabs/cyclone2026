import * as THREE from '../../vendor/three.module.min.js';
import { CONFIG } from '../config.js';
import { surfaceAt } from './Surface.js';
import { disposeGroup } from '../engine/Renderer.js';
import { clamp, distance, lerp } from '../systems/utils.js';
import { buildTerrain, createSky } from './TerrainMesh.js';
import { createHelicopter, createPlane } from './Aircraft.js';
import { createBuilding, createPad, createCrate, createPerson, createSling, treeModel } from './Entities.js';
import { instances } from './Model.js';

const up = new THREE.Vector3(0, 1, 0);
const part = new THREE.Object3D();
const tip = new THREE.Vector3(), anchor = new THREE.Vector3();

export class FlightScene {
  root = new THREE.Group();
  clock = { value: 0 };
  aircraft = createHelicopter();
  sky = createSky('sky');
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  cable = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1, 6), new THREE.MeshBasicMaterial({ color: '#122334' }));
  hook = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.25, 8), new THREE.MeshLambertMaterial({ color: '#ffb82d' }));
  slings = { crate: createSling('crate'), person: createSling('person') };
  trees = [];
  planes = [];

  constructor(renderer, state) {
    const { world } = state;
    this.renderer = renderer;
    const { root } = this;
    renderer.scene.add(root);
    root.add(this.aircraft.body, this.sky, this.cable, this.hook, ...Object.values(this.slings), buildTerrain(world, this.clock));
    for (const site of [...world.helipads, ...world.buildings]) {
      const obj = site.radius ? createPad(site) : createBuilding(site);
      obj.position.set(site.x, site.y, site.z);
      obj.rotation.y = site.rotation || 0;
      root.add(obj);
    }
    for (const kind of ['pine', 'broad', 'palm']) {
      const model = treeModel(kind);
      for (const island of world.islands) {
        const specs = world.trees.filter(t => t.kind === kind && t.islandId === island.id);
        if (!specs.length) continue;
        const mesh = instances(model, specs);
        root.add(mesh);
        this.trees.push({ mesh, specs, island });
      }
    }
    this.rescues = [...world.crates, ...world.refugees].map(site => {
      const crate = site.kind === 'crate';
      const unit = crate ? { body: createCrate() } : createPerson(site.style);
      root.add(unit.body);
      return { ...unit, site, crate };
    });
  }

  wind(storm, t) {
    if (this.lastBend !== undefined && Math.abs(t - this.lastBend) < 1 / 30) return;
    this.lastBend = t;
    for (const batch of this.trees) {
      const { island, mesh, specs } = batch;
      const active = distance(island, storm) < CONFIG.cyclone.far + island.radius;
      if (!active && !batch.active) continue;
      batch.active = active;
      for (const [i, tree] of specs.entries()) {
        const d = distance(tree, storm);
        const force = clamp(1 - d / CONFIG.cyclone.far);
        const bend = (0.51 + 0.1 * Math.sin(t * 6 + i)) * force * storm.direction / Math.max(1, d);
        part.rotation.set((tree.x - storm.x) * bend, tree.rotation, (tree.z - storm.z) * bend, 'ZXY');
        part.scale.setScalar(tree.scale);
        part.position.set(tree.x, tree.y, tree.z);
        part.updateMatrix();
        mesh.setMatrixAt(i, part.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  winch({ rope, world }, t) {
    const { cable, hook, slings } = this;
    slings.crate.visible = slings.person.visible = false;
    if (rope.length) {
      anchor.set(-CONFIG.rope.sideOffset, CONFIG.rope.mountY, 0);
      this.aircraft.body.localToWorld(anchor);
      if (rope.phase === 'retract') {
        tip.copy(rope.release).setLength(rope.length).add(anchor);
        tip.y = Math.max(tip.y, surfaceAt(world, tip).y + 0.13);
      }
    }
    for (const { body, arms, site, crate } of this.rescues) {
      body.visible = !site.saved;
      if (site.saved) continue;
      const engaged = rope.target === site;
      const lifting = engaged && rope.phase === 'haul';
      body.position.set(site.x, site.y, site.z);
      if (engaged) {
        const height = CONFIG.rope.hookHeight[site.kind];
        tip.set(site.x, site.y + height, site.z);
        if (rope.phase === 'drop') tip.lerp(anchor, 1 - clamp(rope.length / tip.distanceTo(anchor)));
        else {
          tip.x = lerp(anchor.x, tip.x, rope.swing);
          tip.z = lerp(anchor.z, tip.z, rope.swing);
          tip.y = lerp(tip.y, anchor.y, rope.progress);
          body.position.copy(tip);
          body.position.y -= height;
        }
      }
      if (!crate) {
        const phase = t * 5.7 + site.x;
        body.rotation.y = Math.atan2(this.renderer.camera.position.x - site.x, this.renderer.camera.position.z - site.z);
        arms[0].rotation.z = lifting ? -0.33 : -2.29 + 0.48 * Math.sin(phase);
        arms[1].rotation.z = lifting ? 0.33 : 2.29 + 0.48 * Math.sin(phase);
      }
      if (lifting) {
        const sling = slings[site.kind];
        sling.visible = true;
        sling.position.copy(tip);
        sling.rotation.y = body.rotation.y;
      }
    }
    cable.visible = hook.visible = !!rope.length;
    if (cable.visible) {
      hook.position.copy(tip);
      cable.position.copy(anchor).lerp(tip, 0.5);
      cable.scale.y = tip.distanceTo(anchor);
      cable.quaternion.setFromUnitVectors(up, tip.sub(anchor).normalize());
    }
  }

  traffic(planes, t) {
    while (this.planes.length < planes.length) {
      const p = createPlane();
      this.planes.push(p);
      this.root.add(p.body);
    }
    this.planes.forEach(({ body, prop }, i) => {
      const p = planes[i];
      body.visible = !!p;
      if (!p) return;
      body.position.set(p.x, p.y, p.z);
      body.rotation.set(Math.sin(t * 2) * 0.055, p.vx > 0 ? 0 : Math.PI, -0.025);
      prop.rotation.x = t * 39;
    });
  }

  fly(state, dt) {
    const { body, rotor, tailRotor, sweep } = this.aircraft;
    const { heli: h, elapsed: t, turbulence, crashTime: time } = state;
    rotor.rotation.y = h.rotorAngle;
    sweep.visible = h.rotorRps > CONFIG.rotor.idleRps + 0.1;
    sweep.material.opacity = 0.55 * clamp(h.rotorRps / CONFIG.rotor.maxRps) ** 1.3;
    tailRotor.rotation.x = h.rotorAngle * 3.6;
    // Keep the camera steady while short, uneven gusts buffet the airframe.
    const force = time ? 0 : turbulence * (this.reducedMotion.matches ? 0.15 : 1);
    const jolt = force * (Math.sin(29 * t) + 0.45 * Math.sin(46 * t));
    const sway = force * (Math.sin(17 * t) + 0.36 * Math.cos(32 * t));
    body.position.set(h.x + 0.21 * sway, h.alt + 0.17 * jolt, h.z);
    body.rotation.set(h.pitch + 0.09 * jolt, Math.PI - h.heading, h.roll + 0.19 * sway, 'YXZ');
    if (time) {
      const fall = Math.max(h.surface.y + 0.9, state.crashAlt - 17 * time * time);
      body.position.y = fall;
      body.rotation.y += Math.min(1, time) * 5;
      body.rotation.z += Math.PI * clamp(time * 1.6);
      if (state.reason !== 'Out of fuel') {
        // Convert the independent rotor's ballistic path to local space.
        rotor.position.set(h.x + time * 4, Math.max(h.surface.y + 0.26,
          state.crashAlt + 1.45 + 7 * time - 12 * time * time), h.z + time * 2);
        body.worldToLocal(rotor.position);
      }
    } else rotor.position.set(0, 1.45, 0.14);
    this.renderer.view.flight(this.renderer.camera, h, dt);
  }

  draw(state, dt, menuTime, preview) {
    const { renderer, aircraft } = this;
    const menu = menuTime !== null;
    const t = menu ? menuTime : state.elapsed + state.crashTime;
    this.clock.value = t;
    if (preview) renderer.view.preview(renderer.camera, aircraft, preview);
    else if (menu) renderer.view.title(renderer.camera, aircraft, t);
    else this.fly(state, dt);
    this.sky.position.copy(renderer.camera.position);
    this.sky.rotation.y = t * 0.002;
    this.wind(state.storm, t);
    this.winch(state, t);
    this.traffic(state.planes, t);
    renderer.render(aircraft.body.position, menu ? 0 : state.turbulence);
  }

  dispose() { disposeGroup(this.root); }
}
