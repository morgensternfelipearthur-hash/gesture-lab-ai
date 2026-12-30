import * as THREE from 'three';
import type { MaterialId } from '../model/types';
import { GLOW_BLEND } from './blend';

export const MATERIALS: readonly { id: MaterialId; name: string }[] = [
  { id: 'hologram', name: 'Holográfico' }, { id: 'liquid', name: 'Metal líquido' }, { id: 'brushed', name: 'Metal escovado' }, { id: 'glass', name: 'Vidro' }, { id: 'crystal', name: 'Cristal' },
  { id: 'clay', name: 'Argila digital' }, { id: 'carbon', name: 'Carbono' }, { id: 'plasma', name: 'Plasma' }, { id: 'emissive', name: 'Emissivo' },
];
export interface NodeUniforms { uTime: { value: number }; uAppear: { value: number }; uHi: { value: number }; uRim: { value: THREE.Color }; uLow: { value: number }; uHigh: { value: number }; uBoost: { value: number } }
export const nodeUniforms = (): NodeUniforms => ({ uTime: { value: 0 }, uAppear: { value: 1 }, uHi: { value: 0 }, uRim: { value: new THREE.Color('#7be0ff') }, uLow: { value: -0.5 }, uHigh: { value: 0.5 }, uBoost: { value: 0 } });

const HEAD = 'varying vec3 vObj; uniform float uTime; uniform float uAppear; uniform float uHi; uniform float uLow; uniform float uHigh; uniform float uBoost; uniform vec3 uRim;\nfloat h31(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }\n';
/** Formação progressiva: a matéria sobe do chão da peça com borda dissolvida. */
const APPEAR = 'float gy = (vObj.y-uLow)/max(1e-4,uHigh-uLow); float front = uAppear*1.25-0.1; float cell = h31(floor(vObj*60.0))*0.14; if(gy+cell > front && uAppear < 1.0) discard; float edge = uAppear<1.0 ? smoothstep(0.12,0.0,front-gy-cell) : 0.0;\n';
/** Detalhe de superfície calculado no espaço do objeto: dispensa coordenadas UV, que se perdem ao esculpir. */
const DETAIL: Partial<Record<MaterialId, string>> = {
  brushed: 'float br = h31(floor(vec3(vObj.x*6.0, vObj.y*420.0, vObj.z*6.0))); roughnessFactor *= 0.75+0.6*br; diffuseColor.rgb *= 0.9+0.14*br;',
  carbon: 'vec2 cw = (abs(vObj.z)>abs(vObj.x) ? vObj.xy : vObj.zy)*44.0; vec2 ci = floor(cw); float tw = mod(ci.x+ci.y,2.0); vec2 cf = fract(cw)-0.5; float ridge = tw>0.5 ? cf.x : cf.y; float wv = 1.0-ridge*ridge*3.4; diffuseColor.rgb *= 0.35+0.75*wv*(0.65+0.35*tw); roughnessFactor = mix(0.55,0.22,wv);',
  clay: 'float cl = h31(floor(vObj*150.0)); diffuseColor.rgb *= 0.95+0.08*cl;',
};
function patch(m: THREE.MeshPhysicalMaterial, id: MaterialId, u: NodeUniforms): THREE.MeshPhysicalMaterial {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', 'varying vec3 vObj; uniform float uTime;\n#include <common>').replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position;${id === 'liquid' ? ' transformed += normal*0.006*(sin(position.y*13.0+uTime*2.1)+sin(position.x*11.0-uTime*1.7));' : ''}`);
    s.fragmentShader = HEAD + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${APPEAR}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${DETAIL[id] ?? ''}`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nfloat rf = pow(1.0-abs(dot(normalize(normal), normalize(vViewPosition))), 2.4); gl_FragColor.rgb += uRim*rf*(0.10+uHi*0.9) + uRim*edge*2.2 + diffuse*uBoost*0.7; gl_FragColor.a = max(gl_FragColor.a, min(1.0, rf*0.8+edge));');
  };
  m.customProgramCacheKey = () => `genesis-${id}`;
  return m;
}
const PLASMA_V = 'varying vec3 vObj; varying vec3 vN; varying vec3 vV; void main(){ vObj = position; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }';
const PLASMA_F = `${HEAD.replace('varying vec3 vObj;', 'varying vec3 vObj; varying vec3 vN; varying vec3 vV; uniform vec3 uColor; uniform float uGlow;')}
float n3(vec3 p){ return sin(p.x+sin(p.y*1.7+uTime))*cos(p.z*1.3-sin(p.x*1.1-uTime*0.8)); }
void main(){ ${APPEAR} float f = 1.0-abs(dot(normalize(vN),normalize(vV))); vec3 p = vObj*9.0; float a = n3(p)+0.5*n3(p*2.1+uTime*0.6)+0.25*n3(p*4.3); float arc = pow(1.0-abs(fract(a*0.7)-0.5)*2.0, 6.0); vec3 c = uColor*(0.25+0.5*f) + mix(uColor,vec3(1.0),0.6)*arc*1.3 + uColor.brg*pow(f,3.0)*0.8; gl_FragColor = vec4(c*(uGlow+uBoost+uHi*0.4)+uRim*edge*2.0, 0.55+0.45*f); }`;
const HOLO_F = `${HEAD.replace('varying vec3 vObj;', 'varying vec3 vObj; varying vec3 vN; varying vec3 vV; uniform vec3 uColor; uniform float uGlow;')}
void main(){ ${APPEAR} float f = 1.0-abs(dot(normalize(vN),normalize(vV))); vec3 rim = vec3(pow(f,1.8),pow(f,2.3),pow(f,3.0)); float scan = 0.78+0.22*sin(gl_FragCoord.y*0.8-uTime*5.0); float sw = smoothstep(0.05,0.0,abs(gy-fract(uTime*0.2)*1.3+0.15)); vec3 c = uColor*(rim*1.1+0.06)*scan+uColor*sw*0.25; gl_FragColor = vec4(c*(uGlow+uBoost+uHi*0.6)+uRim*edge*2.0, 1.0); }`;

export interface MaterialSet { main: THREE.Material; wire: THREE.LineBasicMaterial | null; setColor(c: string, glow: number): void; dispose(): void }
export function makeMaterial(id: MaterialId, u: NodeUniforms): MaterialSet {
  const P = (o: THREE.MeshPhysicalMaterialParameters) => patch(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o }), id, u);
  if (id === 'plasma' || id === 'hologram') {
    const c = new THREE.Color(), uni = { ...u, uColor: { value: c }, uGlow: { value: 1 } }, main = new THREE.ShaderMaterial({ vertexShader: PLASMA_V, fragmentShader: id === 'plasma' ? PLASMA_F : HOLO_F, uniforms: uni, side: id === 'plasma' ? THREE.FrontSide : THREE.DoubleSide, ...(id === 'plasma' ? { transparent: true } : GLOW_BLEND) });
    const wire = id === 'hologram' ? new THREE.LineBasicMaterial({ ...GLOW_BLEND }) : null;
    return { main, wire, setColor(k, g) { c.set(k); uni.uGlow.value = 0.45 + g * 1.1; wire?.color.copy(c).lerp(new THREE.Color('#fff'), 0.25).multiplyScalar(0.55 + g * 0.6); }, dispose() { main.dispose(); wire?.dispose(); } };
  }
  const m = {
    liquid: () => P({ metalness: 1, roughness: 0.04, envMapIntensity: 2.1 }), brushed: () => P({ metalness: 0.95, roughness: 0.34, envMapIntensity: 1.7 }),
    glass: () => P({ metalness: 0, roughness: 0.03, transparent: true, opacity: 0.22, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8, depthWrite: false }),
    crystal: () => P({ metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.5, flatShading: true, iridescence: 1, iridescenceIOR: 1.9, clearcoat: 1, envMapIntensity: 2 }),
    clay: () => P({ metalness: 0, roughness: 0.92, envMapIntensity: 0.45 }), carbon: () => P({ metalness: 0.45, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }), emissive: () => P({ metalness: 0, roughness: 0.5 }),
  }[id]();
  return { main: m, wire: null, setColor(k, g) { if (id === 'carbon') m.color.set(k).multiplyScalar(0.28); else m.color.set(k); m.emissive.set(k); m.emissiveIntensity = id === 'emissive' ? 0.7 + g * 2.6 : g > 0.5 ? (g - 0.5) * 1.2 : 0; }, dispose() { m.dispose(); } };
}
/** Material padrão equivalente, para arquivos GLB e GLTF: sombreadores próprios não existem fora daqui. */
export function exportMaterial(id: MaterialId, color: string, glow: number): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, name: MATERIALS.find((x) => x.id === id)!.name }), lit = () => { m.emissive.set(color); m.emissiveIntensity = 0.5 + glow; };
  if (id === 'liquid') { m.metalness = 1; m.roughness = 0.05; } else if (id === 'brushed') { m.metalness = 0.95; m.roughness = 0.35; } else if (id === 'glass' || id === 'crystal') { m.transparent = true; m.opacity = id === 'glass' ? 0.3 : 0.55; m.roughness = 0.03; } else if (id === 'carbon') { m.metalness = 0.4; m.roughness = 0.35; m.color.multiplyScalar(0.3); } else if (id === 'clay') m.roughness = 0.92; else { lit(); if (id === 'hologram') { m.transparent = true; m.opacity = 0.5; } }
  return m;
}
