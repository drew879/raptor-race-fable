// Ink-and-wash sketches of the game's own models, for the Field Journal. Dev server only:
// opened from the console of a running page (see art/journal/gobi-page.js), never shipped.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor, tNormal, tDepth;
uniform vec2 uRes; uniform float uNear, uFar, uInk, uHatch, uGray, uGain, uSat, uScale; uniform vec3 uWhite;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { a += w * noise(p); p = p * 2.03 + 7.1; w *= 0.5; } return a; }
float dist(vec2 uv){ float d = texture2D(tDepth, uv).x; return d > 0.99999 ? 60.0 : uNear * uFar / (uFar - d * (uFar - uNear)); }
float solid(vec2 uv){ return step(texture2D(tDepth, uv).x, 0.99999); }
vec3 look(vec2 uv){ vec3 c = max(texture2D(tColor, uv).rgb, 0.0) * uGain / uWhite; c = c / (1.0 + 0.35 * c); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float edge(vec2 uv, float r){
  vec2 p = r / uRes; float c = dist(uv), e = 0.0, n = 0.0; vec3 nc = texture2D(tNormal, uv).xyz;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 q = uv + vec2(cos(a), sin(a)) * p; float d = dist(q);
    e = max(e, smoothstep(0.012, 0.06, abs(d - c) / min(c, d) * 2.2)); n += smoothstep(0.35, 1.1, distance(texture2D(tNormal, q).xyz, nc) * 1.6) * solid(q); }
  return clamp(e + n * 0.10 * solid(uv), 0.0, 1.0);
}
void main(){
  vec2 px = vUv * uRes / uScale;
  // a hand is never quite steady
  vec2 shake = (vec2(fbm(px * 0.012), fbm(px * 0.012 + 40.0)) - 0.5) * 7.0 + (vec2(noise(px * 0.07), noise(px * 0.07 + 9.0)) - 0.5) * 1.4;
  vec2 lineUv = vUv + shake * uScale / uRes;
  float press = fbm(px * 0.02 + 3.0);
  float line = edge(lineUv, uScale * mix(0.7, 2.1, press)) * mix(0.55, 1.0, smoothstep(0.3, 0.6, press));
  // the wash: the color a little out of line with the drawing, pooled and settled
  vec2 washUv = vUv + (vec2(fbm(px * 0.02 + 70.0), fbm(px * 0.02 + 90.0)) - 0.5) * 9.0 * uScale / uRes;
  vec3 soft = vec3(0.0); float m = 0.0;
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) + 0.5) * 2.0 * uScale; vec2 q = washUv + vec2(cos(a), sin(a)) * r / uRes; float s = solid(q); soft += look(q) * s; m += s; }
  soft /= max(m, 1.0); m /= 12.0;
  float here = solid(washUv);
  vec3 c = mix(soft, look(vUv), 0.55 * solid(vUv));
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(lum), c, uSat);
  float grain = fbm(px * 0.35) * 0.6 + fbm(px * 0.06) * 0.4;
  c *= mix(0.86, 1.14, grain);
  float rimmed = here * (1.0 - smoothstep(0.45, 0.95, m)); // pigment gathers at the edge of a wash
  c *= 1.0 - 0.22 * rimmed;
  // strokes in the shade, two ways in the deepest
  float sw = 5.2; vec2 h = px + shake * 0.8;
  float s1 = smoothstep(0.62, 0.95, abs(fract((h.x + h.y * 0.8) / sw) - 0.5) * 2.0) * smoothstep(0.2, 0.5, noise(h * vec2(0.06, 0.05)));
  float s2 = smoothstep(0.62, 0.95, abs(fract((h.x * 0.45 - h.y) / sw) - 0.5) * 2.0) * smoothstep(0.2, 0.5, noise(h * vec2(0.05, 0.06) + 8.0));
  float hatch = s1 * smoothstep(0.52, 0.28, lum) + s2 * smoothstep(0.34, 0.14, lum);
  vec3 ink = vec3(0.20, 0.115, 0.07);
  vec3 paper = vec3(1.0);
  vec3 wash = mix(paper, c, here * mix(0.80, 0.97, smoothstep(0.75, 0.3, lum)));
  float g = smoothstep(0.02, 0.80, lum); vec3 lead = mix(vec3(0.30, 0.255, 0.22), paper, g * mix(0.9, 1.05, grain));
  vec3 col = mix(wash, mix(paper, lead, here), uGray);
  col = mix(col, col * mix(ink, vec3(0.45), 0.2), clamp(hatch * uHatch * here, 0.0, 1.0));
  col = mix(col, ink, clamp(line * uInk, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

/** Draw some objects of a scene alone, as a sketch on white. o: {cam:{from,at,fov}, w, h, sun, uSunDir, ...looks} */
export function sketch(renderer, scene, show, o) {
  const { w, h, scale = 2 } = o;
  const camera = new THREE.PerspectiveCamera(o.fov ?? 24, w / h, 0.2, 40);
  camera.position.copy(o.from); camera.lookAt(o.at); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  // everything else out of the way
  const hidden = []; const keep = new Set();
  for (const s of show) { s.traverse((c) => keep.add(c)); for (let p = s; p; p = p.parent) keep.add(p); }
  scene.traverse((c) => { if (!keep.has(c) && c.visible) { hidden.push(c); c.visible = false; } });
  const lit = []; for (const s of show) for (let p = s; p; p = p.parent) if (!p.visible) { lit.push(p); p.visible = true; }
  scene.updateMatrixWorld(true);
  const depthTexture = new THREE.DepthTexture(w * scale, h * scale, THREE.FloatType);
  const a = new THREE.WebGLRenderTarget(w * scale, h * scale, { type: THREE.HalfFloatType, depthTexture });
  const b = new THREE.WebGLRenderTarget(w * scale, h * scale, { type: THREE.HalfFloatType });
  const was = { target: renderer.getRenderTarget(), over: scene.overrideMaterial, bg: scene.background, color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear };
  renderer.autoClear = true; renderer.setClearColor(0xffffff, 1); scene.background = null;
  renderer.setRenderTarget(a); renderer.render(scene, camera);
  scene.overrideMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  renderer.setRenderTarget(b); renderer.render(scene, camera); scene.overrideMaterial = was.over;
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, uniforms: {
    tColor: { value: a.texture }, tNormal: { value: b.texture }, tDepth: { value: depthTexture }, uRes: { value: new THREE.Vector2(w * scale, h * scale) }, uNear: { value: 0.2 }, uFar: { value: 40 },
    uInk: { value: o.ink ?? 0.85 }, uHatch: { value: o.hatch ?? 0.35 }, uGray: { value: o.gray ?? 0 }, uGain: { value: o.gain ?? 1.2 }, uSat: { value: o.sat ?? 0.95 }, uScale: { value: scale * (o.hand ?? 1) }, uWhite: { value: new THREE.Vector3(...(o.white ?? [1, 1, 1])) } } });
  const quad = new THREE.Scene(); quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const out = new THREE.WebGLRenderTarget(w * scale, h * scale);
  renderer.setRenderTarget(out); renderer.render(quad, new THREE.Camera());
  const px = new Uint8Array(w * scale * h * scale * 4); renderer.readRenderTargetPixels(out, 0, 0, w * scale, h * scale, px);
  renderer.setRenderTarget(was.target); renderer.setClearColor(was.color, was.alpha); renderer.autoClear = was.auto; scene.background = was.bg;
  for (const c of hidden) c.visible = true; for (const c of lit) c.visible = false;
  for (const t of [a, b, out, depthTexture]) t.dispose();
  const cv = document.createElement('canvas'); cv.width = w * scale; cv.height = h * scale; const c = cv.getContext('2d'); const img = c.createImageData(cv.width, cv.height);
  const row = cv.width * 4; for (let y = 0; y < cv.height; y++) img.data.set(px.subarray((cv.height - 1 - y) * row, (cv.height - y) * row), y * row);
  c.putImageData(img, 0, 0); return cv;
}
