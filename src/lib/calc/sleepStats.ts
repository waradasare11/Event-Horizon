import {
  SleepLog,
  SleepQualityScore,
  SleepQualityLabel,
  SleepCorrelationMetrics,
  WorkoutCompletionLog,
} from '../../types';

export const SLEEP_QUALITY_MAP: Record<SleepQualityScore, { label: SleepQualityLabel; shortLabel: string; description: string }> = {
  1: { label: 'Poor', shortLabel: 'Poor', description: 'Severe restlessness or <50% continuity' },
  2: { label: 'Fragmented', shortLabel: 'Frag.', description: 'Frequent awakenings or light sleep' },
  3: { label: 'Average', shortLabel: 'Avg', description: 'Acceptable rest with mild fatigue' },
  4: { label: 'Good', shortLabel: 'Good', description: 'Solid recovery and clear focus' },
  5: { label: 'Restful', shortLabel: 'Restful', description: 'Deep slow-wave & REM restoration' },
};

export function getSleepQualityLabel(score: SleepQualityScore): SleepQualityLabel {
  return SLEEP_QUALITY_MAP[score]?.label || 'Average';
}

export function computeHoursFromBedWake(bedTime?: string, wakeTime?: string): number | null {
  if (!bedTime || !wakeTime) return null;
  const bedMatch = /^(\d{1,2}):(\d{2})$/.exec(bedTime.trim());
  const wakeMatch = /^(\d{1,2}):(\d{2})$/.exec(wakeTime.trim());
  if (!bedMatch || !wakeMatch) return null;

  const bedMin = parseInt(bedMatch[1], 10) * 60 + parseInt(bedMatch[2], 10);
  const wakeMin = parseInt(wakeMatch[1], 10) * 60 + parseInt(wakeMatch[2], 10);

  let diffMin = wakeMin - bedMin;
  if (diffMin <= 0) {
    diffMin += 24 * 60;
  }

  const hours = Number((diffMin / 60).toFixed(1));
  if (!Number.isFinite(hours) || hours < 0.5 || hours > 18) return null;
  return hours;
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den === 0) return null;
  return Number((num / den).toFixed(2));
}

function round1(val: number): number {
  return Number(val.toFixed(1));
}

export interface SleepWorkoutChartPoint {
  date: string;
  label: string;
  sleepHours: number | null;
  qualityScore: number | null;
  qualityLabel?: string;
  rpeAverage: number | null;
  totalVolumeKg: number | null;
  durationMin: number | null;
  dayName?: string;
}

export function computeSleepWorkoutCorrelation(
  sleepLogs: SleepLog[],
  workoutLogs: WorkoutCompletionLog[]
): {
  metrics: SleepCorrelationMetrics;
  pairedSeries: SleepWorkoutChartPoint[];
  pairedRecords: Array<{
    date: string;
    durationHours: number;
    qualityScore: number;
    qualityLabel: string;
    rpeAverage: number;
    totalVolumeKg: number;
    durationMin: number;
    dayName: string;
  }>;
} {
  const validSleep = (sleepLogs || [])
    .filter((s) => s && typeof s.date === 'string' && Number.isFinite(Number(s.durationHours)))
    .sort((a, b) => a.date.localeCompare(b.date));

  const sleepByDate = new Map<string, SleepLog>();
  for (const s of validSleep) {
    sleepByDate.set(s.date, s);
  }

  // Group non-rest workouts by date (average RPE if multiple logs in a day, sum volume/duration)
  const trainingWorkouts = (workoutLogs || []).filter((w) => w && typeof w.date === 'string' && !w.isRestDay);
  const workoutByDate = new Map<
    string,
    { rpeValues: number[]; totalVolumeKg: number; durationMin: number; dayNames: string[] }
  >();

  for (const w of trainingWorkouts) {
    const existing = workoutByDate.get(w.date) || {
      rpeValues: [],
      totalVolumeKg: 0,
      durationMin: 0,
      dayNames: [],
    };
    const rpeVal =
      typeof w.rpeAverage === 'number' && Number.isFinite(w.rpeAverage)
        ? w.rpeAverage
        : w.loggedExercises && w.loggedExercises.length > 0
          ? w.loggedExercises.reduce((acc, ex) => acc + (ex.rpeLogged || 0), 0) /
            Math.max(1, w.loggedExercises.filter((ex) => typeof ex.rpeLogged === 'number').length)
          : NaN;

    if (Number.isFinite(rpeVal) && rpeVal > 0) {
      existing.rpeValues.push(rpeVal);
    }
    const derivedVol =
      typeof w.totalVolumeKg === 'number' && w.totalVolumeKg > 0
        ? w.totalVolumeKg
        : (w.loggedExercises || []).reduce((sum, ex) => sum + (ex.volumeKg || ex.sets * ex.reps * ex.weightKg || 0), 0);

    existing.totalVolumeKg += derivedVol;
    existing.durationMin += w.durationMin || 0;
    if (w.dayName) existing.dayNames.push(w.dayName);
    workoutByDate.set(w.date, existing);
  }

  const allDates = Array.from(new Set([...sleepByDate.keys(), ...workoutByDate.keys()])).sort();
  const recentDates = allDates.slice(-14);

  const pairedSeries: SleepWorkoutChartPoint[] = recentDates.map((date) => {
    const s = sleepByDate.get(date);
    const w = workoutByDate.get(date);
    const avgRpe =
      w && w.rpeValues.length > 0
        ? round1(w.rpeValues.reduce((a, b) => a + b, 0) / w.rpeValues.length)
        : null;

    const shortDate = date.length >= 10 ? `${date.slice(5, 7)}/${date.slice(8, 10)}` : date;

    return {
      date,
      label: shortDate,
      sleepHours: s ? round1(s.durationHours) : null,
      qualityScore: s ? s.qualityScore : null,
      qualityLabel: s?.qualityLabel,
      rpeAverage: avgRpe,
      totalVolumeKg: w ? Math.round(w.totalVolumeKg) : null,
      durationMin: w ? Math.round(w.durationMin) : null,
      dayName: w?.dayNames.join(', '),
    };
  });

  // Build paired records where BOTH sleep and workout RPE exist on the same day
  const pairedRecords: Array<{
    date: string;
    durationHours: number;
    qualityScore: number;
    qualityLabel: string;
    rpeAverage: number;
    totalVolumeKg: number;
    durationMin: number;
    dayName: string;
  }> = [];

  for (const date of allDates) {
    const s = sleepByDate.get(date);
    const w = workoutByDate.get(date);
    if (s && w && w.rpeValues.length > 0) {
      const avgRpe = round1(w.rpeValues.reduce((a, b) => a + b, 0) / w.rpeValues.length);
      pairedRecords.push({
        date,
        durationHours: round1(s.durationHours),
        qualityScore: s.qualityScore,
        qualityLabel: s.qualityLabel,
        rpeAverage: avgRpe,
        totalVolumeKg: Math.round(w.totalVolumeKg),
        durationMin: Math.round(w.durationMin),
        dayName: w.dayNames[0] || 'Training Session',
      });
    }
  }

  const avgSleepHours =
    validSleep.length > 0
      ? round1(validSleep.reduce((sum, s) => sum + Number(s.durationHours), 0) / validSleep.length)
      : null;

  const avgSleepQuality =
    validSleep.length > 0
      ? round1(validSleep.reduce((sum, s) => sum + Number(s.qualityScore), 0) / validSleep.length)
      : null;

  const allRpeEntries = Array.from(workoutByDate.values()).flatMap((w) => w.rpeValues);
  const avgRpeAll =
    allRpeEntries.length > 0
      ? round1(allRpeEntries.reduce((a, b) => a + b, 0) / allRpeEntries.length)
      : null;

  const under7 = pairedRecords.filter((p) => p.durationHours < 7);
  const plus7 = pairedRecords.filter((p) => p.durationHours >= 7);

  const avgRpeUnder7h =
    under7.length > 0 ? round1(under7.reduce((s, p) => s + p.rpeAverage, 0) / under7.length) : null;
  const avgRpe7hPlus =
    plus7.length > 0 ? round1(plus7.reduce((s, p) => s + p.rpeAverage, 0) / plus7.length) : null;

  const rpeDeltaHours =
    avgRpeUnder7h !== null && avgRpe7hPlus !== null
      ? Number((avgRpeUnder7h - avgRpe7hPlus).toFixed(2))
      : null;

  const under7Vol = under7.filter((p) => p.totalVolumeKg > 0);
  const plus7Vol = plus7.filter((p) => p.totalVolumeKg > 0);

  const avgVolumeUnder7h =
    under7Vol.length > 0
      ? Math.round(under7Vol.reduce((s, p) => s + p.totalVolumeKg, 0) / under7Vol.length)
      : null;
  const avgVolume7hPlus =
    plus7Vol.length > 0
      ? Math.round(plus7Vol.reduce((s, p) => s + p.totalVolumeKg, 0) / plus7Vol.length)
      : null;

  const lowQ = pairedRecords.filter((p) => p.qualityScore <= 2);
  const highQ = pairedRecords.filter((p) => p.qualityScore >= 4);

  const avgRpeLowQuality =
    lowQ.length > 0 ? round1(lowQ.reduce((s, p) => s + p.rpeAverage, 0) / lowQ.length) : null;
  const avgRpeHighQuality =
    highQ.length > 0 ? round1(highQ.reduce((s, p) => s + p.rpeAverage, 0) / highQ.length) : null;

  const durationRpeCorrelation = pearsonCorrelation(
    pairedRecords.map((p) => p.durationHours),
    pairedRecords.map((p) => p.rpeAverage)
  );
  const qualityRpeCorrelation = pearsonCorrelation(
    pairedRecords.map((p) => p.qualityScore),
    pairedRecords.map((p) => p.rpeAverage)
  );

  return {
    metrics: {
      sleepEntriesCount: validSleep.length,
      workoutEntriesCount: trainingWorkouts.length,
      pairedDaysCount: pairedRecords.length,
      avgSleepHours,
      avgSleepQuality,
      avgRpeAll,
      avgRpeUnder7h,
      avgRpe7hPlus,
      rpeDeltaHours,
      avgVolumeUnder7h,
      avgVolume7hPlus,
      avgRpeLowQuality,
      avgRpeHighQuality,
      durationRpeCorrelation,
      qualityRpeCorrelation,
    },
    pairedSeries,
    pairedRecords,
  };
}
