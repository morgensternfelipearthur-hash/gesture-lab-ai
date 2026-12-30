import { lazy, Suspense, useEffect, useState } from 'react';
import type { Genesis } from '../experiences/genesis/Genesis';
import { LabProvider, useLab } from '../hooks/useLab';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import { EXPERIENCES } from './content';
import { Dock } from './Docks';
import { Home } from './Home';
import { Calibration, Notices, SettingsPanel, TelemetryPanel, Tutorial } from './Panels';
import { IconButton } from './ui';

const GenesisUI = lazy(() => import('./genesis/GenesisUI'));

function Live() {
  const lab = useLab(), s = useSession(), panel = useSettings((x) => x.panel), [awake, setAwake] = useState(true);
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => s.patch({ notice: 'Este navegador não permitiu a tela cheia aqui.' })); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input,select,textarea')) return;
      const k = e.key.toLowerCase(), st = useSession.getState();
      if (k === 'escape') st.patch({ cinema: false, settingsOpen: false }); else if (k === 'c') st.patch({ cinema: !st.cinema, settingsOpen: false }); else if (k === 'f') full(); else if (k === 's') st.patch({ settingsOpen: !st.settingsOpen });
      else if ('123'.includes(k)) void lab?.setExperience(EXPERIENCES[+k - 1].id);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  // No modo cinema o botão de sair só aparece quando o mouse se move.
  useEffect(() => { if (!s.cinema) return; let t = 0; const wake = () => { setAwake(true); clearTimeout(t); t = window.setTimeout(() => setAwake(false), 2200); }; wake(); addEventListener('pointermove', wake); return () => { removeEventListener('pointermove', wake); clearTimeout(t); }; }, [s.cinema]);
  if (s.cinema) return <button type="button" className="leave-cinema" data-awake={awake} onClick={() => s.patch({ cinema: false })}>Sair do modo cinema (Esc)</button>;
  return <>
    <header className="top">
      <nav aria-label="Experiências">{EXPERIENCES.map((e) => <button type="button" key={e.id} aria-pressed={e.id === s.experience} onClick={() => void lab?.setExperience(e.id)}>{e.name}</button>)}</nav>
      <div className="tools">
        <IconButton name="help" label="Tutorial" active={s.tutorial} onClick={() => s.patch({ tutorial: !s.tutorial })} /><IconButton name="cinema" label="Modo cinema (C)" onClick={() => s.patch({ cinema: true, settingsOpen: false })} />
        <IconButton name="full" label="Tela cheia (F)" onClick={full} /><IconButton name="settings" label="Configurações (S)" active={s.settingsOpen} onClick={() => s.patch({ settingsOpen: !s.settingsOpen })} /><IconButton name="exit" label="Encerrar câmera e som" onClick={() => void lab?.goHome()} />
      </div>
    </header>
    {s.view === 'demo' && <p className="demo-flag">Demonstração com mãos sintéticas. A câmera está desligada. <button type="button" onClick={() => void lab?.startCamera()}>Ligar câmera</button></p>}
    {s.experience === 'genesis' ? lab?.experience?.id === 'genesis' && <Suspense><GenesisUI g={lab.experience as Genesis} /></Suspense> : panel && <TelemetryPanel />}
    {s.calibrating ? <Calibration /> : s.tutorial && <Tutorial />}
    <Dock />
    {s.settingsOpen && <SettingsPanel />}
  </>;
}

function Shell() {
  const view = useSession((s) => s.view), prev = useState({ v: view })[0], patch = useSession((s) => s.patch);
  useEffect(() => {
    if (view === 'live' && prev.v !== 'live') patch(useSettings.getState().pinchOn === 0.32 ? { calibrating: true } : { tutorial: !useSettings.getState().tutorialSeen[useSession.getState().experience] });
    prev.v = view;
  }, [view, patch, prev]);
  return <>{view === 'home' ? <Home /> : <Live />}<Notices /></>;
}
export const App = () => <LabProvider><Shell /></LabProvider>;
