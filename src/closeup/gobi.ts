// The close-up for level 2's animals: the Velociraptor and the Protoceratops on a turntable, on the
// level's own sand in the level's own light. Drag to spin, pinch to zoom.
//     ?mode=close&level=2

import * as THREE from 'three';
import { BUILD } from '../app/build';
import { blinkAt, type HeroState } from '../hero/rig';
import { RaptorRig, raptorStride, type RaptorState } from '../hero/raptor';
import { ProtoRig, protoStride, type ProtoState } from '../hero/proto';
import type { Lookdev } from '../lookdev/scene';
import { world } from '../render/paint';
import { SunShadow } from '../render/shadow';
import { Desert } from '../gobi/land';
import { Moods } from '../gobi/moods';
import { startOf } from '../gobi/course';
import { loadSkinned } from '../world/assets';
import { makeContactShadow } from '../world/fx';
import { makeSky } from '../world/sky';

import raptorUrl from '../assets/models/velociraptor.glb?url';
import protoUrl from '../assets/models/protoceratops.glb?url';

const SUBJECTS = ['Velociraptor', 'Protoceratops', 'Both'] as const;
const RAPTOR_POSES = ['Stand', 'Creep', 'Run', 'Leap', 'Slide', 'Pounce'] as const;
const PROTO_POSES = ['Stand', 'Graze', 'Look', 'Walk', 'Run', 'Rear'] as const;
const LIGHTS = ['Sunset', 'Canyon', 'Night'] as const;
const CAPTIONS: Record<(typeof SUBJECTS)[number], string> = {
  Velociraptor:
    'Velociraptor mongoliensis, about 2 m long and half a meter tall at the hip. The wing feathers, the stiff tail, the upturned snout and the claw held off the ground are from fossils. The colors are from the app icon.',
  Protoceratops:
    'Protoceratops andrewsi, about 2 m long. The beak, the bump on the nose, the wide cheeks and the short frill with no horns are from fossils. Nobody knows its colors: these are our choice.',
  Both: 'Both at their true sizes. In 1971 the two were found in the Gobi buried together, in the middle of what looks like a fight.',
};

export async function buildGobiCloseup(ui: HTMLElement, stage: HTMLElement): Promise<Lookdev> {
  const [raptorModel, protoModel] = await Promise.all([loadSkinned(raptorUrl, true), loadSkinned(protoUrl, true)]);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 0.46, 0.02, 2500);
  const land = new Desert();
  const moods = new Moods();
  const origin = land.place(40, 0, 0);
  scene.add(makeSky(), land.buildGround(), land.buildMesas(origin, 0));
  const shadow = new SunShadow(3.2, 40);

  const raptor = { rig: new RaptorRig(raptorModel), group: new THREE.Group(), state: { phase: 0, speed: 0, run: 0, air: 0, airTilt: 0, slide: 0, lean: 0 } as RaptorState };
  const proto = { rig: new ProtoRig(protoModel), group: new THREE.Group(), state: { phase: 0, speed: 0, run: 0 } as ProtoState };
  raptor.group.add(raptor.rig.root);
  proto.group.add(proto.rig.root);
  scene.add(raptor.group, proto.group);
  const blobs = [makeContactShadow(0.95, 1.5, 0.4), makeContactShadow(1.2, 2.1, 0.45)];
  scene.add(...blobs);

  const show = { subject: 0, raptor: 0, proto: 0, light: 0 };
  const cam = { yaw: Math.PI - 0.75, pitch: 0.14, zoom: 1, dist: 4, touched: -1e9, target: origin.clone(), spin: true };
  const want = { dist: 4, height: 0.45, ahead: 0 };

  function arrange() {
    const name = SUBJECTS[show.subject];
    const both = name === 'Both';
    raptor.group.visible = blobs[0].visible = name !== 'Protoceratops';
    proto.group.visible = blobs[1].visible = name !== 'Velociraptor';
    raptor.group.position.copy(origin);
    proto.group.position.copy(origin);
    raptor.group.rotation.y = proto.group.rotation.y = 0;
    if (both) {
      raptor.group.position.add(new THREE.Vector3(-0.55, 0, 0.25));
      proto.group.position.add(new THREE.Vector3(0.5, 0, -0.1));
    }
    Object.assign(want, both ? { dist: 5.4, height: 0.42 } : name === 'Velociraptor' ? { dist: 4.2, height: 0.46 } : { dist: 4.6, height: 0.42 });
    refresh();
  }

  // ---------------------------------------------------------------- controls
  ui.classList.remove('clean');
  ui.innerHTML = `
    <div class="closeup-cap"></div>
    <div class="picker closeup">
      <div class="row"><div class="tabs words subjects"></div></div>
      <div class="row opt-row"><span class="lbl">Pose</span><div class="tabs words opts"></div></div>
      <div class="row"><span class="lbl">Light</span><div class="tabs words lights"></div></div>
      <div class="foot"><span>Drag to spin. Pinch to zoom.</span><a class="back" href="./">Back to the game</a><span>build ${BUILD}</span></div>
    </div>`;
  ui.style.setProperty('--ui-ink', '#2a1a12');
  ui.style.setProperty('--ui-panel', '#2a1a12');
  ui.style.setProperty('--ui-accent', '#f2a93b');
  ui.style.setProperty('--ui-text', '#f6ecd6');
  const q = <T extends HTMLElement>(sel: string) => ui.querySelector(sel) as T;
  const fill = (el: HTMLElement, labels: readonly string[], on: number, pick: (i: number) => void) => {
    el.innerHTML = '';
    labels.forEach((label, i) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.classList.toggle('on', i === on);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        pick(i);
        arrange();
      });
      el.appendChild(b);
    });
  };
  function refresh() {
    const name = SUBJECTS[show.subject];
    fill(q('.subjects'), SUBJECTS, show.subject, (i) => {
      show.subject = i;
      cam.zoom = 1;
    });
    q('.opt-row').hidden = name === 'Both';
    if (name === 'Velociraptor') fill(q('.opts'), RAPTOR_POSES, show.raptor, (i) => (show.raptor = i));
    if (name === 'Protoceratops') fill(q('.opts'), PROTO_POSES, show.proto, (i) => (show.proto = i));
    fill(q('.lights'), LIGHTS, show.light, (i) => (show.light = i));
    q('.closeup-cap').textContent = CAPTIONS[name];
  }

  const touches = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  stage.addEventListener('pointerdown', (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer has already gone */
    }
    pinch = 0;
  });
  stage.addEventListener('pointermove', (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    Object.assign(t, { x: e.clientX, y: e.clientY });
    cam.touched = performance.now();
    if (touches.size === 1) {
      cam.yaw -= dx * 0.008;
      cam.pitch = THREE.MathUtils.clamp(cam.pitch + dy * 0.005, 0.02, 1.1);
    } else if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) cam.zoom = THREE.MathUtils.clamp(cam.zoom * (pinch / d), 0.22, 1.6);
      pinch = d;
    }
  });
  const lift = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    pinch = 0;
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.zoom = THREE.MathUtils.clamp(cam.zoom * Math.exp(e.deltaY * 0.0015), 0.22, 1.6);
      cam.touched = performance.now();
    },
    { passive: false },
  );

  // ---------------------------------------------------------------- each frame
  const to = (from: number, at: number, dt: number, tau = 0.16) => from + (at - from) * (1 - Math.exp(-dt / tau));
  const glance = (group: THREE.Group, time: number, seed: number) => {
    const d = camera.position.clone().sub(group.position);
    const bearing = Math.atan2(-d.x, -d.z) - group.rotation.y;
    const b = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    const wander = Math.sin(time * 0.37 + seed * 5) * 0.3 + Math.sin(time * 0.83 + seed * 9) * 0.14;
    return Math.abs(b) < 1.9 ? THREE.MathUtils.clamp(-b, -0.9, 0.9) * 0.8 + wander * 0.25 : wander;
  };

  function liveRaptor(time: number, dt: number) {
    const s = raptor.state;
    const pose = SUBJECTS[show.subject] === 'Both' ? 'Stand' : RAPTOR_POSES[show.raptor];
    const moving = pose === 'Run' || pose === 'Creep';
    s.idle = time;
    s.blink = blinkAt(time, 0);
    s.speed = pose === 'Run' ? 10 : pose === 'Creep' ? 1.5 : 0;
    s.phase += (s.speed * dt) / raptorStride(Math.max(s.speed, 1));
    s.run = to(s.run, pose === 'Run' ? 1 : pose === 'Creep' ? 0.42 : 0, dt);
    s.prowl = to(s.prowl ?? 0, pose === 'Creep' ? 1 : 0, dt);
    s.slide = to(s.slide, pose === 'Slide' ? 1 : 0, dt);
    s.pounce = to(s.pounce ?? 0, pose === 'Pounce' ? 1 : 0, dt);
    const hop = pose === 'Leap' ? (time % 1.5) / 0.62 : 2;
    s.air = to(s.air, hop < 1 || pose === 'Pounce' ? 1 : 0, dt, 0.06);
    s.airTilt = hop < 1 ? 1 - 2 * hop : 0;
    const call = (time * 0.21) % 1;
    s.beak = !moving && call < 0.04 ? Math.sin((call / 0.04) * Math.PI) * 0.8 : 0;
    s.lookYaw = to(s.lookYaw ?? 0, moving || pose === 'Pounce' || pose === 'Slide' ? 0 : glance(raptor.group, time, 0), dt, 0.45);
    s.lookPitch = Math.sin(time * 0.51) * 0.05;
    raptor.rig.pose(s);
    const y = (hop < 1 ? 4 * hop * (1 - hop) * 0.55 : 0) + (s.pounce ?? 0) * 0.5;
    raptor.rig.root.position.y = y;
    blobs[0].position.copy(raptor.group.position).y += 0.012;
    blobs[0].scale.setScalar(1 + y * 0.5);
  }

  function liveProto(time: number, dt: number) {
    const s = proto.state;
    const pose = SUBJECTS[show.subject] === 'Both' ? 'Stand' : PROTO_POSES[show.proto];
    s.idle = time;
    s.blink = blinkAt(time, 0.43);
    s.speed = pose === 'Run' ? 9 : pose === 'Walk' ? 1.1 : 0;
    s.phase += (s.speed * dt) / protoStride(Math.max(s.speed, 0.6));
    s.run = to(s.run, pose === 'Run' ? 1 : pose === 'Walk' ? 0.35 : 0, dt);
    s.graze = to(s.graze ?? 0, pose === 'Graze' ? 1 : 0, dt, 0.35);
    s.alert = to(s.alert ?? 0, pose === 'Look' ? 1 : 0, dt, 0.12);
    s.rear = to(s.rear ?? 0, pose === 'Rear' ? 1 : 0, dt, 0.2);
    s.lookYaw = to(s.lookYaw ?? 0, pose === 'Stand' || pose === 'Look' ? glance(proto.group, time, 0.6) : 0, dt, 0.4);
    const call = (time * 0.17 + 0.4) % 1;
    s.beak = pose === 'Rear' ? 0.8 : pose === 'Stand' && call < 0.04 ? Math.sin((call / 0.04) * Math.PI) * 0.7 : 0;
    proto.rig.pose(s);
    blobs[1].position.copy(proto.group.position).y += 0.012;
  }

  arrange();
  let last = -1;
  const view: Lookdev = {
    scene,
    camera,
    resize(aspect: number) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    update(time: number, renderer: THREE.WebGLRenderer) {
      const dt = last < 0 ? 0 : Math.min(0.05, Math.max(0, time - last));
      last = time;
      world.uTime.value = time;
      const night = LIGHTS[show.light] === 'Night';
      if (cam.spin && performance.now() - cam.touched > 5000) cam.yaw += dt * 0.2;
      cam.dist = to(cam.dist, want.dist * cam.zoom, dt, 0.2);
      cam.target.lerp(origin.clone().add(new THREE.Vector3(0, want.height + (RAPTOR_POSES[show.raptor] === 'Pounce' && show.subject === 0 ? 0.35 : 0), -want.ahead)), 1 - Math.exp(-dt / 0.2));
      const d = cam.dist * Math.max(1, 0.8 / camera.aspect) ** 0.6;
      camera.position.set(
        cam.target.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d,
        cam.target.y + Math.sin(cam.pitch) * d,
        cam.target.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d,
      );
      camera.lookAt(cam.target);
      camera.updateMatrixWorld();
      // the light comes round with the camera, over its left shoulder, so whatever side is looked at is lit
      const from = cam.yaw - 0.95;
      world.uSunDir.value.set(Math.sin(from), night ? 0.8 : 0.55, Math.cos(from)).normalize();
      moods.set([60, startOf('canyon') + 60, startOf('last') + 100][show.light], camera.position.y);
      land.show(0, 200);
      if (raptor.group.visible) liveRaptor(time, dt);
      if (proto.group.visible) liveProto(time, dt);
      shadow.render(renderer, scene, origin);
    },
  };
  Object.assign(window, { rrClose: { show, cam, want, arrange, view, raptor, proto, SUBJECTS, RAPTOR_POSES, PROTO_POSES } });
  return view;
}
export type { HeroState };
