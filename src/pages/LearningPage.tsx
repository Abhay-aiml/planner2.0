import { Plus, Trash2 } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import { Goal, StudySession } from '../types/genesis';
import { formatHoursDecimal, formatMinutes, toLocalDateStr } from '../utils/date';

interface LearningPageProps {
  studySessions: StudySession[];
  goals: Goal[];
}

export function LearningPage({ studySessions, goals }: LearningPageProps) {
  const today = toLocalDateStr();

  const [subject, setSubject] = useState('Python');
  const [courseOrProject, setCourseOrProject] = useState('Async Systems & Concurrency');
  const [topic, setTopic] = useState('');
  const [durationMin, setDurationMin] = useState(60);
  const [focusScore, setFocusScore] = useState(8);
  const [notes, setNotes] = useState('');

  // Goal quick form
  const [gTitle, setGTitle] = useState('');
  const [gTarget, setGTarget] = useState(50);
  const [gUnit, setGUnit] = useState('hrs');

  const totalMin = useMemo(
    () => studySessions.reduce((sum, s) => sum + s.durationMin, 0),
    [studySessions]
  );

  const avgFocus = useMemo(() => {
    if (studySessions.length === 0) return '0.0';
    const sum = studySessions.reduce((acc, s) => acc + s.focusScore, 0);
    return (sum / studySessions.length).toFixed(1);
  }, [studySessions]);

  const bySubject = useMemo(() => {
    const map = new Map<string, { minutes: number; sessions: number; courses: Set<string> }>();
    for (const s of studySessions) {
      const entry = map.get(s.subject) || {
        minutes: 0,
        sessions: 0,
        courses: new Set<string>(),
      };
      entry.minutes += s.durationMin;
      entry.sessions += 1;
      entry.courses.add(s.courseOrProject);
      map.set(s.subject, entry);
    }
    return Array.from(map.entries())
      .map(([name, data]) => ({
        subject: name,
        hours: Number((data.minutes / 60).toFixed(1)),
        minutes: data.minutes,
        sessions: data.sessions,
        courses: Array.from(data.courses),
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [studySessions]);

  const sortedSessions = useMemo(
    () =>
      [...studySessions].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [studySessions]
  );

  const learningGoals = useMemo(
    () => goals.filter((g) => g.category === 'Learning'),
    [goals]
  );

  const handleLogSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !topic.trim()) return;
    await db.studySessions.put({
      id: createId('std'),
      subject: subject.trim(),
      courseOrProject: courseOrProject.trim() || subject.trim(),
      topic: topic.trim(),
      durationMin: Math.max(5, Number(durationMin) || 30),
      date: today,
      focusScore: Math.min(10, Math.max(1, Number(focusScore) || 8)),
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    await syncDayRecord(today);
    setTopic('');
    setNotes('');
  };

  const handleAddGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!gTitle.trim()) return;
    await db.goals.put({
      id: createId('gol'),
      title: gTitle.trim(),
      category: 'Learning',
      horizon: 'quarterly',
      targetValue: Number(gTarget) || 50,
      currentValue: 0,
      unit: gUnit || 'hrs',
      deadline: today,
      status: 'active',
      milestones: [],
      createdAt: today,
    });
    setGTitle('');
  };

  return (
    <div className="space-y-6">
      {/* Top KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <span className="text-xs text-slate-400">Cumulative Learning</span>
          <p className="font-mono text-3xl font-bold text-slate-50 tabular-nums mt-1">
            {formatHoursDecimal(totalMin)} <span className="text-sm text-slate-400">hrs</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <span className="text-xs text-slate-400">Logged Sessions</span>
          <p className="font-mono text-3xl font-bold text-cyan-300 tabular-nums mt-1">
            {studySessions.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <span className="text-xs text-slate-400">Average Focus Score</span>
          <p className="font-mono text-3xl font-bold text-emerald-400 tabular-nums mt-1">
            {avgFocus} <span className="text-sm text-slate-400">/ 10</span>
          </p>
        </div>
      </div>

      {/* Chart & Subjects Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0C1018] p-5">
          <h2 className="font-display text-sm font-semibold text-slate-100 mb-4">
            Hours by Subject / Skill
          </h2>
          <div className="h-60 w-full">
            {bySubject.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Log your first study session below to visualize hours by subject.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bySubject}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="subject" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0C1018',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="hours" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Learning Goals &amp; Tracks
          </h2>
          <div className="space-y-3">
            {learningGoals.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No learning goals yet. Add a target track below.
              </p>
            ) : (
              learningGoals.map((g) => {
                const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
                return (
                  <div key={g.id} className="rounded-lg border border-slate-800 bg-[#07090E] p-3">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-slate-100 truncate">{g.title}</span>
                      <span className="font-mono text-cyan-300 tabular-nums shrink-0">
                        {g.currentValue}/{g.targetValue} {g.unit}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-cyan-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <form onSubmit={handleAddGoal} className="pt-2 border-t border-slate-800 flex gap-2">
            <input
              type="text"
              value={gTitle}
              onChange={(e) => setGTitle(e.target.value)}
              placeholder="New learning goal..."
              className="flex-1 rounded-lg border border-slate-700 bg-[#07090E] px-3 py-1.5 text-xs text-slate-100"
            />
            <input
              type="number"
              value={gTarget}
              onChange={(e) => setGTarget(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-700 bg-[#07090E] px-2 py-1.5 text-xs font-mono text-slate-100"
            />
            <input
              type="text"
              value={gUnit}
              onChange={(e) => setGUnit(e.target.value)}
              className="w-14 rounded-lg border border-slate-700 bg-[#07090E] px-2 py-1.5 text-xs font-mono text-slate-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-700"
            >
              Add
            </button>
          </form>
        </div>
      </div>

      {/* Log Session + Progress History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleLogSession}
          className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3 h-fit"
        >
          <h3 className="font-display text-base font-semibold text-slate-100">
            Log Study Session
          </h3>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Subject / Skill</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Course or Project</label>
            <input
              type="text"
              value={courseOrProject}
              onChange={(e) => setCourseOrProject(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Topic Covered</label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Raft leader election invariants"
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Duration (min)</label>
              <input
                type="number"
                min={5}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Focus (1–10)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={focusScore}
                onChange={(e) => setFocusScore(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
              />
            </div>
          </div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways..."
            className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Study Session
          </button>
        </form>

        <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0C1018] divide-y divide-slate-800/70">
          <div className="p-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Study Progress History
            </h3>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {sortedSessions.length} sessions
            </span>
          </div>
          {sortedSessions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No study sessions logged yet. Record your first deep study session on the left.
            </div>
          ) : (
            sortedSessions.slice(0, 20).map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 truncate">
                    {s.subject} — {s.topic}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {s.date} · {s.courseOrProject} · Focus {s.focusScore}/10
                  </p>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs text-cyan-300 tabular-nums shrink-0">
                  <span>{formatMinutes(s.durationMin)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      db.studySessions.delete(s.id).then(() => syncDayRecord(s.date))
                    }
                    className="text-slate-500 hover:text-rose-400"
                    aria-label="Delete study session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
