import { radiusOf, spinAxis } from '../model/snap';
import type { GNode, Link } from '../model/types';

export interface Train { /** Velocidade em rad/s em torno do eixo Z local de cada peça. */ speed: Map<string, number>; locked: Set<string> }
const RPM = (Math.PI * 2) / 60;
/** Razão ωb/ωa imposta por uma transmissão. */
export function ratio(l: Link, a: GNode, b: GNode): number {
  const same = Math.sign(spinAxis(a).dot(spinAxis(b))) || 1;
  if (l.type === 'gear') return (-same * Math.round(a.params.teeth)) / Math.round(b.params.teeth);
  return l.type === 'belt' ? (same * radiusOf(a)) / radiusOf(b) : same;
}
/**
 * Propaga a rotação dos motores por engrenagens, correias e eixos.
 * Se dois caminhos exigem velocidades diferentes da mesma peça, o conjunto trava, como na vida real.
 */
export function solveTrain(nodes: readonly GNode[], links: readonly Link[]): Train {
  const by = new Map(nodes.map((n) => [n.id, n])), edges = new Map<string, [string, number][]>(), speed = new Map<string, number>(), locked = new Set<string>();
  for (const l of links) { const a = by.get(l.a), b = by.get(l.b); if (!a || !b || (l.type !== 'gear' && l.type !== 'belt' && l.type !== 'shaft')) continue; const k = ratio(l, a, b); for (const [x, y, r] of [[l.a, l.b, k], [l.b, l.a, 1 / k]] as const) { const e = edges.get(x) ?? []; e.push([y, r]); edges.set(x, e); } }
  const seen = new Set<string>();
  for (const m of nodes) {
    if (!m.motor.on || seen.has(m.id)) continue;
    const comp = [m.id], w = new Map([[m.id, m.motor.rpm * RPM]]); let jam = false;
    for (let i = 0; i < comp.length; i++) for (const [to, r] of edges.get(comp[i]) ?? []) { const v = w.get(comp[i])! * r, was = w.get(to), motor = by.get(to)!.motor; if (was === undefined) { w.set(to, v); comp.push(to); if (motor.on && Math.abs(motor.rpm * RPM - v) > 1e-3) jam = true; } else if (Math.abs(was - v) > 1e-3) jam = true; }
    for (const id of comp) { seen.add(id); speed.set(id, jam ? 0 : w.get(id)!); if (jam) locked.add(id); }
  }
  // Peças ligadas a uma transmissão sem motor também pertencem ao trem, paradas.
  for (const id of edges.keys()) if (!speed.has(id)) speed.set(id, 0);
  return { speed, locked };
}
/** Curso de um pistão ligado a uma manivela de raio r por uma biela de comprimento l. */
export const crankStroke = (theta: number, r: number, l: number) => r * Math.cos(theta) + Math.sqrt(Math.max(0, l * l - (r * Math.sin(theta)) ** 2)) - l;
