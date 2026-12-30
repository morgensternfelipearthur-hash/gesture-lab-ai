import * as THREE from 'three';
/** Soma luz sem escrever no canal alfa: o brilho aparece sobre a câmera sem escurecer o fundo. */
export const GLOW_BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
