import {
  AppSettings,
  Habit,
  JournalEntry,
  ProposedAiAction,
  StudySession,
  Task,
  TaskCategory,
  TaskPriority,
} from '../types/genesis';
import { toLocalDateStr } from '../utils/date';

export interface AiTextResponse {
  text: string;
  provider: 'gemini' | 'ollama';
  model: string;
}

function getEffectiveGeminiKey(settings: AppSettings): string {
  const settingsKey = settings.geminiApiKey?.trim();
  if (settingsKey) return settingsKey;
  const envKey = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_GEMINI_API_KEY;
  return envKey?.trim() || '';
}

function extractJsonBlock<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    const firstBracket = candidate.indexOf('[');
    const lastBracket = candidate.lastIndexOf(']');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      return JSON.parse(candidate.slice(firstBracket, lastBracket + 1)) as T;
    }
    throw new Error('AI returned an invalid JSON structure. Please retry.');
  }
}

export async function callAi(
  settings: AppSettings,
  prompt: string,
  systemInstruction: string,
  expectJson: boolean = false
): Promise<AiTextResponse> {
  if (settings.aiProvider === 'ollama') {
    const endpoint = (settings.ollamaEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
    const model = settings.ollamaModel || 'llama3.2';
    const res = await fetch(`${endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        ...(expectJson ? { format: 'json' } : {}),
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Ollama error (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as { message?: { content?: string }; response?: string };
    const text = data.message?.content ?? data.response ?? '';
    return { text, provider: 'ollama', model };
  }

  // Gemini REST API
  const apiKey = getEffectiveGeminiKey(settings);
  if (!apiKey) {
    throw new Error(
      'Gemini API key not configured. Add your Gemini API key in Settings or switch to a local Ollama endpoint.'
    );
  }
  const model = settings.geminiModel || 'gemini-4-hydrogen';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: expectJson
      ? { responseMimeType: 'application/json' }
      : undefined,
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const msg =
      (errJson as { error?: { message?: string } } | null)?.error?.message ||
      res.statusText;
    throw new Error(`Gemini API error (${res.status}): ${msg}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text =
    data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return { text, provider: 'gemini', model };
}

export async function testAiConnection(settings: AppSettings): Promise<string> {
  const res = await callAi(
    settings,
    'Respond with exactly: GENESIS LINK NOMINAL',
    'You are a concise system check responder.',
    false
  );
  return `Connected via ${res.provider.toUpperCase()} (${res.model}): ${res.text.trim()}`;
}

export interface NaturalLogContext {
  today: string;
  todayTasks: Task[];
  habits: Habit[];
  recentSubjects: string[];
}

interface RawParsedLogResponse {
  reply: string;
  hasAction: boolean;
  proposedAction?: ProposedAiAction;
}

export async function parseNaturalLanguageLog(
  userInput: string,
  context: NaturalLogContext,
  settings: AppSettings
): Promise<RawParsedLogResponse> {
  const compactTasks = context.todayTasks.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    status: t.status,
    plannedDurationMin: t.plannedDurationMin,
    actualDurationMin: t.actualDurationMin,
    completionPercent: t.completionPercent,
  }));

  const compactHabits = context.habits.map((h) => ({
    id: h.id,
    name: h.name,
    category: h.category,
    completedToday: Boolean(h.completions[context.today]),
  }));

  const systemInstruction = `You are GENESIS, a local-first personal life OS assistant.
Your job is to interpret the user's natural language message and, if they are reporting an activity, task progress, study session, workout, sleep, food, weight, skincare, habit, or journal note, return a structured JSON preview for user confirmation.

Return ONLY valid JSON matching this schema:
{
  "reply": "Short clear explanation of what you matched and prepared for approval (or a direct helpful answer if no DB change is needed).",
  "hasAction": boolean,
  "proposedAction": {
    "actionType": "log_study_and_task" | "complete_task" | "create_task" | "log_habit" | "log_workout" | "log_sleep" | "log_food" | "log_weight" | "log_skincare" | "create_journal",
    "summary": "Concise 1-line summary of the database update",
    "confidence": number (0.0 to 1.0),
    "matchedTaskId": "string or omit if none",
    "matchedTaskTitle": "string or omit if none",
    "matchedHabitId": "string or omit if none",
    "matchedHabitName": "string or omit if none",
    "payload": {
      // For log_study_and_task: { "subject": string, "courseOrProject": string, "topic": string, "durationMin": number, "focusScore": number, "date": "YYYY-MM-DD", "taskId": string | null, "markTaskCompleted": boolean, "addActualMinutes": number, "completionPercent": number }
      // For complete_task: { "taskId": string, "addActualMinutes": number, "completionPercent": number, "status": "completed" | "in_progress" }
      // For create_task: { "title": string, "category": "Deep Work"|"Learning"|"Health"|"Engineering"|"Personal"|"Admin", "priority": "critical"|"high"|"medium"|"low", "date": "YYYY-MM-DD", "plannedDurationMin": number, "scheduledStart": "HH:mm", "scheduledEnd": "HH:mm" }
      // For log_habit: { "habitId": string, "date": "YYYY-MM-DD", "completed": true }
      // For log_workout: { "type": "strength"|"cardio"|"walking"|"mobility"|"hiit", "title": string, "durationMin": number, "caloriesBurned": number, "distanceKm": number, "steps": number, "intensity": "low"|"moderate"|"high", "date": "YYYY-MM-DD" }
      // For log_sleep: { "date": "YYYY-MM-DD", "bedtime": "HH:mm", "wakeTime": "HH:mm", "quality": 1..5 }
      // For log_food: { "date": "YYYY-MM-DD", "mealType": "breakfast"|"lunch"|"dinner"|"snack", "name": string, "calories": number, "proteinG": number, "carbsG": number, "fatG": number }
      // For log_weight: { "date": "YYYY-MM-DD", "weightKg": number, "bodyFatPct": number }
      // For log_skincare: { "date": "YYYY-MM-DD", "routine": "am"|"pm", "completed": true, "skinCondition": "clear"|"balanced"|"dry"|"irritated", "products": string[] }
      // For create_journal: { "date": "YYYY-MM-DD", "title": string, "content": string, "mood": "focused"|"energized"|"reflective"|"tired"|"resilient", "reflection": string }
    }
  }
}

Rules:
- Always check today's tasks and habits first to find exact or semantic matches (e.g., "studied Python for 2 hours" matches a Python task if present, using actionType "log_study_and_task").
- Default date is "${context.today}".
- Convert hours to minutes accurately (e.g. 2 hours = 120).
- If the user is just asking a question or greeting, set "hasAction": false and omit "proposedAction".`;

  const prompt = `User message: "${userInput}"

Context for ${context.today}:
Today's tasks: ${JSON.stringify(compactTasks)}
Habits: ${JSON.stringify(compactHabits)}
Known study subjects: ${JSON.stringify(context.recentSubjects)}`;

  const res = await callAi(settings, prompt, systemInstruction, true);
  return extractJsonBlock<RawParsedLogResponse>(res.text);
}

export interface TomorrowProposal {
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  scheduledStart: string;
  scheduledEnd: string;
  plannedDurationMin: number;
  description: string;
}

export async function generateTomorrowSchedule(
  context: {
    tomorrowDate: string;
    unfinishedToday: Task[];
    recurringTasks: Task[];
    goals: Array<{ title: string; category: string }>;
  },
  settings: AppSettings
): Promise<TomorrowProposal[]> {
  const systemInstruction = `You are GENESIS Evening Protocol Planner.
Design a realistic, non-overlapping, balanced daily schedule for ${context.tomorrowDate}.
Respect realistic human capacity (6 to 8.5 hours of focused scheduled blocks total, leaving breathing room between blocks).
Return ONLY valid JSON:
{
  "tasks": [
    {
      "title": string,
      "category": "Deep Work" | "Learning" | "Health" | "Engineering" | "Personal" | "Admin",
      "priority": "critical" | "high" | "medium" | "low",
      "scheduledStart": "HH:mm",
      "scheduledEnd": "HH:mm",
      "plannedDurationMin": number,
      "description": string
    }
  ]
}`;

  const prompt = `Unfinished tasks from today to consider carrying forward:
${JSON.stringify(context.unfinishedToday.map((t) => ({ title: t.title, category: t.category, priority: t.priority, plannedDurationMin: t.plannedDurationMin })))}

Recurring templates:
${JSON.stringify(context.recurringTasks.map((t) => ({ title: t.title, category: t.category, priority: t.priority, scheduledStart: t.scheduledStart, plannedDurationMin: t.plannedDurationMin })))}

Active goals:
${JSON.stringify(context.goals)}`;

  const res = await callAi(settings, prompt, systemInstruction, true);
  const parsed = extractJsonBlock<{ tasks: TomorrowProposal[] }>(res.text);
  return Array.isArray(parsed.tasks) ? parsed.tasks : [];
}

export type AnalysisMode =
  | 'daily_plan'
  | 'daily_summary'
  | 'weekly_summary'
  | 'habit_analysis'
  | 'dashboard_insight'
  | 'journal_summary';

export async function generateAiAnalysis(
  mode: AnalysisMode,
  dataSnapshot: Record<string, unknown>,
  settings: AppSettings
): Promise<string> {
  const instructionsByMode: Record<AnalysisMode, string> = {
    daily_plan:
      'Create a crisp, prioritized tactical plan for the rest of today based on pending tasks, habits, and energy/sleep metrics. Use short bullet points and concrete time blocks.',
    daily_summary:
      'Summarize today across productivity, study, habits, nutrition, sleep, and workout. Highlight wins and one clear adjustment for tomorrow.',
    weekly_summary:
      'Provide an executive weekly review from the 7-day records: completion trends, study hours, health trajectory, and top 2 bottlenecks.',
    habit_analysis:
      'Analyze the 14-day habit completion matrix. Identify which habits are solid, which are slipping on specific days, and give 2 concrete friction-reduction tactics.',
    dashboard_insight:
      'Write 3 ultra-concise, data-backed operational insights (max 1 sentence each) referencing the actual numbers provided.',
    journal_summary:
      'Synthesize the provided journal entries into key themes, recurring mindset breakthroughs, milestones achieved, and recommended focus.',
  };

  const systemInstruction = `You are GENESIS, a sharp, grounded personal operating system analyst. ${instructionsByMode[mode]}
Base every observation strictly on the user's real IndexedDB telemetry provided. Avoid generic fluff.`;

  const prompt = `Current Date: ${toLocalDateStr()}
Telemetry Snapshot:
${JSON.stringify(dataSnapshot)}`;

  const res = await callAi(settings, prompt, systemInstruction, false);
  return res.text.trim();
}

export async function summarizeJournalEntries(
  entries: JournalEntry[],
  settings: AppSettings
): Promise<string> {
  return generateAiAnalysis(
    'journal_summary',
    {
      entryCount: entries.length,
      entries: entries.slice(0, 20).map((e) => ({
        date: e.date,
        title: e.title,
        mood: e.mood,
        reflection: e.reflection,
        milestones: e.milestones,
        content: e.content.slice(0, 350),
      })),
    },
    settings
  );
}

export async function generateQuickStudySummary(
  sessions: StudySession[],
  settings: AppSettings
): Promise<string> {
  return generateAiAnalysis(
    'dashboard_insight',
    {
      recentStudySessions: sessions.slice(0, 10),
    },
    settings
  );
}
