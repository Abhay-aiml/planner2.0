import { AppSettings, DayRecord } from '../types/genesis';
import { toLocalDateStr } from '../utils/date';
import { getCalendarEvolutionDay } from '../utils/evolution';
import { getDefaultWorldState, reconcileWorldStreak } from '../utils/worldProgression';
import { db } from './database';

export function getDefaultSettings(todayStr: string = toLocalDateStr()): AppSettings {
  return {
    id: 'config',
    userName: 'Explorer',
    aiProvider: 'gemini',
    geminiApiKey: '',
    geminiModel: 'gemini-4-hydrogen',
    ollamaEndpoint: 'http://localhost:11434',
    ollamaModel: 'llama3.2',
    evolutionStartDate: todayStr,
    notificationsEnabled: false,
    dailyCalorieTarget: 2200,
    dailyProteinTarget: 150,
    dailyStudyTargetMin: 120,
  };
}

/**
 * Recomputes and stores a DayRecord for a given date from all logged entities.
 */
export async function syncDayRecord(dateStr: string): Promise<DayRecord> {
  const [tasks, habits, studies, sleeps, workouts, foods, settings] = await Promise.all([
    db.tasks.where('date').equals(dateStr).toArray(),
    db.habits.toArray(),
    db.studySessions.where('date').equals(dateStr).toArray(),
    db.sleepLogs.where('date').equals(dateStr).toArray(),
    db.workoutLogs.where('date').equals(dateStr).toArray(),
    db.foodLogs.where('date').equals(dateStr).toArray(),
    db.settings.get('config'),
  ]);

  const tasksPlanned = tasks.length;
  const tasksCompleted = tasks.filter((t) => t.status === 'completed').length;
  const taskProgressSum = tasks.reduce(
    (sum, t) => sum + (t.status === 'completed' ? 100 : t.completionPercent || 0),
    0
  );
  const taskScore = tasksPlanned > 0 ? taskProgressSum / tasksPlanned : 0;

  const habitsCompleted = habits.filter((h) => h.completions?.[dateStr]).length;
  const habitCompletionRate =
    habits.length > 0 ? Math.round((habitsCompleted / habits.length) * 100) : 0;

  const studyMinutes = studies.reduce((s, x) => s + x.durationMin, 0);
  const sleepMinutes = sleeps.reduce((s, x) => s + x.durationMin, 0);
  const workoutMinutes = workouts.reduce((s, x) => s + x.durationMin, 0);
  const calories = foods.reduce((s, x) => s + x.calories, 0);

  const studyTarget = settings?.dailyStudyTargetMin || 120;
  const studyScore = Math.min(100, (studyMinutes / studyTarget) * 100);
  const healthScore = Math.min(
    100,
    (sleepMinutes >= 420 ? 55 : (sleepMinutes / 420) * 55) +
      (workoutMinutes >= 30 ? 45 : (workoutMinutes / 30) * 45)
  );

  const productivityScore = Math.round(
    taskScore * 0.45 + habitCompletionRate * 0.3 + studyScore * 0.15 + healthScore * 0.1
  );

  const consistencyScore = Math.round(
    habitCompletionRate * 0.45 + taskScore * 0.35 + (studyMinutes > 0 ? 20 : 0)
  );

  const startDate = settings?.evolutionStartDate || dateStr;
  const evolutionDay = getCalendarEvolutionDay(startDate, dateStr);

  const record: DayRecord = {
    date: dateStr,
    productivityScore: Math.max(0, Math.min(100, productivityScore)),
    tasksCompleted,
    tasksPlanned,
    habitCompletionRate,
    studyMinutes,
    sleepMinutes,
    workoutMinutes,
    calories,
    consistencyScore: Math.max(0, Math.min(100, consistencyScore)),
    evolutionDay,
  };

  await db.dayRecords.put(record);
  return record;
}

/**
 * Marks past pending/in_progress tasks as 'missed' so missed-task tracking works automatically.
 */
export async function reconcileMissedTasks(
  todayStr: string = toLocalDateStr()
): Promise<number> {
  const allTasks = await db.tasks.toArray();
  const overdue = allTasks.filter(
    (t) =>
      t.date < todayStr &&
      (t.status === 'pending' || t.status === 'in_progress')
  );
  if (overdue.length === 0) return 0;

  const now = new Date().toISOString();
  await db.tasks.bulkPut(
    overdue.map((t) => ({
      ...t,
      status: 'missed',
      timerStartedAt: null,
      updatedAt: now,
      history: [
        ...t.history,
        {
          timestamp: now,
          action: 'marked_missed',
          detail: `Unfinished past scheduled date (${t.date})`,
        },
      ],
    }))
  );
  return overdue.length;
}

/**
 * Initializes clean, empty local IndexedDB tables (zero dummy data) and
 * reconciles missed tasks + WorldCollapse streak check on app load.
 */
export async function ensureSeeded(forceReset: boolean = false): Promise<{
  collapsedNow: boolean;
  collapseReason: string | null;
}> {
  const today = toLocalDateStr();

  if (forceReset) {
    await Promise.all([
      db.tasks.clear(),
      db.habits.clear(),
      db.studySessions.clear(),
      db.journalEntries.clear(),
      db.sleepLogs.clear(),
      db.workoutLogs.clear(),
      db.weightLogs.clear(),
      db.foodLogs.clear(),
      db.skincareLogs.clear(),
      db.dayRecords.clear(),
      db.goals.clear(),
      db.settings.clear(),
      db.aiMessages.clear(),
      db.worldState.clear(),
    ]);
  }

  const existingSettings = await db.settings.get('config');
  if (!existingSettings) {
    await db.settings.put(getDefaultSettings(today));
  }

  const existingWorld = await db.worldState.get('primary');
  if (!existingWorld) {
    await db.worldState.put(getDefaultWorldState());
  }

  await reconcileMissedTasks(today);
  const worldResult = await reconcileWorldStreak(today);
  return {
    collapsedNow: worldResult.collapsedNow,
    collapseReason: worldResult.collapseReason,
  };
}
