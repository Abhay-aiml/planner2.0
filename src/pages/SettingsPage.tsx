import {
  Bell,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { testAiConnection } from '../ai/aiProvider';
import { db } from '../db/database';
import { ensureSeeded } from '../db/seed';
import { AiProviderType, AppSettings } from '../types/genesis';
import {
  exportAllToXlsx,
  exportJsonBackup,
  exportTableToCsv,
  restoreJsonBackup,
} from '../utils/exportData';
import {
  requestNotificationPermission,
  sendLocalNotification,
} from '../utils/notifications';

interface SettingsPageProps {
  settings: AppSettings;
}

export function SettingsPage({ settings }: SettingsPageProps) {
  const [userName, setUserName] = useState(settings.userName);
  const [aiProvider, setAiProvider] = useState<AiProviderType>(settings.aiProvider);
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey);
  const [showKey, setShowKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState(settings.geminiModel);
  const [ollamaEndpoint, setOllamaEndpoint] = useState(settings.ollamaEndpoint);
  const [ollamaModel, setOllamaModel] = useState(settings.ollamaModel);
  const [evolutionStartDate, setEvolutionStartDate] = useState(
    settings.evolutionStartDate
  );
  const [dailyCalorieTarget, setDailyCalorieTarget] = useState(
    settings.dailyCalorieTarget
  );
  const [dailyProteinTarget, setDailyProteinTarget] = useState(
    settings.dailyProteinTarget
  );
  const [dailyStudyTargetMin, setDailyStudyTargetMin] = useState(
    settings.dailyStudyTargetMin
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    settings.notificationsEnabled
  );

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setUserName(settings.userName);
    setAiProvider(settings.aiProvider);
    setGeminiApiKey(settings.geminiApiKey);
    setGeminiModel(settings.geminiModel);
    setOllamaEndpoint(settings.ollamaEndpoint);
    setOllamaModel(settings.ollamaModel);
    setEvolutionStartDate(settings.evolutionStartDate);
    setDailyCalorieTarget(settings.dailyCalorieTarget);
    setDailyProteinTarget(settings.dailyProteinTarget);
    setDailyStudyTargetMin(settings.dailyStudyTargetMin);
    setNotificationsEnabled(settings.notificationsEnabled);
  }, [settings]);

  const buildCandidateSettings = (): AppSettings => ({
    id: 'config',
    userName: userName.trim() || 'Commander',
    aiProvider,
    geminiApiKey: geminiApiKey.trim(),
    geminiModel: geminiModel.trim() || 'gemini-4-hydrogen',
    ollamaEndpoint: ollamaEndpoint.trim() || 'http://localhost:11434',
    ollamaModel: ollamaModel.trim() || 'llama3.2',
    evolutionStartDate,
    notificationsEnabled,
    dailyCalorieTarget: Number(dailyCalorieTarget) || 2350,
    dailyProteinTarget: Number(dailyProteinTarget) || 165,
    dailyStudyTargetMin: Number(dailyStudyTargetMin) || 120,
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const updated = buildCandidateSettings();
    await db.settings.put(updated);
    setStatusMsg('Settings saved locally to IndexedDB.');
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const candidate = buildCandidateSettings();
      await db.settings.put(candidate);
      const reply = await testAiConnection(candidate);
      setStatusMsg(reply);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI connection test failed.');
    } finally {
      setTestingAi(false);
    }
  };

  const handleTestNotification = async () => {
    setErrorMsg(null);
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      setNotificationsEnabled(true);
      await db.settings.put({ ...buildCandidateSettings(), notificationsEnabled: true });
      sendLocalNotification(
        'GENESIS Telemetry',
        'Local browser notifications are operational.'
      );
      setStatusMsg('Notification dispatched.');
    } else {
      setErrorMsg(`Notification permission status: ${perm}`);
    }
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const count = await restoreJsonBackup(text);
      setStatusMsg(`Restored ${count} records from JSON backup.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearAllData = async () => {
    await ensureSeeded(true);
    setConfirmReset(false);
    setStatusMsg('All local data cleared cleanly. Starting from Day 0.');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* AI Provider & Key Configuration */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-800 bg-[#0C1018] p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              AI Provider &amp; Local OS Configuration
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              All data and keys remain in your browser&apos;s IndexedDB. Zero backend servers.
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestAi}
            disabled={testingAi}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            {testingAi ? 'Testing...' : 'Test AI Connection'}
          </button>
        </div>

        {/* Provider Switch */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-2">Active AI Provider</label>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-[#07090E] p-1">
              <button
                type="button"
                onClick={() => setAiProvider('gemini')}
                className={`rounded-md py-2 text-xs font-medium transition-colors ${
                  aiProvider === 'gemini'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Gemini API (Default)
              </button>
              <button
                type="button"
                onClick={() => setAiProvider('ollama')}
                className={`rounded-md py-2 text-xs font-medium transition-colors ${
                  aiProvider === 'ollama'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Local Ollama
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-2">Profile Name</label>
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
            />
          </div>
        </div>

        {aiProvider === 'gemini' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Gemini API Key (stored locally in IndexedDB)
              </label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="Paste AIza... key or set VITE_GEMINI_API_KEY"
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] pl-3 pr-10 py-2 text-sm font-mono text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  aria-label="Toggle API key visibility"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Gemini Model</label>
              <input
                type="text"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="gemini-4-hydrogen"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Ollama Endpoint</label>
              <input
                type="url"
                value={ollamaEndpoint}
                onChange={(e) => setOllamaEndpoint(e.target.value)}
                placeholder="http://localhost:11434"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Ollama Model</label>
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                placeholder="llama3.2"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
              />
            </div>
          </div>
        )}

        {/* Daily Targets & Evolution Start */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-800/70">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Daily Calorie Target</label>
            <input
              type="number"
              value={dailyCalorieTarget}
              onChange={(e) => setDailyCalorieTarget(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Daily Protein Target (g)</label>
            <input
              type="number"
              value={dailyProteinTarget}
              onChange={(e) => setDailyProteinTarget(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Daily Study Target (min)</label>
            <input
              type="number"
              value={dailyStudyTargetMin}
              onChange={(e) => setDailyStudyTargetMin(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Evolution Day 1 Date</label>
            <input
              type="date"
              value={evolutionStartDate}
              onChange={(e) => setEvolutionStartDate(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <button
            type="button"
            onClick={handleTestNotification}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Bell className="h-3.5 w-3.5 text-amber-400" />
            Test Browser Notifications
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save Configuration
          </button>
        </div>
      </form>

      {/* Export (SheetJS XLSX/CSV) & JSON Backup/Restore */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-100">
            SheetJS Export (XLSX &amp; CSV)
          </h3>
          <p className="text-xs text-slate-400">
            Export all local IndexedDB tables into a multi-sheet Excel workbook or individual CSV files.
          </p>
          <button
            type="button"
            onClick={() => exportAllToXlsx()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            Download Full Workbook (.xlsx)
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {(
              [
                ['tasks', 'Tasks CSV'],
                ['dayRecords', 'Day Records CSV'],
                ['studySessions', 'Study CSV'],
                ['workoutLogs', 'Workouts CSV'],
                ['sleepLogs', 'Sleep CSV'],
                ['foodLogs', 'Nutrition CSV'],
              ] as const
            ).map(([table, label]) => (
              <button
                key={table}
                type="button"
                onClick={() => exportTableToCsv(table)}
                className="rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs text-slate-300 hover:border-slate-600 hover:text-slate-100"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-100">
            JSON Backup &amp; Restore
          </h3>
          <p className="text-xs text-slate-400">
            Create an exact portable snapshot of your entire GENESIS IndexedDB database or restore from a previous backup.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => exportJsonBackup()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              <Download className="h-4 w-4 text-cyan-400" />
              Export Full JSON Backup
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#07090E] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-amber-400" />
              Restore from JSON File
            </button>

            <div className="pt-3 border-t border-slate-800/80">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear All Local Data
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2">
                  <span className="text-xs text-rose-200">Erase all local tasks, logs, and world streak?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-xs text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllData}
                      className="rounded bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-400"
                    >
                      Confirm Clear
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
