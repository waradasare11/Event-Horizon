import { describe, it, expect } from 'vitest';
import {
  getSleepQualityLabel,
  computeHoursFromBedWake,
  computeSleepWorkoutCorrelation,
} from './sleepStats';
import type { SleepLog, WorkoutCompletionLog } from '../../types';

describe('Sleep Statistics & Correlation Calculator', () => {
  describe('getSleepQualityLabel', () => {
    it('maps quality scores 1-5 to accurate labels', () => {
      expect(getSleepQualityLabel(1)).toBe('Poor');
      expect(getSleepQualityLabel(2)).toBe('Fragmented');
      expect(getSleepQualityLabel(3)).toBe('Average');
      expect(getSleepQualityLabel(4)).toBe('Good');
      expect(getSleepQualityLabel(5)).toBe('Restful');
    });
  });

  describe('computeHoursFromBedWake', () => {
    it('computes overnight sleep duration accurately across midnight', () => {
      expect(computeHoursFromBedWake('23:30', '07:00')).toBe(7.5);
      expect(computeHoursFromBedWake('22:15', '06:15')).toBe(8.0);
    });

    it('computes same-day sleep duration accurately', () => {
      expect(computeHoursFromBedWake('01:00', '08:30')).toBe(7.5);
    });

    it('returns null for missing or malformed inputs', () => {
      expect(computeHoursFromBedWake(undefined, '07:00')).toBeNull();
      expect(computeHoursFromBedWake('invalid', '07:00')).toBeNull();
    });
  });

  describe('computeSleepWorkoutCorrelation', () => {
    it('handles empty logs safely', () => {
      const result = computeSleepWorkoutCorrelation([], []);
      expect(result.metrics.sleepEntriesCount).toBe(0);
      expect(result.metrics.workoutEntriesCount).toBe(0);
      expect(result.metrics.pairedDaysCount).toBe(0);
      expect(result.metrics.avgSleepHours).toBeNull();
      expect(result.metrics.durationRpeCorrelation).toBeNull();
      expect(result.pairedSeries).toEqual([]);
      expect(result.pairedRecords).toEqual([]);
    });

    it('calculates <7h vs 7h+ RPE deltas and negative Pearson r when low sleep elevates RPE', () => {
      const sleepLogs: SleepLog[] = [
        { id: 's1', date: '2026-05-01', durationHours: 5.5, qualityScore: 2, qualityLabel: 'Fragmented', createdAt: '2026-05-01T07:00:00Z' },
        { id: 's2', date: '2026-05-02', durationHours: 6.0, qualityScore: 2, qualityLabel: 'Fragmented', createdAt: '2026-05-02T07:00:00Z' },
        { id: 's3', date: '2026-05-03', durationHours: 8.0, qualityScore: 5, qualityLabel: 'Restful', createdAt: '2026-05-03T07:00:00Z' },
        { id: 's4', date: '2026-05-04', durationHours: 8.5, qualityScore: 5, qualityLabel: 'Restful', createdAt: '2026-05-04T07:00:00Z' },
      ];

      const makeWorkout = (
        id: string,
        date: string,
        rpeAverage: number,
        totalVolumeKg: number
      ): WorkoutCompletionLog => ({
        id,
        date,
        dayId: `day_${id}`,
        dayName: 'Upper Hypertrophy',
        durationMin: 60,
        exercisesCompleted: 5,
        totalExercises: 5,
        rpeAverage,
        totalVolumeKg,
      });

      const workoutLogs: WorkoutCompletionLog[] = [
        makeWorkout('w1', '2026-05-01', 9.2, 7200),
        makeWorkout('w2', '2026-05-02', 8.8, 7600),
        makeWorkout('w3', '2026-05-03', 7.4, 9200),
        makeWorkout('w4', '2026-05-04', 7.0, 9600),
      ];

      const { metrics, pairedSeries, pairedRecords } = computeSleepWorkoutCorrelation(sleepLogs, workoutLogs);

      expect(metrics.sleepEntriesCount).toBe(4);
      expect(metrics.workoutEntriesCount).toBe(4);
      expect(metrics.pairedDaysCount).toBe(4);
      expect(metrics.avgSleepHours).toBe(7.0);
      expect(metrics.avgSleepQuality).toBe(3.5);
      expect(metrics.avgRpeUnder7h).toBe(9.0);
      expect(metrics.avgRpe7hPlus).toBe(7.2);
      expect(metrics.rpeDeltaHours).toBe(1.8);
      expect(metrics.avgVolumeUnder7h).toBe(7400);
      expect(metrics.avgVolume7hPlus).toBe(9400);
      expect(metrics.avgRpeLowQuality).toBe(9.0);
      expect(metrics.avgRpeHighQuality).toBe(7.2);
      expect(metrics.durationRpeCorrelation).toBeLessThan(-0.9);
      expect(metrics.qualityRpeCorrelation).toBeLessThan(-0.9);
      expect(pairedSeries).toHaveLength(4);
      expect(pairedRecords).toHaveLength(4);
    });

    it('excludes rest days from training correlation and derives RPE from loggedExercises when rpeAverage is absent', () => {
      const sleepLogs: SleepLog[] = [
        { id: 's1', date: '2026-05-10', durationHours: 7.5, qualityScore: 4, qualityLabel: 'Good', createdAt: '2026-05-10T07:00:00Z' },
        { id: 's2', date: '2026-05-11', durationHours: 8.0, qualityScore: 5, qualityLabel: 'Restful', createdAt: '2026-05-11T07:00:00Z' },
      ];

      const workoutLogs: WorkoutCompletionLog[] = [
        {
          id: 'w_rest',
          date: '2026-05-10',
          dayId: 'rest_1',
          dayName: 'Rest & Recovery',
          durationMin: 0,
          exercisesCompleted: 0,
          totalExercises: 0,
          isRestDay: true,
          rpeAverage: 5,
        },
        {
          id: 'w_train',
          date: '2026-05-11',
          dayId: 'lower_1',
          dayName: 'Lower Body',
          durationMin: 55,
          exercisesCompleted: 2,
          totalExercises: 2,
          loggedExercises: [
            { exerciseId: 'ex1', exerciseName: 'Barbell Back Squat', sets: 3, reps: 8, weightKg: 100, volumeKg: 2400, rpeLogged: 8 },
            { exerciseId: 'ex2', exerciseName: 'Romanian Deadlift', sets: 3, reps: 10, weightKg: 80, volumeKg: 2400, rpeLogged: 7 },
          ],
        },
      ];

      const { metrics, pairedRecords } = computeSleepWorkoutCorrelation(sleepLogs, workoutLogs);
      expect(metrics.workoutEntriesCount).toBe(1);
      expect(metrics.pairedDaysCount).toBe(1);
      expect(pairedRecords[0].rpeAverage).toBe(7.5);
      expect(pairedRecords[0].totalVolumeKg).toBe(4800);
    });
  });
});
