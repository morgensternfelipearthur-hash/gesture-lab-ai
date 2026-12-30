/** Casca holográfica: Fresnel com dispersão cromática, linhas de varredura, pulsação e onda de interação. */
export const shellVertex = /* glsl */ `
uniform float uTime; uniform float uPulse;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  vec3 p = position;
  p += normal * 0.010 * sin(uTime*2.4 + dot(position, vec3(9.0,7.0,5.0)));
  p += normal * 0.05 * uPulse * sin(length(position)*26.0 - uTime*18.0);
  vec4 mv = modelViewMatrix * vec4(p,1.0);
  vP = position; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
export const shellFragment = /* glsl */ `
uniform vec3 uColor; uniform float uTime; uniform float uPulse; uniform float uGlow; uniform vec3 uHit; uniform float uHitAge;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  vec3 rim = vec3(pow(f,1.9), pow(f,2.4), pow(f,3.1));
  float scan = 0.72 + 0.28*sin(gl_FragCoord.y*0.9 - uTime*5.0);
  float sweep = smoothstep(0.06, 0.0, abs(vP.y - (fract(uTime*0.22)*1.6 - 0.8)));
  float d = distance(vP, uHit);
  float wave = exp(-uHitAge*2.6) * smoothstep(0.10, 0.0, abs(d - uHitAge*1.5));
  vec3 c = uColor*(rim*0.85 + 0.035)*scan + uColor*sweep*0.22 + mix(uColor, vec3(1.0), 0.5)*wave*0.9;
  gl_FragColor = vec4(c*(uGlow + uPulse*0.8), 1.0);
}`;
/** Partículas: a órbita inteira é calculada na GPU a partir de uma semente por ponto. */
export const orbitVertex = /* glsl */ `
attribute vec4 seed; uniform float uTime; uniform float uSize; uniform float uCloud; uniform float uPulse;
varying float vA;
void main(){
  float a = seed.x*6.2832 + uTime*(0.25 + seed.y*0.9);
  float r = 0.62 + seed.z*0.34 + uPulse*0.25*seed.y;
  float tilt = seed.w*3.1416;
  vec3 ring = vec3(cos(a)*r, sin(a)*r*cos(tilt), sin(a)*r*sin(tilt));
  float ph = acos(1.0 - 2.0*seed.y), th = 6.2832*seed.x + uTime*0.35*(1.2 - seed.z);
  float rr = 0.52*pow(seed.z, 0.42) * (1.0 + 0.10*sin(uTime*1.7 + seed.w*12.0 + ph*3.0) + uPulse*0.5*seed.w);
  vec3 cloud = rr*vec3(sin(ph)*cos(th), cos(ph), sin(ph)*sin(th));
  vec4 mv = modelViewMatrix * vec4(mix(ring, cloud, uCloud), 1.0);
  vA = 0.35 + 0.65*abs(sin(uTime*1.3 + seed.w*40.0));
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize*(0.5 + seed.w)/max(0.2, -mv.z);
}`;
export const orbitFragment = /* glsl */ `
uniform vec3 uColor; varying float vA;
void main(){ float d = length(gl_PointCoord-0.5); float k = smoothstep(0.5,0.0,d); gl_FragColor = vec4(mix(uColor,vec3(1.0),k*0.6)*k*vA, 1.0); }`;
