import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Dumbbell,
  Flame,
  Lock,
  Moon,
  Pause,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  Sparkles,
  Target,
  Unlock,
  Utensils,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { generateAiAnalysis } from '../ai/aiProvider';
import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import {
  AppRoute,
  AppSettings,
  DayRecord,
  FoodLog,
  Goal,
  Habit,
  JournalEntry,
  SkincareLog,
  SleepLog,
  StudySession,
  Task,
  WeightLog,
  WorkoutLog,
  WorldProgressionState,
} from '../types/genesis';
import {
  formatHoursDecimal,
  formatMinutes,
  getLastNDates,
  toLocalDateStr,
} from '../utils/date';
import {
  computeRollingConsistency,
  getCalendarEvolutionDay,
  getEraForDay,
  getWorldRichnessLabel,
} from '../utils/evolution';
import {
  getBiomeForWorldDay,
  recordTaskCompletionForWorld,
} from '../utils/worldProgression';
import { computeWorldHealthVitality } from '../utils/worldVitality';
import { StreakDiagramCard } from '../components/StreakDiagramCard';
import { World3DCanvas } from '../components/World3DCanvas';

interface DashboardPageProps {
  settings: AppSettings;
  tasks: Task[];
  habits: Habit[];
  studySessions: StudySession[];
  sleepLogs: SleepLog[];
  workoutLogs: WorkoutLog[];
  foodLogs: FoodLog[];
  weightLogs: WeightLog[];
  skincareLogs: SkincareLog[];
  journalEntries: JournalEntry[];
  dayRecords: DayRecord[];
  goals: Goal[];
  worldState: WorldProgressionState;
  onStartTimer: (task: Task) => Promise<void>;
  onStopTimer: (task: Task) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

export function DashboardPage({
  settings,
  tasks,
  habits,
  studySessions,
  sleepLogs,
  workoutLogs,
  foodLogs,
  weightLogs,
  skincareLogs,
  journalEntries,
  dayRecords,
  goals,
  worldState,
  onStartTimer,
  onStopTimer,
  onNavigate,
}: DashboardPageProps) {
  const today = toLocalDateStr();
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Inline Quick Add Habit state
  const [showAddHabit, setShowAddHabit] = useState(false);
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitCat, setNewHabitCat] = useState<Habit['category']>('Focus');

  // Inline Quick Add Goal state
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalTarget, setNewGoalTarget] = useState(100);
  const [newGoalUnit, setNewGoalUnit] = useState('hrs');

  const todayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.date === today)
        .sort((a, b) =>
          (a.scheduledStart || '23:59').localeCompare(b.scheduledStart || '23:59')
        ),
    [tasks, today]
  );

  const tasksDone = todayTasks.filter((t) => t.status === 'completed').length;
  const tasksPending = todayTasks.filter((t) => t.status !== 'completed').length;
  const missedCount = tasks.filter((t) => t.status === 'missed').length;

  const todayRecord = dayRecords.find((r) => r.date === today);
  const productivityScore = todayRecord?.productivityScore ?? (
    todayTasks.length > 0 ? Math.round((tasksDone / todayTasks.length) * 100) : 0
  );

  const habitsDoneToday = habits.filter((h) => h.completions[today]).length;
  const habitPct =
    habits.length > 0 ? Math.round((habitsDoneToday / habits.length) * 100) : 0;

  const last7Dates = useMemo(() => getLastNDates(7, today), [today]);

  const todayStudyMin = useMemo(
    () =>
      studySessions
        .filter((s) => s.date === today)
        .reduce((sum, s) => sum + s.durationMin, 0),
    [studySessions, today]
  );

  const weekSessions = useMemo(() => {
    const set7 = new Set(last7Dates);
    return studySessions.filter((s) => set7.has(s.date));
  }, [studySessions, last7Dates]);

  const weekStudyMin = useMemo(
    () => weekSessions.reduce((sum, s) => sum + s.durationMin, 0),
    [weekSessions]
  );

  const latestSleep = useMemo(
    () => [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0],
    [sleepLogs]
  );

  const todayWorkouts = workoutLogs.filter((w) => w.date === today);
  const todayWorkoutMin = todayWorkouts.reduce((s, w) => s + w.durationMin, 0);
  const weekWorkoutsCount = useMemo(() => {
    const set7 = new Set(last7Dates);
    return workoutLogs.filter((w) => set7.has(w.date)).length;
  }, [workoutLogs, last7Dates]);

  const latestWeight = useMemo(
    () => [...weightLogs].sort((a, b) => b.date.localeCompare(a.date))[0],
    [weightLogs]
  );

  const todayFoods = useMemo(
    () => foodLogs.filter((f) => f.date === today),
    [foodLogs, today]
  );
  const todayCalories = todayFoods.reduce((s, f) => s + f.calories, 0);
  const todayProtein = todayFoods.reduce((s, f) => s + f.proteinG, 0);
  const todayCarbs = todayFoods.reduce((s, f) => s + f.carbsG, 0);
  const todayFat = todayFoods.reduce((s, f) => s + f.fatG, 0);

  const todaySkincareAm = skincareLogs.some(
    (s) => s.date === today && s.routine === 'am' && s.completed
  );
  const todaySkincarePm = skincareLogs.some(
    (s) => s.date === today && s.routine === 'pm' && s.completed
  );
  const skincareDoneToday = todaySkincareAm || todaySkincarePm;

  const latestJournal = useMemo(
    () => [...journalEntries].sort((a, b) => b.date.localeCompare(a.date))[0],
    [journalEntries]
  );

  const activeGoals = useMemo(
    () => goals.filter((g) => g.status === 'active'),
    [goals]
  );

  const evolutionDay = getCalendarEvolutionDay(settings.evolutionStartDate, today);
  const currentEra = getEraForDay(evolutionDay);
  const rollingConsistency = computeRollingConsistency(dayRecords, today, 14);
  const richness = getWorldRichnessLabel(rollingConsistency);
  const worldBiome = getBiomeForWorldDay(worldState.streakDay);
  const worldSecuredToday =
    worldState.lastCompletedDate === today && worldState.streakDay > 0;

  const vitality = useMemo(
    () =>
      computeWorldHealthVitality({
        settings,
        workoutLogs,
        sleepLogs,
        foodLogs,
        skincareLogs,
        worldDay: worldState.streakDay,
        todayStr: today,
      }),
    [
      settings,
      workoutLogs,
      sleepLogs,
      foodLogs,
      skincareLogs,
      worldState.streakDay,
      today,
    ]
  );

  const hasAiConfigured =
    settings.aiProvider === 'ollama' ||
    Boolean(settings.geminiApiKey.trim()) ||
    Boolean(import.meta.env.VITE_GEMINI_API_KEY);

  // Productivity SVG ring math
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (Math.min(100, Math.max(0, productivityScore)) / 100) * ringCircumference;

  const toggleHabitToday = async (habit: Habit) => {
    const nextDone = !habit.completions[today];
    const completions = { ...habit.completions, [today]: nextDone };
    let streak = 0;
    const now = new Date();
    for (let i = 0; i < 60; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toLocalDateStr(d);
      if (completions[key]) streak++;
      else if (i > 0) break;
    }
    await db.habits.put({
      ...habit,
      completions,
      streak,
      bestStreak: Math.max(habit.bestStreak, streak),
    });
    await syncDayRecord(today);
  };

  const handleAddHabit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newHabitName.trim()) return;
    await db.habits.put({
      id: createId('hab'),
      name: newHabitName.trim(),
      category: newHabitCat,
      targetFrequency: 'daily',
      targetPerWeek: 7,
      unit: 'check',
      streak: 0,
      bestStreak: 0,
      completions: {},
      createdAt: new Date().toISOString(),
    });
    setNewHabitName('');
    setShowAddHabit(false);
    await syncDayRecord(today);
  };

  const handleAddGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;
    await db.goals.put({
      id: createId('gol'),
      title: newGoalTitle.trim(),
      category: 'Personal',
      horizon: 'quarterly',
      targetValue: Math.max(1, Number(newGoalTarget) || 100),
      currentValue: 0,
      unit: newGoalUnit.trim() || 'pts',
      deadline: today,
      status: 'active',
      milestones: [],
      createdAt: new Date().toISOString(),
    });
    setNewGoalTitle('');
    setShowAddGoal(false);
  };

  const toggleTaskDone = async (task: Task) => {
    const isDone = task.status === 'completed';
    const nowIso = new Date().toISOString();
    await db.tasks.put({
      ...task,
      status: isDone ? 'pending' : 'completed',
      completionPercent: isDone ? 0 : 100,
      timerStartedAt: null,
      updatedAt: nowIso,
      history: [
        ...task.history,
        {
          timestamp: nowIso,
          action: isDone ? 'reopened' : 'completed',
          detail: 'Toggled from Command Dashboard',
        },
      ],
    });
    await syncDayRecord(today);
    if (!isDone) {
      await recordTaskCompletionForWorld(task.date, task.title);
    }
  };

  const handleGenerateInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const text = await generateAiAnalysis(
        'dashboard_insight',
        {
          date: today,
          productivityScore,
          tasksDone,
          tasksPending,
          missedTasksTotal: missedCount,
          habitPct,
          todayStudyMin,
          studyTargetMin: settings.dailyStudyTargetMin,
          latestSleepHours: latestSleep
            ? (latestSleep.durationMin / 60).toFixed(1)
            : 'N/A',
          todayCalories,
          todayProtein,
          rollingConsistency,
          evolutionDay,
          era: currentEra.name,
          worldStreakDay: worldState.streakDay,
        },
        settings
      );
      setAiInsight(text);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to reach AI provider.');
    } finally {
      setAiLoading(false);
    }
  };

  const calPct = Math.min(
    100,
    Math.round((todayCalories / Math.max(1, settings.dailyCalorieTarget)) * 100)
  );
  const proPct = Math.min(
    100,
    Math.round((todayProtein / Math.max(1, settings.dailyProteinTarget)) * 100)
  );

  return (
    <div className="space-y-5">
      {/* Row 1: Hero Bento Trio — Productivity Ring, Live 3D World Card, AI Daily Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 1. Today's Execution + Radial Productivity Ring */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 flex items-center gap-5">
          <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
              <defs>
                <linearGradient id="prodRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke="#1E293B"
                strokeWidth="10"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke="url(#prodRingGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-xl font-bold text-slate-50 tabular-nums">
                {productivityScore}%
              </span>
              <span className="text-[10px] text-slate-400">Productivity</span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs text-slate-400">Today&apos;s Execution</p>
            <p className="font-display text-xl font-bold text-slate-50 tabular-nums">
              {tasksDone} Done · {tasksPending} Open
            </p>
            <div className="space-y-0.5 text-xs font-mono tabular-nums">
              <p className="text-slate-400">
                14-day Consistency:{' '}
                <span className="text-cyan-400 font-semibold">{rollingConsistency}%</span>
              </p>
              <p className="text-slate-400">
                Habits today:{' '}
                <span className="text-emerald-400 font-semibold">{habitPct}%</span>
                {missedCount > 0 && (
                  <span className="text-rose-400"> · {missedCount} missed</span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-violet-200"
            >
              Manage tasks <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 2. Live 3D Living World Card */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex flex-col justify-between gap-3">
          <div className="relative h-32 w-full rounded-lg border border-slate-800 bg-[#060A14] overflow-hidden">
            <World3DCanvas
              worldDay={worldState.streakDay}
              todayTasksDone={tasksDone}
              vitality={vitality}
              cameraPreset="overview"
            />
            <div className="pointer-events-none absolute top-2 left-2 rounded-md border border-slate-700/80 bg-[#070B14]/90 px-2.5 py-1 text-[11px] font-mono text-slate-200 tabular-nums">
              World Day {worldState.streakDay}/365 · {worldBiome.name}
            </div>
            <div
              className={`pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-mono ${
                worldSecuredToday
                  ? 'border-emerald-500/40 bg-[#070B14]/90 text-emerald-300'
                  : 'border-amber-500/40 bg-[#070B14]/90 text-amber-300'
              }`}
            >
              {worldSecuredToday ? (
                <>
                  <Unlock className="h-3 w-3" />
                  Active
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" />
                  Pending
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-300 truncate">
                {worldSecuredToday
                  ? `Streak secured today · Vitality ${vitality.overallScore}%`
                  : 'Complete a task today to grow; Health fuels wildlife'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('evolution')}
                className="inline-flex items-center gap-1 rounded-md border border-violet-500/35 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/25 whitespace-nowrap shrink-0"
              >
                3D World <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums">
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className={`rounded border px-2 py-1 text-left truncate transition-colors ${
                  tasksDone > 0
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-400 hover:border-slate-600'
                }`}
              >
                {tasksDone > 0 ? '✓' : '○'} Tasks ({tasksDone}/{todayTasks.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('health')}
                className={`rounded border px-2 py-1 text-left truncate transition-colors ${
                  todayWorkoutMin > 0 || latestSleep
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-400 hover:border-slate-600'
                }`}
              >
                {todayWorkoutMin > 0 ? '✓' : '○'} Health
              </button>
              <button
                type="button"
                onClick={() => onNavigate('health')}
                className={`rounded border px-2 py-1 text-left truncate transition-colors ${
                  skincareDoneToday
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-400 hover:border-slate-600'
                }`}
              >
                {skincareDoneToday ? '✓' : '○'} Skincare
              </button>
            </div>
          </div>
        </div>

        {/* 3. AI Daily Insights Card */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-400" />
              <h2 className="font-display text-sm font-semibold text-slate-100">
                AI Daily Insights
              </h2>
            </div>
            {hasAiConfigured && (
              <button
                type="button"
                onClick={handleGenerateInsights}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${aiLoading ? 'animate-spin' : ''}`} />
                {aiLoading ? 'Analyzing...' : 'Refresh'}
              </button>
            )}
          </div>

          {!hasAiConfigured && !aiInsight ? (
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Add an API key in Settings (or switch to local Ollama) to unlock daily AI telemetry insights.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 transition-colors"
              >
                <SettingsIcon className="h-3.5 w-3.5" />
                Open Settings
              </button>
            </div>
          ) : aiError ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1.5">
              <p>{aiError}</p>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="font-medium text-cyan-300 underline"
              >
                Check AI Settings
              </button>
            </div>
          ) : aiInsight ? (
            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
              {aiInsight}
            </p>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-2 text-xs text-slate-300">
              <p>
                Day {evolutionDay} · {currentEra.name}. Click Refresh to synthesize today&apos;s tasks, habits, sleep, and learning data.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-medium"
              >
                Open AI Assistant <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-cyan-400 hover:text-cyan-300 font-sans font-medium"
            >
              Natural-Language Logger →
            </button>
            <span>{settings.aiProvider.toUpperCase()}</span>
          </div>
        </div>
      </section>

      {/* Row 2: 4-Column Telemetry Snapshot Strip (Learning, Sleep, Fitness, Nutrition) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('learning')}
          className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Learning This Week</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-50 tabular-nums">
              {formatHoursDecimal(weekStudyMin)} hrs
            </p>
            <p className="mt-1 text-xs text-cyan-400 font-mono tabular-nums truncate">
              {weekSessions.length} focused session{weekSessions.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg border border-cyan-500/30 bg-cyan-500/10 flex items-center justify-center shrink-0">
            <BookOpen className="h-4 w-4 text-cyan-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex items-center justify-between gap-3 text-left hover:border-violet-500/40 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Latest Sleep</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-50 tabular-nums">
              {latestSleep ? formatMinutes(latestSleep.durationMin) : 'No log'}
            </p>
            <p className="mt-1 text-xs text-violet-400 font-mono tabular-nums truncate">
              {latestSleep
                ? `${latestSleep.bedtime} → ${latestSleep.wakeTime} (Q${latestSleep.quality}/5)`
                : 'Log sleep'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg border border-violet-500/30 bg-violet-500/10 flex items-center justify-center shrink-0">
            <Moon className="h-4 w-4 text-violet-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex items-center justify-between gap-3 text-left hover:border-emerald-500/40 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Fitness Snapshot</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-50 tabular-nums">
              {todayWorkoutMin > 0
                ? formatMinutes(todayWorkoutMin)
                : latestWeight
                  ? `${latestWeight.weightKg} kg`
                  : '—'}
            </p>
            <p className="mt-1 text-xs text-emerald-400 font-mono tabular-nums truncate">
              {weekWorkoutsCount} workout{weekWorkoutsCount === 1 ? '' : 's'} in last 7 days
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center shrink-0">
            <Dumbbell className="h-4 w-4 text-emerald-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex items-center justify-between gap-3 text-left hover:border-amber-500/40 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Nutrition Today</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-50 tabular-nums">
              {todayCalories} kcal
            </p>
            <p className="mt-1 text-xs text-amber-300 font-mono tabular-nums truncate">
              {todayProtein}g / {settings.dailyProteinTarget}g protein
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
            <Utensils className="h-4 w-4 text-amber-400" />
          </div>
        </button>
      </section>

      {/* Row 3: 2-Column Main Workspace (Timeline + Body/Journal on Left, Habits + Goals + Evolution on Right) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Today's Timeline + Health/Nutrition/Skincare Details + Journal */}
        <div className="lg:col-span-7 space-y-5">
          {/* Today's Timeline with Inline Play/Stop Timer */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/70">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Today&apos;s Timeline
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Priority-weighted blocks · Click play to track live time
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('tomorrow')}
                  className="rounded-lg border border-slate-700 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Tomorrow Protocol
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25 transition-colors whitespace-nowrap"
                >
                  + Task
                </button>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-800/60">
              {todayTasks.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-slate-400">
                    No tasks scheduled for today.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="mt-3 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Create Today&apos;s First Task
                  </button>
                </div>
              ) : (
                todayTasks.map((task) => {
                  const done = task.status === 'completed';
                  const running = Boolean(task.timerStartedAt);
                  const priorityShort =
                    task.priority === 'critical'
                      ? 'P1'
                      : task.priority === 'high'
                        ? 'P2'
                        : task.priority === 'medium'
                          ? 'P3'
                          : 'P4';
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleTaskDone(task)}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            done
                              ? 'border-emerald-500 bg-emerald-500/25 text-emerald-300'
                              : 'border-slate-600 hover:border-cyan-400 text-transparent'
                          }`}
                          aria-label={`Toggle ${task.title}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              done ? 'line-through text-slate-400' : 'text-slate-100'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums truncate">
                            {task.scheduledStart || 'Anytime'} · {task.category} ·{' '}
                            {priorityShort} · {task.actualDurationMin}/
                            {task.plannedDurationMin}m ({task.completionPercent}%)
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {running ? (
                          <button
                            type="button"
                            onClick={() => onStopTimer(task)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                            aria-label={`Pause timer for ${task.title}`}
                          >
                            <Pause className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onStartTimer(task)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#07090E] text-slate-300 hover:border-cyan-400 hover:text-cyan-300"
                            aria-label={`Start timer for ${task.title}`}
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Health, Macros, Body & Journal Two-Card Subrow */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Macros, Body Weight & Skincare Widget */}
            <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  Body, Macros &amp; Skincare
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('health')}
                  className="text-xs text-cyan-400 hover:text-cyan-300"
                >
                  Open Health →
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <div className="flex justify-between text-slate-400 font-mono tabular-nums mb-1">
                    <span>Calories</span>
                    <span>
                      {todayCalories} / {settings.dailyCalorieTarget} kcal ({calPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{ width: `${calPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-slate-400 font-mono tabular-nums mb-1">
                    <span>Protein</span>
                    <span>
                      {todayProtein} / {settings.dailyProteinTarget} g ({proPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${proPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/70 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block">Weight</span>
                  <span className="text-slate-200 font-semibold">
                    {latestWeight ? `${latestWeight.weightKg} kg` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Carbs / Fat</span>
                  <span className="text-slate-200 font-semibold">
                    {todayCarbs}g / {todayFat}g
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Skincare</span>
                  <span
                    className={
                      skincareDoneToday ? 'text-emerald-300 font-semibold' : 'text-slate-400'
                    }
                  >
                    {todaySkincareAm && todaySkincarePm
                      ? 'AM + PM'
                      : todaySkincareAm
                        ? 'AM Done'
                        : todaySkincarePm
                          ? 'PM Done'
                          : 'Pending'}
                  </span>
                </div>
              </div>
            </div>

            {/* Journal & Evolution Era Summary Widget */}
            <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <PenLine className="h-4 w-4 text-sky-400" />
                    Journal &amp; Reflection
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('journal')}
                    className="text-xs text-cyan-400 hover:text-cyan-300"
                  >
                    Open Journal →
                  </button>
                </div>

                {latestJournal ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-100 truncate">
                      {latestJournal.title}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {latestJournal.date} · mood: {latestJournal.mood}
                    </p>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {latestJournal.reflection || latestJournal.content}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-2">
                    No journal entries yet. Record reflections, daily events, and milestones.
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-cyan-400" />
                  Era {currentEra.id}/12 · {richness.label}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-cyan-400 hover:text-cyan-300 font-sans font-medium"
                >
                  Analytics →
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Daily Habits (+ Add), Active Goals (+ Add), Study & Streak Summary */}
        <div className="lg:col-span-5 space-y-5">
          {/* Daily Habits */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Daily Habits
              </h2>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-emerald-400 tabular-nums">
                  {habitsDoneToday} / {habits.length} today
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddHabit((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#07090E] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>

            {showAddHabit && (
              <form
                onSubmit={handleAddHabit}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-[#07090E] p-2.5"
              >
                <input
                  type="text"
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  placeholder="Habit name..."
                  className="flex-1 min-w-[140px] rounded border border-slate-700 bg-[#0C1018] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
                <select
                  value={newHabitCat}
                  onChange={(e) => setNewHabitCat(e.target.value as Habit['category'])}
                  className="rounded border border-slate-700 bg-[#0C1018] px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="Focus">Focus</option>
                  <option value="Health">Health</option>
                  <option value="Learning">Learning</option>
                  <option value="Mindset">Mindset</option>
                  <option value="Skincare">Skincare</option>
                </select>
                <button
                  type="submit"
                  className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Save
                </button>
              </form>
            )}

            {habits.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-5">
                No habits tracked yet. Click Add to start your first daily habit.
              </p>
            ) : (
              <div className="space-y-2.5">
                {habits.map((habit) => {
                  const doneToday = Boolean(habit.completions[today]);
                  return (
                    <div
                      key={habit.id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => toggleHabitToday(habit)}
                        className="flex items-center gap-2.5 min-w-0 text-left group"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            doneToday
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                              : 'border-slate-700 group-hover:border-slate-500 text-transparent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <span className="block text-xs font-medium text-slate-200 truncate">
                            {habit.name}
                          </span>
                          <span className="block text-[11px] text-slate-500 font-mono tabular-nums">
                            {habit.streak}d streak · best {habit.bestStreak}d
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {last7Dates.map((d) => {
                          const ok = Boolean(habit.completions[d]);
                          return (
                            <span
                              key={d}
                              title={`${d}: ${ok ? 'Done' : 'Missed'}`}
                              className={`h-3 w-3 rounded-[2px] border ${
                                ok
                                  ? 'bg-cyan-500/75 border-cyan-400/80'
                                  : d === today
                                    ? 'bg-slate-800 border-slate-600'
                                    : 'bg-slate-900 border-slate-800'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Goals */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Active Goals
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {activeGoals.length} tracked
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddGoal((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#07090E] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>

            {showAddGoal && (
              <form
                onSubmit={handleAddGoal}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-[#07090E] p-2.5"
              >
                <input
                  type="text"
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  placeholder="Goal title..."
                  className="flex-1 min-w-[140px] rounded border border-slate-700 bg-[#0C1018] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="number"
                  value={newGoalTarget}
                  onChange={(e) => setNewGoalTarget(Number(e.target.value))}
                  className="w-20 rounded border border-slate-700 bg-[#0C1018] px-2 py-1.5 text-xs font-mono text-slate-100"
                  aria-label="Goal target value"
                />
                <input
                  type="text"
                  value={newGoalUnit}
                  onChange={(e) => setNewGoalUnit(e.target.value)}
                  placeholder="unit"
                  className="w-16 rounded border border-slate-700 bg-[#0C1018] px-2 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="submit"
                  className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Save
                </button>
              </form>
            )}

            {activeGoals.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-5">
                No active goals yet. Click Add to define your first target.
              </p>
            ) : (
              <div className="space-y-3">
                {activeGoals.slice(0, 4).map((goal) => {
                  const pct =
                    goal.category === 'Health' && goal.unit === 'kg'
                      ? Math.min(
                          100,
                          Math.max(
                            10,
                            Math.round((goal.targetValue / Math.max(1, goal.currentValue)) * 100)
                          )
                        )
                      : Math.min(
                          100,
                          Math.round((goal.currentValue / Math.max(1, goal.targetValue)) * 100)
                        );
                  return (
                    <div key={goal.id}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-200 truncate">
                          {goal.title}
                        </span>
                        <span className="font-mono text-slate-400 tabular-nums shrink-0">
                          {goal.currentValue}/{goal.targetValue} {goal.unit}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cyan-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Learning Progress & Streak Telemetry Card */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                Daily Study &amp; World Summary
              </h2>
              <span className="font-mono text-xs text-cyan-300 tabular-nums">
                Best Streak {worldState.bestStreakDay}d
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums pt-1">
              <div>
                <span className="text-slate-500 block">Study Today</span>
                <span className="text-slate-100 font-semibold">
                  {formatMinutes(todayStudyMin)} / {formatMinutes(settings.dailyStudyTargetMin)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">World Streak</span>
                <span className="text-emerald-400 font-semibold">
                  Day {worldState.streakDay} / 365
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Tasks Logged</span>
                <span className="text-slate-100 font-semibold">
                  {worldState.totalTasksCompleted} total
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Row 4: Streak Pie Diagram, Trajectory Chart & 14-Day Continuity Chain */}
      <StreakDiagramCard
        worldState={worldState}
        dayRecords={dayRecords}
        tasks={tasks}
        habits={habits}
        onNavigate={onNavigate}
      />
    </div>
  );
}
