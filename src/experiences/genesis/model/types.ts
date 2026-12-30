export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];
export type ToolId = 'builder' | 'sculpt' | 'forge' | 'kinetic';
export type ShapeId = 'cube' | 'sphere' | 'cylinder' | 'pyramid' | 'cone' | 'polyhedron' | 'ring' | 'torus' | 'bar' | 'plate' | 'tube' | 'gear' | 'axle' | 'crystal' | 'procedural'
  | 'wheel' | 'pulley' | 'spring' | 'piston' | 'lever' | 'arm' | 'motor' | 'connector';
export type MaterialId = 'liquid' | 'crystal' | 'glass' | 'clay' | 'carbon' | 'plasma' | 'hologram' | 'emissive' | 'brushed';
export type FormationId = 'sphere' | 'cloud' | 'galaxy' | 'vortex' | 'rings' | 'nebula' | 'magnetic' | 'lattice' | 'wave' | 'procedural';
export type BehaviorId = 'spin' | 'float' | 'pulse' | 'orbit' | 'swing' | 'follow' | 'attract' | 'repel' | 'emit' | 'proximity' | 'gesture';
export type LinkId = 'rigid' | 'revolute' | 'prismatic' | 'spring' | 'gear' | 'belt' | 'shaft' | 'crank';
export type Axis = 'x' | 'y' | 'z';

export interface MeshData { pos: Float32Array; idx: Uint32Array; /** Superfície orgânica: normais suaves em vez de arestas vivas. */ smooth?: boolean }
export interface Behavior { type: BehaviorId; /** Ciclos ou voltas por segundo. */ speed: number; /** 0..1 */ amount: number; axis: Axis; /** 1 ou -1 */ direction: number }
export interface FieldSpec {
  type: FormationId; seed: number;
  /** Rigidez com que a partícula busca a formação. */ cohesion: number;
  turbulence: number; gravity: number; orbit: number; damping: number;
  /** -1 repele, +1 atrai as pontas dos dedos. */ touch: number;
}
/** Um elemento da cena. As transformações são sempre globais; grupos só reúnem elementos. */
export interface GNode {
  id: string; name: string; kind: 'part' | 'field' | 'group'; group: string | null;
  pos: V3; quat: Q4; scale: V3; visible: boolean; locked: boolean;
  shape: ShapeId; params: Record<string, number>;
  /** Geometria própria (escultura, booleana, partículas solidificadas). null = forma paramétrica. */
  mesh: MeshData | null;
  material: MaterialId; color: string; glow: number;
  physics: { fixed: boolean; density: number; friction: number; bounce: number };
  motor: { on: boolean; rpm: number };
  behaviors: readonly Behavior[];
  field: FieldSpec | null;
}
export interface Link {
  id: string; type: LinkId; a: string; b: string;
  /** Eixo global no momento da montagem. */ axis: V3;
  /** Ponto global no momento da montagem. */ anchor: V3;
  limits: [number, number] | null;
  /** Motor da junta: rad/s ou alturas/s. */ drive: number;
  /** Rigidez da mola ou raio da manivela. */ value: number;
}
export interface SceneState { nodes: readonly GNode[]; links: readonly Link[]; gravity: number }
export const EMPTY_SCENE: SceneState = { nodes: [], links: [], gravity: 0.5 };
