import Dexie, { Table } from 'dexie';
import {
  AiChatMessage,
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

export class GenesisDatabase extends Dexie {
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  studySessions!: Table<StudySession, string>;
  journalEntries!: Table<JournalEntry, string>;
  sleepLogs!: Table<SleepLog, string>;
  workoutLogs!: Table<WorkoutLog, string>;
  weightLogs!: Table<WeightLog, string>;
  foodLogs!: Table<FoodLog, string>;
  skincareLogs!: Table<SkincareLog, string>;
  dayRecords!: Table<DayRecord, string>;
  goals!: Table<Goal, string>;
  settings!: Table<AppSettings, string>;
  aiMessages!: Table<AiChatMessage, string>;
  worldState!: Table<WorldProgressionState, string>;

  constructor() {
    super('GenesisLifeOS_v1');
    this.version(1).stores({
      tasks: 'id, date, status, category, priority, recurrence',
      habits: 'id, category, targetFrequency',
      studySessions: 'id, date, subject, courseOrProject',
      journalEntries: 'id, date, mood',
      sleepLogs: 'id, date',
      workoutLogs: 'id, date, type',
      weightLogs: 'id, date',
      foodLogs: 'id, date, mealType',
      skincareLogs: 'id, date, routine',
      dayRecords: 'date, evolutionDay, productivityScore',
      goals: 'id, category, horizon, status',
      settings: 'id',
      aiMessages: 'id, timestamp, role',
    });
    this.version(2).stores({
      tasks: 'id, date, status, category, priority, recurrence',
      habits: 'id, category, targetFrequency',
      studySessions: 'id, date, subject, courseOrProject',
      journalEntries: 'id, date, mood',
      sleepLogs: 'id, date',
      workoutLogs: 'id, date, type',
      weightLogs: 'id, date',
      foodLogs: 'id, date, mealType',
      skincareLogs: 'id, date, routine',
      dayRecords: 'date, evolutionDay, productivityScore',
      goals: 'id, category, horizon, status',
      settings: 'id',
      aiMessages: 'id, timestamp, role',
      worldState: 'id',
    });
    this.version(3)
      .stores({
        tasks: 'id, date, status, category, priority, recurrence',
        habits: 'id, category, targetFrequency',
        studySessions: 'id, date, subject, courseOrProject',
        journalEntries: 'id, date, mood',
        sleepLogs: 'id, date',
        workoutLogs: 'id, date, type',
        weightLogs: 'id, date',
        foodLogs: 'id, date, mealType',
        skincareLogs: 'id, date, routine',
        dayRecords: 'date, evolutionDay, productivityScore',
        goals: 'id, category, horizon, status',
        settings: 'id',
        aiMessages: 'id, timestamp, role',
        worldState: 'id',
      })
      .upgrade(async (tx) => {
        await Promise.all([
          tx.table('tasks').clear(),
          tx.table('habits').clear(),
          tx.table('studySessions').clear(),
          tx.table('journalEntries').clear(),
          tx.table('sleepLogs').clear(),
          tx.table('workoutLogs').clear(),
          tx.table('weightLogs').clear(),
          tx.table('foodLogs').clear(),
          tx.table('skincareLogs').clear(),
          tx.table('dayRecords').clear(),
          tx.table('goals').clear(),
          tx.table('aiMessages').clear(),
          tx.table('worldState').clear(),
        ]);
      });
  }
}

export const db = new GenesisDatabase();

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
