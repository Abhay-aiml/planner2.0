import { Flame, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppRoute,
  DayRecord,
  Habit,
  Task,
  WorldProgressionState,
} from '../types/genesis';
import { getLastNDates, toLocalDateStr } from '../utils/date';
import { getBiomeForWorldDay, getNextBiomeStage } from '../utils/worldProgression';

interface StreakDiagramCardProps {
  worldState: WorldProgressionState;
  dayRecords: DayRecord[];
  tasks: Task[];
  habits: Habit[];
  onNavigate?: (route: AppRoute) => void;
}

type PieMode = 'window30' | 'world365' | 'habits';

const HABIT_COLORS = ['#06B6D4', '#10B981', '#8B5CF6', '#F59E0B', '#38BDF8', '#EC4899'];

export function StreakDiagramCard({
  worldState,
  dayRecords,
  tasks,
  habits,
  onNavigate,
}: StreakDiagramCardProps) {
  const today = toLocalDateStr();
  const [pieMode, setPieMode] = useState<PieMode>('window30');

  const { daySeries14, pie30Data, streakStats } = useMemo(() => {
    const dates30 = getLastNDates(30, today);
    const recordMap = new Map<string, DayRecord>();
    for (const r of dayRecords) recordMap.set(r.date, r);

    const completedTasksByDate = new Map<string, number>();
    for (const t of tasks) {
      if (t.status === 'completed') {
        completedTasksByDate.set(t.date, (completedTasksByDate.get(t.date) || 0) + 1);
      }
    }

    const collapseDates = new Set(
      worldState.history.filter((h) => h.event === 'collapsed').map((h) => h.date)
    );

    const activeDatesAll: string[] = [];
    for (const r of dayRecords) {
      if (r.tasksCompleted > 0) activeDatesAll.push(r.date);
    }
    for (const [d, cnt] of completedTasksByDate.entries()) {
      if (cnt > 0) activeDatesAll.push(d);
    }
    if (worldState.lastCompletedDate && worldState.streakDay > 0) {
      activeDatesAll.push(worldState.lastCompletedDate);
    }
    activeDatesAll.sort();
    const earliestActiveDate = activeDatesAll[0] || null;

    let running = 0;
    let activeDaysCount = 0;
    let brokenDaysCount = 0;
    let unstartedDaysCount = 0;

    const fullSeries = dates30.map((d) => {
      const rec = recordMap.get(d);
      const taskCount = Math.max(
        rec?.tasksCompleted ?? 0,
        completedTasksByDate.get(d) ?? 0
      );
      const isCollapseDay = collapseDates.has(d);

      let status: 'active' | 'broken' | 'pending' | 'unstarted' = 'unstarted';

      if (taskCount > 0 && !isCollapseDay) {
        running += 1;
        // Anchor against active worldState streak if streak spans beyond 30d window
        if (d === worldState.lastCompletedDate && worldState.streakDay > running) {
          running = worldState.streakDay;
        }
        status = 'active';
        activeDaysCount += 1;
      } else if (d === today) {
        status = 'pending';
        if (worldState.streakDay === 0) running = 0;
      } else if (earliestActiveDate && d >= earliestActiveDate) {
        running = 0;
        status = 'broken';
        brokenDaysCount += 1;
      } else {
        running = 0;
        status = 'unstarted';
        unstartedDaysCount += 1;
      }

      return {
        date: d,
        label: d.slice(5),
        streak: running,
        tasksDone: taskCount,
        status,
      };
    });

    const currentStreak = worldState.streakDay;
    const currentRunInWindow = Math.min(activeDaysCount, currentStreak);
    const priorActiveInWindow = Math.max(0, activeDaysCount - currentRunInWindow);

    const rawPie30 = [
      { name: 'Current Streak', value: currentRunInWindow, color: '#10B981' },
      { name: 'Earlier Active', value: priorActiveInWindow, color: '#06B6D4' },
      { name: 'Missed / Reset', value: brokenDaysCount, color: '#F43F5E' },
      { name: 'Open / Pre-Start', value: Math.max(0, 30 - currentRunInWindow - priorActiveInWindow - brokenDaysCount), color: '#1E293B' },
    ].filter((slice) => slice.value > 0);

    const consistencyPct =
      activeDaysCount + brokenDaysCount > 0
        ? Math.round((activeDaysCount / (activeDaysCount + brokenDaysCount)) * 100)
        : 0;

    return {
      daySeries14: fullSeries.slice(-14),
      pie30Data: rawPie30,
      streakStats: {
        activeDaysCount,
        brokenDaysCount,
        unstartedDaysCount,
        consistencyPct,
      },
    };
  }, [dayRecords, tasks, worldState, today]);

  const biome = getBiomeForWorldDay(worldState.streakDay);
  const nextBiome = getNextBiomeStage(worldState.streakDay);

  const pieWorld365Data = useMemo(() => {
    const active = worldState.streakDay;
    const toNextBiome = nextBiome ? Math.max(0, nextBiome.dayStart - active) : 0;
    const afterNext = Math.max(0, 365 - active - toNextBiome);
    return [
      { name: 'Streak Active', value: active, color: '#10B981' },
      ...(toNextBiome > 0
        ? [{ name: `To ${nextBiome?.name}`, value: toNextBiome, color: '#8B5CF6' }]
        : []),
      ...(afterNext > 0
        ? [{ name: 'Remaining Horizon', value: afterNext, color: '#1E293B' }]
        : []),
    ].filter((s) => s.value > 0);
  }, [worldState.streakDay, nextBiome]);

  const pieHabitsData = useMemo(() => {
    const active = habits
      .filter((h) => h.streak > 0)
      .map((h, i) => ({
        name: h.name,
        value: h.streak,
        color: HABIT_COLORS[i % HABIT_COLORS.length],
      }));
    if (active.length === 0) {
      return [{ name: 'No active habit streaks', value: 1, color: '#1E293B' }];
    }
    return active;
  }, [habits]);

  const activePieData =
    pieMode === 'window30'
      ? pie30Data
      : pieMode === 'world365'
        ? pieWorld365Data
        : pieHabitsData;

  const topHabitBest = habits.reduce((max, h) => Math.max(max, h.bestStreak), 0);

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/70">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100 flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" />
            Streak Diagram &amp; Continuity
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            Current {worldState.streakDay}d · Best {worldState.bestStreakDay}d ·{' '}
            {worldState.collapseCount} collapse{worldState.collapseCount === 1 ? '' : 's'} ·{' '}
            {biome.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#07090E] p-1">
            {(
              [
                ['window30', '30d Pie'],
                ['world365', '365d Ring'],
                ['habits', 'Habits'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPieMode(id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  pieMode === id
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="rounded-lg border border-slate-700 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400 whitespace-nowrap shrink-0"
            >
              Full Analytics
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Pane Diagram Grid: Pie Diagram (Left) + Streak Progression Chart & Chain (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left Pane: Donut / Pie Diagram */}
        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
          <div className="relative h-44 w-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={activePieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={activePieData.length > 1 ? 3 : 0}
                  stroke="none"
                >
                  {activePieData.map((entry, idx) => (
                    <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#07090E',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  formatter={(value) => {
                    const num = Number(value ?? 0);
                    return pieMode === 'habits'
                      ? [`${num}d streak`, '']
                      : [`${num} day(s)`, ''];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-bold text-slate-50 tabular-nums">
                {pieMode === 'habits'
                  ? `${topHabitBest}d`
                  : `${worldState.streakDay}d`}
              </span>
              <span className="text-[11px] text-slate-400">
                {pieMode === 'habits'
                  ? 'Top Habit'
                  : pieMode === 'world365'
                    ? 'of 365 Days'
                    : `${streakStats.consistencyPct}% 30d`}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 space-y-2">
            {activePieData.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
              >
                <span className="flex items-center gap-2 text-slate-300 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="text-slate-100 font-semibold shrink-0">
                  {pieMode === 'habits' && item.name === 'No active habit streaks'
                    ? '0d'
                    : `${item.value}d`}
                </span>
              </div>
            ))}

            <div className="pt-2 border-t border-slate-800/70 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <div>
                <span className="block text-slate-500">Best Streak</span>
                <span className="text-amber-300 font-semibold">
                  {worldState.bestStreakDay} days
                </span>
              </div>
              <div>
                <span className="block text-slate-500">Next Biome</span>
                <span className="text-cyan-300 font-semibold truncate block">
                  {nextBiome ? `Day ${nextBiome.dayStart}` : 'Day 365 Peak'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Pane: 14-Day Streak Curve + Node Continuity Diagram */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200 flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              14-Day Streak Trajectory
            </span>
            <span className="font-mono text-slate-400 tabular-nums">
              {streakStats.activeDaysCount} active · {streakStats.brokenDaysCount} missed (30d)
            </span>
          </div>

          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daySeries14} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="streakAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={10} tickLine={false} />
                <YAxis
                  allowDecimals={false}
                  stroke="#64748B"
                  fontSize={10}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#07090E',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  formatter={(value, name) => {
                    const num = Number(value ?? 0);
                    return [
                      name === 'streak' ? `Day ${num}` : `${num} task(s)`,
                      name === 'streak' ? 'Streak' : 'Completed',
                    ];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="streak"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="url(#streakAreaGrad)"
                  dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#34D399' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* 14-Day Streak Node Chain Diagram */}
          <div className="pt-2 border-t border-slate-800/70">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-2">
              <span>14-Day Continuity Chain</span>
              <span className="flex items-center gap-3 tabular-nums">
                <span className="text-emerald-300">Active</span>
                <span className="text-rose-400">Missed</span>
                <span className="text-amber-300">Today Open</span>
              </span>
            </div>
            <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5">
              {daySeries14.map((d) => {
                const bg =
                  d.status === 'active'
                    ? 'bg-emerald-500/80 border-emerald-400 text-slate-950'
                    : d.status === 'broken'
                      ? 'bg-rose-500/30 border-rose-500/60 text-rose-200'
                      : d.status === 'pending'
                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-500';
                return (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.tasksDone} task(s) · Streak ${d.streak}d`}
                    className={`h-7 rounded border flex flex-col items-center justify-center font-mono text-[10px] tabular-nums ${bg}`}
                  >
                    <span>{d.date.slice(8)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
