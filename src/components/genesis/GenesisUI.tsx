import { useEffect, useRef, useState } from 'react';
import type { Genesis } from '../../experiences/genesis/Genesis';
import { FORMATIONS } from '../../experiences/genesis/forge/formations';
import { BRUSHES } from '../../experiences/genesis/geometry/sculpt';
import { download, type ExportFormat } from '../../experiences/genesis/io/exchange';
import { BEHAVIORS } from '../../experiences/genesis/living/behaviors';
import { isRotor, LIBRARY, shapeDef } from '../../experiences/genesis/model/library';
import type { ArrayMode } from '../../experiences/genesis/model/ops';
import type { Axis, GNode, Link, LinkId, ShapeId, V3 } from '../../experiences/genesis/model/types';
import { COLORS, EXAMPLES, TOOLS, type Mode } from '../../experiences/genesis/Studio';
import { MATERIALS } from '../../experiences/genesis/view/materials';
import { useSession } from '../../stores/session';
import { Icon, Select, Slider, Toggle } from '../ui';

type G = { g: Genesis };
const AXES = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }, { id: 'z', name: 'Z' }] as const, pct = (v: number) => `${Math.round(v * 100)}%`;
const LINKS: Record<LinkId, string> = { rigid: 'Rígida', revolute: 'Junta que gira', prismatic: 'Junta que desliza', spring: 'Mola', gear: 'Dentes', belt: 'Correia', shaft: 'Mesmo eixo', crank: 'Biela' };
/** Botões exclusivos: um grupo, uma escolha. */
const Seg = <T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: readonly { id: T; name: string }[]; onChange: (v: T) => void }) => <div className="seg" role="group" aria-label={label}>{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
function Num({ label, value, onChange, step = 0.01 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const [t, setT] = useState<string | null>(null), done = () => { const v = parseFloat((t ?? '').replace(',', '.')); setT(null); if (Number.isFinite(v) && v !== value) onChange(v); };
  return <label className="num"><span>{label}</span><input inputMode="decimal" value={t ?? String(Math.round(value * 1000) / 1000).replace('.', ',')} onFocus={(e) => e.target.select()} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.round((value + (e.key === 'ArrowUp' ? step : -step)) * 1000) / 1000); } }} /></label>;
}
/** Controle que edita ao vivo e grava um único passo no histórico quando a pessoa solta. */
const Live = ({ g, label, name, value, onChange, ...r }: G & { label: string; name: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; show?: string }) => <div onPointerUp={() => g.studio.commit(label)} onKeyUp={() => g.studio.commit(label)}><Slider label={name} value={value} onChange={onChange} {...r} /></div>;
const Swatches = ({ value, onChange }: { value: string | null; onChange: (c: string) => void }) => <div className="swatches" role="group" aria-label="Cor">{COLORS.map((c) => <button type="button" key={c} aria-label={`Cor ${c}`} aria-pressed={c === value} style={{ background: c }} onClick={() => onChange(c)} />)}<input type="color" aria-label="Outra cor" value={value ?? '#38b6ff'} onChange={(e) => onChange(e.target.value)} /></div>;

function BuilderTools({ g }: G) {
  const s = g.studio, p = s.prefs, kinetic = p.tool === 'kinetic', sets = kinetic ? (['Mecânica', 'Estruturas', 'Básicos'] as const) : (['Básicos', 'Estruturas', 'Mecânica'] as const);
  return <>
    <label className="field"><span>Próxima peça</span><select value={p.shape} onChange={(e) => s.set({ shape: e.target.value as ShapeId })}>{sets.map((k) => <optgroup key={k} label={k}>{LIBRARY.filter((l) => l.set === k).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</select></label>
    <button type="button" className={s.selection.size ? '' : 'primary'} onClick={() => s.addShape()}>Criar {shapeDef(p.shape).name.toLowerCase()}</button>
    {kinetic && !s.doc.state.nodes.length && <Examples g={g} />}
    <Seg<Mode> label="Transformar" value={p.mode} options={[{ id: 'move', name: 'Mover' }, { id: 'free', name: 'Livre' }, { id: 'rotate', name: 'Girar' }, { id: 'scale', name: 'Escala' }]} onChange={(mode) => s.set({ mode })} />
    <Seg<Axis | 'all'> label="Restringir ao eixo" value={p.lock ?? 'all'} options={[{ id: 'all', name: 'Livre' }, ...AXES]} onChange={(a) => s.set({ lock: a === 'all' ? null : a })} />
    <details><summary>Opções de manipulação</summary><Toggle label="Travar profundidade" on={p.depth} onChange={(depth) => s.set({ depth })} /><Toggle label="Encaixe e alinhamento" on={p.snap} onChange={(snap) => s.set({ snap })} />
    <Toggle label="Escala igual nos três eixos" on={p.uniform} onChange={(uniform) => s.set({ uniform })} /><Toggle label="Construir com simetria" on={p.symmetric} onChange={(symmetric) => s.set({ symmetric })} />
    {kinetic && <Toggle label="Conectar ao encaixar" on={p.autoLink} onChange={(autoLink) => s.set({ autoLink })} />}</details>
    {kinetic && s.doc.state.nodes.length > 0 && !s.selection.size && <Examples g={g} />}
  </>;
}
const Examples = ({ g }: G) => g.sim ? null : <div className="stack"><h3>Mecanismos prontos</h3>{EXAMPLES.map((e) => <button type="button" key={e.id} onClick={() => g.studio.example(e.id)}>{e.name}</button>)}</div>;
function SculptTools({ g }: G) {
  const s = g.studio, p = s.prefs; return <>
    <div className="brushes" role="group" aria-label="Pincéis">{BRUSHES.map((b) => <button type="button" key={b.id} aria-pressed={b.id === p.brush} onClick={() => s.set({ brush: b.id })}>{b.name}</button>)}</div>
    <Slider label="Raio" value={p.radius} min={0.02} max={0.25} step={0.005} show={p.radius.toFixed(2).replace('.', ',')} onChange={(radius) => s.set({ radius })} /><Slider label="Força" value={p.strength} onChange={(strength) => s.set({ strength })} /><Toggle label="Deformação simétrica" on={p.sculptSym} onChange={(sculptSym) => s.set({ sculptSym })} />
    {!s.doc.state.nodes.some((n) => n.kind === 'part') && <button type="button" className="primary" onClick={() => s.addShape('sphere')}>Criar esfera para esculpir</button>}
    <p className="hint">Pince a superfície com a mão {p.dominant === 'right' ? 'direita' : 'esquerda'} para deformar. A outra segura e gira a peça.</p></>;
}
function ForgeTools({ g }: G) {
  const s = g.studio, p = s.prefs, f = s.parts.find((n) => n.field), k = f?.field; return <>
    <Select label="Formação" value={k?.type ?? p.formation} options={FORMATIONS} onChange={(formation) => { s.set({ formation }); if (k) s.editField({ type: formation }); }} />
    <button type="button" className={k ? '' : 'primary'} onClick={() => s.addField()}>Criar formação</button>
    {k ? <><button type="button" className="primary" onClick={() => g.solidify()}>Solidificar</button><Slider label="Detalhe do sólido" value={p.detail} onChange={(detail) => s.set({ detail })} />
      {([['cohesion', 'Coesão', 0, 1], ['turbulence', 'Turbulência', 0, 1], ['gravity', 'Gravidade', 0, 1], ['orbit', 'Velocidade orbital', -1, 1], ['damping', 'Amortecimento', 0, 1]] as const).map(([key, name, min, max]) => <Live key={key} g={g} label="Ajustar partículas" name={name} value={k[key]} min={min} max={max} show={pct(k[key])} onChange={(v) => s.editField({ [key]: v }, false)} />)}
      <Live g={g} label="Ajustar partículas" name="Pontas dos dedos" value={k.touch} min={-1} max={1} show={k.touch > 0.05 ? `atraem ${pct(k.touch)}` : k.touch < -0.05 ? `repelem ${pct(-k.touch)}` : 'sem efeito'} onChange={(touch) => s.editField({ touch }, false)} /><button type="button" onClick={() => s.editField({ seed: k.seed + 1 })}>Outra variação</button></>
      : <p className="hint">Abra as mãos para expandir, feche para concentrar, gire para criar um vórtice e mova rápido para dispersar.</p>}</>;
}

function Transform({ g, n }: G & { n: GNode }) {
  const s = g.studio, set = (k: 'pos' | 'scale', i: number, v: number) => s.edit(k === 'pos' ? 'Mover' : 'Redimensionar', (m) => { const a = [...m[k]] as V3; a[i] = k === 'scale' ? Math.min(3, Math.max(0.02, v)) : Math.min(3, Math.max(-3, v)); return { [k]: a }; }, [n.id]);
  return <div className="grid3">{(['pos', 'scale'] as const).map((k) => <div key={k} role="group" aria-label={k === 'pos' ? 'Posição' : 'Escala'}><b>{k === 'pos' ? 'Posição' : 'Escala'}</b>{AXES.map((a, i) => <Num key={a.id} label={a.name} value={n[k][i]} onChange={(v) => set(k, i, v)} />)}</div>)}</div>;
}
function Properties({ g }: G) {
  const s = g.studio, n = s.single, parts = s.parts, first = parts[0], solids = parts.filter((k) => k.kind === 'part'), [cnt, setCnt] = useState(6), [arr, setArr] = useState<ArrayMode>('radial'), [ax, setAx] = useState<Axis>('z'), [gap, setGap] = useState(0.2); if (!first) return null;
  const same = <T,>(f: (k: GNode) => T) => (parts.every((k) => f(k) === f(first)) ? f(first) : null), life = (n ?? s.chosen[0]).behaviors;
  return <>
    <header>{n ? <input className="title" aria-label="Nome" key={n.id} defaultValue={n.name} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== n.name) s.edit('Renomear', () => ({ name }), [n.id]); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /> : <h2>{s.selection.size} selecionados</h2>}</header>
    <div className="group"><button type="button" onClick={() => s.duplicate()}>Duplicar</button><button type="button" onClick={() => s.mirror()}>Espelhar</button>{s.selection.size > 1 && <button type="button" onClick={() => s.group()}>Agrupar</button>}{s.chosen.some((k) => k.kind === 'group') && <button type="button" onClick={() => s.ungroup()}>Separar</button>}<button type="button" onClick={() => s.remove()}>Excluir</button></div>
    {n && n.kind !== 'group' && <Transform g={g} n={n} />}
    {n?.kind === 'part' && !n.mesh && shapeDef(n.shape).params.map((p) => <Live key={p.key} g={g} label="Ajustar forma" name={p.name} value={n.params[p.key] ?? p.def} min={p.min} max={p.max} step={p.step} show={String(Math.round((n.params[p.key] ?? p.def) * 1000) / 1000).replace('.', ',')} onChange={(v) => s.edit('Ajustar forma', (k) => ({ params: { ...k.params, [p.key]: v } }), [n.id], false)} />)}
    <h3>Aparência</h3>{solids.length > 0 && <Select label="Material" value={same((k) => k.material) ?? first.material} options={MATERIALS} onChange={(m) => s.setMaterial(m)} />}<Swatches value={same((k) => k.color)} onChange={(c) => s.setColor(c)} />
    <Live g={g} label="Ajustar brilho" name="Brilho" value={first.glow} onChange={(glow) => s.edit('Ajustar brilho', () => ({ glow }), undefined, false)} />
    {s.prefs.tool === 'builder' && <><h3>Repetir</h3><Seg<ArrayMode> label="Tipo de repetição" value={arr} options={[{ id: 'linear', name: 'Linear' }, { id: 'circular', name: 'Circular' }, { id: 'radial', name: 'Radial' }]} onChange={setArr} /><Seg<Axis> label="Eixo da repetição" value={ax} options={AXES} onChange={setAx} /><Slider label="Quantidade" value={cnt} min={2} max={24} step={1} show={String(cnt)} onChange={setCnt} /><Slider label="Espaço" value={gap} min={0} max={1.5} show={pct(gap)} onChange={setGap} /><button type="button" onClick={() => s.array(arr, cnt, ax, gap)}>Repetir {cnt} vezes</button>
      {parts.length > 1 && <><h3>Alinhar com {first.name}</h3><div className="group">{AXES.map((a) => <button type="button" key={a.id} onClick={() => s.align(a.id)}>Eixo {a.name}</button>)}</div></>}
      {solids.length === 2 && <><h3>Combinar sólidos</h3><div className="group"><button type="button" disabled={!!s.busy} onClick={() => void s.boolean('union')}>Unir</button><button type="button" disabled={!!s.busy} onClick={() => void s.boolean('subtract')}>Subtrair</button><button type="button" disabled={!!s.busy} onClick={() => void s.boolean('intersect')}>Interseção</button></div><p className="hint">{s.busy || `Subtrair retira ${solids[1].name} de ${solids[0].name}.`}</p></>}</>}
    {s.prefs.tool === 'kinetic' && solids.length > 0 && <Mechanics g={g} solids={solids} n={n} />}
    <h3>Vida própria</h3>
    {life.map((b) => { const d = BEHAVIORS.find((k) => k.id === b.type)!, rhythm = ['spin', 'float', 'pulse', 'orbit', 'swing'].includes(b.type); return <fieldset key={b.type} className="life"><legend>{d.name}</legend><button type="button" className="quiet" onClick={() => s.editBehavior(b.type, null)}>Remover</button>
      {rhythm && <Live g={g} label="Ajustar comportamento" name="Velocidade" value={b.speed} min={0.02} max={2} show={`${b.speed.toFixed(2).replace('.', ',')} por segundo`} onChange={(speed) => s.editBehavior(b.type, { speed }, false)} />}{b.type !== 'spin' && <Live g={g} label="Ajustar comportamento" name="Intensidade" value={b.amount} onChange={(amount) => s.editBehavior(b.type, { amount }, false)} />}
      {['spin', 'float', 'orbit', 'swing'].includes(b.type) && <div className="group"><Seg<Axis> label="Eixo" value={b.axis} options={AXES} onChange={(axis) => s.editBehavior(b.type, { axis })} />{(b.type === 'spin' || b.type === 'orbit') && <button type="button" onClick={() => s.editBehavior(b.type, { direction: -b.direction })}>Inverter</button>}</div>}</fieldset>; })}
    <label className="field"><span>Adicionar comportamento</span><select value="" onChange={(e) => e.target.value && s.addBehavior(e.target.value as (typeof BEHAVIORS)[number]['id'])}><option value="">Escolher</option>{BEHAVIORS.filter((b) => !life.some((l) => l.type === b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}: {b.hint.toLowerCase()}</option>)}</select></label>
  </>;
}
function Mechanics({ g, solids, n }: G & { solids: GNode[]; n: GNode | null }) {
  const s = g.studio, first = solids[0], ids = new Set(solids.map((k) => k.id)), links = s.doc.state.links.filter((l) => ids.has(l.a) || ids.has(l.b)), run = !!g.sim, phys = (p: Partial<GNode['physics']>, commit = true) => s.edit('Ajustar física', (k) => ({ physics: { ...k.physics, ...p } }), undefined, commit);
  return <><h3>Mecânica</h3>{run && <p className="hint">Pare a simulação para editar.</p>}<fieldset className="plain" disabled={run}>
    {n && isRotor(n) && <><Toggle label="Motor ligado nesta peça" on={n.motor.on} onChange={(on) => s.edit('Ajustar motor', (k) => ({ motor: { ...k.motor, on } }))} />{n.motor.on && <Live g={g} label="Ajustar motor" name="Rotação" value={n.motor.rpm} min={-120} max={120} step={1} show={`${n.motor.rpm} rpm`} onChange={(rpm) => s.edit('Ajustar motor', (k) => ({ motor: { ...k.motor, rpm } }), undefined, false)} />}</>}
    <Toggle label="Presa no espaço" on={first.physics.fixed} onChange={(fixed) => phys({ fixed })} />{!first.physics.fixed && <><Live g={g} label="Ajustar física" name="Densidade" value={first.physics.density} min={0.1} max={5} show={first.physics.density.toFixed(1).replace('.', ',')} onChange={(density) => phys({ density }, false)} /><Live g={g} label="Ajustar física" name="Atrito" value={first.physics.friction} onChange={(friction) => phys({ friction }, false)} /><Live g={g} label="Ajustar física" name="Quique" value={first.physics.bounce} onChange={(bounce) => phys({ bounce }, false)} /></>}
    {solids.length === 2 && <div className="stack"><button type="button" className="primary" onClick={() => s.connect()}>Conectar as duas</button><label className="field"><span>Ou escolher a conexão</span><select value="" onChange={(e) => e.target.value && s.connect(e.target.value as LinkId)}><option value="">Escolher</option>{(Object.keys(LINKS) as LinkId[]).map((k) => <option key={k} value={k}>{LINKS[k]}</option>)}</select></label></div>}
    {links.map((l) => <LinkRow key={l.id} g={g} l={l} />)}{!links.length && solids.length < 2 && <p className="hint">Selecione duas peças (Shift + clique) para conectar, ou aproxime uma da outra.</p>}</fieldset></>;
}
function LinkRow({ g, l }: G & { l: Link }) {
  const s = g.studio, name = (id: string) => s.doc.get(id)?.name ?? '', slide = l.type === 'prismatic', deg = (v: number) => (slide ? v.toFixed(2).replace('.', ',') : `${Math.round((v * 180) / Math.PI)}°`), top = slide ? 0.5 : Math.PI;
  return <fieldset className="life"><legend>{LINKS[l.type]}</legend><button type="button" className="quiet" onClick={() => s.unlink(l.id)}>Desconectar</button><p className="hint">{name(l.a)} e {name(l.b)}</p>
    {(l.type === 'revolute' || slide) && <><Live g={g} label="Ajustar conexão" name="Motor da junta" value={l.drive} min={slide ? -1 : -8} max={slide ? 1 : 8} step={slide ? 0.05 : 0.2} show={l.drive ? `${l.drive.toFixed(1).replace('.', ',')} ${slide ? 'un/s' : 'rad/s'}` : 'livre'} onChange={(drive) => s.editLink(l.id, { drive }, false)} /><Toggle label="Limitar o curso" on={!!l.limits} onChange={(on) => s.editLink(l.id, { limits: on ? [-top / 4, top / 4] : null })} />{l.limits && ([0, 1] as const).map((i) => <Live key={i} g={g} label="Ajustar conexão" name={i ? 'Máximo' : 'Mínimo'} value={l.limits![i]} min={i ? 0 : -top} max={i ? top : 0} step={slide ? 0.01 : 0.05} show={deg(l.limits![i])} onChange={(v) => s.editLink(l.id, { limits: i ? [l.limits![0], v] : [v, l.limits![1]] }, false)} />)}</>}
    {(l.type === 'spring' || l.type === 'crank') && <Live g={g} label="Ajustar conexão" name={l.type === 'spring' ? 'Rigidez' : 'Raio da manivela'} value={l.value} min={0.05} max={l.type === 'spring' ? 1 : 0.9} onChange={(value) => s.editLink(l.id, { value }, false)} />}</fieldset>;
}

function Explorer({ g }: G) {
  const s = g.studio, st = s.doc.state, row = (n: GNode, depth: number): React.ReactNode => <li key={n.id}><div className="node" data-on={s.selection.has(n.id)} style={{ paddingInlineStart: 8 + depth * 14 }}><button type="button" className="name" onClick={(e) => { if (e.shiftKey || s.multi) s.selectOnly(s.selection.has(n.id) ? [...s.selection].filter((i) => i !== n.id) : [...s.selection, n.id]); else s.selectOnly([n.id]); }}>{n.name}</button>
    <button type="button" className="mini" aria-pressed={!n.visible} title={n.visible ? 'Ocultar' : 'Mostrar'} aria-label={`${n.visible ? 'Ocultar' : 'Mostrar'} ${n.name}`} onClick={() => s.edit(n.visible ? 'Ocultar' : 'Mostrar', () => ({ visible: !n.visible }), s.doc.closure([n.id]))}><Icon name={n.visible ? 'eye' : 'eyeoff'} /></button><button type="button" className="mini" aria-pressed={n.locked} title={n.locked ? 'Destravar' : 'Travar'} aria-label={`${n.locked ? 'Destravar' : 'Travar'} ${n.name}`} onClick={() => s.edit(n.locked ? 'Destravar' : 'Travar', () => ({ locked: !n.locked }), s.doc.closure([n.id]))}><Icon name={n.locked ? 'lock' : 'unlock'} /></button></div>
    {n.kind === 'group' && <ul>{st.nodes.filter((k) => k.group === n.id).map((k) => row(k, depth + 1))}</ul>}</li>;
  return <section className="explorer"><h3>Cena</h3>{st.nodes.length ? <ul>{st.nodes.filter((n) => !n.group).map((n) => row(n, 0))}</ul> : <p className="hint">Vazia. Pince com as duas mãos e afaste para criar.</p>}
    {st.links.length > 0 && <><h3>Conexões</h3><ul>{st.links.map((l) => <li key={l.id}><div className="node"><button type="button" className="name" onClick={() => s.selectOnly([l.a, l.b])}>{LINKS[l.type]}: {s.doc.get(l.a)?.name}, {s.doc.get(l.b)?.name}</button></div></li>)}</ul></>}
    <Toggle label="Selecionar vários" on={s.multi} onChange={(v) => { s.multi = v; s.selectOnly(s.selection); }} /></section>;
}
function Projects({ g, close }: G & { close: () => void }) {
  const s = g.studio, file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(''), save = async (f: ExportFormat | 'json') => { const r = await s.exportFile(f); if (r) await download(r.blob, r.name); }, png = async () => { const b = await g.gl.snapshot(); if (b) await download(b, 'genesis.png'); };
  return <section className="projects" role="dialog" aria-label="Projetos"><header><h2>Projetos</h2><button type="button" className="icon" aria-label="Fechar projetos" onClick={close}><Icon name="close" /></button></header>
    <label className="field"><span>Nome do projeto</span><input key={s.project.id} className="text" defaultValue={s.project.name} maxLength={60} onBlur={(e) => e.target.value !== s.project.name && s.rename(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></label>
    <div className="group"><button type="button" onClick={() => void s.create()}>Novo</button><button type="button" onClick={() => void s.copyProject()}>Duplicar</button><button type="button" onClick={() => file.current?.click()}>Importar</button><input ref={file} type="file" hidden accept=".json,.glb,.gltf,.obj,.stl" onChange={(e) => { const f = e.target.files?.[0]; if (f) void s.importFile(f); e.target.value = ''; }} /></div>
    <ul>{s.projects.map((p) => <li key={p.id} data-on={p.id === s.project.id}><button type="button" className="name" onClick={() => { void s.open(p.id); close(); }}><strong>{p.name}</strong><span>{p.count} {p.count === 1 ? 'peça' : 'peças'}, {new Date(p.updated).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></button><button type="button" className="quiet" onBlur={() => setSure('')} onClick={() => { if (sure === p.id) void s.deleteProject(p.id); else setSure(p.id); }}>{sure === p.id ? 'Confirmar' : 'Excluir'}</button></li>)}</ul>
    <h3>Exportar</h3><div className="group">{(['glb', 'gltf', 'obj', 'stl', 'json'] as const).map((f) => <button type="button" key={f} onClick={() => void save(f)}>{f.toUpperCase()}</button>)}<button type="button" onClick={() => void png()}>PNG</button></div>
    <p className="hint">JSON guarda tudo e reabre aqui. GLB, GLTF, OBJ e STL levam os sólidos para outros programas. PNG não inclui a câmera. Os projetos ficam só neste navegador.</p></section>;
}

export default function GenesisUI({ g }: G) {
  useSession((x) => x.scene); const t = useSession((x) => x.telemetry), demo = useSession((x) => x.view === 'demo'), [projects, setProjects] = useState(false), [tree, setTree] = useState(false), [panel, setPanel] = useState(() => innerWidth > 760), s = g.studio, p = s.prefs, tracked = t?.hands.filter((h) => h.state === 'tracked').length ?? 0, run = !!g.sim;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).matches('input:not([type=range]):not([type=checkbox]),select,textarea')) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
      if (c && k === 'z') { e.preventDefault(); if (e.shiftKey) g.redo(); else g.undo(); } else if (c && k === 'y') { e.preventDefault(); g.redo(); } else if (c && k === 'd') { e.preventDefault(); s.duplicate(); } else if (c && k === 'g') { e.preventDefault(); if (e.shiftKey) s.ungroup(); else s.group(); } else if (c && k === 's') { e.preventDefault(); void s.save(); } else if (c && k === 'a') { e.preventDefault(); s.selectOnly(s.doc.state.nodes.filter((n) => !n.group).map((n) => n.id)); }
      else if (!c && (k === 'delete' || k === 'backspace')) { if (!g.sim) s.remove(); } else if (!c && k === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); if (!g.sim || g.paused) void g.play(); else g.pause(); } else if (k === 'escape') { g.menu.close(); s.selectOnly([]); } };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [g, s]);
  return <div className="genesis">
    <div className="strip"><button type="button" className="proj" onClick={() => setProjects(!projects)}>{s.project.name}</button><span>{TOOLS.find((x) => x.id === p.tool)!.name}</span><span data-ok={tracked > 0}>{demo ? 'Mãos sintéticas' : tracked ? `${tracked} ${tracked > 1 ? 'mãos' : 'mão'}` : 'Sem mãos'}</span>{t && <span title="Quadros por segundo e latência da câmera até o desenho">{Math.round(t.fps)} fps{t.latencyMs !== null && `, ${Math.round(t.latencyMs)} ms`}</span>}</div>
    <nav className="rail" aria-label="Ferramentas do GENESIS">{TOOLS.map((x) => <button type="button" key={x.id} aria-pressed={x.id === p.tool} title={x.name} onClick={() => g.setTool(x.id)}><Icon name={x.id} /><span>{x.short}</span></button>)}<button type="button" aria-pressed={tree} title="Explorador da cena" onClick={() => setTree(!tree)}><Icon name="tree" /><span>Cena</span></button></nav>
    {tree && <Explorer g={g} />}
    <aside className="context" data-open={panel}><button type="button" className="fold quiet" aria-expanded={panel} onClick={() => setPanel(!panel)}>{panel ? 'Recolher painel' : 'Abrir painel'}</button>{panel && <div className="scroll">{p.tool === 'sculpt' ? <SculptTools g={g} /> : p.tool === 'forge' ? <ForgeTools g={g} /> : <BuilderTools g={g} />}<Properties g={g} /><details><summary>Mãos e cena</summary><Seg label="Mão dominante" value={p.dominant} options={[{ id: 'right', name: 'Destro' }, { id: 'left', name: 'Canhoto' }]} onChange={(dominant) => s.set({ dominant })} /><Toggle label="Vida própria ligada" on={p.living} onChange={(living) => s.set({ living })} /></details></div>}</aside>
    {projects && <Projects g={g} close={() => setProjects(false)} />}
    <footer className="gbar">
      <button type="button" disabled={!s.doc.canUndo} title={s.doc.canUndo ? `Desfazer: ${s.doc.canUndo}` : 'Nada para desfazer'} onClick={() => g.undo()}>Desfazer</button><button type="button" disabled={!s.doc.canRedo} title={s.doc.canRedo ? `Refazer: ${s.doc.canRedo}` : 'Nada para refazer'} onClick={() => g.redo()}>Refazer</button>
      {p.tool === 'kinetic' && <span className="transport">{run && !g.paused ? <button type="button" className="primary" onClick={() => g.pause()}>Pausar</button> : <button type="button" className="primary" disabled={g.loading || !s.doc.state.nodes.length} onClick={() => void g.play()}>{g.loading ? 'Preparando' : run ? 'Continuar' : 'Ligar mecanismo'}</button>}<button type="button" disabled={!s.doc.state.nodes.length} onClick={() => g.step()}>Avançar um passo</button>{run && <button type="button" disabled={!run} onClick={() => void g.restart()}>Reiniciar</button>}{run && <button type="button" disabled={!run} onClick={() => g.stop()}>Parar e editar</button>}<Slider label="Velocidade" value={p.simSpeed} min={0.1} max={2} step={0.1} show={`${p.simSpeed.toFixed(1).replace('.', ',')}×`} onChange={(simSpeed) => s.set({ simSpeed })} /><Slider label="Gravidade" value={s.doc.state.gravity} show={pct(s.doc.state.gravity)} onChange={(gravity) => { if (!run) { s.doc.set({ gravity }); s.commit('Ajustar gravidade'); } }} /></span>}
      <button type="button" onClick={() => setProjects(!projects)}>Projetos e exportar</button>{!demo && <button type="button" onClick={() => void s.save()}>{s.saved === 'pending' ? 'Salvando' : s.saved === 'error' ? 'Tentar salvar' : 'Salvar'}</button>}{s.doc.state.nodes.length > 0 && <button type="button" className="quiet" title="Pode ser desfeito" onClick={() => g.clear()}>Limpar cena</button>}
      {!demo && s.saved === 'error' && <span className="hint">Este navegador não permitiu salvar. Exporte em JSON.</span>}
    </footer>
  </div>;
}
