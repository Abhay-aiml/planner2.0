import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { db } from './db/database';
import { ensureSeeded, getDefaultSettings, syncDayRecord } from './db/seed';
import { useVoiceInput } from './hooks/useVoiceInput';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { EvolutionAtlasPage } from './pages/EvolutionAtlasPage';
import { HealthPage } from './pages/HealthPage';
import { JournalPage } from './pages/JournalPage';
import { LearningPage } from './pages/LearningPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { TomorrowProtocolPage } from './pages/TomorrowProtocolPage';
import { AppRoute, Task } from './types/genesis';
import { toLocalDateStr } from './utils/date';
import {
  detectMissedDayFromRecords,
  getDefaultWorldState,
  reconcileWorldStreak,
} from './utils/worldProgression';
import { sendLocalNotification } from './utils/notifications';

export default function App() {
  const [ready, setReady] = useState(false);
  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingVoiceTranscript, setPendingVoiceTranscript] = useState<string | null>(
    null
  );
  const [collapseEvent, setCollapseEvent] = useState<{
    triggerKey: number;
    reason: string;
  } | null>(null);

  useEffect(() => {
    void ensureSeeded().then((res) => {
      if (res.collapsedNow) {
        setCollapseEvent({
          triggerKey: Date.now(),
          reason:
            res.collapseReason ||
            'Missed day detected in DayRecords on app load. World collapsed to Day 0.',
        });
      }
      setReady(true);
    });
  }, []);

  const settings = useLiveQuery(() => db.settings.get('config'), [], getDefaultSettings());
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []);
  const habits = useLiveQuery(() => db.habits.toArray(), [], []);
  const studySessions = useLiveQuery(() => db.studySessions.toArray(), [], []);
  const journalEntries = useLiveQuery(() => db.journalEntries.toArray(), [], []);
  const sleepLogs = useLiveQuery(() => db.sleepLogs.toArray(), [], []);
  const workoutLogs = useLiveQuery(() => db.workoutLogs.toArray(), [], []);
  const weightLogs = useLiveQuery(() => db.weightLogs.toArray(), [], []);
  const foodLogs = useLiveQuery(() => db.foodLogs.toArray(), [], []);
  const skincareLogs = useLiveQuery(() => db.skincareLogs.toArray(), [], []);
  const dayRecords = useLiveQuery(() => db.dayRecords.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const aiMessages = useLiveQuery(
    () => db.aiMessages.orderBy('timestamp').toArray(),
    [],
    []
  );
  const worldState = useLiveQuery(
    () => db.worldState.get('primary'),
    [],
    getDefaultWorldState()
  );

  const effectiveSettings = settings || getDefaultSettings();
  const effectiveWorldState = worldState || getDefaultWorldState();
  const today = toLocalDateStr();
  const todayTasksDone = tasks.filter(
    (t) => t.date === today && t.status === 'completed'
  ).length;
  const runningTask = tasks.find((t) => Boolean(t.timerStartedAt)) || null;

  // Enforce WorldCollapse if dayRecords later reveal a missed day while app is open
  useEffect(() => {
    if (!ready || effectiveWorldState.streakDay <= 0) return;
    const check = detectMissedDayFromRecords(dayRecords, effectiveWorldState, today);
    if (check.missed) {
      void reconcileWorldStreak(today).then((res) => {
        if (res.collapsedNow) {
          setCollapseEvent({
            triggerKey: Date.now(),
            reason:
              res.collapseReason ||
              'Missed day detected in DayRecords. World collapsed to Day 0.',
          });
        }
      });
    }
  }, [ready, dayRecords, effectiveWorldState, today]);

  // Browser Notification scheduler for tasks with reminderTime
  useEffect(() => {
    if (!ready) return;
    const checkReminders = async () => {
      const now = new Date();
      const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const todayDate = toLocalDateStr(now);
      const due = tasks.filter(
        (t) =>
          t.date === todayDate &&
          t.status !== 'completed' &&
          t.reminderTime === nowHHMM &&
          !t.reminderSent
      );
      for (const t of due) {
        sendLocalNotification(`GENESIS Reminder: ${t.title}`, `${t.category} · ${t.plannedDurationMin}m scheduled`);
        await db.tasks.update(t.id, { reminderSent: true });
      }
    };
    void checkReminders();
    const interval = window.setInterval(checkReminders, 20_000);
    return () => window.clearInterval(interval);
  }, [ready, tasks]);

  const handleStartTimer = async (task: Task) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    // Stop any other currently running timer first
    if (runningTask && runningTask.id !== task.id) {
      await handleStopTimer(runningTask);
    }
    await db.tasks.put({
      ...task,
      status: 'in_progress',
      timerStartedAt: nowMs,
      updatedAt: nowIso,
      history: [
        ...task.history,
        { timestamp: nowIso, action: 'timer_started', detail: 'Timer started' },
      ],
    });
  };

  const handleStopTimer = async (task: Task) => {
    if (!task.timerStartedAt) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const elapsedMin = Math.max(1, Math.round((nowMs - task.timerStartedAt) / 60000));
    const nextActual = task.actualDurationMin + elapsedMin;
    const nextPct = Math.max(
      task.completionPercent,
      Math.min(95, Math.round((nextActual / Math.max(1, task.plannedDurationMin)) * 100))
    );

    await db.tasks.put({
      ...task,
      actualDurationMin: nextActual,
      completionPercent: task.status === 'completed' ? 100 : nextPct,
      timerStartedAt: null,
      updatedAt: nowIso,
      history: [
        ...task.history,
        {
          timestamp: nowIso,
          action: 'timer_stopped',
          detail: `Logged +${elapsedMin}m (total ${nextActual}m)`,
        },
      ],
    });
    await syncDayRecord(task.date);
  };

  // Global Voice trigger in TopBar routes transcription directly to AI Approval flow
  const globalVoice = useVoiceInput((transcript) => {
    setPendingVoiceTranscript(transcript);
    setActiveRoute('ai');
  });

  const handleTopBarVoice = () => {
    if (!globalVoice.isSupported) {
      setActiveRoute('ai');
      return;
    }
    setActiveRoute('ai');
    globalVoice.toggle();
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#07090E] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold tracking-tight text-slate-100">
            GENESIS
          </p>
          <p className="font-mono text-xs text-slate-400">
            Initializing local IndexedDB telemetry...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        worldStreakDay={effectiveWorldState.streakDay}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeRoute={activeRoute}
          runningTask={runningTask}
          onStopRunningTask={handleStopTimer}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenVoiceAi={handleTopBarVoice}
          isListening={globalVoice.isListening}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRoute}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeRoute === 'dashboard' && (
                <DashboardPage
                  settings={effectiveSettings}
                  tasks={tasks}
                  habits={habits}
                  studySessions={studySessions}
                  sleepLogs={sleepLogs}
                  workoutLogs={workoutLogs}
                  foodLogs={foodLogs}
                  weightLogs={weightLogs}
                  skincareLogs={skincareLogs}
                  journalEntries={journalEntries}
                  dayRecords={dayRecords}
                  goals={goals}
                  worldState={effectiveWorldState}
                  onStartTimer={handleStartTimer}
                  onStopTimer={handleStopTimer}
                  onNavigate={setActiveRoute}
                />
              )}

              {activeRoute === 'tasks' && (
                <TasksPage
                  tasks={tasks}
                  onStartTimer={handleStartTimer}
                  onStopTimer={handleStopTimer}
                />
              )}

              {activeRoute === 'tomorrow' && (
                <TomorrowProtocolPage
                  settings={effectiveSettings}
                  tasks={tasks}
                  goals={goals}
                />
              )}

              {activeRoute === 'ai' && (
                <AiAssistantPage
                  settings={effectiveSettings}
                  messages={aiMessages}
                  tasks={tasks}
                  habits={habits}
                  studySessions={studySessions}
                  dayRecords={dayRecords}
                  pendingVoiceTranscript={pendingVoiceTranscript}
                  onConsumeVoiceTranscript={() => setPendingVoiceTranscript(null)}
                  onNavigate={setActiveRoute}
                />
              )}

              {activeRoute === 'health' && (
                <HealthPage
                  settings={effectiveSettings}
                  workoutLogs={workoutLogs}
                  sleepLogs={sleepLogs}
                  foodLogs={foodLogs}
                  weightLogs={weightLogs}
                  skincareLogs={skincareLogs}
                />
              )}

              {activeRoute === 'learning' && (
                <LearningPage studySessions={studySessions} goals={goals} />
              )}

              {activeRoute === 'journal' && (
                <JournalPage
                  settings={effectiveSettings}
                  entries={journalEntries}
                />
              )}

              {activeRoute === 'analytics' && (
                <AnalyticsPage
                  dayRecords={dayRecords}
                  tasks={tasks}
                  habits={habits}
                  studySessions={studySessions}
                  workoutLogs={workoutLogs}
                  sleepLogs={sleepLogs}
                  worldState={effectiveWorldState}
                />
              )}

              {activeRoute === 'evolution' && (
                <EvolutionAtlasPage
                  settings={effectiveSettings}
                  worldState={effectiveWorldState}
                  dayRecords={dayRecords}
                  todayTasksDone={todayTasksDone}
                  workoutLogs={workoutLogs}
                  sleepLogs={sleepLogs}
                  foodLogs={foodLogs}
                  skincareLogs={skincareLogs}
                  collapseEvent={collapseEvent}
                  onDismissCollapse={() => setCollapseEvent(null)}
                  onNavigate={setActiveRoute}
                />
              )}

              {activeRoute === 'settings' && (
                <SettingsPage settings={effectiveSettings} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
