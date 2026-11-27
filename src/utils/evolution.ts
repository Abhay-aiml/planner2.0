import { CosmicEra, DayRecord } from '../types/genesis';
import { diffCalendarDays, toLocalDateStr } from './date';

export const COSMIC_ERAS: CosmicEra[] = [
  {
    id: 1,
    name: 'Singularity',
    subtitle: 'Zero-Point Compression',
    dayStart: 1,
    dayEnd: 14,
    accentHex: '#38BDF8',
    description: 'Infinite potential compressed into a single point of disciplined intent.',
    milestoneUnlock: 'Establish foundational daily anchor routines.',
  },
  {
    id: 2,
    name: 'Quantum Spark',
    subtitle: 'Symmetry Breaking',
    dayStart: 15,
    dayEnd: 35,
    accentHex: '#06B6D4',
    description: 'First energy fluctuations crystallize into repeatable daily momentum.',
    milestoneUnlock: 'Sustain 14 days of tracked tasks and habits.',
  },
  {
    id: 3,
    name: 'Stellar Ignition',
    subtitle: 'Nuclear Fusion',
    dayStart: 36,
    dayEnd: 65,
    accentHex: '#F59E0B',
    description: 'Core habits ignite self-sustaining energy across focus, health, and learning.',
    milestoneUnlock: 'Cross Day 36 with rolling consistency above 60%.',
  },
  {
    id: 4,
    name: 'Protoplanetary Disk',
    subtitle: 'Accretion Orbit',
    dayStart: 66,
    dayEnd: 95,
    accentHex: '#FB923C',
    description: 'Scattered disciplines coalesce into structured orbital systems.',
    milestoneUnlock: 'Complete Quarter 1 of the 365-day cycle.',
  },
  {
    id: 5,
    name: 'Primordial Ocean',
    subtitle: 'Thermal Equilibrium',
    dayStart: 96,
    dayEnd: 130,
    accentHex: '#0EA5E9',
    description: 'Deep recovery, sleep rhythm, and endurance form a stable planetary surface.',
    milestoneUnlock: 'Maintain balanced rest and physical output.',
  },
  {
    id: 6,
    name: 'Biosphere Awakening',
    subtitle: 'Emergent Complexity',
    dayStart: 131,
    dayEnd: 165,
    accentHex: '#10B981',
    description: 'Compounding skills and daily knowledge spark living ecosystems.',
    milestoneUnlock: 'Unlock rich atmospheric flora in the Evolution Atlas.',
  },
  {
    id: 7,
    name: 'Noosphere Dawn',
    subtitle: 'Cognitive Lattice',
    dayStart: 166,
    dayEnd: 200,
    accentHex: '#14B8A6',
    description: 'Journal reflections and deep study synthesize into durable wisdom.',
    milestoneUnlock: 'Pass the half-year meridian at Day 183.',
  },
  {
    id: 8,
    name: 'Orbital Citadel',
    subtitle: 'Exospheric Architecture',
    dayStart: 201,
    dayEnd: 240,
    accentHex: '#3B82F6',
    description: 'Systems operate above friction; protocols run with effortless precision.',
    milestoneUnlock: 'Construct orbital ring infrastructure.',
  },
  {
    id: 9,
    name: 'Dyson Meridian',
    subtitle: 'Stellar Harvest',
    dayStart: 241,
    dayEnd: 280,
    accentHex: '#FBBF24',
    description: 'Full capture of daily energy across mind, body, and craft.',
    milestoneUnlock: 'Reach 75%+ rolling consistency in deep work.',
  },
  {
    id: 10,
    name: 'Galactic Lattice',
    subtitle: 'Interstellar Synthesis',
    dayStart: 281,
    dayEnd: 315,
    accentHex: '#6366F1',
    description: 'Long-horizon goals connect like constellations across months of execution.',
    milestoneUnlock: 'Cross Day 300 milestone.',
  },
  {
    id: 11,
    name: 'Starship Genesis',
    subtitle: 'Escape Velocity',
    dayStart: 316,
    dayEnd: 345,
    accentHex: '#22D3EE',
    description: 'All systems integrated into an autonomous vessel built for deep space.',
    milestoneUnlock: 'Final 50-day ignition sequence.',
  },
  {
    id: 12,
    name: 'Infinite Horizon',
    subtitle: 'Singularity Transcended',
    dayStart: 346,
    dayEnd: 365,
    accentHex: '#F8FAFC',
    description: 'From nothing to infinity: 365 calendar days of deliberate evolution.',
    milestoneUnlock: 'Complete the 365-day Genesis Cycle.',
  },
];

/**
 * Day counter (1-365) advances ONLY with real calendar time.
 * Completing more tasks never accelerates the day counter.
 */
export function getCalendarEvolutionDay(
  evolutionStartDate: string,
  todayStr: string = toLocalDateStr()
): number {
  const elapsed = diffCalendarDays(evolutionStartDate, todayStr);
  return Math.max(1, Math.min(365, elapsed + 1));
}

export function getEraForDay(day: number): CosmicEra {
  const clamped = Math.max(1, Math.min(365, day));
  return (
    COSMIC_ERAS.find((era) => clamped >= era.dayStart && clamped <= era.dayEnd) ||
    COSMIC_ERAS[0]
  );
}

/**
 * Rolling 14-day consistency score (0-100) controls the richness/lushness
 * of the Evolution Atlas world, independent of the calendar day counter.
 */
export function computeRollingConsistency(
  records: DayRecord[],
  todayStr: string = toLocalDateStr(),
  windowDays: number = 14
): number {
  if (records.length === 0) return 0;
  const recent = records
    .filter((r) => {
      const diff = diffCalendarDays(r.date, todayStr);
      return diff >= 0 && diff < windowDays;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  if (recent.length === 0) return 0;
  const total = recent.reduce((sum, r) => sum + r.consistencyScore, 0);
  // Penalize missing days gently so skipped days reduce richness
  const coverageFactor = Math.min(1, recent.length / Math.min(windowDays, 10));
  return Math.round((total / recent.length) * (0.45 + 0.55 * coverageFactor));
}

export function getWorldRichnessLabel(score: number): {
  label: string;
  atmosphere: string;
} {
  if (score >= 82) {
    return { label: 'Lush', atmosphere: 'Dense orbital ecology & radiant corona' };
  }
  if (score >= 60) {
    return { label: 'Balanced', atmosphere: 'Steady stellar luminescence & active rings' };
  }
  if (score >= 35) {
    return { label: 'Sparse', atmosphere: 'Thin drifting dust & muted core' };
  }
  return { label: 'Dormant', atmosphere: 'Minimal telemetry & low-density void' };
}
