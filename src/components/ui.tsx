import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1.9-1.1 1.8M12 17v.01" /></>,
  cinema: <><path d="M3 8V5h3M21 8V5h-3M3 16v3h3M21 16v3h-3" /><path d="M10 9.5v5l4-2.5z" /></>,
  full: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>,
  exit: <path d="M14 4h5v16h-5M4 12h10M10 8l4 4-4 4" />, close: <path d="M6 6l12 12M18 6L6 18" />,
};
export const Icon = ({ name }: { name: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
export const IconButton = ({ name, label, onClick, active }: { name: string; label: string; onClick: () => void; active?: boolean }) =>
  <button type="button" className="icon" aria-label={label} title={label} aria-pressed={active} onClick={onClick}><Icon name={name} /></button>;

export const Slider = ({ label, value, onChange, min = 0, max = 1, step = 0.01, show }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; show?: string }) =>
  <label className="field"><span>{label}<output>{show ?? `${Math.round(((value - min) / (max - min)) * 100)}%`}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} style={{ '--v': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)} /></label>;
export const Select = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; name: string }[]; onChange: (v: T) => void }) =>
  <label className="field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
export const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) =>
  <label className="toggle"><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
