import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  HeartPulse,
  Lock,
  Moon,
  Sparkles,
  Unlock,
  Utensils,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CameraPreset,
  World3DCanvas,
  WorldLandmarkInfo,
} from '../components/World3DCanvas';
import {
  AppRoute,
  AppSettings,
  DayRecord,
  FoodLog,
  SkincareLog,
  SleepLog,
  WorkoutLog,
  WorldProgressionState,
} from '../types/genesis';
import { toLocalDateStr } from '../utils/date';
import {
  WORLD_BIOME_STAGES,
  detectMissedDayFromRecords,
  getBiomeForWorldDay,
  getNextBiomeStage,
  reconcileWorldStreak,
} from '../utils/worldProgression';
import { computeWorldHealthVitality } from '../utils/worldVitality';

interface EvolutionAtlasPageProps {
  settings: AppSettings;
  worldState: WorldProgressionState;
  dayRecords: DayRecord[];
  todayTasksDone: number;
  workoutLogs: WorkoutLog[];
  sleepLogs: SleepLog[];
  foodLogs: FoodLog[];
  skincareLogs: SkincareLog[];
  collapseEvent: { triggerKey: number; reason: string } | null;
  onDismissCollapse: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function EvolutionAtlasPage({
  settings,
  worldState,
  dayRecords,
  todayTasksDone,
  workoutLogs,
  sleepLogs,
  foodLogs,
  skincareLogs,
  collapseEvent,
  onDismissCollapse,
  onNavigate,
}: EvolutionAtlasPageProps) {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [dockOpen, setDockOpen] = useState(true);
  const [selectedLandmark, setSelectedLandmark] =
    useState<WorldLandmarkInfo | null>(null);
  const [localCollapseState, setLocalCollapseState] = useState<{
    active: boolean;
    triggerKey: number;
    reason: string | null;
  }>({
    active: Boolean(collapseEvent),
    triggerKey: collapseEvent?.triggerKey ?? 0,
    reason: collapseEvent?.reason ?? null,
  });

  const today = toLocalDateStr();
  const liveDay = worldState.streakDay;
  const activeBiome = getBiomeForWorldDay(liveDay);
  const nextBiome = getNextBiomeStage(liveDay);
  const securedToday = worldState.lastCompletedDate === today && liveDay > 0;
  const daysToNextBiome = nextBiome ? Math.max(1, nextBiome.dayStart - liveDay) : 0;

  // Sync app-load collapse signal into WorldCollapse visual state
  useEffect(() => {
    if (collapseEvent) {
      setLocalCollapseState({
        active: true,
        triggerKey: collapseEvent.triggerKey,
        reason: collapseEvent.reason,
      });
    }
  }, [collapseEvent]);

  // WorldCollapse guard inside EvolutionAtlas: inspect dayRecords & reset streak to 0 on missed day
  useEffect(() => {
    if (worldState.streakDay <= 0) return;
    const missedCheck = detectMissedDayFromRecords(dayRecords, worldState, today);
    if (missedCheck.missed) {
      void reconcileWorldStreak(today).then((res) => {
        if (res.collapsedNow) {
          setLocalCollapseState({
            active: true,
            triggerKey: Date.now(),
            reason:
              res.collapseReason ||
              'Missed daily execution detected in DayRecords. Foliage withered and world reset to Day 0.',
          });
        }
      });
    }
  }, [dayRecords, worldState, today]);

  const vitality = useMemo(
    () =>
      computeWorldHealthVitality({
        settings,
        workoutLogs,
        sleepLogs,
        foodLogs,
        skincareLogs,
        worldDay: liveDay,
        todayStr: today,
      }),
    [settings, workoutLogs, sleepLogs, foodLogs, skincareLogs, liveDay, today]
  );

  const showCollapseBanner = localCollapseState.active && localCollapseState.reason;

  return (
    <div className="space-y-6">
      {/* 100% Unobstructed 3D World Viewport + Non-Editable Meaningful HUD + Collapsible Camera Dock */}
      <div className="relative h-[calc(100vh-11rem)] min-h-[540px] w-full rounded-xl border border-slate-800/90 bg-[#060A14] overflow-hidden">
        <World3DCanvas
          worldDay={liveDay}
          todayTasksDone={todayTasksDone}
          vitality={vitality}
          cameraPreset={cameraPreset}
          collapseActive={localCollapseState.active}
          collapseTriggerKey={localCollapseState.triggerKey}
          onSelectLandmark={setSelectedLandmark}
        />

        {/* Top-Center WorldCollapse Alert Overlay (shown when missed DayRecord collapses the world) */}
        {showCollapseBanner && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 w-[min(480px,92%)] rounded-lg border border-rose-500/45 bg-[#12090D]/95 px-4 py-3 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-display font-semibold text-rose-200">
                    World Collapse — Streak Reset to Day 0
                  </p>
                  <p className="text-rose-200/80 mt-0.5 leading-relaxed">
                    {localCollapseState.reason}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalCollapseState((prev) => ({ ...prev, active: false }));
                  onDismissCollapse();
                }}
                className="text-rose-300/80 hover:text-white shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Top-Left Meaningful Status HUD (solid/rgba surface, no backdrop-blur over WebGL) */}
        <div className="pointer-events-auto absolute top-4 left-4 max-w-sm rounded-lg border border-slate-800 bg-[#070B14]/90 px-4 py-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span
              className={
                liveDay === 0
                  ? 'text-rose-400 font-semibold'
                  : 'text-emerald-400 font-semibold'
              }
            >
              STREAK DAY {liveDay} / 365
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">Best {worldState.bestStreakDay}d</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300">Vitality {vitality.overallScore}%</span>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-50 leading-snug">
              {activeBiome.name}
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {activeBiome.summary}
            </p>
          </div>

          {/* Today's Task-Driven Streak Meaning */}
          <div className="pt-2 border-t border-slate-800/90 space-y-1.5">
            {securedToday ? (
              <div className="flex items-start gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>
                  Today secured ·{' '}
                  <span className="font-mono tabular-nums">
                    {todayTasksDone}
                  </span>{' '}
                  task{todayTasksDone === 1 ? '' : 's'} blooming as luminous lotus
                  on the brook.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-amber-200/95 leading-relaxed">
                  {liveDay === 0
                    ? 'World dormant. Complete 1 daily task today to plant your first Seed (Day 1).'
                    : `Complete 1 daily task today to grow to Day ${Math.min(365, liveDay + 1)} — missing a full day triggers World Collapse.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Open Today&apos;s Tasks
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('health')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 transition-colors"
                  >
                    <HeartPulse className="h-3.5 w-3.5 text-amber-400" />
                    Log Health
                  </button>
                </div>
              </div>
            )}

            {nextBiome && (
              <p className="font-mono text-[11px] text-cyan-300/90 tabular-nums">
                Next Discovery: {nextBiome.name} in {daysToNextBiome} day
                {daysToNextBiome === 1 ? '' : 's'} (Day {nextBiome.dayStart})
              </p>
            )}
          </div>
        </div>

        {/* Top-Right Selected 3D Landmark / Character Inspector */}
        {selectedLandmark && (
          <div className="absolute top-4 right-4 max-w-xs rounded-lg border border-cyan-500/35 bg-[#070B14]/92 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="font-display font-semibold text-cyan-300">
                {selectedLandmark.name}
              </span>
              <button
                type="button"
                onClick={() => setSelectedLandmark(null)}
                className="text-slate-400 hover:text-slate-100"
              >
                Close
              </button>
            </div>
            <p className="mt-1 text-slate-300 leading-relaxed">
              {selectedLandmark.description}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
              Discovered Day {selectedLandmark.unlockDay}
            </p>
          </div>
        )}

        {/* Collapsible Read-Only Camera Dock */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(780px,94%)] flex flex-col items-center">
          <button
            type="button"
            onClick={() => setDockOpen((o) => !o)}
            className="mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0A0F1A]/95 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Hide Controls
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Show World Controls
              </>
            )}
          </button>

          {dockOpen && (
            <div className="w-full rounded-xl border border-slate-800 bg-[#090E19]/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              {/* Camera Presets */}
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#060910] p-1">
                {(
                  [
                    ['overview', 'Overview'],
                    ['canopy', 'Canopy'],
                    ['forest', 'Brook & Bridge'],
                    ['sky', 'Sky Islands'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCameraPreset(id)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      cameraPreset === id
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Non-editable Progression Lock Readout */}
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                <Lock className="h-3.5 w-3.5 text-emerald-400/80 shrink-0" />
                <span>
                  Click Characters or Landmarks to Inspect · {worldState.totalTasksCompleted} Tasks Sustained
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Living Valley Vitality: How Health & Fitness Fuels Characters & Nature */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-100 flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Living Valley Vitality &amp; Animated Wildlife
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Every character, brazier flame, harvest fruit, and spirit butterfly reacts automatically to your real Tasks, Workouts, Sleep, Nutrition, and Skincare logs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('health')}
            className="rounded-lg border border-slate-700 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-cyan-300 hover:border-cyan-400/60 transition-colors"
          >
            Open Health &amp; Fitness
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-amber-400" />
                Workouts &amp; Training
              </span>
              <span className="font-mono text-amber-300 tabular-nums">
                {vitality.todayWorkoutMin > 0
                  ? `${vitality.todayWorkoutMin}m today`
                  : `${vitality.weekWorkoutsCount} in 7d`}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-100">
              {vitality.sanctuaryFlamesLit
                ? 'Sanctuary Braziers & Keeper Core Lit'
                : 'Braziers Dormant — Log a workout'}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Workouts ignite the 4 stone braziers, speed the Keeper&apos;s golden stride, and summon the Guardian Spirit Stag.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Moon className="h-3.5 w-3.5 text-sky-400" />
                Sleep &amp; Recovery
              </span>
              <span className="font-mono text-sky-300 tabular-nums">
                {vitality.latestSleepHours}h latest
              </span>
            </div>
            <p className="text-xs font-medium text-slate-100">
              {vitality.latestSleepHours >= 7
                ? 'Starlit Valley Mist Cleared'
                : 'Recover 7h+ to clear twilight haze'}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Quality sleep clarifies valley mist and keeps the Guardian Stag &amp; Sky Birds circling peacefully.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Utensils className="h-3.5 w-3.5 text-emerald-400" />
                Nutrition &amp; Protein
              </span>
              <span className="font-mono text-emerald-300 tabular-nums">
                {vitality.nutritionProgressPct}% target
              </span>
            </div>
            <p className="text-xs font-medium text-slate-100">
              {vitality.harvestFruitsCount} / 6 Golden Harvest Fruits
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Logged meals ripen luminous golden fruits across the Mother Tree&apos;s sculpted branches.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                Skincare &amp; Dewlight
              </span>
              <span className="font-mono text-pink-300">
                {vitality.skincareDoneToday ? 'Done today' : 'Pending'}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-100">
              {vitality.butterfliesActive
                ? '12 Spirit Butterflies Fluttering'
                : 'Butterflies Resting'}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Daily AM/PM care &amp; restorative sleep awaken the Dewlight Butterflies over the wildflower meadow.
            </p>
          </div>
        </div>
      </div>

      {/* 365-Day World Discovery Stages (Strictly Non-Editable Milestone Codex) */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-100 flex items-center gap-2">
              <Compass className="h-4 w-4 text-cyan-400" />
              365-Day World Discovery Codex
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Progression cannot be edited manually. Each real day you complete a
              task advances this world +1 day and reveals new biomes, trees, and
              characters; missing a day triggers World Collapse back to Day 0.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Collapses recorded: {worldState.collapseCount}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {WORLD_BIOME_STAGES.map((stage) => {
            const unlocked = liveDay >= stage.dayStart && (stage.id > 0 || liveDay === 0);
            const current = liveDay >= stage.dayStart && liveDay <= stage.dayEnd;
            const daysRemaining = stage.dayStart - liveDay;

            return (
              <div
                key={stage.id}
                className={`rounded-lg border p-3.5 text-left transition-colors ${
                  current
                    ? 'border-cyan-400/80 bg-cyan-500/10'
                    : unlocked
                      ? 'border-emerald-500/35 bg-[#07090E]'
                      : 'border-slate-800/80 bg-[#07090E]/55 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-slate-400">
                    {stage.dayStart === 0
                      ? 'Day 0 (Collapse State)'
                      : `Days ${stage.dayStart}–${stage.dayEnd}`}
                  </span>
                  {current ? (
                    <span className="text-cyan-300 font-semibold">Active Era</span>
                  ) : stage.id === 0 && liveDay > 0 ? (
                    <span className="text-slate-500">Reset state</span>
                  ) : unlocked ? (
                    <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="h-3 w-3" />
                      {daysRemaining}d left
                    </span>
                  )}
                </div>
                <p className="mt-1 font-display text-sm font-semibold text-slate-100">
                  {stage.name}
                </p>
                <p className="text-[11px] text-cyan-300/90 mt-0.5">
                  Discovery: {stage.discovery}
                </p>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {stage.summary}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Earned Streak & Collapse Chronology */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3">
        <h3 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-400" />
          World Chronology
        </h3>
        {worldState.history.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            No world events recorded yet. Complete your first daily task to plant Day 1.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70 max-h-56 overflow-y-auto pr-1">
            {worldState.history.map((ev, idx) => (
              <div
                key={idx}
                className="py-2.5 flex items-center justify-between gap-4 text-xs"
              >
                <span
                  className={
                    ev.event === 'collapsed'
                      ? 'text-rose-300'
                      : ev.event === 'seeded'
                        ? 'text-amber-300'
                        : 'text-slate-200'
                  }
                >
                  {ev.detail}
                </span>
                <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                  {ev.date} · Day {ev.day}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
