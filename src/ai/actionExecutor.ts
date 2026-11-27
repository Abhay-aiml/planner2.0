import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import {
  FoodLog,
  JournalEntry,
  ProposedAiAction,
  SkincareLog,
  SleepLog,
  StudySession,
  Task,
  TaskCategory,
  TaskPriority,
  WeightLog,
  WorkoutLog,
} from '../types/genesis';
import { computeSleepDurationMin, toLocalDateStr } from '../utils/date';
import { recordTaskCompletionForWorld } from '../utils/worldProgression';

export async function executeProposedAiAction(
  action: ProposedAiAction
): Promise<string> {
  const today = toLocalDateStr();
  const nowIso = new Date().toISOString();
  const p = action.payload || {};
  const targetDate = typeof p.date === 'string' && p.date ? p.date : today;

  switch (action.actionType) {
    case 'log_study_and_task': {
      const durationMin = Number(p.durationMin) || 60;
      const subject = String(p.subject || 'General Study');
      const session: StudySession = {
        id: createId('std'),
        subject,
        courseOrProject: String(p.courseOrProject || `${subject} Track`),
        topic: String(p.topic || 'Focused practice'),
        durationMin,
        date: targetDate,
        focusScore: Math.min(10, Math.max(1, Number(p.focusScore) || 8)),
        notes: 'Logged via GENESIS AI Assistant',
        createdAt: nowIso,
      };
      await db.studySessions.put(session);

      const taskId =
        (typeof p.taskId === 'string' && p.taskId) || action.matchedTaskId;
      let taskMsg = '';
      if (taskId) {
        const existing = await db.tasks.get(taskId);
        if (existing) {
          const addedMin = Number(p.addActualMinutes) || durationMin;
          const nextActual = existing.actualDurationMin + addedMin;
          const markCompleted =
            p.markTaskCompleted === true ||
            Number(p.completionPercent) >= 100 ||
            nextActual >= existing.plannedDurationMin;
          const nextPct = markCompleted
            ? 100
            : Math.min(
                99,
                Math.max(
                  existing.completionPercent,
                  Number(p.completionPercent) ||
                    Math.round((nextActual / Math.max(1, existing.plannedDurationMin)) * 100)
                )
              );

          const wasCompleted = existing.status === 'completed';
          await db.tasks.put({
            ...existing,
            actualDurationMin: nextActual,
            completionPercent: nextPct,
            status: markCompleted ? 'completed' : 'in_progress',
            timerStartedAt: null,
            updatedAt: nowIso,
            history: [
              ...existing.history,
              {
                timestamp: nowIso,
                action: 'ai_logged',
                detail: `Added ${addedMin}m study (${nextPct}% complete)`,
              },
            ],
          });
          taskMsg = ` and updated task "${existing.title}" (${nextPct}%)`;
          if (markCompleted && !wasCompleted) {
            await recordTaskCompletionForWorld(existing.date, existing.title);
          }
        }
      }
      await syncDayRecord(targetDate);
      return `Logged ${durationMin}m ${subject} study session${taskMsg}.`;
    }

    case 'complete_task': {
      const taskId =
        (typeof p.taskId === 'string' && p.taskId) || action.matchedTaskId;
      if (!taskId) throw new Error('No matching task ID found in action payload.');
      const existing = await db.tasks.get(taskId);
      if (!existing) throw new Error(`Task ${taskId} no longer exists.`);
      const addedMin = Number(p.addActualMinutes) || 0;
      const pct =
        typeof p.completionPercent === 'number' ? p.completionPercent : 100;
      const isDone = p.status === 'completed' || pct >= 100;

      const wasCompleted = existing.status === 'completed';
      await db.tasks.put({
        ...existing,
        actualDurationMin: existing.actualDurationMin + addedMin,
        completionPercent: isDone ? 100 : pct,
        status: isDone ? 'completed' : 'in_progress',
        timerStartedAt: null,
        updatedAt: nowIso,
        history: [
          ...existing.history,
          {
            timestamp: nowIso,
            action: 'ai_updated',
            detail: `Marked ${isDone ? 'completed' : `${pct}%`}`,
          },
        ],
      });
      await syncDayRecord(existing.date);
      if (isDone && !wasCompleted) {
        await recordTaskCompletionForWorld(existing.date, existing.title);
      }
      return `Updated task "${existing.title}" to ${isDone ? 'completed' : `${pct}%`}.`;
    }

    case 'create_task': {
      const newTask: Task = {
        id: createId('tsk'),
        title: String(p.title || 'New Task'),
        description: p.description ? String(p.description) : undefined,
        category: (p.category as TaskCategory) || 'Deep Work',
        priority: (p.priority as TaskPriority) || 'medium',
        recurrence: 'none',
        date: targetDate,
        scheduledStart: p.scheduledStart ? String(p.scheduledStart) : undefined,
        scheduledEnd: p.scheduledEnd ? String(p.scheduledEnd) : undefined,
        plannedDurationMin: Number(p.plannedDurationMin) || 60,
        actualDurationMin: 0,
        status: 'pending',
        completionPercent: 0,
        timerStartedAt: null,
        history: [{ timestamp: nowIso, action: 'ai_created', detail: 'Created via AI Assistant' }],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await db.tasks.put(newTask);
      await syncDayRecord(targetDate);
      return `Created task "${newTask.title}" for ${targetDate}.`;
    }

    case 'log_habit': {
      const habitId =
        (typeof p.habitId === 'string' && p.habitId) || action.matchedHabitId;
      if (!habitId) throw new Error('No matching habit ID found.');
      const habit = await db.habits.get(habitId);
      if (!habit) throw new Error('Habit not found.');
      const completions = { ...habit.completions, [targetDate]: p.completed !== false };
      let streak = 0;
      const d = new Date();
      for (let i = 0; i < 60; i++) {
        const check = new Date(d);
        check.setDate(d.getDate() - i);
        const key = toLocalDateStr(check);
        if (completions[key]) streak++;
        else if (i > 0) break;
      }
      await db.habits.put({
        ...habit,
        completions,
        streak,
        bestStreak: Math.max(habit.bestStreak, streak),
      });
      await syncDayRecord(targetDate);
      return `Marked habit "${habit.name}" completed for ${targetDate}.`;
    }

    case 'log_workout': {
      const log: WorkoutLog = {
        id: createId('wrk'),
        date: targetDate,
        type: (p.type as WorkoutLog['type']) || 'strength',
        title: String(p.title || 'Training Session'),
        durationMin: Number(p.durationMin) || 40,
        caloriesBurned: Number(p.caloriesBurned) || 260,
        distanceKm: p.distanceKm ? Number(p.distanceKm) : undefined,
        steps: p.steps ? Number(p.steps) : undefined,
        intensity: (p.intensity as WorkoutLog['intensity']) || 'moderate',
        notes: 'Logged via GENESIS AI Assistant',
        createdAt: nowIso,
      };
      await db.workoutLogs.put(log);
      await syncDayRecord(targetDate);
      return `Logged workout "${log.title}" (${log.durationMin}m).`;
    }

    case 'log_sleep': {
      const bedtime = String(p.bedtime || '23:15');
      const wakeTime = String(p.wakeTime || '06:45');
      const durationMin = computeSleepDurationMin(bedtime, wakeTime);
      const log: SleepLog = {
        id: createId('slp'),
        date: targetDate,
        bedtime,
        wakeTime,
        durationMin,
        quality: (Math.min(5, Math.max(1, Number(p.quality) || 4)) as 1 | 2 | 3 | 4 | 5),
        consistencyScore: 88,
        notes: 'Logged via GENESIS AI Assistant',
        createdAt: nowIso,
      };
      await db.sleepLogs.put(log);
      await syncDayRecord(targetDate);
      return `Logged sleep (${bedtime} → ${wakeTime}, ${Math.round((durationMin / 60) * 10) / 10}h).`;
    }

    case 'log_food': {
      const log: FoodLog = {
        id: createId('fd'),
        date: targetDate,
        mealType: (p.mealType as FoodLog['mealType']) || 'lunch',
        name: String(p.name || 'Meal'),
        calories: Number(p.calories) || 500,
        proteinG: Number(p.proteinG) || 35,
        carbsG: Number(p.carbsG) || 45,
        fatG: Number(p.fatG) || 18,
        createdAt: nowIso,
      };
      await db.foodLogs.put(log);
      await syncDayRecord(targetDate);
      return `Logged ${log.name} (${log.calories} kcal, ${log.proteinG}g protein).`;
    }

    case 'log_weight': {
      const log: WeightLog = {
        id: createId('wgt'),
        date: targetDate,
        weightKg: Number(p.weightKg) || 75,
        bodyFatPct: p.bodyFatPct ? Number(p.bodyFatPct) : undefined,
        createdAt: nowIso,
      };
      await db.weightLogs.put(log);
      return `Logged weight ${log.weightKg} kg on ${targetDate}.`;
    }

    case 'log_skincare': {
      const log: SkincareLog = {
        id: createId('sk'),
        date: targetDate,
        routine: p.routine === 'pm' ? 'pm' : 'am',
        completed: true,
        products: Array.isArray(p.products)
          ? p.products.map(String)
          : ['Cleanser', 'Serum', 'Moisturizer'],
        skinCondition:
          (p.skinCondition as SkincareLog['skinCondition']) || 'balanced',
        createdAt: nowIso,
      };
      await db.skincareLogs.put(log);
      return `Logged ${log.routine.toUpperCase()} skincare routine for ${targetDate}.`;
    }

    case 'create_journal': {
      const entry: JournalEntry = {
        id: createId('jrn'),
        date: targetDate,
        title: String(p.title || 'Daily Log'),
        content: String(p.content || ''),
        mood: (p.mood as JournalEntry['mood']) || 'reflective',
        reflection: String(p.reflection || ''),
        events: Array.isArray(p.events) ? p.events.map(String) : [],
        milestones: Array.isArray(p.milestones) ? p.milestones.map(String) : [],
        tags: ['ai-logged'],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await db.journalEntries.put(entry);
      return `Saved journal entry "${entry.title}".`;
    }

    default:
      throw new Error(`Unsupported action type: ${String(action.actionType)}`);
  }
}
