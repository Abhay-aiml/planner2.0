import {
  Check,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { executeProposedAiAction } from '../ai/actionExecutor';
import {
  AnalysisMode,
  generateAiAnalysis,
  parseNaturalLanguageLog,
} from '../ai/aiProvider';
import { createId, db } from '../db/database';
import { useVoiceInput } from '../hooks/useVoiceInput';
import {
  AiChatMessage,
  AppRoute,
  AppSettings,
  DayRecord,
  Habit,
  StudySession,
  Task,
} from '../types/genesis';
import { getLastNDates, toLocalDateStr } from '../utils/date';

interface AiAssistantPageProps {
  settings: AppSettings;
  messages: AiChatMessage[];
  tasks: Task[];
  habits: Habit[];
  studySessions: StudySession[];
  dayRecords: DayRecord[];
  pendingVoiceTranscript: string | null;
  onConsumeVoiceTranscript: () => void;
  onNavigate: (route: AppRoute) => void;
}

const SAMPLE_PROMPTS = [
  'I studied Python for 2 hours today',
  'Completed 45m strength workout burning 350 kcal',
  'Logged dinner: Grilled chicken bowl, 680 kcal, 52g protein',
  'Slept from 23:10 to 06:50 with quality 5',
];

export function AiAssistantPage({
  settings,
  messages,
  tasks,
  habits,
  studySessions,
  dayRecords,
  pendingVoiceTranscript,
  onConsumeVoiceTranscript,
  onNavigate,
}: AiAssistantPageProps) {
  const today = toLocalDateStr();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const submitPrompt = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    setError(null);
    setInput('');
    const userMsg: AiChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    await db.aiMessages.put(userMsg);
    setLoading(true);

    try {
      const todayTasks = tasks.filter((t) => t.date === today);
      const recentSubjects = Array.from(
        new Set(studySessions.map((s) => s.subject))
      );
      const result = await parseNaturalLanguageLog(
        trimmed,
        { today, todayTasks, habits, recentSubjects },
        settings
      );

      const assistantMsg: AiChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: result.reply,
        timestamp: new Date().toISOString(),
        proposedAction: result.hasAction ? result.proposedAction : undefined,
        actionStatus: result.hasAction && result.proposedAction ? 'pending' : undefined,
      };
      await db.aiMessages.put(assistantMsg);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'AI request failed.';
      setError(errText);
      await db.aiMessages.put({
        id: createId('msg'),
        role: 'assistant',
        content: `Unable to process request: ${errText}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const voice = useVoiceInput((transcript) => {
    setInput(transcript);
    void submitPrompt(transcript);
  });

  useEffect(() => {
    if (pendingVoiceTranscript) {
      onConsumeVoiceTranscript();
      void submitPrompt(pendingVoiceTranscript);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingVoiceTranscript]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages.length, loading]);

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt(input);
  };

  const handleApproveAction = async (msg: AiChatMessage) => {
    if (!msg.proposedAction || msg.actionStatus !== 'pending') return;
    try {
      const outcome = await executeProposedAiAction(msg.proposedAction);
      await db.aiMessages.put({
        ...msg,
        actionStatus: 'approved',
      });
      await db.aiMessages.put({
        id: createId('msg'),
        role: 'assistant',
        content: `Saved to IndexedDB: ${outcome}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit update.');
    }
  };

  const handleDiscardAction = async (msg: AiChatMessage) => {
    await db.aiMessages.put({
      ...msg,
      actionStatus: 'rejected',
    });
  };

  const handleRunReport = async (mode: AnalysisMode, label: string) => {
    if (loading) return;
    setError(null);
    setLoading(true);
    await db.aiMessages.put({
      id: createId('msg'),
      role: 'user',
      content: `Run ${label}`,
      timestamp: new Date().toISOString(),
    });

    try {
      const last7 = getLastNDates(7, today);
      const last14 = getLastNDates(14, today);
      const snapshot: Record<string, unknown> = {
        today,
        todayTasks: tasks
          .filter((t) => t.date === today)
          .map((t) => ({
            title: t.title,
            status: t.status,
            completionPercent: t.completionPercent,
            plannedMin: t.plannedDurationMin,
            actualMin: t.actualDurationMin,
          })),
        recent7DayRecords: dayRecords.filter((r) => last7.includes(r.date)),
        habits14Days: habits.map((h) => ({
          name: h.name,
          streak: h.streak,
          completedDaysLast14: last14.filter((d) => h.completions[d]).length,
          missedDatesLast14: last14.filter((d) => !h.completions[d]),
        })),
        recentStudySessions: studySessions.slice(0, 10),
      };

      const analysis = await generateAiAnalysis(mode, snapshot, settings);
      await db.aiMessages.put({
        id: createId('msg'),
        role: 'assistant',
        content: analysis,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setError(msg);
      await db.aiMessages.put({
        id: createId('msg'),
        role: 'assistant',
        content: `Unable to generate ${label}: ${msg}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = async () => {
    await db.aiMessages.clear();
    await db.aiMessages.put({
      id: createId('msg'),
      role: 'assistant',
      content:
        'Chat history cleared. Ready for natural-language logging or voice transcription.',
      timestamp: new Date().toISOString(),
    });
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] rounded-xl border border-slate-800/80 bg-[#0C1018] overflow-hidden">
      {/* Top Analysis Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3 bg-[#090D14]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRunReport('daily_plan', 'Daily Plan')}
            disabled={loading}
            className="rounded-md border border-slate-700 bg-[#0C1018] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            Daily Plan
          </button>
          <button
            type="button"
            onClick={() => handleRunReport('daily_summary', 'Daily Summary')}
            disabled={loading}
            className="rounded-md border border-slate-700 bg-[#0C1018] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            Daily Summary
          </button>
          <button
            type="button"
            onClick={() => handleRunReport('weekly_summary', 'Weekly Summary')}
            disabled={loading}
            className="rounded-md border border-slate-700 bg-[#0C1018] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            Weekly Summary
          </button>
          <button
            type="button"
            onClick={() => handleRunReport('habit_analysis', 'Habit-Inconsistency Analysis')}
            disabled={loading}
            className="rounded-md border border-slate-700 bg-[#0C1018] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            Habit Analysis
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="font-mono text-slate-400 hover:text-cyan-400"
          >
            {settings.aiProvider === 'ollama'
              ? `Ollama (${settings.ollamaModel})`
              : `Gemini (${settings.geminiModel})`}
          </button>
          <button
            type="button"
            onClick={handleClearChat}
            className="rounded p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800"
            title="Clear chat"
            aria-label="Clear chat history"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Messages Viewport */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-cyan-500/15 border border-cyan-500/30 text-slate-100'
                    : 'bg-[#111622] border border-slate-800 text-slate-200'
                }`}
              >
                <p className="whitespace-pre-line">{msg.content}</p>
                <span className="mt-1.5 block font-mono text-[10px] text-slate-500 tabular-nums">
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {/* Structured JSON Preview & Confirmation Card */}
              {msg.proposedAction && (
                <div className="mt-2 w-full max-w-2xl rounded-xl border border-amber-500/35 bg-[#090D14] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Structured Database Update Preview</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {msg.proposedAction.actionType} ·{' '}
                      {Math.round((msg.proposedAction.confidence || 0.9) * 100)}% match
                    </span>
                  </div>

                  <p className="text-xs text-slate-200 font-medium">
                    {msg.proposedAction.summary}
                    {msg.proposedAction.matchedTaskTitle && (
                      <span className="text-cyan-300">
                        {' '}
                        (Matched Task: &ldquo;{msg.proposedAction.matchedTaskTitle}&rdquo;)
                      </span>
                    )}
                  </p>

                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#05070B] p-3 font-mono text-[11px] text-cyan-200/90">
                    {JSON.stringify(msg.proposedAction, null, 2)}
                  </pre>

                  {msg.actionStatus === 'pending' ? (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDiscardAction(msg)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" />
                        Discard
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveAction(msg)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve &amp; Save
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs font-mono text-slate-400">
                      Status:{' '}
                      <span
                        className={
                          msg.actionStatus === 'approved'
                            ? 'text-emerald-400'
                            : 'text-slate-500'
                        }
                      >
                        {msg.actionStatus === 'approved'
                          ? 'APPROVED & COMMITTED'
                          : 'DISCARDED'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="max-w-xs rounded-xl border border-slate-800 bg-[#111622] px-4 py-3 text-xs text-slate-400 font-mono">
            Parsing telemetry &amp; matching records...
          </div>
        )}
      </div>

      {/* Quick Prompts & Input Bar */}
      <div className="border-t border-slate-800/80 bg-[#090D14] p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setInput(sample)}
              className="rounded-md border border-slate-800 bg-[#0C1018] px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>

        {(error || voice.voiceError) && (
          <p className="text-xs text-amber-300">
            {voice.voiceError || error}{' '}
            {error?.toLowerCase().includes('settings') && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="underline text-cyan-300 ml-1"
              >
                Open Settings
              </button>
            )}
          </p>
        )}

        <form onSubmit={handleSubmitForm} className="flex items-center gap-2">
          <button
            type="button"
            onClick={voice.toggle}
            className={`inline-flex items-center justify-center rounded-lg border px-3 py-2.5 text-xs transition-colors shrink-0 ${
              voice.isListening
                ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                : 'border-slate-700 bg-[#0C1018] text-slate-300 hover:bg-slate-800'
            }`}
            title={voice.isSupported ? 'Dictate log via Web Speech API' : 'Speech recognition unavailable'}
            aria-label="Toggle voice transcription"
          >
            {voice.isListening ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4 text-cyan-400" />
            )}
          </button>

          <input
            type="text"
            value={voice.isListening && voice.interimText ? voice.interimText : input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              voice.isListening
                ? 'Listening... speak naturally'
                : 'Type or speak: "I studied Python for 2 hours today"...'
            }
            className="flex-1 rounded-lg border border-slate-700 bg-[#07090E] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
