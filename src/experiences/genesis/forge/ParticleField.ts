import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/addons/misc/GPUComputationRenderer.js';
import { solidify } from '../geometry/surfaceNets';
import type { FieldSpec, MeshData } from '../model/types';
import { GLOW_BLEND } from '../view/blend';
import { buildFormation, formation } from './formations';

export const TOUCHES = 10;
/** Forças comuns a todas as partículas, em coordenadas do campo. */
export interface FieldInput {
  /** xyz + força (positiva atrai). */ touches: THREE.Vector4[];
  /** Escala da formação: abrir a mão expande, fechar concentra. */ spread: number;
  /** Rotação extra acumulada pelas mãos (rad/s). */ swirl: number;
  shock: THREE.Vector3; shockAge: number;
}
const COMMON = /* glsl */ `
uniform sampler2D tRest; uniform float uT; uniform float uDt; uniform float uSpread; uniform float uSpin; uniform float uShear; uniform float uWave;
vec3 goal(vec2 uv){
  vec4 h = texture2D(tRest, uv); vec3 p = h.xyz; float r = length(p.xz);
  float a = uT*uSpin/(1.0 + uShear*r*6.0); float c = cos(a), s = sin(a); p.xz = mat2(c,-s,s,c)*p.xz;
  p.y += uWave*sin(r*22.0 - uT*4.0)*(1.0 - r*0.8); return p*uSpread;
}`;
const VELOCITY = /* glsl */ `${COMMON}
uniform vec4 uTouch[${TOUCHES}]; uniform float uCohesion; uniform float uTurb; uniform float uGrav; uniform float uDamp; uniform float uSwirl; uniform vec3 uShock; uniform float uShockAge;
vec3 curl(vec3 p){ return vec3(sin(p.y*7.1+uT*0.7)+cos(p.z*5.3-uT*0.5), sin(p.z*6.7+uT*0.6)+cos(p.x*5.9-uT*0.4), sin(p.x*6.1+uT*0.8)+cos(p.y*7.7-uT*0.6)); }
void main(){
  vec2 uv = gl_FragCoord.xy/resolution.xy; vec3 p = texture2D(tPos, uv).xyz; vec4 vv = texture2D(tVel, uv); vec3 v = vv.xyz; float seed = texture2D(tRest, uv).w;
  float k = mix(1.0, 60.0, uCohesion*uCohesion)*(0.7+0.6*seed);
  vec3 f = (goal(uv)-p)*k + curl(p*1.6+seed)*uTurb*1.6; f.y -= uGrav*2.0;
  for(int i=0;i<${TOUCHES};i++){ vec3 d = uTouch[i].xyz-p; float l2 = dot(d,d); f += normalize(d+1e-5)*uTouch[i].w*0.9*exp(-l2*26.0)*24.0; }
  f += vec3(-p.z, 0.0, p.x)*uSwirl*6.0;
  float sd = distance(p, uShock); f += normalize(p-uShock+1e-5)*exp(-uShockAge*3.0)*smoothstep(0.22,0.0,abs(sd-uShockAge*1.6))*60.0;
  v = (v + f*uDt)*exp(-mix(0.6, 7.0, uDamp)*uDt); float sp = length(v); if(sp>6.0) v *= 6.0/sp;
  gl_FragColor = vec4(v, 1.0);
}`;
const POSITION = /* glsl */ `uniform float uDt; void main(){ vec2 uv = gl_FragCoord.xy/resolution.xy; vec4 p = texture2D(tPos, uv); gl_FragColor = vec4(p.xyz + texture2D(tVel, uv).xyz*uDt, 1.0); }`;
const VERT = /* glsl */ `uniform sampler2D tPos; uniform sampler2D tVel; uniform sampler2D tRest; uniform float uSize; uniform float uSolid; attribute vec2 ref; varying float vS; varying float vA; varying float vSeed;
void main(){ vec3 p = texture2D(tPos, ref).xyz; vS = length(texture2D(tVel, ref).xyz); vSeed = texture2D(tRest, ref).w; vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; vA = 1.0-uSolid; gl_PointSize = uSize*(0.55+vSeed*0.9)/max(0.2,-mv.z); }`;
const FRAG = /* glsl */ `uniform vec3 uColor; uniform float uGlow; varying float vS; varying float vA; varying float vSeed;
void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; float k = smoothstep(0.5,0.0,d); vec3 hot = mix(uColor, vec3(1.0), clamp(vS*0.35+vSeed*0.18,0.0,0.85)); vec3 c = mix(hot, hot.brg, 0.18*vSeed); gl_FragColor = vec4(c*k*k*uGlow*vA, 1.0); }`;

/** Campo de partículas inteiramente na GPU: posição e velocidade em texturas, integradas com passo fixo. */
export class ParticleField {
  readonly points: THREE.Points; readonly count: number;
  private gpu: GPUComputationRenderer; private pos: Variable; private vel: Variable; private rest: THREE.DataTexture; private mat: THREE.ShaderMaterial; private acc = 0; private time = 0; private solid = 0; private solidTarget = 0;

  constructor(private r: THREE.WebGLRenderer, public spec: FieldSpec, readonly side: number) {
    this.count = side * side; this.gpu = new GPUComputationRenderer(side, side, r);
    this.rest = new THREE.DataTexture(buildFormation(spec.type, this.count, spec.seed), side, side, THREE.RGBAFormat, THREE.FloatType); this.rest.needsUpdate = true;
    const p0 = this.gpu.createTexture(), v0 = this.gpu.createTexture(), a = p0.image.data as unknown as Float32Array, h = this.rest.image.data as Float32Array; for (let i = 0; i < a.length; i++) a[i] = i % 4 === 3 ? 1 : h[i] * 0.05; // nascem concentradas e se expandem
    this.vel = this.gpu.addVariable('tVel', VELOCITY, v0); this.pos = this.gpu.addVariable('tPos', POSITION, p0);
    this.gpu.setVariableDependencies(this.vel, [this.pos, this.vel]); this.gpu.setVariableDependencies(this.pos, [this.pos, this.vel]);
    Object.assign(this.vel.material.uniforms, { tRest: { value: this.rest }, uT: { value: 0 }, uDt: { value: 0 }, uSpread: { value: 1 }, uSpin: { value: 0 }, uShear: { value: 0 }, uWave: { value: 0 }, uTouch: { value: Array.from({ length: TOUCHES }, () => new THREE.Vector4()) }, uCohesion: { value: 0.5 }, uTurb: { value: 0 }, uGrav: { value: 0 }, uDamp: { value: 0.5 }, uSwirl: { value: 0 }, uShock: { value: new THREE.Vector3() }, uShockAge: { value: 9 } });
    this.pos.material.uniforms.uDt = { value: 0 };
    const err = this.gpu.init(); if (err) throw new Error(err);
    const g = new THREE.BufferGeometry(), ref = new Float32Array(this.count * 2); for (let i = 0; i < this.count; i++) { ref[i * 2] = ((i % side) + 0.5) / side; ref[i * 2 + 1] = (Math.floor(i / side) + 0.5) / side; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * 3), 3)); g.setAttribute('ref', new THREE.BufferAttribute(ref, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { tPos: { value: null }, tVel: { value: null }, tRest: { value: this.rest }, uSize: { value: 8 }, uSolid: { value: 0 }, uColor: { value: new THREE.Color() }, uGlow: { value: 1 } }, ...GLOW_BLEND });
    this.points = new THREE.Points(g, this.mat);
  }
  /** Troca a formação sem recriar as partículas: elas viajam da forma antiga para a nova. */
  setSpec(s: FieldSpec): void { if (s.type !== this.spec.type || s.seed !== this.spec.seed) { buildFormation(s.type, this.count, s.seed, this.rest.image.data as Float32Array<ArrayBuffer>); this.rest.needsUpdate = true; } this.spec = s; }
  /** Durante a solidificação os pontos se condensam e apagam. */
  fade(on: boolean): void { this.solidTarget = on ? 1 : 0; }

  update(dt: number, i: FieldInput, color: string, glow: number, px: number): void {
    const STEP = 1 / 60, u = this.vel.material.uniforms, s = this.spec, f = formation(s.type); this.acc = Math.min(this.acc + dt, STEP * 3);
    u.uSpread.value = i.spread; u.uSpin.value = f.spin * s.orbit * 2.4; u.uShear.value = f.shear; u.uWave.value = f.wave; u.uCohesion.value = s.cohesion; u.uTurb.value = s.turbulence; u.uGrav.value = s.gravity; u.uDamp.value = s.damping; u.uSwirl.value = i.swirl;
    (u.uTouch.value as THREE.Vector4[]).forEach((t, k) => (i.touches[k] ? t.copy(i.touches[k]) : t.set(9, 9, 9, 0))); (u.uShock.value as THREE.Vector3).copy(i.shock); u.uShockAge.value = i.shockAge; u.uDt.value = this.pos.material.uniforms.uDt.value = STEP;
    while (this.acc >= STEP) { this.acc -= STEP; this.time += STEP; u.uT.value = this.time; this.gpu.compute(); }
    this.solid += (this.solidTarget - this.solid) * (1 - Math.exp(-4 * dt)); const m = this.mat.uniforms; m.tPos.value = this.gpu.getCurrentRenderTarget(this.pos).texture; m.tVel.value = this.gpu.getCurrentRenderTarget(this.vel).texture;
    m.uColor.value.set(color); m.uGlow.value = (0.35 + glow * 0.9) * Math.min(1, 200 / this.side); m.uSize.value = 9 * px * Math.sqrt(128 / this.side); m.uSolid.value = this.solid;
  }
  read(): Float32Array { const b = new Float32Array(this.count * 4); this.r.readRenderTargetPixels(this.gpu.getCurrentRenderTarget(this.pos), 0, 0, this.side, this.side, b); return b; }
  /** SOLIDIFY: lê as posições reais da GPU e extrai uma superfície fechada. */
  toMesh(detail: number): MeshData | null { return solidify(this.read(), 4, 46, detail); }
  dispose(): void { this.gpu.dispose(); this.rest.dispose(); this.mat.dispose(); this.points.geometry.dispose(); this.points.removeFromParent(); }
}
