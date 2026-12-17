// What there is to notice in level 2, beside what there is to dodge: the Protoceratops's tracks
// leading up to it, a giant skeleton in the dunes, an Oviraptor's cousin on its nest, low bushes,
// fallen stone, and pterosaurs over the sunset and across the moon. None of it is in the way.

import * as THREE from 'three';
import { HeroRig, type HeroState } from '../hero/rig';
import { paintMaterial, type Role } from '../render/paint';
import { instances, type Kit, type Placement, type SkinnedModel } from '../world/assets';
import { rng, smoothstep, vnoise } from '../world/noise';
import { END_S, startOf } from './course';
import { CANYON_FROM, type Desert } from './land';

/** Where the skeleton lies, and the nest: along the trail, and to the right. */
const SKELETON = { s: 70, u: 6.4 };
const NEST = { s: startOf('sprint') + 92, u: -3.4 };

/** Level 1's blue-black runner, repainted as a brown and cream cousin from the Gobi: from its darkest feathers to its palest. */
const COUSIN = ['#4a2a1c', '#8d5231', '#c98d52', '#f3e0b6'].map((h) => new THREE.Color(h));
function repaint(geometry: THREE.BufferGeometry) {
  const paint = geometry.getAttribute('aPaint') as THREE.BufferAttribute;
  const c = new THREE.Color();
  const out = new Float32Array(paint.count * 4);
  for (let i = 0; i < paint.count; i++) {
    const [r, g, b] = [paint.getX(i), paint.getY(i), paint.getZ(i)];
    const k = Math.min(2.999, Math.sqrt(0.3 * r + 0.6 * g + 0.1 * b) * 3.3);
    c.copy(COUSIN[Math.floor(k)]).lerp(COUSIN[Math.floor(k) + 1], k % 1);
    out.set([c.r, c.g, c.b, paint.itemSize > 3 ? paint.getW(i) : 1], i * 4);
  }
  geometry.setAttribute('aPaint', new THREE.BufferAttribute(out, 4));
}

/**
 * Things set out along the trail, kept in lengths of it, so that only the lengths in sight are drawn.
 * (Every copy of a model is otherwise drawn all the time, however far off it is.)
 */
export class Strips {
  private lengths = new Map<number, { group: THREE.Group; from: number; to: number; list: Map<string, Placement[]> }>();

  constructor(
    private long: number,
    private ahead: number,
  ) {}

  add(name: string, s: number, p: Placement) {
    const k = Math.floor(s / this.long);
    let part = this.lengths.get(k);
    if (!part) this.lengths.set(k, (part = { group: new THREE.Group(), from: k * this.long, to: (k + 1) * this.long, list: new Map() }));
    const list = part.list.get(name);
    if (list) list.push(p);
    else part.list.set(name, [p]);
  }

  build(scene: THREE.Object3D, kit: Kit, shadow: boolean) {
    for (const part of this.lengths.values()) {
      for (const [name, list] of part.list) part.group.add(instances(kit, name, list, shadow));
      scene.add(part.group);
    }
  }

  show(s: number) {
    for (const part of this.lengths.values()) part.group.visible = part.to > s - 10 && part.from < s + this.ahead;
  }
}

export class Scenery {
  private small = new Strips(30, 105);
  private stones = new Strips(40, 130);
  private big = new Strips(60, 260);
  private sitter: { rig: HeroRig; group: THREE.Group };
  private flock: { group: THREE.Group; wings: THREE.Mesh[]; at: number }[] = [];
  private state: HeroState = { phase: 0, speed: 0, run: 0, air: 0, airTilt: 0, slide: 0, lean: 0, sit: 1 };
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, props: Kit, cousin: SkinnedModel, private land: Desert, tracksTo: { s: number; u: number }) {
    const rnd = rng(4410);
    const at = (s: number, u: number, scale: number, yaw: number, sink = 0, tint?: THREE.Color): Placement => ({
      position: land.place(s, u, -sink * scale),
      yaw: 0,
      scale,
      tilt: land.basis(s, 0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)),
      tint,
    });

    // bushes, in loose patches out on the dunes, and a few where sand has gathered in the canyon
    for (let s = -6; s < END_S + 70; s += 1.1) {
      const walled = s > CANYON_FROM - 8;
      const patch = vnoise(s * 0.055, 3.3);
      if (rnd() > (walled ? 0.10 : 0.16 + 0.85 * smoothstep(0.45, 0.7, patch))) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      const u = walled ? 1.95 + rnd() * 0.35 : 2.1 + 12 * rnd() ** 1.7;
      const tone = 0.8 + rnd() * 0.45;
      this.small.add(rnd() < 0.6 ? 'shrub_a' : 'shrub_b', s, at(s, side * u, (walled ? 0.6 : 0.8) + rnd() * 0.7 + u * 0.03, rnd() * 6.28, 0, new THREE.Color(tone, tone, tone * 0.95)));
    }

    // broken stone: scattered in the open, gathered under the walls
    for (let s = -4; s < END_S + 70; s += 2.1) {
      const walled = s > CANYON_FROM - 8;
      if (rnd() > (walled ? 0.62 : 0.5)) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      const u = walled ? 2.0 + rnd() * 0.5 : 2.0 + 12 * rnd() ** 1.8;
      const size = walled ? 0.45 + rnd() * 0.5 : 0.5 + rnd() * 0.8 + u * 0.05;
      const tone = 0.85 + rnd() * 0.3;
      this.stones.add('scree', s, at(s, side * u, size, rnd() * 6.28, 0.06, new THREE.Color(tone, tone * (walled ? 0.85 : 1), tone * (walled ? 0.78 : 1))));
    }
    this.big.add('skeleton', SKELETON.s, at(SKELETON.s, SKELETON.u, 1.25, 0.42, 0.12));
    this.big.add('nest', NEST.s, at(NEST.s, NEST.u, 1.15, 0.3, 0.0));
    this.small.build(scene, props, false);
    this.stones.build(scene, props, true);
    this.big.build(scene, props, true);

    // the cousin on its nest: level 1's runner, sitting, in other colors and a size up
    for (const mesh of cousin.meshes) {
      const role = (mesh.material as THREE.ShaderMaterial).userData.role as Role;
      if (role === 'eye') continue;
      repaint(mesh.geometry);
      if (role === 'feather') mesh.material = paintMaterial('feather_warm');
    }
    const group = new THREE.Group();
    const rig = new HeroRig(cousin);
    group.add(cousin.root);
    group.position.copy(land.place(NEST.s, NEST.u, 0.10));
    group.quaternion.copy(land.basis(NEST.s, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.9));
    group.scale.setScalar(1.3);
    scene.add(group);
    this.sitter = { rig, group };

    // the tracks: four feet, the front ones smaller, wandering up to where it stands
    const prints: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    for (let s = 10, k = 0; s < tracksTo.s - 1.2; s += 0.31, k++) {
      const hind = k % 2 === 0;
      const side = (k >> 1) % 2 ? 1 : -1;
      const k01 = smoothstep(10, tracksTo.s - 8, s);
      const line = (u: number) => u + 0.45 * Math.sin(s * 0.11) * (1 - k01);
      const turn = -Math.atan(0.0495 * Math.cos(s * 0.11) * (1 - k01)) + (side * 0.14);
      q.copy(land.basis(s)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
      const size = (hind ? 0.30 : 0.21) * (0.92 + rnd() * 0.16);
      prints.push(new THREE.Matrix4().compose(land.place(s + (hind ? 0 : 0.12), line(tracksTo.u) + side * (hind ? 0.17 : 0.14), 0.012), q, new THREE.Vector3(size, 1, size * 1.12)));
    }
    scene.add(tracks(prints));

    for (let i = 0; i < 3; i++) {
      const bird = pterosaur();
      scene.add(bird.group);
      this.flock.push({ ...bird, at: i });
    }
  }

  update(clock: number, s: number, camera: THREE.Camera, sun: THREE.Vector3, night: boolean) {
    for (const strip of [this.small, this.stones, this.big]) strip.show(s);
    const near = Math.abs(NEST.s - s) < 130;
    this.sitter.group.visible = near && s < NEST.s + 6;
    if (this.sitter.group.visible) {
      // it watches the runner come, and go by
      const st = this.state;
      st.idle = clock;
      st.blink = Math.max(0, Math.sin(clock * 1.3) * 40 - 39);
      st.lookYaw = THREE.MathUtils.clamp((NEST.s - s) * -0.03, -0.9, 0.9) + Math.sin(clock * 0.6) * 0.1;
      st.lookPitch = -0.1;
      this.sitter.rig.pose(st);
    }
    for (const b of this.flock) {
      const beat = Math.sin(clock * (night ? 2.4 : 3.1) + b.at * 1.9);
      const glide = smoothstep(-0.2, 0.5, Math.sin(clock * 0.35 + b.at * 2.2));
      b.wings.forEach((w, k) => (w.rotation.z = (k ? -1 : 1) * (0.12 + beat * 0.42 * glide)));
      if (night) {
        // one after another, across the face of the moon
        const t = ((clock * 0.045 + b.at * 0.06) % 1) * 2 - 1;
        const across = this.tmp.set(-sun.z, 0, sun.x).normalize();
        b.group.position.copy(camera.position).addScaledVector(sun, 210 + b.at * 14).addScaledVector(across, t * 95);
        b.group.position.y += 7 - b.at * 6 + Math.sin(clock * 0.5 + b.at) * 2;
        b.group.lookAt(this.tmp.copy(b.group.position).sub(new THREE.Vector3(-sun.z, 0, sun.x).normalize()));
        b.group.visible = true;
      } else {
        const a = clock * 0.16 + b.at * 2.1;
        const r = 17 + b.at * 6;
        this.land.place(Math.min(s + 105, CANYON_FROM + 30), 12, 30 + b.at * 5 + Math.sin(clock * 0.3 + b.at) * 2, b.group.position);
        b.group.position.x += Math.cos(a) * r;
        b.group.position.z += Math.sin(a) * r;
        b.group.rotation.set(0, -a, 0.28);
        b.group.visible = s < CANYON_FROM - 60;
      }
    }
  }
}

/** Footprints pressed in the sand: a pad and four toes, drawn dark with a lit far edge. */
function tracks(list: THREE.Matrix4[]): THREE.InstancedMesh {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vFar;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec4 p = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        vFar = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vFar;
      float print(vec2 p) {
        float d = length((p - vec2(0.0, -0.22)) * vec2(1.5, 1.7));
        for (int i = 0; i < 4; i++) {
          float a = (float(i) - 1.5) * 0.46;
          vec2 c = vec2(sin(a), cos(a)) * 0.56 + vec2(0.0, -0.18);
          d = min(d, length((p - c) * vec2(4.2, 3.2)) );
        }
        return 1.0 - smoothstep(0.72, 1.0, d);
      }
      void main() {
        float k = print(vUv);
        float rim = max(0.0, print(vUv + vec2(0.0, 0.10)) - k);
        float keep = 1.0 - smoothstep(22.0, 46.0, vFar);
        vec3 c = mix(vec3(0.26, 0.14, 0.09), vec3(1.0, 0.86, 0.62), step(k, rim));
        gl_FragColor = vec4(c, max(k * 0.46, rim * 0.34) * keep);
      }`,
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/** A pterosaur as it is seen from far below: a long head, narrow wings, hardly any tail. */
function pterosaur() {
  const dark = new THREE.Color('#3b2a2c');
  const shape = (pts: [number, number, number][], tris: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
    geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(pts.flatMap(() => [dark.r, dark.g, dark.b, 0.16]), 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0]), 2));
    geo.setIndex(tris);
    const mesh = new THREE.Mesh(geo, paintMaterial('ridge'));
    mesh.frustumCulled = false;
    return mesh;
  };
  const group = new THREE.Group();
  // (it flies toward -Z)
  group.add(shape([[0, 0.1, -2.2], [-0.12, 0.05, -1.2], [0.12, 0.05, -1.2], [-0.2, 0, -0.5], [0.2, 0, -0.5], [-0.16, 0, 0.6], [0.16, 0, 0.6], [0, 0.45, -1.0]], [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 1, 2, 7]));
  const wing = (side: number) => shape([[0, 0, -0.5], [side * 1.5, 0.1, -0.85], [side * 3.6, 0, -0.1], [side * 1.5, 0, 0.15], [0, 0, 0.5]], [0, 1, 3, 1, 2, 3, 0, 3, 4]);
  const wings = [wing(1), wing(-1)];
  group.add(...wings);
  return { group, wings };
}
