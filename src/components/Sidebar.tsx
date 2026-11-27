import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Compass,
  LayoutDashboard,
  MessageSquareCode,
  Orbit,
  Settings,
  X,
} from 'lucide-react';
import { AppRoute } from '../types/genesis';
import { getBiomeForWorldDay } from '../utils/worldProgression';

interface SidebarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  worldStreakDay: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: AppRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks & Timers', icon: CheckSquare },
  { id: 'tomorrow', label: 'Tomorrow Protocol', icon: CalendarClock },
  { id: 'ai', label: 'GENESIS AI', icon: MessageSquareCode },
  { id: 'health', label: 'Health & Fitness', icon: Activity },
  { id: 'learning', label: 'Learning', icon: Compass },
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'evolution', label: '3D Living World', icon: Orbit },
  { id: 'settings', label: 'Settings & Data', icon: Settings },
];

export function Sidebar({
  activeRoute,
  onNavigate,
  worldStreakDay,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const biome = getBiomeForWorldDay(worldStreakDay);

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#090D14] border-r border-slate-800/80 px-4 py-5 select-none">
      <div>
        <div className="flex items-center justify-between px-2 pb-6 border-b border-slate-800/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <Orbit className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="block font-display text-base font-bold tracking-tight text-slate-50 whitespace-nowrap">
                GENESIS
              </span>
              <span className="block text-[11px] text-slate-400 truncate">
                From Nothing to Infinity
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="mt-5 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                  active
                    ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                    : 'text-slate-400 border border-transparent hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <button
        type="button"
        onClick={() => {
          onNavigate('evolution');
          onCloseMobile();
        }}
        className="mt-6 w-full rounded-lg border border-slate-800/90 bg-[#0E1420] p-3.5 text-left transition-colors hover:border-cyan-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
      >
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>3D Living World</span>
          <span
            className={`font-mono tabular-nums ${
              worldStreakDay === 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            Day {worldStreakDay} / 365
          </span>
        </div>
        <p className="mt-1 font-display text-sm font-semibold text-slate-100 truncate">
          {biome.name}
        </p>
        <p className="mt-1 text-[11px] text-slate-400 truncate">
          {worldStreakDay === 0
            ? 'World collapsed — complete a task'
            : biome.discovery}
        </p>
      </button>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[252px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
