import {
  Bell,
  CalendarPlus,
  Check,
  Clock,
  Edit3,
  History,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import {
  Task,
  TaskCategory,
  TaskPriority,
  TaskRecurrence,
} from '../types/genesis';
import { addDays, formatMinutes, toLocalDateStr } from '../utils/date';
import {
  isNotificationSupported,
  requestNotificationPermission,
  sendLocalNotification,
} from '../utils/notifications';
import { recordTaskCompletionForWorld } from '../utils/worldProgression';

interface TasksPageProps {
  tasks: Task[];
  onStartTimer: (task: Task) => void;
  onStopTimer: (task: Task) => void;
}

type TaskViewTab = 'today' | 'upcoming' | 'missed' | 'history';

const CATEGORIES: TaskCategory[] = [
  'Deep Work',
  'Learning',
  'Health',
  'Engineering',
  'Personal',
  'Admin',
];

const PRIORITIES: TaskPriority[] = ['critical', 'high', 'medium', 'low'];

export function TasksPage({ tasks, onStartTimer, onStopTimer }: TasksPageProps) {
  const today = toLocalDateStr();
  const tomorrow = addDays(today, 1);

  const [tab, setTab] = useState<TaskViewTab>('today');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>(
    isNotificationSupported() ? Notification.permission : 'unsupported'
  );

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Deep Work');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [date, setDate] = useState(today);
  const [scheduledStart, setScheduledStart] = useState('09:00');
  const [scheduledEnd, setScheduledEnd] = useState('10:00');
  const [plannedDurationMin, setPlannedDurationMin] = useState(60);
  const [reminderTime, setReminderTime] = useState('');

  // Live timer ticker for display
  const [, setTick] = useState(0);
  useEffect(() => {
    const hasRunning = tasks.some((t) => Boolean(t.timerStartedAt));
    if (!hasRunning) return;
    const id = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(id);
  }, [tasks]);

  const openNewForm = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setCategory('Deep Work');
    setPriority('high');
    setRecurrence('none');
    setDate(tab === 'upcoming' ? tomorrow : today);
    setScheduledStart('09:00');
    setScheduledEnd('10:00');
    setPlannedDurationMin(60);
    setReminderTime('');
    setShowForm(true);
  };

  const openEditForm = (t: Task) => {
    setEditingTask(t);
    setTitle(t.title);
    setDescription(t.description || '');
    setCategory(t.category);
    setPriority(t.priority);
    setRecurrence(t.recurrence);
    setDate(t.date);
    setScheduledStart(t.scheduledStart || '');
    setScheduledEnd(t.scheduledEnd || '');
    setPlannedDurationMin(t.plannedDurationMin);
    setReminderTime(t.reminderTime || '');
    setShowForm(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const nowIso = new Date().toISOString();

    if (editingTask) {
      await db.tasks.put({
        ...editingTask,
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        priority,
        recurrence,
        date,
        scheduledStart: scheduledStart || undefined,
        scheduledEnd: scheduledEnd || undefined,
        plannedDurationMin: Math.max(5, Number(plannedDurationMin) || 30),
        reminderTime: reminderTime || undefined,
        reminderSent: editingTask.reminderTime === reminderTime ? editingTask.reminderSent : false,
        updatedAt: nowIso,
        history: [
          ...editingTask.history,
          { timestamp: nowIso, action: 'edited', detail: `Updated parameters for ${date}` },
        ],
      });
      await syncDayRecord(editingTask.date);
      if (editingTask.date !== date) await syncDayRecord(date);
    } else {
      const newTask: Task = {
        id: createId('tsk'),
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        priority,
        recurrence,
        date,
        scheduledStart: scheduledStart || undefined,
        scheduledEnd: scheduledEnd || undefined,
        plannedDurationMin: Math.max(5, Number(plannedDurationMin) || 30),
        actualDurationMin: 0,
        status: 'pending',
        completionPercent: 0,
        timerStartedAt: null,
        reminderTime: reminderTime || undefined,
        reminderSent: false,
        history: [{ timestamp: nowIso, action: 'created', detail: `Planned for ${date}` }],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await db.tasks.put(newTask);
      await syncDayRecord(date);
    }
    setShowForm(false);
  };

  const handleDeleteTask = async (t: Task) => {
    await db.tasks.delete(t.id);
    await syncDayRecord(t.date);
  };

  const handleProgressChange = async (task: Task, pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    const nowIso = new Date().toISOString();
    const wasCompleted = task.status === 'completed';
    const isCompleted = clamped === 100;
    await db.tasks.put({
      ...task,
      completionPercent: clamped,
      status: isCompleted ? 'completed' : clamped > 0 ? 'in_progress' : 'pending',
      timerStartedAt: isCompleted ? null : task.timerStartedAt,
      updatedAt: nowIso,
      history: [
        ...task.history,
        {
          timestamp: nowIso,
          action: isCompleted ? 'completed' : 'progress_update',
          detail: `Set completion to ${clamped}%`,
        },
      ],
    });
    await syncDayRecord(task.date);
    if (isCompleted && !wasCompleted) {
      await recordTaskCompletionForWorld(task.date, task.title);
    }
  };

  const handleCarryToToday = async (task: Task) => {
    const nowIso = new Date().toISOString();
    await db.tasks.put({
      ...task,
      date: today,
      status: task.completionPercent > 0 ? 'in_progress' : 'pending',
      updatedAt: nowIso,
      history: [
        ...task.history,
        { timestamp: nowIso, action: 'carried_forward', detail: `Rescheduled from ${task.date} to ${today}` },
      ],
    });
    await syncDayRecord(task.date);
    await syncDayRecord(today);
  };

  const handleEnableNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      sendLocalNotification('GENESIS Reminders Active', 'Task reminder notifications are enabled.');
    }
  };

  const filteredTasks = useMemo(() => {
    let list = tasks;
    if (tab === 'today') {
      list = tasks.filter((t) => t.date === today);
    } else if (tab === 'upcoming') {
      list = tasks.filter((t) => t.date > today);
    } else if (tab === 'missed') {
      list = tasks.filter((t) => t.status === 'missed');
    } else {
      list = tasks.filter((t) => t.status === 'completed' || t.date < today);
    }

    if (categoryFilter !== 'all') {
      list = list.filter((t) => t.category === categoryFilter);
    }

    return [...list].sort((a, b) => {
      if (tab === 'history' || tab === 'missed') {
        return b.date.localeCompare(a.date);
      }
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.scheduledStart || '23:59').localeCompare(b.scheduledStart || '23:59');
    });
  }, [tasks, tab, categoryFilter, today]);

  const counts = useMemo(
    () => ({
      today: tasks.filter((t) => t.date === today).length,
      upcoming: tasks.filter((t) => t.date > today).length,
      missed: tasks.filter((t) => t.status === 'missed').length,
      history: tasks.filter((t) => t.status === 'completed' || t.date < today).length,
    }),
    [tasks, today]
  );

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0C1018] p-1">
          {(
            [
              ['today', `Today (${counts.today})`],
              ['upcoming', `Upcoming (${counts.upcoming})`],
              ['missed', `Missed (${counts.missed})`],
              ['history', `History (${counts.history})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#0C1018] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1018] px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5 text-amber-400" />
              Enable Reminders
            </button>
          )}

          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Task
          </button>
        </div>
      </div>

      {/* Create / Edit Modal Form */}
      {showForm && (
        <form
          onSubmit={handleSaveTask}
          className="rounded-xl border border-cyan-500/30 bg-[#0C1018] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              {editingTask ? 'Edit Task' : 'Create Task'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs text-slate-400 mb-1">Task Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Python Asyncio Systems Practice"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Recurrence</label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="none">One-time</option>
                <option value="daily">Daily recurring</option>
                <option value="weekly">Weekly recurring</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Start</label>
                <input
                  type="time"
                  value={scheduledStart}
                  onChange={(e) => setScheduledStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">End</label>
                <input
                  type="time"
                  value={scheduledEnd}
                  onChange={(e) => setScheduledEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Planned (min)</label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={plannedDurationMin}
                  onChange={(e) => setPlannedDurationMin(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Reminder</label>
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="md:col-span-2 lg:col-span-4">
              <label className="block text-xs text-slate-400 mb-1">Notes / Acceptance Criteria</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional execution details..."
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              {editingTask ? 'Save Changes' : 'Save Task'}
            </button>
          </div>
        </form>
      )}

      {/* Task List */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] divide-y divide-slate-800/70">
        {filteredTasks.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-slate-400">
              No tasks in this view.
            </p>
            <button
              type="button"
              onClick={openNewForm}
              className="mt-3 rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              Add Task
            </button>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isRunning = Boolean(task.timerStartedAt);
            const elapsedMs = isRunning
              ? Math.max(0, Date.now() - (task.timerStartedAt || Date.now()))
              : 0;
            const liveExtraMin = Math.floor(elapsedMs / 60000);
            const liveSec = Math.floor(elapsedMs / 1000) % 60;
            const totalActual = task.actualDurationMin + liveExtraMin;
            const isDone = task.status === 'completed';

            return (
              <div key={task.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleProgressChange(task, isDone ? 0 : 100)}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        isDone
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                          : 'border-slate-600 hover:border-cyan-400 text-transparent'
                      }`}
                      aria-label={`Mark ${task.title} complete`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={`font-medium text-sm ${
                            isDone ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          {task.category} · {task.priority}
                          {task.recurrence !== 'none' ? ` · ${task.recurrence}` : ''}
                          {task.status === 'missed' ? ' · MISSED' : ''}
                        </span>
                      </div>
                      {task.description && (
                        <p className="text-xs text-slate-400 mt-1">{task.description}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-400 tabular-nums">
                        <span>{task.date}</span>
                        {task.scheduledStart && (
                          <span>
                            {task.scheduledStart}–{task.scheduledEnd || '...'}
                          </span>
                        )}
                        <span>
                          <Clock className="inline h-3 w-3 mr-1 text-slate-500" />
                          Actual {formatMinutes(totalActual)}
                          {isRunning ? `:${String(liveSec).padStart(2, '0')}` : ''} / Planned{' '}
                          {formatMinutes(task.plannedDurationMin)}
                        </span>
                        {task.reminderTime && (
                          <span className="text-amber-300">
                            <Bell className="inline h-3 w-3 mr-1" />
                            {task.reminderTime}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {task.status === 'missed' && (
                      <button
                        type="button"
                        onClick={() => handleCarryToToday(task)}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Move to Today
                      </button>
                    )}

                    {!isDone && (
                      isRunning ? (
                        <button
                          type="button"
                          onClick={() => onStopTimer(task)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          Stop Timer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStartTimer(task)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Play className="h-3 w-3 fill-current text-cyan-400" />
                          Start Timer
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryId(
                          expandedHistoryId === task.id ? null : task.id
                        )
                      }
                      className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                      title="Task History"
                      aria-label="Toggle task history"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(task)}
                      className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                      title="Edit Task"
                      aria-label="Edit task"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task)}
                      className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                      title="Delete Task"
                      aria-label="Delete task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Partial completion slider */}
                <div className="flex items-center gap-3 pl-8">
                  <span className="text-[11px] font-mono text-slate-400 w-24 shrink-0 tabular-nums">
                    Progress {task.completionPercent}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={task.completionPercent}
                    onChange={(e) => handleProgressChange(task, Number(e.target.value))}
                    className="h-1.5 w-full max-w-xs cursor-pointer accent-cyan-400 bg-slate-800 rounded-lg"
                    aria-label={`Completion percentage for ${task.title}`}
                  />
                </div>

                {/* Task History Drawer */}
                {expandedHistoryId === task.id && (
                  <div className="ml-8 rounded-lg border border-slate-800 bg-[#07090E] p-3 text-xs space-y-1.5">
                    <p className="font-medium text-slate-300">Audit History</p>
                    {task.history.length === 0 ? (
                      <p className="text-slate-500">No recorded history events yet.</p>
                    ) : (
                      task.history.map((h, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-4 text-slate-400 font-mono text-[11px]"
                        >
                          <span>
                            {h.action} — {h.detail}
                          </span>
                          <span className="shrink-0 text-slate-500">
                            {new Date(h.timestamp).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
