import { useState } from 'react';
import { INSTRUMENTS } from '../audio/instruments/presets';
import { AirStrings } from '../experiences/air-strings/AirStrings';
import type { BioLayers, BiometricVision } from '../experiences/biometric-vision/BiometricVision';
import type { HolographicObjects } from '../experiences/holographic-objects/HolographicObjects';
import type { ShapeKind } from '../experiences/holographic-objects/shapes';
import { useLab } from '../hooks/useLab';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import { Select, Slider, Toggle } from './ui';

const HUES = [190, 215, 268, 318, 350, 28, 160];
const Colors = ({ value, onChange }: { value: number | null; onChange: (h: number) => void }) =>
  <div className="colors" role="group" aria-label="Cor">{HUES.map((h) => <button type="button" key={h} aria-label={`Matiz ${h}`} aria-pressed={h === value} style={{ '--h': h } as React.CSSProperties} onClick={() => onChange(h)} />)}</div>;

/** Limpar apaga tudo: pede um segundo clique em vez de abrir uma caixa de diálogo. */
function ClearButton({ onClear, label }: { onClear: () => void; label: string }) {
  const [sure, setSure] = useState(false);
  return <button type="button" className="quiet" onBlur={() => setSure(false)} onClick={() => { if (sure) { onClear(); setSure(false); } else setSure(true); }}>{sure ? 'Clique de novo para confirmar' : label}</button>;
}

function StringsDock({ x }: { x: AirStrings }) {
  const s = useSettings(), sel = x.get(x.selected);
  return <>
    <Select label="Som" value={s.instrument} options={INSTRUMENTS} onChange={(instrument) => s.set({ instrument })} />
    {sel ? <>
      <label className="field"><span>Nota</span><select value={sel.pinned ?? -1} onChange={(e) => x.edit(sel.id, { pinned: +e.target.value < 0 ? null : +e.target.value })}>
        <option value={-1}>Pelo comprimento ({x.noteNames()[sel.index]})</option>{x.noteNames().map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
      <div className="group"><button type="button" onClick={() => x.resizeString(sel.id, 0.9)}>Encurtar</button><button type="button" onClick={() => x.resizeString(sel.id, 1.1)}>Alongar</button></div>
      <Colors value={sel.hue} onChange={(hue) => x.edit(sel.id, { hue })} />
      <Slider label="Espessura" value={sel.width} min={0.5} max={3} step={0.1} show={`${sel.width.toFixed(1)}×`} onChange={(width) => x.edit(sel.id, { width })} />
      <button type="button" onClick={() => x.remove(sel.id)}>Excluir corda</button>
    </> : <p className="hint">{x.strings.length ? `${x.strings.length} ${x.strings.length > 1 ? 'cordas' : 'corda'}. Clique em uma para editar.` : 'Pince com as duas mãos e afaste para criar uma corda.'}</p>}
    {x.strings.length > 0 && <ClearButton label="Limpar cordas" onClear={() => x.clear()} />}
  </>;
}

const SHAPES: readonly { id: ShapeKind; name: string }[] = [{ id: 'cube', name: 'Cubo' }, { id: 'sphere', name: 'Esfera' }, { id: 'pyramid', name: 'Pirâmide' }, { id: 'torus', name: 'Toroide' }, { id: 'icosahedron', name: 'Icosaedro' }, { id: 'particles', name: 'Partículas' }, { id: 'rings', name: 'Anéis' }, { id: 'procedural', name: 'Procedural' }];
function ObjectsDock({ x }: { x: HolographicObjects }) {
  const sel = x.selected === null ? undefined : x.objects.get(x.selected);
  return <>
    <Select label="Próxima forma" value={x.kind} options={SHAPES} onChange={(k) => x.setKind(k)} />
    <button type="button" onClick={() => x.createCentered()}>Criar</button>
    <Colors value={sel?.hue ?? x.hue} onChange={(h) => x.setHue(h)} />
    {sel && <div className="group"><button type="button" onClick={() => x.resizeObject(sel.id, 0.85)}>Diminuir</button><button type="button" onClick={() => x.resizeObject(sel.id, 1.18)}>Aumentar</button>
      <button type="button" disabled={x.objects.size < 2} onClick={() => x.combineNearest()}>Combinar</button><button type="button" onClick={() => x.remove(sel.id)}>Excluir</button></div>}
    {x.objects.size > 0 && <ClearButton label="Limpar objetos" onClear={() => x.clear()} />}
  </>;
}

export function PhysicsSettings({ x }: { x: HolographicObjects }) {
  const p = x.physics, phys = (v: Partial<typeof p>) => { x.physics = { ...p, ...v }; useSession.setState((s) => ({ scene: s.scene + 1 })); };
  return <><h3>Física dos objetos</h3><Toggle label="Ativar física" on={p.enabled} onChange={(enabled) => phys({ enabled })} />
    {p.enabled && <><Slider label="Gravidade" value={p.gravity} onChange={(gravity) => phys({ gravity })} />
      <Slider label="Força entre objetos" value={p.force} min={-1} max={1} step={0.1} show={p.force > 0.05 ? 'atrai' : p.force < -0.05 ? 'repele' : 'nenhuma'} onChange={(force) => phys({ force })} />
      <Toggle label="Colisões" on={p.collisions} onChange={(collisions) => phys({ collisions })} /></>}</>;
}

const LAYERS: readonly [keyof BioLayers, string][] = [['bones', 'Ossos'], ['mesh', 'Malha do rosto'], ['points', 'Pontos'], ['boxes', 'Dados'], ['angles', 'Ângulos'], ['scan', 'Varredura']];
function BioDock({ x }: { x: BiometricVision }) {
  return <>
    {LAYERS.map(([k, n]) => <Toggle key={k} label={n} on={x.layers[k]} onChange={(v) => x.setLayer(k, v)} />)}
    {x.windows.length > 0 && <button type="button" onClick={() => x.clear()}>Fechar janelas ({x.windows.length})</button>}
    <p className="hint">Ilustração artística. Não é raio‑X nem exame, e não identifica pessoas.</p>
  </>;
}

export function Dock() {
  const lab = useLab(); useSession((s) => s.scene); useSettings();
  const x = lab?.experience; if (!x) return null;
  return <section className="dock" aria-label="Ferramentas da experiência">
    {x.id === 'air-strings' ? <StringsDock x={x as AirStrings} /> : x.id === 'holographic-objects' ? <ObjectsDock x={x as HolographicObjects} /> : <BioDock x={x as BiometricVision} />}
  </section>;
}
