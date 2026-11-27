import { Menu, Mic, MicOff, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppRoute, Task } from '../types/genesis';
import { formatDisplayDate, toLocalDateStr } from '../utils/date';

interface TopBarProps {
  activeRoute: AppRoute;
  runningTask: Task | null;
  onStopRunningTask: (task: Task) => void;
  onOpenMobileMenu: () => void;
  onOpenVoiceAi: () => void;
  isListening: boolean;
}

const ROUTE_TITLES: Record<AppRoute, { title: string; section: string }> = {
  dashboard: { title: 'Command Dashboard', section: 'Operations' },
  tasks: { title: 'Tasks & Execution Timers', section: 'Operations' },
  tomorrow: { title: 'Tomorrow Protocol', section: 'Evening Planner' },
  ai: { title: 'GENESIS AI Assistant', section: 'Natural Language OS' },
  health: { title: 'Health & Biometrics', section: 'Vitality' },
  learning: { title: 'Learning & Skill Matrix', section: 'Knowledge' },
  journal: { title: 'Journal & Reflections', section: 'Memory' },
  analytics: { title: 'System Analytics', section: 'Telemetry' },
  evolution: { title: '365-Day Evolution Atlas', section: 'Cosmic Progression' },
  settings: { title: 'Settings & Local Data', section: 'Configuration' },
};

export function TopBar({
  activeRoute,
  runningTask,
  onStopRunningTask,
  onOpenMobileMenu,
  onOpenVoiceAi,
  isListening,
}: TopBarProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!runningTask?.timerStartedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((Date.now() - (runningTask.timerStartedAt || Date.now())) / 1000)
      );
      setElapsedSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [runningTask?.id, runningTask?.timerStartedAt]);

  const info = ROUTE_TITLES[activeRoute];
  const todayLabel = formatDisplayDate(toLocalDateStr());
  const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#07090E]/90 px-4 lg:px-8 backdrop-blur-md">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-md border border-slate-800 p-2 text-slate-300 hover:bg-slate-800"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
            {info.section}
          </span>
          <span className="hidden sm:inline text-slate-700">/</span>
          <h1 className="font-display font-semibold text-slate-100 truncate">
            {info.title}
          </h1>
          <span className="hidden md:inline text-slate-700">·</span>
          <span className="hidden md:inline font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
            {todayLabel}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {runningTask && (
          <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs">
            <span className="max-w-[140px] truncate text-amber-200 font-medium">
              {runningTask.title}
            </span>
            <span className="font-mono tabular-nums text-amber-300 font-semibold">
              {hh}:{mm}:{ss}
            </span>
            <button
              type="button"
              onClick={() => onStopRunningTask(runningTask)}
              className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-amber-100 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenVoiceAi}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
            isListening
              ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 font-semibold'
          }`}
        >
          {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          <span>{isListening ? 'Listening...' : 'Voice Log'}</span>
        </button>
      </div>
    </header>
  );
}
