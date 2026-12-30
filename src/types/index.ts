export type Side = 'left' | 'right';
export type ExperienceId = 'air-strings' | 'holographic-objects' | 'biometric-vision';

/** Mão como sai do modelo: 21 pontos (x,y,z) normalizados pela imagem, sem espelhamento. */
export interface RawHand {
  side: Side;
  score: number;
  lm: Float32Array;
}

export interface VisionFrame {
  /** Instante de captura do quadro, na base de performance.now(). */
  t: number;
  /** Proporção largura/altura da imagem analisada. */
  aspect: number;
  hands: RawHand[];
  /** 478 pontos faciais (x,y,z), ou null se nenhum rosto foi encontrado. */
  face: Float32Array | null;
  /** false quando a etapa facial não rodou neste quadro. */
  faceRan: boolean;
  handMs: number;
  faceMs: number;
}

export interface Vec2 { x: number; y: number }

/**
 * Coordenadas de cena: x em [0, aspect] já espelhado, y em [0, 1] para baixo.
 * A unidade é a altura da imagem, então distâncias são isotrópicas.
 */
export interface TrackedHand {
  slot: 0 | 1;
  side: Side;
  score: number;
  /** tracked: medido agora; held: perdido há pouco, congelado na última posição. */
  state: 'tracked' | 'held';
  pts: Float32Array;
  /** Pontas dos dedos no quadro anterior (x,y por dedo). */
  prevTips: Float32Array;
  tips: Float32Array;
  /** Velocidade das pontas, em alturas de imagem por segundo. */
  tipVel: Float32Array;
  palm: Vec2;
  palmVel: Vec2;
  /** Tamanho aparente da palma, usado para normalizar distâncias. */
  scale: number;
  /** true quando não há quadro anterior confiável (mão recém-chegada ou salto). */
  fresh: boolean;
  dt: number;
  seenAt: number;
}

export type Quality = 'auto' | 'low' | 'medium' | 'high';

export interface HandGesture {
  pinch: boolean;
  /** Distância polegar–indicador dividida pelo tamanho da palma. */
  pinchRatio: number;
  /** 0 (aberta) a 1 (fechada). */
  pinchStrength: number;
  pinchPoint: Vec2;
  fist: boolean;
  open: boolean;
  point: boolean;
  /** Extensão por dedo, 0 (dobrado) a 1 (esticado). */
  extension: Float32Array;
  /** Abertura entre os dedos, em graus. */
  spread: number;
  /** Orientação da palma (x,y,z,w) no referencial da cena 3D. */
  quat: [number, number, number, number];
  /** Rotação no plano da imagem, em radianos. */
  roll: number;
}
