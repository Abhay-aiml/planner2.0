export type TaskCategory =
  | 'Deep Work'
  | 'Learning'
  | 'Health'
  | 'Engineering'
  | 'Personal'
  | 'Admin';

export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskRecurrence = 'none' | 'daily' | 'weekly';
export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'missed'
  | 'carried_forward';

export interface TaskHistoryEntry {
  timestamp: string;
  action: string;
  detail: string;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  category: TaskCategory;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  date: string; // YYYY-MM-DD
  scheduledStart?: string; // HH:mm
  scheduledEnd?: string; // HH:mm
  plannedDurationMin: number;
  actualDurationMin: number;
  status: TaskStatus;
  completionPercent: number; // 0..100
  timerStartedAt?: number | null; // epoch ms when timer is running
  reminderTime?: string; // HH:mm
  reminderSent?: boolean;
  history: TaskHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Habit {
  id: string;
  name: string;
  category: 'Focus' | 'Health' | 'Learning' | 'Mindset' | 'Skincare';
  targetFrequency: 'daily' | 'weekly';
  targetPerWeek: number;
  unit: string;
  streak: number;
  bestStreak: number;
  completions: Record<string, boolean>; // date -> completed
  notes?: string;
  createdAt: string;
}

export interface StudySession {
  id: string;
  subject: string;
  courseOrProject: string;
  topic: string;
  durationMin: number;
  date: string; // YYYY-MM-DD
  focusScore: number; // 1..10
  notes?: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  content: string;
  mood: 'focused' | 'energized' | 'reflective' | 'tired' | 'resilient';
  reflection: string;
  events: string[];
  milestones: string[];
  tags: string[];
  aiSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SleepLog {
  id: string;
  date: string; // wake-up date YYYY-MM-DD
  bedtime: string; // HH:mm
  wakeTime: string; // HH:mm
  durationMin: number;
  quality: 1 | 2 | 3 | 4 | 5;
  consistencyScore: number; // 0..100
  notes?: string;
  createdAt: string;
}

export interface WorkoutLog {
  id: string;
  date: string;
  type: 'strength' | 'cardio' | 'walking' | 'mobility' | 'hiit';
  title: string;
  durationMin: number;
  caloriesBurned: number;
  distanceKm?: number;
  steps?: number;
  intensity: 'low' | 'moderate' | 'high';
  notes?: string;
  createdAt: string;
}

export interface WeightLog {
  id: string;
  date: string;
  weightKg: number;
  bodyFatPct?: number;
  waistCm?: number;
  chestCm?: number;
  notes?: string;
  createdAt: string;
}

export interface FoodLog {
  id: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  createdAt: string;
}

export interface SkincareLog {
  id: string;
  date: string;
  routine: 'am' | 'pm';
  completed: boolean;
  products: string[];
  skinCondition: 'clear' | 'balanced' | 'dry' | 'irritated';
  notes?: string;
  createdAt: string;
}

export interface DayRecord {
  date: string; // primary key YYYY-MM-DD
  productivityScore: number; // 0..100
  tasksCompleted: number;
  tasksPlanned: number;
  habitCompletionRate: number; // 0..100
  studyMinutes: number;
  sleepMinutes: number;
  workoutMinutes: number;
  calories: number;
  consistencyScore: number; // 0..100
  evolutionDay: number; // 1..365
  notes?: string;
}

export interface Goal {
  id: string;
  title: string;
  category: 'Career' | 'Learning' | 'Health' | 'Personal' | 'Evolution';
  horizon: 'daily' | 'weekly' | 'quarterly' | 'yearly';
  targetValue: number;
  currentValue: number;
  unit: string;
  deadline: string; // YYYY-MM-DD
  status: 'active' | 'completed' | 'paused';
  milestones: string[];
  createdAt: string;
}

export type AiProviderType = 'gemini' | 'ollama';

export interface AppSettings {
  id: 'config';
  userName: string;
  aiProvider: AiProviderType;
  geminiApiKey: string;
  geminiModel: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  evolutionStartDate: string; // YYYY-MM-DD
  notificationsEnabled: boolean;
  dailyCalorieTarget: number;
  dailyProteinTarget: number;
  dailyStudyTargetMin: number;
}

export type ProposedActionType =
  | 'log_study_and_task'
  | 'complete_task'
  | 'create_task'
  | 'log_habit'
  | 'log_workout'
  | 'log_sleep'
  | 'log_food'
  | 'log_weight'
  | 'log_skincare'
  | 'create_journal';

export interface ProposedAiAction {
  actionType: ProposedActionType;
  summary: string;
  confidence: number;
  matchedTaskId?: string;
  matchedTaskTitle?: string;
  matchedHabitId?: string;
  matchedHabitName?: string;
  payload: Record<string, unknown>;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  proposedAction?: ProposedAiAction;
  actionStatus?: 'pending' | 'approved' | 'rejected';
}

export interface CosmicEra {
  id: number;
  name: string;
  subtitle: string;
  dayStart: number;
  dayEnd: number;
  accentHex: string;
  description: string;
  milestoneUnlock: string;
}

export interface WorldHistoryEvent {
  date: string;
  day: number;
  event: 'seeded' | 'advanced' | 'collapsed';
  detail: string;
}

export interface WorldProgressionState {
  id: 'primary';
  streakDay: number; // 0..365 (0 = collapsed / unseeded)
  bestStreakDay: number;
  lastCompletedDate: string | null; // YYYY-MM-DD
  totalTasksCompleted: number;
  collapseCount: number;
  lastCollapsedAt: string | null;
  history: WorldHistoryEvent[];
}

export interface WorldBiomeStage {
  id: number;
  name: string;
  dayStart: number;
  dayEnd: number;
  accentHex: string;
  skyHex: string;
  fogHex: string;
  summary: string;
  discovery: string;
}

export type AppRoute =
  | 'dashboard'
  | 'tasks'
  | 'tomorrow'
  | 'ai'
  | 'health'
  | 'learning'
  | 'journal'
  | 'analytics'
  | 'evolution'
  | 'settings';
