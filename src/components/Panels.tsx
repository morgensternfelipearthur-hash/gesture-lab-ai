import { useEffect, useRef, useState } from 'react';
import { defaultOctave, NOTE_NAMES, SCALES } from '../audio/instruments/scales';
import { thresholdsFromSamples } from '../core/calibration/environment';
import { pinchRatio } from '../core/gestures/handPose';
import { DEFAULT_THRESHOLDS } from '../core/gestures/GestureEngine';
import { CAMERA_MESSAGES } from '../core/vision/CameraSource';
import { useLab } from '../hooks/useLab';
import { useSession } from '../stores/session';
import { stepsOf, useSettings } from '../stores/settings';
import type { Quality } from '../types';
import type { HolographicObjects } from '../experiences/holographic-objects/HolographicObjects';
import { TUTORIAL } from './content';
import { PhysicsSettings } from './Docks';
import { IconButton, Select, Slider, Toggle } from './ui';

const n0 = (v: number) => (v ? Math.round(v).toString() : '0');

export function TelemetryPanel() {
  const t = useSession((s) => s.telemetry), log = useSession((s) => s.log), demo = useSession((s) => s.view === 'demo');
  if (!t) return null;
  return <aside className="telemetry" aria-label="Rastreamento">
    <dl>
      <div><dt>Quadros</dt><dd>{n0(t.fps)} fps</dd></div>
      {!demo && <><div><dt>Inferência</dt><dd>{n0(t.inferenceFps)} Hz, {n0(t.handMs)} ms</dd></div>
        <div><dt>Latência</dt><dd title="Da captura do quadro até o desenho que usa o resultado. Mediana.">{t.latencyMs === null ? 'medindo' : `${n0(t.latencyMs)} ms`}</dd></div></>}
      <div><dt>Mãos</dt><dd>{t.hands.filter((h) => h.state === 'tracked').length}</dd></div>
      {t.hands.map((h, i) => <div key={i} className={h.state}><dt>{h.side === 'right' ? 'Direita' : 'Esquerda'}</dt><dd>{h.state === 'held' ? 'sem sinal' : h.gesture}</dd></div>)}
      {t.face && <div><dt>Rosto</dt><dd>{demo ? 'sintético' : 'detectado'}</dd></div>}
    </dl>
    {log.length > 0 && <ol>{log.map((l) => <li key={l.id}>{l.text}</li>)}</ol>}
  </aside>;
}

export function SettingsPanel() {
  const lab = useLab(), s = useSettings(), { patch, telemetry: t, view, scene } = useSession(), [cams, setCams] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => { if (view === 'live') void lab?.listCameras().then(setCams); }, [lab, view]); void scene;
  return <aside className="settings" aria-label="Configurações">
    <header><h2>Configurações</h2><IconButton name="close" label="Fechar configurações" onClick={() => patch({ settingsOpen: false })} /></header>
    {lab?.experience?.id === 'holographic-objects' && <PhysicsSettings x={lab.experience as HolographicObjects} />}
    <h3>Som</h3>
    <Slider label="Volume" value={s.volume} onChange={(volume) => s.set({ volume })} />
    <Select label="Escala" value={s.scale} options={SCALES} onChange={s.setScale} />
    {s.scale === 'custom' && <div className="keys" role="group" aria-label="Notas da escala">{NOTE_NAMES.map((n, i) => <button type="button" key={n} aria-pressed={s.customSteps.includes(i)} onClick={() => { const c = s.customSteps.includes(i) ? s.customSteps.filter((k) => k !== i) : [...s.customSteps, i].sort((a, b) => a - b); if (c.length) s.set({ customSteps: c, octave: Math.min(s.octave, defaultOctave(c.length) + 1) }); }}>{n}</button>)}</div>}
    <Select label="Tom" value={String(s.root)} options={NOTE_NAMES.map((name, i) => ({ id: String(i), name }))} onChange={(v) => s.set({ root: +v })} />
    <Slider label="Oitava inicial" value={s.octave} min={1} max={5} step={1} show={`${s.octave} (padrão ${defaultOctave(stepsOf(s).length)})`} onChange={(octave) => s.set({ octave })} />
    <Toggle label="Tocar com os quatro dedos" on={s.allFingers} onChange={(allFingers) => s.set({ allFingers })} />
    <h3>Gestos</h3>
    <Slider label="Sensibilidade da pinça" value={s.sensitivity} onChange={(sensitivity) => s.set({ sensitivity })} />
    <Slider label="Suavização" value={s.smoothing} onChange={(smoothing) => s.set({ smoothing })} />
    {view === 'live' && <button type="button" onClick={() => patch({ calibrating: true, settingsOpen: false })}>Calibrar de novo</button>}
    <h3>Imagem</h3>
    {cams.length > 1 && <Select label="Câmera" value={s.cameraId || cams[0].id} options={cams.map((c) => ({ id: c.id, name: c.label }))} onChange={(cameraId) => s.set({ cameraId })} />}
    <Slider label="Escurecer a câmera" value={s.dim} max={0.8} onChange={(dim) => s.set({ dim })} />
    <Select label="Qualidade gráfica" value={s.quality} options={[{ id: 'auto', name: 'Automática' }, { id: 'low', name: 'Baixa' }, { id: 'medium', name: 'Média' }, { id: 'high', name: 'Alta' }] as const satisfies readonly { id: Quality; name: string }[]} onChange={(quality: Quality) => s.set({ quality })} />
    <Select label="Rastreamento das mãos em" value={s.delegate} options={[{ id: 'GPU', name: 'Placa de vídeo' }, { id: 'CPU', name: 'Processador' }] as const} onChange={(delegate: 'GPU' | 'CPU') => s.set({ delegate })} />
    <Toggle label="Mostrar pontos das mãos" on={s.skeleton} onChange={(skeleton) => s.set({ skeleton })} />
    <Toggle label="Mostrar painel de rastreamento" on={s.panel} onChange={(panel) => s.set({ panel })} />
    {t && <><h3>Medições</h3><dl className="facts">
      <div><dt>Quadro mais lento (95%)</dt><dd>{n0(t.frameP95)} ms</dd></div><div><dt>Trabalho por quadro</dt><dd>{t.workMs.toFixed(1)} ms</dd></div>
      {t.latencyP95 !== null && <div><dt>Latência (95%)</dt><dd>{n0(t.latencyP95)} ms</dd></div>}{t.faceMs > 0 && <div><dt>Inferência do rosto</dt><dd>{n0(t.faceMs)} ms</dd></div>}
      {t.audioLatency !== null && <div><dt>Saída de áudio</dt><dd>{n0(t.audioLatency)} ms</dd></div>}<div><dt>Qualidade em uso</dt><dd>{t.quality}</dd></div>
      <div><dt>Motor</dt><dd>{t.engine}</dd></div>{t.video && <div><dt>Vídeo</dt><dd>{t.video}</dd></div>}</dl></>}
    <button type="button" className="quiet" onClick={() => s.reset()}>Restaurar padrões</button>
  </aside>;
}

export function Tutorial() {
  const lab = useLab(), { experience, patch, view } = useSession(), [i, setI] = useState(0), steps = TUTORIAL[experience], done = i >= steps.length;
  const finish = () => { const s = useSettings.getState(); s.set({ tutorialSeen: { ...s.tutorialSeen, [experience]: true } }); patch({ tutorial: false }); };
  useEffect(() => setI(0), [experience]);
  useEffect(() => { if (!lab || done) return; const offs = steps[i].until.map((e) => lab.bus.on(e, () => setI((k) => (k === i ? k + 1 : k)))); return () => offs.forEach((f) => f()); }, [lab, i, steps, done]);
  useEffect(() => { if (done) { const t = setTimeout(finish, 2600); return () => clearTimeout(t); } });
  return <section className="tutorial" aria-live="polite">
    <div className="progress" aria-hidden="true">{steps.map((_, k) => <i key={k} data-on={k < i} data-now={k === i} />)}</div>
    <p>{done ? 'Pronto. Agora é com você.' : steps[i].text}</p>
    {!done && <div className="group"><button type="button" onClick={() => setI(i + 1)}>Pular passo</button><button type="button" className="quiet" onClick={finish}>Fechar</button></div>}
    {view === 'demo' && !done && <small>Na demonstração as mãos são sintéticas. Os passos avançam com os gestos delas.</small>}
  </section>;
}

type Phase = 'check' | 'open' | 'pinch' | 'done' | 'failed';
export function Calibration() {
  const lab = useLab(), env = useSession((s) => s.telemetry?.env), hands = useSession((s) => s.telemetry?.hands.length ?? 0), patch = useSession((s) => s.patch), set = useSettings((s) => s.set);
  const [phase, setPhase] = useState<Phase>('check'), [progress, setProgress] = useState(0), open = useRef<number[]>([]), closed = useRef<number[]>([]);
  useEffect(() => {
    if (!lab || (phase !== 'open' && phase !== 'pinch')) return;
    const bucket = phase === 'open' ? open.current : closed.current; bucket.length = 0; let raf = 0, held = 0, last = performance.now(), seen = 0; const t0 = last;
    // Amostras reais: só contam enquanto a pose pedida está visível.
    const tick = (now: number) => {
      const h = lab.trackedHands.filter((x) => x.state === 'tracked'), base = open.current.length ? [...open.current].sort((a, b) => a - b)[open.current.length >> 1] : 1;
      if (h.length && h[0].seenAt !== seen) { seen = h[0].seenAt; const r = h.map(pinchRatio), ok = phase === 'open' ? r.every((v) => v > 0.55) : r.every((v) => v < base * 0.55); if (ok) { bucket.push(...r); held += Math.min(200, now - last); } else { held = 0; bucket.length = 0; } last = now; }
      setProgress(Math.min(1, held / 1300));
      if (held > 1300 && bucket.length >= 5) {
        if (phase === 'open') { setProgress(0); setPhase('pinch'); return; }
        const th = thresholdsFromSamples(open.current, bucket); if (th) { set(th); setPhase('done'); } else setPhase('failed'); return;
      }
      if (now - t0 > 25000) { setPhase('failed'); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [lab, phase, set]);
  const close = () => patch({ calibrating: false, tutorial: !useSettings.getState().tutorialSeen[useSession.getState().experience] });
  const row = (label: string, level: string | undefined, text: string) => <li data-level={level}><strong>{label}</strong><span>{text}</span></li>;
  return <section className="calibration" role="dialog" aria-label="Calibração">
    <h2>{{ check: 'Prepare o espaço', open: 'Abra as mãos', pinch: 'Encoste polegar e indicador', done: 'Calibração salva', failed: 'Não deu para medir' }[phase]}</h2>
    {phase === 'check' && <><ul>
      {row('Luz', env?.light, env?.light === 'warn' ? (env.luma! > 200 ? 'Clara demais. Reduza a luz atrás de você.' : 'Escura. Acenda uma luz à sua frente.') : env?.light === 'ok' ? 'Boa' : 'Medindo')}
      {row('Distância', env?.distance, env?.distanceHint ?? 'Medindo')}
      {row('Enquadramento', env?.framing, env?.framing === 'warn' ? 'Traga as mãos mais para o centro' : env?.framing === 'ok' ? 'Mãos inteiras na imagem' : 'Mostre as mãos')}
      {row('Mãos', hands === 2 ? 'ok' : 'unknown', `${hands} de 2 visíveis`)}
    </ul><p>Fique a cerca de 50 a 80 cm. A profundidade é estimada pelo tamanho da mão: mover para os lados é mais preciso que mover para a frente.</p></>}
    {phase === 'open' && <p>Mostre uma ou duas mãos com os dedos bem abertos e fique parado um instante.</p>}
    {phase === 'pinch' && <p>Agora junte a ponta do polegar com a do indicador e segure.</p>}
    {phase === 'done' && <p>O reconhecimento de pinça foi ajustado para as suas mãos.</p>}
    {phase === 'failed' && <p>As poses não ficaram visíveis por tempo suficiente. Melhore a luz ou siga com os valores padrão.</p>}
    {(phase === 'open' || phase === 'pinch') && <div className="bar"><i style={{ width: `${progress * 100}%` }} /></div>}
    <div className="group">
      {phase === 'check' && <button type="button" className="primary" onClick={() => setPhase('open')}>Calibrar pinça</button>}
      {phase === 'failed' && <button type="button" className="primary" onClick={() => setPhase('open')}>Tentar de novo</button>}
      {phase === 'failed' && <button type="button" onClick={() => { set(DEFAULT_THRESHOLDS); close(); }}>Usar padrão</button>}
      <button type="button" className={phase === 'done' ? 'primary' : 'quiet'} onClick={close}>{phase === 'done' ? 'Começar' : 'Pular'}</button>
    </div>
  </section>;
}

export function Notices() {
  const lab = useLab(), { error, notice, patch, audio, view, telemetry } = useSession(), dark = telemetry?.env.light === 'warn' && (telemetry.env.luma ?? 99) < 48;
  const m = error && CAMERA_MESSAGES[error];
  return <div className="notices" role="status">
    {m && <div className="notice"><strong>{m.title}</strong><span>{m.fix}{error === 'denied' ? ' Se acabou de permitir, é só tentar de novo.' : ''}</span><div className="group"><button type="button" className="primary" onClick={() => void lab?.startCamera()}>Tentar de novo</button><button type="button" className="quiet" onClick={() => patch({ error: null })}>Dispensar</button></div></div>}
    {notice && <div className="notice"><span>{notice}</span><button type="button" className="quiet" onClick={() => patch({ notice: null })}>Dispensar</button></div>}
    {view !== 'home' && audio === 'suspended' && <div className="notice"><span>O navegador pausou o som.</span><button type="button" className="primary" onClick={() => void lab?.audio.resume()}>Ativar som</button></div>}
    {view === 'live' && dark && <div className="notice slim"><span>Imagem escura: o rastreamento pode falhar. Acenda uma luz à sua frente.</span></div>}
  </div>;
}
