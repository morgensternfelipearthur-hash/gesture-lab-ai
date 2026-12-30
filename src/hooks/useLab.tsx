import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { LabRuntime } from '../runtime/LabRuntime';

const Ctx = createContext<LabRuntime | null>(null);
export const useLab = () => useContext(Ctx);

/** Cria o runtime uma única vez, preso ao elemento do palco. */
export function LabProvider({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [lab, setLab] = useState<LabRuntime | null>(null);
  useEffect(() => {
    const rt = new LabRuntime(stage.current!); setLab(rt); void rt.startDemo(true);
    (window as unknown as { __lab?: LabRuntime }).__lab = rt;
    return () => { rt.dispose(); setLab(null); };
  }, []);
  return <Ctx value={lab}><div ref={stage} className="stage" data-source="none" onClick={(e) => lab?.pick(e.clientX, e.clientY)} />{children}</Ctx>;
}
