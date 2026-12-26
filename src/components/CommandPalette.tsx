import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Box,
  Crosshair,
  Flame,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { SimState, SpacecraftSpec, WorkspaceView } from '../types/spacecraft';

interface CommandItem {
  id: string;
  group: 'Navigation' | 'Fleet' | 'Quick Actions' | 'AI Crew';
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  fleet: SpacecraftSpec[];
  activeVessel: SpacecraftSpec;
  sim: SimState;
  onNavigate: (view: WorkspaceView, vesselId?: string) => void;
  onUpdateSim: (patch: Partial<SimState>) => void;
  onOpenAiTab: (tab: 'chat' | 'audit' | 'concept' | 'bot') => void;
  onPrintManual: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  fleet,
  activeVessel,
  sim,
  onNavigate,
  onUpdateSim,
  onOpenAiTab,
  onPrintManual,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const navItems: CommandItem[] = [
      { id: 'nav-home', group: 'Navigation', label: 'Home / Landing Page', hint: 'Overview', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('home') },
      { id: 'nav-viewport', group: 'Navigation', label: '3D Spacecraft Viewport', hint: 'CAD & Decks', icon: <Box className="h-3.5 w-3.5" />, run: () => onNavigate('viewport') },
      { id: 'nav-flight', group: 'Navigation', label: 'Flight & Warp Simulator', hint: 'Mars to Proxima', icon: <Crosshair className="h-3.5 w-3.5" />, run: () => onNavigate('flight') },
      { id: 'nav-blueprints', group: 'Navigation', label: '4-Panel Blueprints', hint: 'Ortho SVG', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('blueprints') },
      { id: 'nav-planning', group: 'Navigation', label: '4D / 5D Cost Schedule', hint: 'USD CapEx', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('planning') },
      { id: 'nav-canvas', group: 'Navigation', label: 'Concept Design Canvas', hint: 'Sketch', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('canvas') },
      { id: 'nav-fleet', group: 'Navigation', label: 'Fleet Registry & Compare', hint: `${fleet.length} ships`, icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('fleet') },
      { id: 'nav-verification', group: 'Navigation', label: 'Verification & Evidence Ledger', hint: 'QA Gates', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('verification') },
      { id: 'nav-import', group: 'Navigation', label: 'Import CAD / GLB / STL', hint: 'Validator', icon: <ArrowRight className="h-3.5 w-3.5" />, run: () => onNavigate('import') },
      { id: 'nav-manual', group: 'Navigation', label: 'Open Printable User Manual', hint: 'PDF Link', icon: <BookOpen className="h-3.5 w-3.5" />, run: () => onNavigate('manual') },
    ];

    const quickActions: CommandItem[] = [
      {
        id: 'act-rover',
        group: 'Quick Actions',
        label: sim.roverDeployed ? 'Stow Surface Rover' : 'Deploy Surface Rover & Descent Stage',
        hint: activeVessel.designation,
        icon: <Truck className="h-3.5 w-3.5 text-amber-300" />,
        run: () => {
          onUpdateSim({ roverDeployed: !sim.roverDeployed });
          onNavigate('viewport');
        },
      },
      {
        id: 'act-thermal',
        group: 'Quick Actions',
        label: sim.throttle > 0.8 ? 'Throttle Down to Cruise (35%)' : 'Overdrive Throttle (92%) · Radiator Pulse',
        hint: `${Math.round(sim.throttle * 100)}% now`,
        icon: <Flame className="h-3.5 w-3.5 text-orange-400" />,
        run: () => {
          onUpdateSim({ throttle: sim.throttle > 0.8 ? 0.35 : 0.92, playing: true });
          onNavigate('viewport');
        },
      },
      {
        id: 'act-env',
        group: 'Quick Actions',
        label: sim.environmentMode === 'drydock' ? 'Switch Viewport to CAD Studio' : 'Switch Viewport to Orbital Drydock',
        hint: sim.environmentMode,
        icon: <Box className="h-3.5 w-3.5 text-sky-300" />,
        run: () => {
          onUpdateSim({ environmentMode: sim.environmentMode === 'drydock' ? 'studio' : 'drydock' });
          onNavigate('viewport');
        },
      },
      {
        id: 'act-print',
        group: 'Quick Actions',
        label: 'Open Manual & Print / Save PDF',
        hint: 'Direct export',
        icon: <BookOpen className="h-3.5 w-3.5 text-sky-300" />,
        run: onPrintManual,
      },
    ];

    const aiItems: CommandItem[] = [
      { id: 'ai-bot', group: 'AI Crew', label: 'Open 10-Agent Autonomous Crew Hub', hint: '24/7 Bots', icon: <Bot className="h-3.5 w-3.5 text-emerald-300" />, run: () => onOpenAiTab('bot') },
      { id: 'ai-chat', group: 'AI Crew', label: 'Ask AI Chief Engineer (Chat)', hint: 'Gemini / GPT', icon: <Bot className="h-3.5 w-3.5 text-sky-300" />, run: () => onOpenAiTab('chat') },
      { id: 'ai-audit', group: 'AI Crew', label: 'Run Full Vessel Engineering Audit', hint: activeVessel.designation, icon: <Bot className="h-3.5 w-3.5 text-amber-300" />, run: () => onOpenAiTab('audit') },
      { id: 'ai-concept', group: 'AI Crew', label: 'Generate New Spacecraft Concept', hint: 'Brief → 3D', icon: <Bot className="h-3.5 w-3.5 text-cyan-300" />, run: () => onOpenAiTab('concept') },
    ];

    const fleetItems: CommandItem[] = fleet.map((v) => ({
      id: `ship-${v.id}`,
      group: 'Fleet',
      label: `${v.designation} ${v.name}`,
      hint: `${v.dimensionsM.length} m · ${v.propulsion.deltaVKms} km/s`,
      icon: <Box className="h-3.5 w-3.5" style={{ color: v.accentHex }} />,
      run: () => onNavigate('viewport', v.id),
    }));

    return [...quickActions, ...aiItems, ...navItems, ...fleetItems];
  }, [fleet, activeVessel, sim, onNavigate, onUpdateSim, onOpenAiTab, onPrintManual]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.hint ?? '').toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 px-4 pt-20 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="w-full max-w-xl border border-slate-700 bg-[#0B121D] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a view, spacecraft, AI agent, or action..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-100"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/50">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500">
              No matching commands or vessels for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs transition-colors ${
                    selected ? 'bg-sky-500/15 text-slate-50' : 'text-slate-300 hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={selected ? 'text-sky-300' : 'text-slate-400'}>{item.icon}</span>
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.label}</div>
                      <div className="font-mono text-[10px] text-slate-500">{item.group}</div>
                    </div>
                  </div>
                  {item.hint && (
                    <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                      {item.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 bg-[#080D15] px-4 py-2 font-mono text-[10px] text-slate-500">
          <span>↑↓ Navigate · Enter Execute · Esc Close</span>
          <span>Shortcut: Cmd/Ctrl + K</span>
        </div>
      </div>
    </div>
  );
};
