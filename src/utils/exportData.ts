import * as XLSX from 'xlsx';
import { db } from '../db/database';
import { toLocalDateStr } from './date';

export async function exportAllToXlsx(): Promise<void> {
  const [
    tasks,
    habits,
    studySessions,
    journalEntries,
    sleepLogs,
    workoutLogs,
    weightLogs,
    foodLogs,
    skincareLogs,
    dayRecords,
    goals,
  ] = await Promise.all([
    db.tasks.toArray(),
    db.habits.toArray(),
    db.studySessions.toArray(),
    db.journalEntries.toArray(),
    db.sleepLogs.toArray(),
    db.workoutLogs.toArray(),
    db.weightLogs.toArray(),
    db.foodLogs.toArray(),
    db.skincareLogs.toArray(),
    db.dayRecords.toArray(),
    db.goals.toArray(),
  ]);

  const wb = XLSX.utils.book_new();
  const sheets: Array<[string, unknown[]]> = [
    ['DayRecords', dayRecords],
    [
      'Tasks',
      tasks.map((t) => ({
        id: t.id,
        date: t.date,
        title: t.title,
        category: t.category,
        priority: t.priority,
        status: t.status,
        completionPercent: t.completionPercent,
        plannedDurationMin: t.plannedDurationMin,
        actualDurationMin: t.actualDurationMin,
        scheduledStart: t.scheduledStart || '',
        scheduledEnd: t.scheduledEnd || '',
      })),
    ],
    [
      'Habits',
      habits.map((h) => ({
        id: h.id,
        name: h.name,
        category: h.category,
        streak: h.streak,
        bestStreak: h.bestStreak,
        totalLoggedDays: Object.values(h.completions).filter(Boolean).length,
      })),
    ],
    ['StudySessions', studySessions],
    ['Workouts', workoutLogs],
    ['SleepLogs', sleepLogs],
    ['WeightLogs', weightLogs],
    ['FoodLogs', foodLogs],
    [
      'SkincareLogs',
      skincareLogs.map((s) => ({
        ...s,
        products: s.products.join(', '),
      })),
    ],
    [
      'Journal',
      journalEntries.map((j) => ({
        ...j,
        events: j.events.join(' | '),
        milestones: j.milestones.join(' | '),
        tags: j.tags.join(', '),
      })),
    ],
    [
      'Goals',
      goals.map((g) => ({
        ...g,
        milestones: g.milestones.join(' | '),
      })),
    ],
  ];

  for (const [name, rows] of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ note: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }

  XLSX.writeFile(wb, `genesis-life-os-${toLocalDateStr()}.xlsx`);
}

export async function exportTableToCsv(
  tableName: 'tasks' | 'studySessions' | 'dayRecords' | 'foodLogs' | 'workoutLogs' | 'sleepLogs'
): Promise<void> {
  const rows = await db[tableName].toArray();
  const flat = rows.map((r) => {
    const copy: Record<string, unknown> = { ...(r as unknown as Record<string, unknown>) };
    for (const k of Object.keys(copy)) {
      if (Array.isArray(copy[k]) || (typeof copy[k] === 'object' && copy[k] !== null)) {
        copy[k] = JSON.stringify(copy[k]);
      }
    }
    return copy;
  });
  const ws = XLSX.utils.json_to_sheet(flat.length > 0 ? flat : [{ empty: true }]);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `genesis-${tableName}-${toLocalDateStr()}.csv`);
}

export async function exportJsonBackup(): Promise<void> {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      tasks: await db.tasks.toArray(),
      habits: await db.habits.toArray(),
      studySessions: await db.studySessions.toArray(),
      journalEntries: await db.journalEntries.toArray(),
      sleepLogs: await db.sleepLogs.toArray(),
      workoutLogs: await db.workoutLogs.toArray(),
      weightLogs: await db.weightLogs.toArray(),
      foodLogs: await db.foodLogs.toArray(),
      skincareLogs: await db.skincareLogs.toArray(),
      dayRecords: await db.dayRecords.toArray(),
      goals: await db.goals.toArray(),
      settings: await db.settings.toArray(),
      aiMessages: await db.aiMessages.toArray(),
      worldState: await db.worldState.toArray(),
    },
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json',
  });
  downloadBlob(blob, `genesis-backup-${toLocalDateStr()}.json`);
}

export async function restoreJsonBackup(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as {
    version?: number;
    data?: Record<string, unknown[]>;
  };
  if (!parsed?.data || typeof parsed.data !== 'object') {
    throw new Error('Invalid GENESIS backup file format.');
  }

  const d = parsed.data;
  let totalImported = 0;

  await db.transaction(
    'rw',
    [
      db.tasks,
      db.habits,
      db.studySessions,
      db.journalEntries,
      db.sleepLogs,
      db.workoutLogs,
      db.weightLogs,
      db.foodLogs,
      db.skincareLogs,
      db.dayRecords,
      db.goals,
      db.settings,
      db.aiMessages,
      db.worldState,
    ],
    async () => {
      const restoreTable = async <T>(
        table: { clear: () => Promise<void>; bulkPut: (items: T[]) => Promise<unknown> },
        rows: unknown
      ) => {
        if (Array.isArray(rows)) {
          await table.clear();
          if (rows.length > 0) {
            await table.bulkPut(rows as T[]);
            totalImported += rows.length;
          }
        }
      };

      await restoreTable(db.tasks, d.tasks);
      await restoreTable(db.habits, d.habits);
      await restoreTable(db.studySessions, d.studySessions);
      await restoreTable(db.journalEntries, d.journalEntries);
      await restoreTable(db.sleepLogs, d.sleepLogs);
      await restoreTable(db.workoutLogs, d.workoutLogs);
      await restoreTable(db.weightLogs, d.weightLogs);
      await restoreTable(db.foodLogs, d.foodLogs);
      await restoreTable(db.skincareLogs, d.skincareLogs);
      await restoreTable(db.dayRecords, d.dayRecords);
      await restoreTable(db.goals, d.goals);
      await restoreTable(db.settings, d.settings);
      await restoreTable(db.aiMessages, d.aiMessages);
      await restoreTable(db.worldState, d.worldState);
    }
  );

  return totalImported;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
