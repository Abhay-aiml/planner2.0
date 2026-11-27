import { Check, Plus, Trash2 } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { createId, db } from '../db/database';
import { syncDayRecord } from '../db/seed';
import {
  AppSettings,
  FoodLog,
  SkincareLog,
  SleepLog,
  WeightLog,
  WorkoutLog,
} from '../types/genesis';
import {
  computeSleepDurationMin,
  formatMinutes,
  toLocalDateStr,
} from '../utils/date';

interface HealthPageProps {
  settings: AppSettings;
  workoutLogs: WorkoutLog[];
  sleepLogs: SleepLog[];
  foodLogs: FoodLog[];
  weightLogs: WeightLog[];
  skincareLogs: SkincareLog[];
}

type HealthTab = 'workouts' | 'sleep' | 'nutrition' | 'weight' | 'skincare';

export function HealthPage({
  settings,
  workoutLogs,
  sleepLogs,
  foodLogs,
  weightLogs,
  skincareLogs,
}: HealthPageProps) {
  const today = toLocalDateStr();
  const [tab, setTab] = useState<HealthTab>('workouts');

  // Workout state
  const [wType, setWType] = useState<WorkoutLog['type']>('strength');
  const [wTitle, setWTitle] = useState('');
  const [wDur, setWDur] = useState(45);
  const [wCal, setWCal] = useState(320);
  const [wDist, setWDist] = useState('');
  const [wSteps, setWSteps] = useState('');
  const [wIntensity, setWIntensity] = useState<WorkoutLog['intensity']>('moderate');

  // Sleep state
  const [sDate, setSDate] = useState(today);
  const [sBed, setSBed] = useState('23:15');
  const [sWake, setSWake] = useState('06:45');
  const [sQual, setSQual] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [sNotes, setSNotes] = useState('');

  // Food state
  const [fMeal, setFMeal] = useState<FoodLog['mealType']>('lunch');
  const [fName, setFName] = useState('');
  const [fCal, setFCal] = useState(550);
  const [fPro, setFPro] = useState(42);
  const [fCarb, setFCarb] = useState(55);
  const [fFat, setFFat] = useState(18);

  // Weight state
  const [wtDate, setWtDate] = useState(today);
  const [wtKg, setWtKg] = useState(75.0);
  const [wtBf, setWtBf] = useState(15.0);
  const [wtWaist, setWtWaist] = useState(80.5);
  const [wtChest, setWtChest] = useState(102.0);

  // Skincare state
  const [skRoutine, setSkRoutine] = useState<'am' | 'pm'>('am');
  const [skCond, setSkCond] = useState<SkincareLog['skinCondition']>('clear');
  const [skProducts, setSkProducts] = useState(
    'Gentle Cleanser, Vitamin C Serum, Ceramide Moisturizer, SPF 50'
  );
  const [skNotes, setSkNotes] = useState('');

  const sortedWorkouts = useMemo(
    () =>
      [...workoutLogs].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [workoutLogs]
  );

  const sortedSleep = useMemo(
    () =>
      [...sleepLogs].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [sleepLogs]
  );

  const sleepChartData = useMemo(
    () =>
      [...sleepLogs]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-14)
        .map((s) => ({
          date: s.date.slice(5),
          hours: Number((s.durationMin / 60).toFixed(2)),
          consistency: s.consistencyScore,
        })),
    [sleepLogs]
  );

  const todayFoods = useMemo(
    () => foodLogs.filter((f) => f.date === today),
    [foodLogs, today]
  );
  const macroTotals = useMemo(
    () =>
      todayFoods.reduce(
        (acc, f) => ({
          calories: acc.calories + f.calories,
          protein: acc.protein + f.proteinG,
          carbs: acc.carbs + f.carbsG,
          fat: acc.fat + f.fatG,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [todayFoods]
  );

  const sortedWeights = useMemo(
    () =>
      [...weightLogs].sort(
        (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
      ),
    [weightLogs]
  );

  const sortedSkincare = useMemo(
    () =>
      [...skincareLogs].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [skincareLogs]
  );

  const addWorkout = async (e: FormEvent) => {
    e.preventDefault();
    if (!wTitle.trim()) return;
    await db.workoutLogs.put({
      id: createId('wrk'),
      date: today,
      type: wType,
      title: wTitle.trim(),
      durationMin: Number(wDur) || 30,
      caloriesBurned: Number(wCal) || 200,
      distanceKm: wDist ? Number(wDist) : undefined,
      steps: wSteps ? Number(wSteps) : undefined,
      intensity: wIntensity,
      createdAt: new Date().toISOString(),
    });
    await syncDayRecord(today);
    setWTitle('');
  };

  const addSleep = async (e: FormEvent) => {
    e.preventDefault();
    const durationMin = computeSleepDurationMin(sBed, sWake);
    await db.sleepLogs.put({
      id: createId('slp'),
      date: sDate,
      bedtime: sBed,
      wakeTime: sWake,
      durationMin,
      quality: sQual,
      consistencyScore: durationMin >= 420 && durationMin <= 540 ? 92 : 72,
      notes: sNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    await syncDayRecord(sDate);
    setSNotes('');
  };

  const addFood = async (e: FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) return;
    await db.foodLogs.put({
      id: createId('fd'),
      date: today,
      mealType: fMeal,
      name: fName.trim(),
      calories: Number(fCal) || 0,
      proteinG: Number(fPro) || 0,
      carbsG: Number(fCarb) || 0,
      fatG: Number(fFat) || 0,
      createdAt: new Date().toISOString(),
    });
    await syncDayRecord(today);
    setFName('');
  };

  const addWeight = async (e: FormEvent) => {
    e.preventDefault();
    await db.weightLogs.put({
      id: createId('wgt'),
      date: wtDate,
      weightKg: Number(wtKg),
      bodyFatPct: Number(wtBf) || undefined,
      waistCm: Number(wtWaist) || undefined,
      chestCm: Number(wtChest) || undefined,
      createdAt: new Date().toISOString(),
    });
  };

  const addSkincare = async (e: FormEvent) => {
    e.preventDefault();
    await db.skincareLogs.put({
      id: createId('sk'),
      date: today,
      routine: skRoutine,
      completed: true,
      products: skProducts
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      skinCondition: skCond,
      notes: skNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setSkNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0C1018] p-1 w-fit">
        {(
          [
            ['workouts', 'Workouts & Cardio'],
            ['sleep', 'Sleep'],
            ['nutrition', 'Nutrition'],
            ['weight', 'Weight & Body'],
            ['skincare', 'Skincare'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* WORKOUTS TAB */}
      {tab === 'workouts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={addWorkout}
            className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-[#0C1018] p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-slate-100">
              Log Training / Cardio
            </h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Session Title</label>
              <input
                type="text"
                required
                value={wTitle}
                onChange={(e) => setWTitle(e.target.value)}
                placeholder="e.g., Zone 2 Tempo Run"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Type</label>
                <select
                  value={wType}
                  onChange={(e) => setWType(e.target.value as WorkoutLog['type'])}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="strength">Strength</option>
                  <option value="cardio">Cardio</option>
                  <option value="walking">Walking</option>
                  <option value="hiit">HIIT</option>
                  <option value="mobility">Mobility</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Intensity</label>
                <select
                  value={wIntensity}
                  onChange={(e) =>
                    setWIntensity(e.target.value as WorkoutLog['intensity'])
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Duration (min)</label>
                <input
                  type="number"
                  value={wDur}
                  onChange={(e) => setWDur(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Calories</label>
                <input
                  type="number"
                  value={wCal}
                  onChange={(e) => setWCal(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Distance (km)</label>
                <input
                  type="number"
                  step="0.1"
                  value={wDist}
                  onChange={(e) => setWDist(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Steps</label>
                <input
                  type="number"
                  value={wSteps}
                  onChange={(e) => setWSteps(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Workout
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-800/80 bg-[#0C1018] divide-y divide-slate-800/70">
            <div className="p-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Training &amp; Cardio Log
              </h3>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {sortedWorkouts.length} sessions
              </span>
            </div>
            {sortedWorkouts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No workouts logged yet. Add a strength, cardio, or walking session to ignite your Sanctuary Braziers.
              </div>
            ) : (
              sortedWorkouts.map((w) => (
                <div key={w.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-100">{w.title}</p>
                    <p className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                      {w.date} · {w.type} · {w.intensity} intensity
                      {w.distanceKm ? ` · ${w.distanceKm} km` : ''}
                      {w.steps ? ` · ${w.steps.toLocaleString()} steps` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 font-mono text-xs tabular-nums">
                    <span className="text-cyan-300">{formatMinutes(w.durationMin)}</span>
                    <span className="text-slate-300">{w.caloriesBurned} kcal</span>
                    <button
                      type="button"
                      onClick={() => db.workoutLogs.delete(w.id).then(() => syncDayRecord(w.date))}
                      className="text-slate-500 hover:text-rose-400"
                      aria-label="Delete workout"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SLEEP TAB */}
      {tab === 'sleep' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-5">
            <h3 className="font-display text-sm font-semibold text-slate-100 mb-4">
              14-Day Sleep Duration (Hours)
            </h3>
            <div className="h-56 w-full">
              {sleepChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Log your first sleep session below to plot your 14-day sleep curve.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sleepChartData}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                    <YAxis domain={[0, 12]} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0C1018',
                        borderColor: '#1e293b',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="hours"
                      stroke="#06B6D4"
                      fill="#06B6D4"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={addSleep}
              className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-[#0C1018] p-5 space-y-4 h-fit"
            >
              <h3 className="font-display text-base font-semibold text-slate-100">
                Log Sleep Session
              </h3>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Wake Date</label>
                <input
                  type="date"
                  value={sDate}
                  onChange={(e) => setSDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs font-mono text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Bedtime</label>
                  <input
                    type="time"
                    value={sBed}
                    onChange={(e) => setSBed(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Wake Time</label>
                  <input
                    type="time"
                    value={sWake}
                    onChange={(e) => setSWake(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Quality (1–5) · Duration:{' '}
                  <span className="font-mono text-cyan-300">
                    {formatMinutes(computeSleepDurationMin(sBed, sWake))}
                  </span>
                </label>
                <select
                  value={sQual}
                  onChange={(e) => setSQual(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
                >
                  <option value={5}>5 — Deep &amp; Restorative</option>
                  <option value={4}>4 — Solid Recovery</option>
                  <option value={3}>3 — Moderate</option>
                  <option value={2}>2 — Fragmented</option>
                  <option value={1}>1 — Poor</option>
                </select>
              </div>
              <input
                type="text"
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                placeholder="Notes..."
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Save Sleep Log
              </button>
            </form>

            <div className="lg:col-span-8 rounded-xl border border-slate-800/80 bg-[#0C1018] divide-y divide-slate-800/70">
              {sortedSleep.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No sleep logs recorded yet. Log your sleep duration and quality on the left.
                </div>
              ) : (
                sortedSleep.slice(0, 12).map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-mono text-sm text-slate-100 tabular-nums">
                        {s.date} · {s.bedtime} → {s.wakeTime}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Quality {s.quality}/5 · Consistency {s.consistencyScore}%
                        {s.notes ? ` · ${s.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-sm text-cyan-300 tabular-nums">
                      <span>{formatMinutes(s.durationMin)}</span>
                      <button
                        type="button"
                        onClick={() => db.sleepLogs.delete(s.id).then(() => syncDayRecord(s.date))}
                        className="text-slate-500 hover:text-rose-400"
                        aria-label="Delete sleep log"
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
      )}

      {/* NUTRITION TAB */}
      {tab === 'nutrition' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
              <span className="text-xs text-slate-400">Calories Today</span>
              <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
                {macroTotals.calories}
                <span className="text-xs text-slate-500 ml-1">
                  / {settings.dailyCalorieTarget}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
              <span className="text-xs text-slate-400">Protein</span>
              <p className="font-mono text-2xl font-bold text-cyan-300 tabular-nums mt-1">
                {macroTotals.protein}g
                <span className="text-xs text-slate-500 ml-1">
                  / {settings.dailyProteinTarget}g
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
              <span className="text-xs text-slate-400">Carbohydrates</span>
              <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
                {macroTotals.carbs}g
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-4">
              <span className="text-xs text-slate-400">Fats</span>
              <p className="font-mono text-2xl font-bold text-slate-100 tabular-nums mt-1">
                {macroTotals.fat}g
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={addFood}
              className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3 h-fit"
            >
              <h3 className="font-display text-base font-semibold text-slate-100">
                Log Food Item
              </h3>
              <select
                value={fMeal}
                onChange={(e) => setFMeal(e.target.value as FoodLog['mealType'])}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </select>
              <input
                type="text"
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="Meal description..."
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Calories</label>
                  <input
                    type="number"
                    value={fCal}
                    onChange={(e) => setFCal(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Protein (g)</label>
                  <input
                    type="number"
                    value={fPro}
                    onChange={(e) => setFPro(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Carbs (g)</label>
                  <input
                    type="number"
                    value={fCarb}
                    onChange={(e) => setFCarb(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Fat (g)</label>
                  <input
                    type="number"
                    value={fFat}
                    onChange={(e) => setFFat(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Add Meal
              </button>
            </form>

            <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0C1018] divide-y divide-slate-800/70">
              {foodLogs.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No meals logged yet. Add a meal on the left to track calories and macros.
                </div>
              ) : (
                foodLogs
                  .slice()
                  .sort(
                    (a, b) =>
                      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
                  )
                  .slice(0, 15)
                  .map((f) => (
                    <div key={f.id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-100">{f.name}</p>
                        <p className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                          {f.date} · {f.mealType} · P {f.proteinG}g · C {f.carbsG}g · F {f.fatG}g
                        </p>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs text-slate-200 tabular-nums">
                        <span>{f.calories} kcal</span>
                        <button
                          type="button"
                          onClick={() => db.foodLogs.delete(f.id).then(() => syncDayRecord(f.date))}
                          className="text-slate-500 hover:text-rose-400"
                          aria-label="Delete food log"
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
      )}

      {/* WEIGHT & MEASUREMENTS TAB */}
      {tab === 'weight' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#0C1018] p-5">
            <h3 className="font-display text-sm font-semibold text-slate-100 mb-4">
              Body Weight Trend (kg)
            </h3>
            <div className="h-56 w-full">
              {sortedWeights.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Log your body weight below to track your trend curve.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sortedWeights}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                    <YAxis domain={['dataMin - 1', 'dataMax + 1']} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0C1018',
                        borderColor: '#1e293b',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="weightKg"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={addWeight}
              className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-3 h-fit"
            >
              <h3 className="font-display text-base font-semibold text-slate-100">
                Log Weight &amp; Measurements
              </h3>
              <input
                type="date"
                value={wtDate}
                onChange={(e) => setWtDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs font-mono text-slate-100"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={wtKg}
                    onChange={(e) => setWtKg(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Body Fat %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={wtBf}
                    onChange={(e) => setWtBf(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Waist (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={wtWaist}
                    onChange={(e) => setWtWaist(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Chest (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={wtChest}
                    onChange={(e) => setWtChest(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-2.5 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Save Measurement
              </button>
            </form>

            <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0C1018] divide-y divide-slate-800/70">
              {sortedWeights.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No weight or body measurements logged yet.
                </div>
              ) : (
                sortedWeights
                  .slice()
                  .reverse()
                  .map((w) => (
                    <div key={w.id} className="p-4 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-300">{w.date}</span>
                      <div className="flex items-center gap-4 text-slate-200">
                        <span className="text-sm font-semibold text-emerald-400">{w.weightKg} kg</span>
                        {w.bodyFatPct != null && w.bodyFatPct > 0 && <span>{w.bodyFatPct}% BF</span>}
                        {w.waistCm != null && w.waistCm > 0 && <span>Waist {w.waistCm} cm</span>}
                        {w.chestCm != null && w.chestCm > 0 && <span>Chest {w.chestCm} cm</span>}
                        <button
                          type="button"
                          onClick={() => db.weightLogs.delete(w.id)}
                          className="text-slate-500 hover:text-rose-400"
                          aria-label="Delete weight log"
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
      )}

      {/* SKINCARE TAB */}
      {tab === 'skincare' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={addSkincare}
            className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1018] p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-base font-semibold text-slate-100">
              Log AM / PM Skincare Routine
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Routine</label>
                <select
                  value={skRoutine}
                  onChange={(e) => setSkRoutine(e.target.value as 'am' | 'pm')}
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="am">Morning (AM)</option>
                  <option value="pm">Evening (PM)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Skin Condition</label>
                <select
                  value={skCond}
                  onChange={(e) =>
                    setSkCond(e.target.value as SkincareLog['skinCondition'])
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="clear">Clear</option>
                  <option value="balanced">Balanced</option>
                  <option value="dry">Dry</option>
                  <option value="irritated">Irritated</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Products Applied (comma separated)
              </label>
              <textarea
                rows={2}
                value={skProducts}
                onChange={(e) => setSkProducts(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Progress Notes</label>
              <input
                type="text"
                value={skNotes}
                onChange={(e) => setSkNotes(e.target.value)}
                placeholder="Texture, hydration, barrier notes..."
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Check className="h-3.5 w-3.5" />
              Complete Routine
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0C1018] divide-y divide-slate-800/70">
            <div className="p-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Routine Consistency &amp; Journal
              </h3>
              <span className="font-mono text-xs text-cyan-400 tabular-nums">
                {sortedSkincare.length} logged routines
              </span>
            </div>
            {sortedSkincare.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No skincare routines logged yet. Complete an AM or PM routine on the left.
              </div>
            ) : (
              sortedSkincare.map((s) => (
                <div key={s.id} className="p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-100">
                      {s.date} · {s.routine.toUpperCase()} Protocol ({s.skinCondition})
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {s.products.join(' · ')}
                    </p>
                    {s.notes && (
                      <p className="text-xs text-slate-300 mt-1 italic">{s.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => db.skincareLogs.delete(s.id)}
                    className="text-slate-500 hover:text-rose-400"
                    aria-label="Delete skincare log"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
