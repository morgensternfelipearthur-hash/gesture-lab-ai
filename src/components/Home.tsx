import { useLab } from '../hooks/useLab';
import { useSession } from '../stores/session';
import { EXPERIENCES } from './content';

export function Home() {
  const lab = useLab(), { experience, status, statusText } = useSession(), busy = status === 'loading';
  return <main className="home">
    <section className="intro">
      <h1>Gesture Lab AI</h1>
      <p>Suas mãos controlam som, luz e forma na frente de uma webcam comum. A imagem é processada neste computador e não sai dele.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={!lab || busy} onClick={() => void lab?.startCamera()}>{busy ? statusText : 'Ligar câmera'}</button>
        <button type="button" className="quiet" disabled={!lab || busy} onClick={() => void lab?.startDemo(false)}>Ver demonstração</button>
      </div>
    </section>
    <nav className="choices" aria-label="Experiências">
      {EXPERIENCES.map((e) => <button type="button" key={e.id} aria-pressed={e.id === experience} disabled={busy} onClick={() => void lab?.setExperience(e.id)}><strong>{e.name}</strong><span>{e.line}</span></button>)}
    </nav>
    <p className="preview-note">Prévia ao fundo com mãos sintéticas, sem câmera.</p>
  </main>;
}
