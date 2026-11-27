import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StreakDiagramCard } from '../components/StreakDiagramCard';
import {
  DayRecord,
  Habit,
  SleepLog,
  StudySession,
  Task,
  WorkoutLog,
  WorldProgressionState,
} from '../types/genesis';
import { addDays, getLastNDates, toLocalDateStr } from '../utils/date';

interface AnalyticsPageProps {
  dayRecords: DayRecord[];
  tasks: Task[];
  habits: Habit[];
  studySessions: StudySession[];
  workoutLogs: WorkoutLog[];
  sleepLogs: SleepLog[];
  worldState: WorldProgressionState;
}

type HorizonMode = 'daily' | 'weekly' | 'monthly';

const CATEGORY_COLORS = ['#06B6D4', '#10B981', '#F59E0B', '#3B82F6', '#8B5CF6', '#64748B'];

export function AnalyticsPage({
  dayRecords,
  tasks,
  habits,
  studySessions,
  workoutLogs,
  sleepLogs,
  worldState,
}: AnalyticsPageProps) {
  const today = toLocalDateStr();
  const [horizon, setHorizon] = useState<HorizonMode>('daily');
  const [hoveredCell, setHoveredCell] = useState<{
    date: string;
    score: number;
    tasksDone: number;
  } | null>(null);

  const recordMap = useMemo(() => {
    const m = new Map<string, DayRecord>();
    for (const r of dayRecords) m.set(r.date, r);
    return m;
  }, [dayRecords]);

  // Period Comparison: Last 14 days vs Prior 14 days
  const comparison = useMemo(() => {
    const recent14 = getLastNDates(14, today);
    const prev14 = getLastNDates(14, addDays(today, -14));

    const calcAvg = (dates: string[]) => {
      const recs = dates.map((d) => recordMap.get(d)).filter(Boolean) as DayRecord[];
      if (recs.length === 0) {
        return { prod: 0, habit: 0, studyHrs: 0, sleepHrs: 0 };
      }
      const prod = Math.round(
        recs.reduce((s, r) => s + r.productivityScore, 0) / recs.length
      );
      const habit = Math.round(
        recs.reduce((s, r) => s + r.habitCompletionRate, 0) / recs.length
      );
      const studyHrs = Number(
        (recs.reduce((s, r) => s + r.studyMinutes, 0) / 60).toFixed(1)
      );
      const sleepRecs = recs.filter((r) => r.sleepMinutes > 0);
      const sleepHrs =
        sleepRecs.length > 0
          ? Number(
              (
                sleepRecs.reduce((s, r) => s + r.sleepMinutes, 0) /
                sleepRecs.length /
                60
              ).toFixed(1)
            )
          : 0;
      return { prod, habit, studyHrs, sleepHrs };
    };

    const curr = calcAvg(recent14);
    const prev = calcAvg(prev14);
    return {
      curr,
      prev,
      prodDelta: curr.prod - prev.prod,
      habitDelta: curr.habit - prev.habit,
      studyDelta: Number((curr.studyHrs - prev.studyHrs).toFixed(1)),
      sleepDelta: Number((curr.sleepHrs - prev.sleepHrs).toFixed(1)),
    };
  }, [recordMap, today]);

  // Productivity & Consistency Series
  const trendData = useMemo(() => {
    const sorted = [...dayRecords].sort((a, b) => a.date.localeCompare(b.date));
    if (horizon === 'daily') {
      return sorted.slice(-21).map((r) => ({
        label: r.date.slice(5),
        productivity: r.productivityScore,
        habits: r.habitCompletionRate,
        studyHrs: Number((r.studyMinutes / 60).toFixed(1)),
      }));
    }
    if (horizon === 'weekly') {
      const weeks: Array<{
        label: string;
        productivity: number;
        habits: number;
        studyHrs: number;
      }> = [];
      for (let w = 5; w >= 0; w--) {
        const end = addDays(today, -w * 7);
        const dates = getLastNDates(7, end);
        const recs = dates.map((d) => recordMap.get(d)).filter(Boolean) as DayRecord[];
        const count = recs.length || 1;
        weeks.push({
          label: `W-${w}`,
          productivity: Math.round(recs.reduce((s, r) => s + r.productivityScore, 0) / count),
          habits: Math.round(recs.reduce((s, r) => s + r.habitCompletionRate, 0) / count),
          studyHrs: Number((recs.reduce((s, r) => s + r.studyMinutes, 0) / 60).toFixed(1)),
        });
      }
      return weeks;
    }

    // Monthly grouping
    const byMonth = new Map<string, DayRecord[]>();
    for (const r of sorted) {
      const key = r.date.slice(0, 7);
      const list = byMonth.get(key) || [];
      list.push(r);
      byMonth.set(key, list);
    }
    return Array.from(byMonth.entries()).map(([month, recs]) => ({
      label: month,
      productivity: Math.round(recs.reduce((s, r) => s + r.productivityScore, 0) / recs.length),
      habits: Math.round(recs.reduce((s, r) => s + r.habitCompletionRate, 0) / recs.length),
      studyHrs: Number((recs.reduce((s, r) => s + r.studyMinutes, 0) / 60).toFixed(1)),
    }));
  }, [dayRecords, horizon, recordMap, today]);

  // Time Allocation by Task Category
  const categoryAllocation = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      const mins = t.actualDurationMin > 0 ? t.actualDurationMin : t.plannedDurationMin;
      map.set(t.category, (map.get(t.category) || 0) + mins);
    }
    return Array.from(map.entries()).map(([name, mins]) => ({
      name,
      hours: Number((mins / 60).toFixed(1)),
    }));
  }, [tasks]);

  // Task completion rate
  const completionStats = useMemo(() => {
    const pastOrToday = tasks.filter((t) => t.date <= today);
    const done = pastOrToday.filter((t) => t.status === 'completed').length;
    const missed = pastOrToday.filter((t) => t.status === 'missed').length;
    const rate =
      pastOrToday.length > 0 ? Math.round((done / pastOrToday.length) * 100) : 0;
    return { total: pastOrToday.length, done, missed, rate };
  }, [tasks, today]);

  // Fitness & Sleep 14d chart
  const healthTrend = useMemo(() => {
    const dates = getLastNDates(14, today);
    const sleepByDate = new Map<string, number>();
    for (const s of sleepLogs) {
      sleepByDate.set(s.date, (sleepByDate.get(s.date) || 0) + s.durationMin / 60);
    }
    const workoutByDate = new Map<string, number>();
    for (const w of workoutLogs) {
      workoutByDate.set(w.date, (workoutByDate.get(w.date) || 0) + w.durationMin);
    }
    return dates.map((d) => ({
      date: d.slice(5),
      sleepHrs: Number((sleepByDate.get(d) || 0).toFixed(1)),
      workoutMin: workoutByDate.get(d) || 0,
    }));
  }, [sleepLogs, workoutLogs, today]);

  // GitHub-style Productivity Heatmap (26 weeks = 182 days)
  const heatmapWeeks = useMemo(() => {
    const days = getLastNDates(182, today);
    const weeks: Array<Array<{ date: string; score: number; tasksDone: number }>> = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(
        days.slice(i, i + 7).map((d) => {
          const rec = recordMap.get(d);
          return {
            date: d,
            score: rec?.productivityScore ?? 0,
            tasksDone: rec?.tasksCompleted ?? 0,
          };
        })
      );
    }
    return weeks;
  }, [recordMap, today]);

  const cellColor = (score: number) => {
    if (score === 0) return 'bg-slate-900 border-slate-800/80';
    if (score < 45) return 'bg-cyan-950 border-cyan-900';
    if (score < 65) return 'bg-cyan-800/70 border-cyan-700/70';
    if (score < 82) return 'bg-cyan-500/80 border-cyan-400/80';
    return 'bg-emerald-400 border-emerald-300';
  };

  return (
    <div className="space-y-6">
      {/* Period Switcher + Long-Term Comparison */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0C1018] p-1">
          {(
            [
              ['daily', 'Daily'],
              ['weekly', 'Weekly'],
              ['monthly', 'Monthly'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setHorizon(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                horizon === id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono text-slate-400 tabular-nums">
          Completion Rate: <span className="text-emerald-400">{completionStats.rate}%</span> ({completionStats.done}/{completionStats.total} tasks · {habits.length} habits · {studySessions.length} study sessions)
        </div>
      </div>

      {/* Long-Term 14d vs Prior 14d Comparison Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
          <span className="text-xs text-slate-400">14d Avg Productivity</span>
          <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
            {comparison.curr.prod}
          </p>
          <span
            className={`text-xs font-mono tabular-nums ${
              comparison.prodDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {comparison.prodDelta >= 0 ? '+' : ''}
            {comparison.prodDelta} pts vs prior 14d
          </span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
          <span className="text-xs text-slate-400">14d Habit Consistency</span>
          <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
            {comparison.curr.habit}%
          </p>
          <span
            className={`text-xs font-mono tabular-nums ${
              comparison.habitDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {comparison.habitDelta >= 0 ? '+' : ''}
            {comparison.habitDelta}% vs prior 14d
          </span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
          <span className="text-xs text-slate-400">14d Study Volume</span>
          <p className="font-mono text-2xl font-bold text-cyan-300 tabular-nums mt-1">
            {comparison.curr.studyHrs}h
          </p>
          <span
            className={`text-xs font-mono tabular-nums ${
              comparison.studyDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {comparison.studyDelta >= 0 ? '+' : ''}
            {comparison.studyDelta}h vs prior 14d
          </span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
          <span className="text-xs text-slate-400">14d Avg Sleep</span>
          <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
            {comparison.curr.sleepHrs}h
          </p>
          <span
            className={`text-xs font-mono tabular-nums ${
              comparison.sleepDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {comparison.sleepDelta >= 0 ? '+' : ''}
            {comparison.sleepDelta}h vs prior 14d
          </span>
        </div>
      </div>

      {/* Streak Pie Diagram, Trajectory & Continuity Chain */}
      <StreakDiagramCard
        worldState={worldState}
        dayRecords={dayRecords}
        tasks={tasks}
        habits={habits}
      />

      {/* GitHub-Style Productivity Heatmap */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              26-Week Execution Heatmap
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {hoveredCell
                ? `${hoveredCell.date} · Productivity ${hoveredCell.score}/100 · ${hoveredCell.tasksDone} tasks done`
                : 'Hover any cell to inspect daily productivity telemetry'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
            <span>Low</span>
            <span className="h-3 w-3 rounded-[2px] bg-slate-900 border border-slate-800" />
            <span className="h-3 w-3 rounded-[2px] bg-cyan-950 border border-cyan-900" />
            <span className="h-3 w-3 rounded-[2px] bg-cyan-800/70 border border-cyan-700" />
            <span className="h-3 w-3 rounded-[2px] bg-cyan-500/80 border border-cyan-400" />
            <span className="h-3 w-3 rounded-[2px] bg-emerald-400 border border-emerald-300" />
            <span>Peak</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1">
            {heatmapWeeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1">
                {week.map((cell) => (
                  <button
                    key={cell.date}
                    type="button"
                    onMouseEnter={() => setHoveredCell(cell)}
                    onFocus={() => setHoveredCell(cell)}
                    className={`h-3.5 w-3.5 rounded-[2px] border transition-transform hover:scale-125 ${cellColor(
                      cell.score
                    )}`}
                    aria-label={`${cell.date}: score ${cell.score}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 1: Productivity + Time Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-100 mb-4">
            Productivity &amp; Habit Consistency ({horizon})
          </h3>
          <div className="h-64 w-full">
            {trendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Complete tasks or habits to populate your productivity &amp; consistency curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0C1018',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="productivity"
                    name="Productivity"
                    stroke="#06B6D4"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="habits"
                    name="Habit Rate %"
                    stroke="#10B981"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-100 mb-4">
            Time Allocation by Category (hrs)
          </h3>
          <div className="h-52 w-full">
            {categoryAllocation.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 text-center px-4">
                Add tasks to see time allocation across categories.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryAllocation}
                    dataKey="hours"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {categoryAllocation.map((_, idx) => (
                      <Cell
                        key={idx}
                        fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0C1018',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
            {categoryAllocation.map((c, idx) => (
              <div key={c.name} className="flex items-center justify-between font-mono text-slate-300">
                <span className="truncate flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-xs shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                  />
                  {c.name}
                </span>
                <span className="tabular-nums text-slate-400">{c.hours}h</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Fitness & Sleep */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5">
        <h3 className="font-display text-sm font-semibold text-slate-100 mb-4">
          14-Day Workout Minutes vs Sleep Hours
        </h3>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={healthTrend}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
              <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
              <YAxis yAxisId="left" stroke="#64748b" fontSize={11} />
              <YAxis yAxisId="right" orientation="right" stroke="#64748b" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0C1018',
                  borderColor: '#1e293b',
                  fontSize: '12px',
                }}
              />
              <Bar
                yAxisId="left"
                dataKey="workoutMin"
                name="Workout (min)"
                fill="#F59E0B"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                yAxisId="right"
                dataKey="sleepHrs"
                name="Sleep (hrs)"
                fill="#06B6D4"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
