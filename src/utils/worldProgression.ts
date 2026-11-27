import { db } from '../db/database';
import { DayRecord, WorldBiomeStage, WorldProgressionState } from '../types/genesis';
import { addDays, diffCalendarDays, toLocalDateStr } from './date';

export const WORLD_BIOME_STAGES: WorldBiomeStage[] = [
  {
    id: 0,
    name: 'Barren Ash & Dormant Seed',
    dayStart: 0,
    dayEnd: 0,
    accentHex: '#F43F5E',
    skyHex: '#07060A',
    fogHex: '#0B0910',
    summary:
      'World dormant or collapsed after a missed day. Complete a real daily task to plant your first seed.',
    discovery: 'Cratered Obsidian Soil',
  },
  {
    id: 1,
    name: 'Primordial Seed',
    dayStart: 1,
    dayEnd: 3,
    accentHex: '#FBBF24',
    skyHex: '#090D16',
    fogHex: '#0D1320',
    summary:
      'A luminous golden seed cracks open in the center of the valley, sending out tender green shoots.',
    discovery: 'First Radiant Sprout',
  },
  {
    id: 2,
    name: 'Emerald Sapling',
    dayStart: 4,
    dayEnd: 12,
    accentHex: '#34D399',
    skyHex: '#08121A',
    fogHex: '#0B1924',
    summary:
      'Roots anchor deep into the soil as a sturdy young sapling unfurls layered leaves.',
    discovery: 'Mossy Hearthstones & Spirit Fox',
  },
  {
    id: 3,
    name: 'Ancient Mother Tree',
    dayStart: 13,
    dayEnd: 30,
    accentHex: '#10B981',
    skyHex: '#071520',
    fogHex: '#0A1E2B',
    summary:
      'The central tree towers above the ridge with wide branches, a crystal brook, and lantern bridge.',
    discovery: 'Crystal Brook, Footbridge & Sky Birds',
  },
  {
    id: 4,
    name: 'Mini Trees Grove',
    dayStart: 31,
    dayEnd: 75,
    accentHex: '#22D3EE',
    skyHex: '#061622',
    fogHex: '#0A2030',
    summary:
      'Pine and blossom broadleaf trees sprout across the rolling hills, turning a lone oak into a living grove.',
    discovery: 'Valley Grove & Guardian Stag',
  },
  {
    id: 5,
    name: 'Magical Bioluminescent Forest',
    dayStart: 76,
    dayEnd: 150,
    accentHex: '#38BDF8',
    skyHex: '#071326',
    fogHex: '#0B1C36',
    summary:
      'Glowing fungi, floating fireflies, mana crystals, and an ancient Waystone Arch awaken.',
    discovery: 'Runic Torii & Rising Sky-Lanterns',
  },
  {
    id: 6,
    name: 'Skyward Floating Islands',
    dayStart: 151,
    dayEnd: 240,
    accentHex: '#818CF8',
    skyHex: '#091028',
    fogHex: '#0F1838',
    summary:
      'Islands lift into the sky with cascading waterfalls and suspended spirit sanctuaries.',
    discovery: 'Levitating Isles & Skyfalls',
  },
  {
    id: 7,
    name: 'Celestial Sanctuary',
    dayStart: 241,
    dayEnd: 315,
    accentHex: '#A78BFA',
    skyHex: '#0B0E26',
    fogHex: '#131638',
    summary:
      'Crystalline observatory spires weave into the forest canopy beneath shimmering aurora ribbons.',
    discovery: 'Aurora Ribbon & Astral Rings',
  },
  {
    id: 8,
    name: 'Infinite 365-Day World',
    dayStart: 316,
    dayEnd: 365,
    accentHex: '#FDE68A',
    skyHex: '#0B1024',
    fogHex: '#121A3A',
    summary:
      'Every region across the horizon is discovered—an autonomous, radiant world of 365 unbroken days.',
    discovery: 'World-Tree Nexus & Orbiting Moons',
  },
];

export function getBiomeForWorldDay(day: number): WorldBiomeStage {
  const clamped = Math.max(0, Math.min(365, Math.round(day)));
  return (
    WORLD_BIOME_STAGES.find(
      (b) => clamped >= b.dayStart && clamped <= b.dayEnd
    ) || WORLD_BIOME_STAGES[0]
  );
}

export function getNextBiomeStage(day: number): WorldBiomeStage | null {
  const current = getBiomeForWorldDay(day);
  return WORLD_BIOME_STAGES.find((b) => b.id === current.id + 1) || null;
}

export function getDefaultWorldState(): WorldProgressionState {
  return {
    id: 'primary',
    streakDay: 0,
    bestStreakDay: 0,
    lastCompletedDate: null,
    totalTasksCompleted: 0,
    collapseCount: 0,
    lastCollapsedAt: null,
    history: [],
  };
}

/**
 * Inspects `dayRecords` and `worldState` to determine whether a past calendar day
 * within the active streak was missed (either > 1 day gap since last completion or
 * a DayRecord within the streak window recorded 0 completed tasks).
 */
export function detectMissedDayFromRecords(
  dayRecords: DayRecord[],
  state: WorldProgressionState,
  todayStr: string = toLocalDateStr()
): { missed: boolean; reason: string | null } {
  if (state.streakDay <= 0) {
    return { missed: false, reason: null };
  }

  if (state.lastCompletedDate) {
    const gap = diffCalendarDays(state.lastCompletedDate, todayStr);
    if (gap > 1) {
      return {
        missed: true,
        reason: `Missed ${gap - 1} calendar day(s) after ${state.lastCompletedDate}. World collapsed to Day 0.`,
      };
    }
  }

  const yesterdayStr = addDays(todayStr, -1);
  const anchorDate = state.lastCompletedDate || todayStr;
  const streakStartDate = addDays(anchorDate, -(Math.max(1, state.streakDay) - 1));
  const lastCollapseDate = state.lastCollapsedAt
    ? state.lastCollapsedAt.slice(0, 10)
    : null;

  const missedRecord = dayRecords
    .filter(
      (r) =>
        r.date < todayStr &&
        r.date >= streakStartDate &&
        (!lastCollapseDate || r.date > lastCollapseDate)
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((r) => r.tasksCompleted === 0 || r.date === yesterdayStr && r.tasksCompleted <= 0);

  if (missedRecord) {
    return {
      missed: true,
      reason: `DayRecord for ${missedRecord.date} shows 0 completed tasks. World collapsed to Day 0.`,
    };
  }

  return { missed: false, reason: null };
}

/**
 * Checks whether the streak broke due to a missed calendar day or missed DayRecord.
 * If missed, resets streakDay back to 0 and records a collapse event.
 */
export async function reconcileWorldStreak(
  todayStr: string = toLocalDateStr()
): Promise<{
  state: WorldProgressionState;
  collapsedNow: boolean;
  collapseReason: string | null;
}> {
  let state = await db.worldState.get('primary');
  if (!state) {
    state = getDefaultWorldState();
    await db.worldState.put(state);
    return { state, collapsedNow: false, collapseReason: null };
  }

  const dayRecords = await db.dayRecords.toArray();
  const check = detectMissedDayFromRecords(dayRecords, state, todayStr);

  if (check.missed && check.reason) {
    const collapsed: WorldProgressionState = {
      ...state,
      streakDay: 0,
      lastCompletedDate: null,
      collapseCount: state.collapseCount + 1,
      lastCollapsedAt: new Date().toISOString(),
      history: [
        {
          date: todayStr,
          day: 0,
          event: 'collapsed',
          detail: check.reason,
        },
        ...state.history.slice(0, 49),
      ],
    };
    await db.worldState.put(collapsed);
    return { state: collapsed, collapsedNow: true, collapseReason: check.reason };
  }

  return { state, collapsedNow: false, collapseReason: null };
}

/**
 * Called whenever a user completes a task.
 * Completing a daily task advances the 3D World by +1 day (if not already advanced today),
 * up to Day 365. If the streak had previously broken or is at Day 0, Day 1 plants a fresh Seed!
 */
export async function recordTaskCompletionForWorld(
  taskDate: string = toLocalDateStr(),
  taskTitle?: string
): Promise<{
  state: WorldProgressionState;
  advancedDay: boolean;
  collapsedFirst: boolean;
}> {
  const today = toLocalDateStr();
  if (taskDate > today) {
    const current = (await db.worldState.get('primary')) || getDefaultWorldState();
    return { state: current, advancedDay: false, collapsedFirst: false };
  }

  const { state: current, collapsedNow } = await reconcileWorldStreak(today);
  const effectiveDate = today;

  if (current.lastCompletedDate === effectiveDate && current.streakDay > 0) {
    const updated: WorldProgressionState = {
      ...current,
      totalTasksCompleted: current.totalTasksCompleted + 1,
    };
    await db.worldState.put(updated);
    return { state: updated, advancedDay: false, collapsedFirst: collapsedNow };
  }

  const nextDay = Math.min(365, current.streakDay + 1);
  const biome = getBiomeForWorldDay(nextDay);
  const nextState: WorldProgressionState = {
    ...current,
    streakDay: nextDay,
    bestStreakDay: Math.max(current.bestStreakDay, nextDay),
    lastCompletedDate: effectiveDate,
    totalTasksCompleted: current.totalTasksCompleted + 1,
    history: [
      {
        date: effectiveDate,
        day: nextDay,
        event: current.streakDay === 0 ? 'seeded' : 'advanced',
        detail:
          current.streakDay === 0
            ? `New Seed planted via "${taskTitle || 'Daily Task'}" — World born at Day 1.`
            : `Day ${nextDay} (${biome.name}) unlocked via "${taskTitle || 'Daily Task'}".`,
      },
      ...current.history.slice(0, 49),
    ],
  };

  await db.worldState.put(nextState);
  return { state: nextState, advancedDay: true, collapsedFirst: collapsedNow };
}
