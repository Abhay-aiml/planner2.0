import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Forward,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { generateTomorrowSchedule } from '../ai/aiProvider';
import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import {
  AppSettings,
  Goal,
  Task,
  TaskCategory,
  TaskPriority,
} from '../types/genesis';
import {
  addDays,
  formatDisplayDate,
  formatMinutes,
  minutesToTime,
  timeToMinutes,
  toLocalDateStr,
} from '../utils/date';

interface TomorrowProtocolPageProps {
  settings: AppSettings;
  tasks: Task[];
  goals: Goal[];
}

interface DraftBlock {
  id: string;
  sourceTaskId?: string;
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  scheduledStart: string;
  scheduledEnd: string;
  plannedDurationMin: number;
  description?: string;
}

const CATEGORIES: TaskCategory[] = [
  'Deep Work',
  'Learning',
  'Health',
  'Engineering',
  'Personal',
  'Admin',
];

export function TomorrowProtocolPage({
  settings,
  tasks,
  goals,
}: TomorrowProtocolPageProps) {
  const today = toLocalDateStr();
  const tomorrow = addDays(today, 1);

  const existingTomorrow = useMemo(
    () => tasks.filter((t) => t.date === tomorrow),
    [tasks, tomorrow]
  );

  const [draft, setDraft] = useState<DraftBlock[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  // Add block inputs
  const [newTitle, setNewTitle] = useState('');
  const [newCat, setNewCat] = useState<TaskCategory>('Deep Work');
  const [newPri, setNewPri] = useState<TaskPriority>('high');
  const [newStart, setNewStart] = useState('09:00');
  const [newEnd, setNewEnd] = useState('10:30');

  useEffect(() => {
    if (!initialized) {
      setDraft(
        existingTomorrow
          .map((t) => ({
            id: t.id,
            title: t.title,
            category: t.category,
            priority: t.priority,
            scheduledStart: t.scheduledStart || '09:00',
            scheduledEnd:
              t.scheduledEnd ||
              minutesToTime(timeToMinutes(t.scheduledStart || '09:00') + t.plannedDurationMin),
            plannedDurationMin: t.plannedDurationMin,
            description: t.description,
          }))
          .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
      );
      setInitialized(true);
    }
  }, [existingTomorrow, initialized]);

  const unfinishedToday = useMemo(
    () =>
      tasks.filter(
        (t) =>
          (t.date === today && t.status !== 'completed') ||
          t.status === 'missed'
      ),
    [tasks, today]
  );

  // Conflict & Free-Time Calculation (Day window: 06:30 -> 22:30)
  const analysis = useMemo(() => {
    const sorted = [...draft].sort((a, b) =>
      a.scheduledStart.localeCompare(b.scheduledStart)
    );
    const conflicts: Array<{ a: DraftBlock; b: DraftBlock; overlapMin: number }> = [];

    for (let i = 0; i < sorted.length; i++) {
      const aStart = timeToMinutes(sorted[i].scheduledStart);
      const aEnd = timeToMinutes(sorted[i].scheduledEnd);
      for (let j = i + 1; j < sorted.length; j++) {
        const bStart = timeToMinutes(sorted[j].scheduledStart);
        const bEnd = timeToMinutes(sorted[j].scheduledEnd);
        if (bStart < aEnd && bEnd > aStart) {
          const overlapMin = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
          conflicts.push({ a: sorted[i], b: sorted[j], overlapMin });
        }
      }
    }

    const dayStart = 6 * 60 + 30;
    const dayEnd = 22 * 60 + 30;
    const freeWindows: Array<{ start: string; end: string; minutes: number }> = [];
    let cursor = dayStart;
    for (const block of sorted) {
      const s = Math.max(dayStart, timeToMinutes(block.scheduledStart));
      const e = Math.min(dayEnd, timeToMinutes(block.scheduledEnd));
      if (s > cursor) {
        freeWindows.push({
          start: minutesToTime(cursor),
          end: minutesToTime(s),
          minutes: s - cursor,
        });
      }
      cursor = Math.max(cursor, e);
    }
    if (cursor < dayEnd) {
      freeWindows.push({
        start: minutesToTime(cursor),
        end: minutesToTime(dayEnd),
        minutes: dayEnd - cursor,
      });
    }

    const totalPlannedMin = sorted.reduce((sum, b) => sum + b.plannedDurationMin, 0);
    const totalFreeMin = freeWindows.reduce((sum, w) => sum + w.minutes, 0);

    const warnings: string[] = [];
    if (conflicts.length > 0) {
      warnings.push(`${conflicts.length} overlapping schedule conflict(s) detected.`);
    }
    if (totalPlannedMin > 540) {
      warnings.push(
        `Heavy workload (${formatMinutes(totalPlannedMin)} planned). Exceeds recommended 9h focus ceiling.`
      );
    }
    if (sorted.length > 8) {
      warnings.push(`High context-switching risk (${sorted.length} separate blocks).`);
    }

    return { sorted, conflicts, freeWindows, totalPlannedMin, totalFreeMin, warnings };
  }, [draft]);

  const conflictIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of analysis.conflicts) {
      ids.add(c.a.id);
      ids.add(c.b.id);
    }
    return ids;
  }, [analysis.conflicts]);

  const handleCarryForward = () => {
    setConfirmed(false);
    setErrorMessage(null);
    if (unfinishedToday.length === 0) {
      setStatusMessage('No unfinished or missed tasks to carry forward.');
      return;
    }

    const latestExistingEnd = draft.reduce(
      (max, b) => Math.max(max, timeToMinutes(b.scheduledEnd) + 15),
      9 * 60
    );
    let cursorMin = Math.min(20 * 60, latestExistingEnd);
    const existingTitles = new Set(draft.map((d) => d.title.toLowerCase()));
    const additions: DraftBlock[] = [];

    for (const t of unfinishedToday) {
      if (existingTitles.has(t.title.toLowerCase())) continue;
      const dur = Math.max(
        15,
        Math.round(t.plannedDurationMin * (1 - t.completionPercent / 100))
      );
      additions.push({
        id: createId('drf'),
        sourceTaskId: t.id,
        title: t.title,
        category: t.category,
        priority: t.priority,
        scheduledStart: minutesToTime(cursorMin),
        scheduledEnd: minutesToTime(cursorMin + dur),
        plannedDurationMin: dur,
        description: t.description,
      });
      cursorMin += dur + 30;
    }

    setDraft((prev) => [...prev, ...additions]);
    setStatusMessage(`Carried forward ${additions.length} unfinished task(s) into tomorrow's draft.`);
  };

  const handleRepeatToday = () => {
    setConfirmed(false);
    setErrorMessage(null);
    const todayList = tasks
      .filter((t) => t.date === today)
      .sort((a, b) => (a.scheduledStart || '09:00').localeCompare(b.scheduledStart || '09:00'));

    const cloned: DraftBlock[] = todayList.map((t, idx) => {
      const start = t.scheduledStart || minutesToTime(8 * 60 + idx * 90);
      const end =
        t.scheduledEnd || minutesToTime(timeToMinutes(start) + t.plannedDurationMin);
      return {
        id: createId('drf'),
        title: t.title,
        category: t.category,
        priority: t.priority,
        scheduledStart: start,
        scheduledEnd: end,
        plannedDurationMin: t.plannedDurationMin,
        description: t.description,
      };
    });
    setDraft(cloned);
    setStatusMessage(`Loaded ${cloned.length} blocks from today's template.`);
  };

  const handleStartFresh = () => {
    setConfirmed(false);
    setDraft([]);
    setStatusMessage('Cleared tomorrow draft for a fresh slate.');
  };

  const handleAiGenerate = async () => {
    setAiLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setConfirmed(false);
    try {
      const recurring = tasks.filter((t) => t.recurrence !== 'none');
      const proposed = await generateTomorrowSchedule(
        {
          tomorrowDate: tomorrow,
          unfinishedToday,
          recurringTasks: recurring.slice(0, 6),
          goals: goals.map((g) => ({ title: g.title, category: g.category })),
        },
        settings
      );
      setDraft(
        proposed.map((p) => ({
          id: createId('drf'),
          title: p.title,
          category: p.category,
          priority: p.priority,
          scheduledStart: p.scheduledStart,
          scheduledEnd: p.scheduledEnd,
          plannedDurationMin: p.plannedDurationMin,
          description: p.description,
        }))
      );
      setStatusMessage(
        `AI proposed ${proposed.length} balanced blocks. Review conflicts & confirm below.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to generate AI schedule.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddBlock = (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setConfirmed(false);
    const dur = Math.max(15, timeToMinutes(newEnd) - timeToMinutes(newStart));
    setDraft((prev) => [
      ...prev,
      {
        id: createId('drf'),
        title: newTitle.trim(),
        category: newCat,
        priority: newPri,
        scheduledStart: newStart,
        scheduledEnd: newEnd,
        plannedDurationMin: dur,
      },
    ]);
    setNewTitle('');
  };

  const updateBlock = (id: string, patch: Partial<DraftBlock>) => {
    setConfirmed(false);
    setDraft((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const next = { ...b, ...patch };
        if (patch.scheduledStart || patch.scheduledEnd) {
          const diff =
            timeToMinutes(next.scheduledEnd) - timeToMinutes(next.scheduledStart);
          next.plannedDurationMin = diff > 0 ? diff : 15;
        }
        return next;
      })
    );
  };

  const handleConfirmProtocol = async () => {
    setErrorMessage(null);
    const nowIso = new Date().toISOString();

    // Remove previous tomorrow tasks and write confirmed draft
    const oldTomorrowIds = existingTomorrow.map((t) => t.id);
    if (oldTomorrowIds.length > 0) {
      await db.tasks.bulkDelete(oldTomorrowIds);
    }

    const newTasks: Task[] = analysis.sorted.map((b) => ({
      id: createId('tsk'),
      title: b.title,
      description: b.description,
      category: b.category,
      priority: b.priority,
      recurrence: 'none',
      date: tomorrow,
      scheduledStart: b.scheduledStart,
      scheduledEnd: b.scheduledEnd,
      plannedDurationMin: b.plannedDurationMin,
      actualDurationMin: 0,
      status: 'pending',
      completionPercent: 0,
      timerStartedAt: null,
      history: [
        {
          timestamp: nowIso,
          action: 'protocol_confirmed',
          detail: `Locked in Tomorrow Protocol for ${tomorrow}`,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    if (newTasks.length > 0) {
      await db.tasks.bulkPut(newTasks);
    }

    // Mark carried-forward source tasks
    for (const b of analysis.sorted) {
      if (b.sourceTaskId) {
        const src = await db.tasks.get(b.sourceTaskId);
        if (src && src.status !== 'completed') {
          await db.tasks.put({
            ...src,
            status: 'carried_forward',
            updatedAt: nowIso,
            history: [
              ...src.history,
              {
                timestamp: nowIso,
                action: 'carried_forward',
                detail: `Moved to Tomorrow Protocol (${tomorrow})`,
              },
            ],
          });
        }
      }
    }

    await syncDayRecord(tomorrow);
    setConfirmed(true);
    setStatusMessage(
      `Tomorrow's Protocol confirmed and saved (${newTasks.length} blocks for ${formatDisplayDate(
        tomorrow
      )}).`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Strategy Buttons */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Evening Planner · {formatDisplayDate(tomorrow)}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Build, resolve overlaps, inspect free time, and explicitly confirm your final protocol before tomorrow begins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCarryForward}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Forward className="h-3.5 w-3.5 text-amber-400" />
              Carry Unfinished ({unfinishedToday.length})
            </button>
            <button
              type="button"
              onClick={handleRepeatToday}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5 text-cyan-400" />
              Repeat Today
            </button>
            <button
              type="button"
              onClick={handleAiGenerate}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? 'Drafting...' : 'AI Schedule'}
            </button>
            <button
              type="button"
              onClick={handleStartFresh}
              className="rounded-lg border border-slate-800 px-3 py-2 text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              Start Fresh
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-800/70 text-xs">
          <div>
            <span className="text-slate-400">Planned Workload</span>
            <p className="font-mono text-base font-semibold text-slate-100 tabular-nums mt-0.5">
              {formatMinutes(analysis.totalPlannedMin)}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Free Buffer (06:30–22:30)</span>
            <p className="font-mono text-base font-semibold text-emerald-400 tabular-nums mt-0.5">
              {formatMinutes(analysis.totalFreeMin)}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Scheduled Blocks</span>
            <p className="font-mono text-base font-semibold text-slate-100 tabular-nums mt-0.5">
              {analysis.sorted.length}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Time Conflicts</span>
            <p
              className={`font-mono text-base font-semibold tabular-nums mt-0.5 ${
                analysis.conflicts.length > 0 ? 'text-rose-400' : 'text-cyan-400'
              }`}
            >
              {analysis.conflicts.length}
            </p>
          </div>
        </div>
      </div>

      {/* Warnings / Status */}
      {analysis.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-1.5">
          {analysis.warnings.map((w, i) => (
            <p key={i} className="flex items-center gap-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-cyan-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Main Split: Draft Schedule Editor + Free Time Windows */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          {/* Quick Add Block */}
          <form
            onSubmit={handleAddBlock}
            className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] text-slate-400 mb-1">Add Block Title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Deep work or training..."
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Category</label>
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as TaskCategory)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2 py-2 text-xs text-slate-100"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Start</label>
              <input
                type="time"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2 py-2 text-xs font-mono text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">End</label>
              <input
                type="time"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2 py-2 text-xs font-mono text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </form>

          {/* Draft Blocks */}
          <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] divide-y divide-slate-800/70">
            {analysis.sorted.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Tomorrow&apos;s draft is empty. Carry unfinished tasks, repeat today, or generate an AI schedule above.
              </div>
            ) : (
              analysis.sorted.map((block) => {
                const hasConflict = conflictIds.has(block.id);
                return (
                  <div
                    key={block.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      hasConflict ? 'bg-rose-500/8' : ''
                    }`}
                  >
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={block.title}
                          onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                          className="w-full bg-transparent text-sm font-medium text-slate-100 focus:outline-none focus:border-b focus:border-cyan-500"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
                        <span>{block.category}</span>
                        <span>·</span>
                        <span>{block.priority}</span>
                        <span>·</span>
                        <span>{formatMinutes(block.plannedDurationMin)}</span>
                        {hasConflict && (
                          <span className="text-rose-400 font-semibold">
                            · OVERLAP CONFLICT
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="time"
                        value={block.scheduledStart}
                        onChange={(e) =>
                          updateBlock(block.id, { scheduledStart: e.target.value })
                        }
                        className="rounded border border-slate-700 bg-[#07090E] px-2 py-1 text-xs font-mono text-slate-200"
                      />
                      <span className="text-slate-500 text-xs">→</span>
                      <input
                        type="time"
                        value={block.scheduledEnd}
                        onChange={(e) =>
                          updateBlock(block.id, { scheduledEnd: e.target.value })
                        }
                        className="rounded border border-slate-700 bg-[#07090E] px-2 py-1 text-xs font-mono text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmed(false);
                          setDraft((prev) => prev.filter((x) => x.id !== block.id));
                        }}
                        className="rounded p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                        aria-label="Remove block"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Free Time Windows & Confirm Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-5">
            <h3 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Clock className="h-4 w-4 text-cyan-400" />
              Open Free-Time Windows
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Available recovery &amp; buffer slots between 06:30 and 22:30
            </p>
            <div className="mt-4 space-y-2 max-h-64 overflow-y-auto pr-1">
              {analysis.freeWindows.map((w, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs font-mono tabular-nums"
                >
                  <span className="text-slate-200">
                    {w.start} – {w.end}
                  </span>
                  <span className="text-emerald-400">{formatMinutes(w.minutes)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/30 bg-[#0C1018] p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Final Confirmation
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Nothing is committed to tomorrow&apos;s active schedule until you confirm below.
            </p>
            <button
              type="button"
              onClick={handleConfirmProtocol}
              className="w-full rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
            >
              {confirmed
                ? `Protocol Confirmed (${analysis.sorted.length} Blocks)`
                : `Confirm Tomorrow's Protocol (${analysis.sorted.length} Blocks)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
