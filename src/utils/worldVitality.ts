import {
  AppSettings,
  FoodLog,
  SkincareLog,
  SleepLog,
  WorkoutLog,
} from '../types/genesis';
import { getLastNDates, toLocalDateStr } from './date';

export interface WorldHealthVitality {
  overallScore: number; // 0..100
  todayWorkoutMin: number;
  weekWorkoutsCount: number;
  latestSleepHours: number;
  nutritionProgressPct: number; // 0..100
  skincareDoneToday: boolean;
  sanctuaryFlamesLit: boolean;
  spiritDeerActive: boolean;
  butterfliesActive: boolean;
  harvestFruitsCount: number; // 0..6
}

export function computeWorldHealthVitality(params: {
  settings: AppSettings;
  workoutLogs: WorkoutLog[];
  sleepLogs: SleepLog[];
  foodLogs: FoodLog[];
  skincareLogs: SkincareLog[];
  worldDay: number;
  todayStr?: string;
}): WorldHealthVitality {
  const today = params.todayStr || toLocalDateStr();
  const last7 = new Set(getLastNDates(7, today));

  const todayWorkoutMin = params.workoutLogs
    .filter((w) => w.date === today)
    .reduce((sum, w) => sum + w.durationMin, 0);

  const weekWorkoutsCount = params.workoutLogs.filter((w) =>
    last7.has(w.date)
  ).length;

  const latestSleep = [...params.sleepLogs].sort((a, b) =>
    b.date.localeCompare(a.date)
  )[0];
  const latestSleepHours = latestSleep
    ? Math.round((latestSleep.durationMin / 60) * 10) / 10
    : 0;

  const todayFoods = params.foodLogs.filter((f) => f.date === today);
  const todayCalories = todayFoods.reduce((s, f) => s + f.calories, 0);
  const todayProtein = todayFoods.reduce((s, f) => s + f.proteinG, 0);
  const calRatio = Math.min(
    1,
    todayCalories / Math.max(1200, params.settings.dailyCalorieTarget || 2200)
  );
  const proRatio = Math.min(
    1,
    todayProtein / Math.max(60, params.settings.dailyProteinTarget || 140)
  );
  const nutritionProgressPct = Math.round(((calRatio + proRatio) / 2) * 100);

  const skincareDoneToday = params.skincareLogs.some(
    (s) => s.date === today && s.completed
  );

  // Composite real-data score (0..100)
  const workoutScore = Math.min(35, todayWorkoutMin > 0 ? 25 + Math.min(10, todayWorkoutMin / 6) : Math.min(20, weekWorkoutsCount * 5));
  const sleepScore = latestSleepHours >= 7 ? 25 : Math.round((latestSleepHours / 7) * 25);
  const nutritionScore = Math.round((nutritionProgressPct / 100) * 25);
  const careScore = skincareDoneToday ? 15 : 0;

  const overallScore = Math.min(
    100,
    Math.round(workoutScore + sleepScore + nutritionScore + careScore)
  );

  return {
    overallScore,
    todayWorkoutMin,
    weekWorkoutsCount,
    latestSleepHours,
    nutritionProgressPct,
    skincareDoneToday,
    sanctuaryFlamesLit: params.worldDay >= 4 && (todayWorkoutMin > 0 || weekWorkoutsCount >= 2),
    spiritDeerActive: params.worldDay >= 10 && (overallScore >= 40 || weekWorkoutsCount >= 1),
    butterfliesActive: params.worldDay >= 6 && (skincareDoneToday || latestSleepHours >= 6.5),
    harvestFruitsCount:
      params.worldDay >= 13
        ? Math.min(6, Math.max(1, Math.round((nutritionProgressPct / 100) * 6)))
        : 0,
  };
}
