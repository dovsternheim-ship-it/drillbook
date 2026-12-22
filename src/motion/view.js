// Draws the coach: photo-textured skinned body, cloth, soft studio light, equipment.
import * as T from 'three';
import { refineCloth } from './refine.js';
import { Props } from './props.js';
import { slerp, mix, qlog, mirQ, mirV, qm, qa, qv, qn, D2R, clamp } from './math.js';

const COL = { shirt: 0x3aa7f5, shorts: 0xf0653f };
const AOHEAD = 'attribute float aoA;\nvarying float vAO;\n';
function finish(m, o = {}) { // baked creases, soft skin / fabric response
  m.onBeforeCompile = s => {
    s.vertexShader = AOHEAD + (o.hem ? 'attribute float cut;\nvarying float vCut;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = aoA;' + (o.hem ? ' vCut = cut;' : ''));
    s.fragmentShader = 'varying float vAO;\n' + (o.hem ? 'varying float vCut;\n' : '') + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', (o.hem ? `if (vCut > ${o.hem.toFixed(3)}) discard;\n` : '') + '#include <clipping_planes_fragment>')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.hem ? `diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(${(o.hem - 0.075).toFixed(3)}, ${(o.hem - 0.066).toFixed(3)}, vCut) * (1.0 - smoothstep(${(o.hem - 0.066).toFixed(3)}, ${(o.hem - 0.057).toFixed(3)}, vCut));\nif (!gl_FrontFacing) diffuseColor.rgb *= 0.6;\n` : '') + (o.color || ''))
      .replace('#include <aomap_fragment>', `float ao = vAO; reflectedLight.indirectDiffuse *= mix(1.0, ao, 0.85); reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix(1.0, ao, 0.45);
  float fr = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  ${o.skin ? 'reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.42, 0.13, 0.07) * (0.25 + 0.55 * fr * fr) * ao;' : ''}
  ${o.cloth ? 'reflectedLight.indirectDiffuse += diffuseColor.rgb * fr * fr * fr * 0.45 * ao;' : ''}`);
  }; m.customProgramCacheKey = () => JSON.stringify(o); return m;
}

export class CoachView {
  constructor(rig, tex, opt = {}) {
    this.rig = rig; const r = this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default', preserveDrawingBuffer: !!opt.keep });
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(26, 1, 0.1, 40); this.quality = 2; this._env(); this._lights(); this._body(tex); this.props = new Props(this.scene, rig); this.size = [0, 0, 0];
    this.lost = false; r.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); r.domElement.addEventListener('webglcontextrestored', () => { this.lost = false; this._env(); });
  }
  get canvas() { return this.renderer.domElement; }
  _env() {
    const s = new T.Scene(), m = new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec3 v; void main(){ vec3 d = normalize(v); vec3 c = mix(vec3(.34,.35,.37), vec3(.86,.9,.95), smoothstep(-.35,.5,d.y)); c += vec3(3.2,2.9,2.6) * smoothstep(.80,.93,dot(d, normalize(vec3(.6,.7,.55)))); c += vec3(1.0,1.25,1.6) * smoothstep(.7,.95,dot(d, normalize(vec3(-.8,.35,-.5)))); c += vec3(.7,.7,.7) * smoothstep(.75,.95,dot(d, normalize(vec3(-.6,.3,.8)))); gl_FragColor = vec4(c,1.); }' });
    s.add(new T.Mesh(new T.SphereGeometry(8, 32, 16), m)); const p = new T.PMREMGenerator(this.renderer); this.scene.environment = p.fromScene(s, 0.03).texture; this.scene.environmentIntensity = 0.55; p.dispose();
  }
  _lights() {
    const k = this.key = new T.DirectionalLight(0xfff1e2, 2.5); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); Object.assign(k.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 9 }); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.018; k.shadow.radius = 4; this.scene.add(k, k.target);
    const rim = this.rim = new T.DirectionalLight(0xd8e8ff, 1.1); rim.position.set(-2.4, 2.4, -2.6); this.scene.add(rim); this.scene.add(new T.HemisphereLight(0xffffff, 0xc9b9aa, 0.55));
    const g = this.ground = new T.Mesh(new T.PlaneGeometry(16, 16), new T.ShadowMaterial({ opacity: 0.26, color: 0x10243a })); g.rotation.x = -Math.PI / 2; g.position.y = -0.0005; g.receiveShadow = true; this.scene.add(g);
  }
  _body(tex) {
    const { rig } = this, md = rig.model, nb = md.bones.length + md.render.length; const bones = []; for (let i = 0; i < nb; i++) { const b = new T.Bone(); b.matrixAutoUpdate = false; bones.push(b); }
    const heads = [...md.bones.map(b => b.h), ...md.render.map(r => md.bones[r.of].h)]; this.skeleton = new T.Skeleton(bones, heads.map(h => new T.Matrix4().makeTranslation(-h[0], -h[1], -h[2]))); this.bones = bones;
    const t = (k, srgb = true) => { const x = tex[k]; if (!x) return null; const m = new T.Texture(x); m.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; m.anisotropy = 4; m.needsUpdate = true; return m; };
    const S = (o, f) => finish(new T.MeshStandardMaterial(o), f), cn = t('cloth_n', false), hem = md.parts.find(p => p.hem).hem;
    const mat = { skin: S({ map: t('skin'), roughness: 0.56 }, { skin: 1 }), shirt: S({ color: COL.shirt, roughness: 0.86, normalMap: cn, normalScale: new T.Vector2(1.9, 1.9), side: T.DoubleSide }, { cloth: 1, color: 'if (!gl_FrontFacing) diffuseColor.rgb *= 0.86;' }), shorts: S({ color: COL.shorts, roughness: 0.8, normalMap: cn, normalScale: new T.Vector2(1.3, 1.3), side: T.DoubleSide }, { cloth: 1, hem }),
      shoes: S({ map: t('shoes'), roughness: 0.6 }), hair: S({ map: t('hair'), color: 0xb79a84, roughness: 0.62, alphaTest: 0.32, alphaToCoverage: true, side: T.DoubleSide }), brows: S({ map: t('brows'), color: 0x8a6a50, roughness: 0.8, alphaTest: 0.3, side: T.DoubleSide }), lashes: S({ map: t('lashes'), roughness: 0.8, alphaTest: 0.35, side: T.DoubleSide }), eyes: S({ map: t('eyes'), roughness: 0.12 }) };
    this.meshes = {}; this.morphs = [];
    for (const part of md.parts) {
      const p = part.name === 'shorts' ? refineCloth(part) : part;
      // clothes stand a few millimetres off the skin, so that a bent leg does not show through them
      const off = p.name === 'shorts' ? i => 0.0015 + 0.0065 * Math.min(1, Math.max(0, (p.cut[i] / 10000 - p.hem + 0.45) / 0.3)) : p.name === 'shoes' ? () => 0.0015 : null, P = off ? p.P.slice() : p.P; if (off) for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] += p.nor[i * 4 + k] / 127 * off(i);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); const nn = new Int8Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) nn[i * 3 + k] = p.nor[i * 4 + k];
      const nf = new Float32Array(p.n * 3); for (let i = 0; i < nf.length; i++) nf[i] = nn[i] / 127; g.setAttribute('normal', new T.BufferAttribute(nf, 3)); g.setAttribute('uv', new T.BufferAttribute(p.uv, 2, true)); g.setIndex(new T.BufferAttribute(p.idx, 1));
      g.setAttribute('skinIndex', new T.BufferAttribute(p.si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(p.sw, 4, true)); g.setAttribute('aoA', new T.BufferAttribute(p.ao, 1, true));
      if (p.cut) { const c = new Float32Array(p.n); for (let i = 0; i < p.n; i++) c[i] = p.cut[i] / 10000; g.setAttribute('cut', new T.BufferAttribute(c, 1)); }
      const mo = [], nm = []; for (const k of ['breath', 'blink']) if (p[k]) { const a = new Float32Array(p.n * 3); p[k].ids.forEach((v, i) => { for (let q = 0; q < 3; q++) a[v * 3 + q] = p[k].d[i * 3 + q] / 1e5; }); mo.push(new T.BufferAttribute(a, 3)); nm.push(k); } if (mo.length) { g.morphAttributes.position = mo; g.morphTargetsRelative = true; }
      const o = new T.SkinnedMesh(g, mat[p.name]); o.bindMode = 'detached'; o.bind(this.skeleton, new T.Matrix4()); o.frustumCulled = false; o.castShadow = p.name !== 'lashes' && p.name !== 'brows'; o.receiveShadow = true; o.morphNames = nm; this.scene.add(o); this.meshes[p.name] = o; if (nm.length) this.morphs.push(o);
      if (p.hem) { const h = p.hem; o.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); o.customDepthMaterial.onBeforeCompile = s => { s.vertexShader = 'attribute float cut; varying float vCut;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = cut;'); s.fragmentShader = 'varying float vCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `if (vCut > ${h.toFixed(3)}) discard;\n#include <clipping_planes_fragment>`); }; }
    }
  }
  pose(S) { const o = this._rb = this.rig.renderBones(S, this._rb), m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1); for (let i = 0; i < o.length; i++) { this.bones[i].matrixWorld.compose(v.set(...o[i].p), q.set(...o[i].q), one); } }
  morph(name, v) { for (const o of this.morphs) { const i = o.morphNames.indexOf(name); if (i >= 0) o.morphTargetInfluences[i] = v; } }
  setProps(list) { this.props.set(list); }
  resize(w, h, pr) { const s = this.size; if (s[0] !== w || s[1] !== h || s[2] !== pr) { this.size = [w, h, pr]; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); } }
  // frame: { S, mirror, view: { yaw, pitch, dist, target } , breath, blink }
  draw(f) {
    if (this.lost) return false; const v = f.view; this.pose(f.S); this.morph('breath', f.breath || 0); this.morph('blink', f.blink || 0); this.props.update(f.S, f.mirror);
    const y = v.yaw * D2R, p = v.pitch * D2R, t = v.target, c = this.cam; c.aspect = this.size[0] / this.size[1]; c.fov = v.fov || 26; c.updateProjectionMatrix(); c.position.set(t[0] + v.dist * Math.cos(p) * Math.sin(y), Math.max(0.12, t[1] + v.dist * Math.sin(p)), t[2] + v.dist * Math.cos(p) * Math.cos(y)); c.lookAt(...t);
    const ky = y + 0.62; this.key.position.set(t[0] + 2.1 * Math.sin(ky), 4, t[2] + 2.1 * Math.cos(ky)); this.key.target.position.set(t[0], 0.4, t[2]); this.rim.position.set(t[0] - 2.6 * Math.sin(y - 0.5), 2.6, t[2] - 2.6 * Math.cos(y - 0.5)); this.rim.target.position.set(...t); this.rim.target.updateMatrixWorld();
    this.renderer.render(this.scene, c); return true;
  }
  setQuality(q) { if (q === this.quality) return; this.quality = q; const on = q > 0; if (this.renderer.shadowMap.enabled !== on) { this.renderer.shadowMap.enabled = on; this.key.castShadow = on; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } }
}
// camera distance that keeps everything in frame; round: the picture is seen through a circle
export function fit(points, view, aspect, round) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of points) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const y = view.yaw * D2R, p = view.pitch * D2R, F = [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)], R = [Math.cos(y), 0, -Math.sin(y)], U = [-Math.sin(p) * Math.sin(y), Math.cos(p), -Math.sin(p) * Math.cos(y)], tn = Math.tan((view.fov || 26) * D2R / 2), d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let c = mix(lo, hi, 0.5), dist = 3;
  const span = () => { const o = { r: [1e9, -1e9], u: [1e9, -1e9], need: 0 }; for (const q of points) { const e = [q[0] - c[0], q[1] - c[1], q[2] - c[2]], r = d3(e, R), u = d3(e, U), f = d3(e, F), z = Math.max(0.3, dist - f); o.r[0] = Math.min(o.r[0], r / z); o.r[1] = Math.max(o.r[1], r / z); o.u[0] = Math.min(o.u[0], u / z); o.u[1] = Math.max(o.u[1], u / z); o.need = Math.max(o.need, round ? f + Math.hypot(r, u) / tn : Math.max(f + Math.abs(u) / tn, f + Math.abs(r) / (tn * aspect))); } return o; };
  for (let it = 0; it < 12; it++) { dist = span().need; const o = span(), mr = (o.r[0] + o.r[1]) / 2 * dist, mu = (o.u[0] + o.u[1]) / 2 * dist; c = c.map((x, k) => x + R[k] * mr + U[k] * mu); } dist = span().need;
  return { ...view, target: c, dist: dist * (round ? 1.17 : 1.1) };
}
