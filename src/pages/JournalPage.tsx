import { Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { summarizeJournalEntries } from '../ai/aiProvider';
import { createId, db } from '../db/database';
import { AppSettings, JournalEntry } from '../types/genesis';
import { toLocalDateStr } from '../utils/date';

interface JournalPageProps {
  settings: AppSettings;
  entries: JournalEntry[];
}

export function JournalPage({ settings, entries }: JournalPageProps) {
  const today = toLocalDateStr();
  const [searchQuery, setSearchQuery] = useState('');
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Entry form
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState('');
  const [mood, setMood] = useState<JournalEntry['mood']>('focused');
  const [content, setContent] = useState('');
  const [reflection, setReflection] = useState('');
  const [eventsText, setEventsText] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [tagsText, setTagsText] = useState('');

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...entries].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    if (!q) return sorted;
    return sorted.filter((e) => {
      const haystack = [
        e.date,
        e.title,
        e.content,
        e.reflection,
        e.mood,
        ...e.events,
        ...e.milestones,
        ...e.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, searchQuery]);

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const nowIso = new Date().toISOString();
    await db.journalEntries.put({
      id: createId('jrn'),
      date,
      title: title.trim(),
      content: content.trim(),
      mood,
      reflection: reflection.trim(),
      events: eventsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      milestones: milestonesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      tags: tagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setTitle('');
    setContent('');
    setReflection('');
    setEventsText('');
    setMilestonesText('');
    setTagsText('');
  };

  const handleAiSummarize = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const summary = await summarizeJournalEntries(filteredEntries, settings);
      setAiSummary(summary);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to summarize journal.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search + AI Historical Summary Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search entries, reflections, events, milestones..."
            className="w-full rounded-lg border border-slate-800 bg-[#0C1018] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={handleAiSummarize}
          disabled={aiLoading || filteredEntries.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-4 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {aiLoading
            ? 'Synthesizing History...'
            : `AI Summarize (${filteredEntries.length} Entries)`}
        </button>
      </div>

      {aiError && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
          {aiError}
        </div>
      )}

      {aiSummary && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#0C1018] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-cyan-300">
              AI Historical Synthesis
            </h3>
            <button
              type="button"
              onClick={() => setAiSummary(null)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
            {aiSummary}
          </p>
        </div>
      )}

      {/* Main Split: New Entry + Entry Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveEntry}
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3.5 h-fit"
        >
          <h2 className="font-display text-base font-semibold text-slate-100">
            New Journal Entry
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">State / Mood</label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="focused">Focused</option>
                <option value="energized">Energized</option>
                <option value="reflective">Reflective</option>
                <option value="resilient">Resilient</option>
                <option value="tired">Tired</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Headline</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Core theme of the day..."
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Entry</label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="What happened, what clicked, what created friction..."
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Key Reflection</label>
            <input
              type="text"
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Single distilled lesson..."
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Events (comma sep)</label>
              <input
                type="text"
                value={eventsText}
                onChange={(e) => setEventsText(e.target.value)}
                placeholder="Shipped module, 5k run"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Milestones (comma sep)</label>
              <input
                type="text"
                value={milestonesText}
                onChange={(e) => setMilestonesText(e.target.value)}
                placeholder="14-day streak"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tags (comma sep)</label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="deep-work, systems, health"
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Journal Entry
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          {filteredEntries.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-10 text-center text-xs text-slate-400">
              No journal entries match your search.
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono text-slate-400">
                      {entry.date} · {entry.mood}
                      {entry.tags.length > 0 ? ` · ${entry.tags.join(', ')}` : ''}
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-100 mt-1">
                      {entry.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => db.journalEntries.delete(entry.id)}
                    className="text-slate-500 hover:text-rose-400 p-1"
                    aria-label="Delete entry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                  {entry.content}
                </p>

                {entry.reflection && (
                  <p className="text-xs text-cyan-300 border-t border-slate-800/80 pt-2.5">
                    Reflection: {entry.reflection}
                  </p>
                )}

                {(entry.events.length > 0 || entry.milestones.length > 0) && (
                  <div className="text-xs text-slate-400 space-y-1 pt-1">
                    {entry.events.length > 0 && (
                      <p>Events: {entry.events.join(' · ')}</p>
                    )}
                    {entry.milestones.length > 0 && (
                      <p className="text-amber-300">
                        Milestones: {entry.milestones.join(' · ')}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
