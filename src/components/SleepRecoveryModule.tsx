import React, { useState, useMemo, useEffect } from 'react';
import {
  Moon,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  Edit3,
  Loader2,
  AlertCircle,
  TrendingUp,
  Check,
  Clock,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  SleepLog,
  SleepQualityScore,
  SleepPerformanceInsightResult,
  WorkoutCompletionLog,
  UserProfile,
} from '../types';
import {
  SLEEP_QUALITY_MAP,
  getSleepQualityLabel,
  computeHoursFromBedWake,
  computeSleepWorkoutCorrelation,
} from '../lib/calc/sleepStats';

interface SleepRecoveryModuleProps {
  userProfile: UserProfile;
  sleepLogs: SleepLog[];
  workoutLogs: WorkoutCompletionLog[];
  onSaveSleepLog: (log: SleepLog) => void;
  onDeleteSleepLog: (id: string) => void;
}

const QUALITY_SCORES: SleepQualityScore[] = [1, 2, 3, 4, 5];

export const SleepRecoveryModule: React.FC<SleepRecoveryModuleProps> = ({
  userProfile,
  sleepLogs = [],
  workoutLogs = [],
  onSaveSleepLog,
  onDeleteSleepLog,
}) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const sortedSleepLogs = useMemo(
    () => [...sleepLogs].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [sleepLogs]
  );

  const todaySleep = useMemo(
    () => sortedSleepLogs.find((s) => s.date === todayStr),
    [sortedSleepLogs, todayStr]
  );

  // Form State
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [durationHours, setDurationHours] = useState<number>(
    todaySleep?.durationHours ?? userProfile?.dailySleepDurationHours ?? 7.5
  );
  const [qualityScore, setQualityScore] = useState<SleepQualityScore>(
    todaySleep?.qualityScore ?? 4
  );
  const [bedTime, setBedTime] = useState<string>(todaySleep?.bedTime || '23:00');
  const [wakeTime, setWakeTime] = useState<string>(todaySleep?.wakeTime || '06:30');
  const [notes, setNotes] = useState<string>(todaySleep?.notes || '');
  const [justSaved, setJustSaved] = useState<boolean>(false);

  // AI Insights State
  const [insightResult, setInsightResult] = useState<SleepPerformanceInsightResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Load existing log when selectedDate changes or remote data arrives
  useEffect(() => {
    const existing = sortedSleepLogs.find((s) => s.date === selectedDate);
    if (existing) {
      setDurationHours(existing.durationHours);
      setQualityScore(existing.qualityScore);
      setBedTime(existing.bedTime || '');
      setWakeTime(existing.wakeTime || '');
      setNotes(existing.notes || '');
    } else if (selectedDate === todayStr && !todaySleep) {
      setNotes('');
    }
  }, [selectedDate, sortedSleepLogs, todayStr, todaySleep]);

  const handleTimeChange = (newBed: string, newWake: string) => {
    setBedTime(newBed);
    setWakeTime(newWake);
    const computed = computeHoursFromBedWake(newBed, newWake);
    if (computed !== null) {
      setDurationHours(computed);
    }
  };

  const adjustDuration = (delta: number) => {
    setDurationHours((prev) => {
      const next = Math.min(14, Math.max(2, Number((prev + delta).toFixed(1))));
      return next;
    });
  };

  const handleSubmitSleep = (e: React.FormEvent) => {
    e.preventDefault();
    const clampedHours = Math.min(16, Math.max(0.5, Number(durationHours.toFixed(1))));
    const existingForDate = sortedSleepLogs.find((s) => s.date === selectedDate);
    const nowIso = new Date().toISOString();

    const newLog: SleepLog = {
      id: existingForDate?.id || `slp_${selectedDate}`,
      date: selectedDate,
      durationHours: clampedHours,
      qualityScore,
      qualityLabel: getSleepQualityLabel(qualityScore),
      bedTime: bedTime.trim() || undefined,
      wakeTime: wakeTime.trim() || undefined,
      notes: notes.trim() || undefined,
      createdAt: existingForDate?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSaveSleepLog(newLog);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2500);
  };

  const { metrics, pairedSeries } = useMemo(
    () => computeSleepWorkoutCorrelation(sortedSleepLogs, workoutLogs),
    [sortedSleepLogs, workoutLogs]
  );

  const handleRunAIAnalysis = async () => {
    if (sortedSleepLogs.length === 0) return;
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const res = await fetch('/api/sleep/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sleepLogs: sortedSleepLogs,
          workoutLogs,
          userProfile: {
            name: userProfile?.name,
            goal: userProfile?.goal,
            experienceLevel: userProfile?.experienceLevel,
            trainingDaysPerWeek: userProfile?.trainingDaysPerWeek,
            dailySleepDurationHours: userProfile?.dailySleepDurationHours,
          },
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.data) {
        throw new Error(json?.error || `Request failed with status ${res.status}`);
      }

      setInsightResult(json.data as SleepPerformanceInsightResult);
    } catch (err: any) {
      setAnalysisError(err?.message || 'Unable to generate sleep correlation insights right now.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const targetSleepHours = userProfile?.dailySleepDurationHours || 7.5;

  return (
    <section
      aria-label="Sleep Tracking & RPE Correlation"
      className="mt-5 rounded-[24px] p-5 sm:p-6 bg-[#0B1220] border border-[#1E3A5F] shadow-xl shadow-black/40 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1E3A5F]/70">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#132238] border border-[#1E3A5F] text-[#60A5FA] flex items-center justify-center shrink-0">
            <Moon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#E8F1FF] tracking-tight leading-snug">
              Sleep Recovery &amp; Training Correlation
            </h2>
            <p className="text-xs text-[#8BA3C7] mt-0.5 tabular-nums">
              {sortedSleepLogs.length > 0
                ? `${metrics.sleepEntriesCount} nights logged · ${metrics.avgSleepHours ?? '—'}h avg · ${metrics.avgSleepQuality ?? '—'}/5 quality · Target ${targetSleepHours}h`
                : `Log nightly sleep duration and quality to analyze workout RPE and performance`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunAIAnalysis}
          disabled={isAnalyzing || sortedSleepLogs.length === 0}
          className="h-10 px-4 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-md shadow-[#3B82F6]/20"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing Sleep &amp; RPE...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Analyze Sleep &amp; RPE Correlation</span>
            </>
          )}
        </button>
      </div>

      {/* Main 2-Column Workspace: Left = Quick Sleep Logger + History, Right = Chart + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Sleep Logger Form */}
        <form
          onSubmit={handleSubmitSleep}
          className="lg:col-span-5 rounded-2xl p-4 sm:p-5 bg-[#070C16]/70 border border-[#1E3A5F] space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#E8F1FF] uppercase tracking-wider">
              {sortedSleepLogs.some((s) => s.date === selectedDate) ? 'Update Sleep Log' : 'Log Sleep'}
            </span>
            <input
              type="date"
              value={selectedDate}
              max={todayStr}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Sleep log date"
              className="text-xs font-mono px-2.5 py-1.5 rounded-lg bg-[#0B1220] border border-[#1E3A5F] text-[#E8F1FF] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          {/* Duration Stepper & Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#8BA3C7]">Sleep Duration</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustDuration(-0.5)}
                  className="w-7 h-7 rounded-lg border border-[#1E3A5F] bg-[#0B1220] hover:bg-[#132238] text-[#8BA3C7] hover:text-[#E8F1FF] flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Decrease sleep by 30 minutes"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-lg font-black font-mono tabular-nums text-[#E8F1FF] min-w-[60px] text-center">
                  {durationHours.toFixed(1)}h
                </span>
                <button
                  type="button"
                  onClick={() => adjustDuration(0.5)}
                  className="w-7 h-7 rounded-lg border border-[#1E3A5F] bg-[#0B1220] hover:bg-[#132238] text-[#8BA3C7] hover:text-[#E8F1FF] flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Increase sleep by 30 minutes"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <input
              type="range"
              min={3}
              max={12}
              step={0.5}
              value={Math.min(12, Math.max(3, durationHours))}
              onChange={(e) => setDurationHours(parseFloat(e.target.value))}
              aria-label="Sleep duration hours slider"
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#8BA3C7]">
              <span>3.0h</span>
              <span>7.5h target</span>
              <span>12.0h</span>
            </div>
          </div>

          {/* Optional Bedtime / Wake Time auto-calculator */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#8BA3C7] mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#60A5FA]" />
                <span>Bedtime</span>
              </label>
              <input
                type="time"
                value={bedTime}
                onChange={(e) => handleTimeChange(e.target.value, wakeTime)}
                className="w-full text-xs font-mono px-2.5 py-2 rounded-lg bg-[#0B1220] border border-[#1E3A5F] text-[#E8F1FF] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#8BA3C7] mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#34D399]" />
                <span>Wake Time</span>
              </label>
              <input
                type="time"
                value={wakeTime}
                onChange={(e) => handleTimeChange(bedTime, e.target.value)}
                className="w-full text-xs font-mono px-2.5 py-2 rounded-lg bg-[#0B1220] border border-[#1E3A5F] text-[#E8F1FF] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          {/* Quality Selector (1-5) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#8BA3C7]">Sleep Quality</span>
              <span className="font-bold text-[#60A5FA]">
                {qualityScore}/5 · {SLEEP_QUALITY_MAP[qualityScore].label}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Sleep quality rating">
              {QUALITY_SCORES.map((score) => {
                const info = SLEEP_QUALITY_MAP[score];
                const isSelected = qualityScore === score;
                return (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setQualityScore(score)}
                    title={info.description}
                    className={`py-2 px-1 rounded-xl border text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#3B82F6]/20 border-[#3B82F6] text-[#E8F1FF]'
                        : 'bg-[#0B1220] border-[#1E3A5F] text-[#8BA3C7] hover:text-[#E8F1FF] hover:border-[#3B82F6]/50'
                    }`}
                  >
                    <div className="text-xs font-black font-mono tabular-nums">{score}</div>
                    <div className="text-[10px] font-semibold truncate">{info.shortLabel}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Note */}
          <div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={240}
              placeholder="Optional note (e.g. deep recovery, late caffeine, leg DOMS)"
              aria-label="Sleep notes"
              className="w-full text-xs px-3 py-2 rounded-xl bg-[#0B1220] border border-[#1E3A5F] text-[#E8F1FF] placeholder:text-[#64748B] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <button
            type="submit"
            className="w-full h-10 rounded-xl bg-[#132238] hover:bg-[#1E3A5F] border border-[#3B82F6]/50 text-[#E8F1FF] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {justSaved ? (
              <>
                <Check className="w-4 h-4 text-[#34D399]" />
                <span className="text-[#34D399]">Sleep Entry Saved</span>
              </>
            ) : (
              <span>
                {sortedSleepLogs.some((s) => s.date === selectedDate)
                  ? `Save Updated Entry (${selectedDate})`
                  : `Save Sleep Log (${selectedDate})`}
              </span>
            )}
          </button>
        </form>

        {/* RIGHT: Correlation Metrics + Chart + Recent Logs */}
        <div className="lg:col-span-7 space-y-4">
          {/* Quantitative Correlation Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-[#070C16]/70 border border-[#1E3A5F]">
              <div className="text-[11px] font-medium text-[#8BA3C7]">Avg Duration</div>
              <div className="text-lg font-black font-mono tabular-nums text-[#E8F1FF] mt-0.5">
                {metrics.avgSleepHours !== null ? `${metrics.avgSleepHours}h` : '—'}
              </div>
              <div className="text-[10px] text-[#8BA3C7] tabular-nums">
                {metrics.sleepEntriesCount} {metrics.sleepEntriesCount === 1 ? 'night' : 'nights'}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#070C16]/70 border border-[#1E3A5F]">
              <div className="text-[11px] font-medium text-[#8BA3C7]">RPE (&lt;7h Sleep)</div>
              <div className="text-lg font-black font-mono tabular-nums text-[#FBBF24] mt-0.5">
                {metrics.avgRpeUnder7h !== null ? `${metrics.avgRpeUnder7h}/10` : '—'}
              </div>
              <div className="text-[10px] text-[#8BA3C7]">Short sleep load</div>
            </div>

            <div className="p-3 rounded-xl bg-[#070C16]/70 border border-[#1E3A5F]">
              <div className="text-[11px] font-medium text-[#8BA3C7]">RPE (7h+ Sleep)</div>
              <div className="text-lg font-black font-mono tabular-nums text-[#34D399] mt-0.5">
                {metrics.avgRpe7hPlus !== null ? `${metrics.avgRpe7hPlus}/10` : '—'}
              </div>
              <div className="text-[10px] text-[#8BA3C7]">Rested session RPE</div>
            </div>

            <div className="p-3 rounded-xl bg-[#070C16]/70 border border-[#1E3A5F]">
              <div className="text-[11px] font-medium text-[#8BA3C7]">Sleep–RPE Corr.</div>
              <div className="text-lg font-black font-mono tabular-nums text-[#60A5FA] mt-0.5">
                {metrics.durationRpeCorrelation !== null
                  ? metrics.durationRpeCorrelation.toFixed(2)
                  : `${metrics.pairedDaysCount}/3d`}
              </div>
              <div className="text-[10px] text-[#8BA3C7]">
                {metrics.durationRpeCorrelation !== null
                  ? 'Pearson r (dur vs RPE)'
                  : 'Paired days for r'}
              </div>
            </div>
          </div>

          {/* Sleep vs Workout RPE Chart */}
          <div className="rounded-2xl p-4 bg-[#070C16]/70 border border-[#1E3A5F]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#E8F1FF]">
                <TrendingUp className="w-4 h-4 text-[#60A5FA]" />
                <span>Sleep Hours vs. Workout RPE (Last 14 Active Days)</span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#8BA3C7]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#3B82F6] inline-block" />
                  Sleep (h)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-[#34D399] inline-block" />
                  Workout RPE
                </span>
              </div>
            </div>

            {pairedSeries.length === 0 ? (
              <div className="h-44 flex flex-col items-center justify-center text-center px-4 text-xs text-[#8BA3C7] border border-dashed border-[#1E3A5F] rounded-xl">
                <Activity className="w-6 h-6 text-[#60A5FA] mb-2 opacity-75" />
                <p className="font-semibold text-[#E8F1FF]">No paired sleep or workout RPE entries yet</p>
                <p className="mt-1 max-w-sm">
                  Log last night&apos;s sleep on the left and complete a workout to visualize how sleep duration and quality impact exertion.
                </p>
              </div>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={pairedSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#1E3A5F" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#8BA3C7', fontSize: 10 }}
                      axisLine={{ stroke: '#1E3A5F' }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      domain={[0, 12]}
                      tick={{ fill: '#8BA3C7', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      unit="h"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[5, 10]}
                      tick={{ fill: '#34D399', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1220',
                        borderColor: '#1E3A5F',
                        borderRadius: '12px',
                        fontSize: '11px',
                        color: '#E8F1FF',
                      }}
                      formatter={(value: any, name: any) => {
                        if (name === 'sleepHours') return [`${value} h`, 'Sleep Duration'];
                        if (name === 'rpeAverage') return [`${value} / 10`, 'Workout RPE'];
                        return [value, name];
                      }}
                      labelFormatter={(label, payload) => {
                        const pt = payload?.[0]?.payload;
                        if (!pt) return label;
                        const qual = pt.qualityLabel ? ` · ${pt.qualityLabel} (${pt.qualityScore}/5)` : '';
                        const vol = pt.totalVolumeKg ? ` · ${pt.totalVolumeKg.toLocaleString()} kg vol` : '';
                        return `${pt.date}${qual}${vol}`;
                      }}
                    />
                    <ReferenceLine
                      yAxisId="left"
                      y={targetSleepHours}
                      stroke="#60A5FA"
                      strokeDasharray="4 4"
                      strokeOpacity={0.5}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="sleepHours"
                      fill="#3B82F6"
                      fillOpacity={0.75}
                      radius={[4, 4, 0, 0]}
                      barSize={18}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="rpeAverage"
                      stroke="#34D399"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#34D399', stroke: '#0B1220', strokeWidth: 1.5 }}
                      connectNulls
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Recent Sleep History Strip (Latest 5 Entries) */}
          {sortedSleepLogs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8BA3C7]">
                Recent Sleep History
              </div>
              <div className="divide-y divide-[#1E3A5F]/60 rounded-xl border border-[#1E3A5F] bg-[#070C16]/50 overflow-hidden">
                {sortedSleepLogs.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id || entry.date}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span className="font-mono text-[#8BA3C7] shrink-0 tabular-nums">{entry.date}</span>
                      <span className="font-mono font-bold text-[#E8F1FF] shrink-0 tabular-nums">
                        {entry.durationHours.toFixed(1)}h
                      </span>
                      <span className="text-[#60A5FA] font-semibold shrink-0">
                        {entry.qualityScore}/5 {entry.qualityLabel}
                      </span>
                      {entry.notes && (
                        <span className="text-[#8BA3C7] truncate hidden sm:inline">{entry.notes}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedDate(entry.date)}
                        title="Edit this sleep entry"
                        className="p-1.5 rounded-lg text-[#8BA3C7] hover:text-[#E8F1FF] hover:bg-[#132238] transition-colors cursor-pointer"
                        aria-label={`Edit sleep log for ${entry.date}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSleepLog(entry.id)}
                        title="Delete this sleep entry"
                        className="p-1.5 rounded-lg text-[#8BA3C7] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                        aria-label={`Delete sleep log for ${entry.date}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Error Banner */}
      {analysisError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{analysisError}</span>
          </div>
          <button
            type="button"
            onClick={handleRunAIAnalysis}
            className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* AI Correlation Insights Panel */}
      {insightResult && (
        <div className="rounded-2xl p-5 bg-[#070C16]/85 border border-[#3B82F6]/40 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1E3A5F]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#60A5FA]">
                AI Sleep–Performance Synthesis
              </div>
              <h3 className="text-base font-extrabold text-[#E8F1FF] mt-0.5">
                {insightResult.headline}
              </h3>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-[#8BA3C7] font-semibold">
                  Readiness Score
                </div>
                <div className="text-xl font-black font-mono tabular-nums text-[#34D399]">
                  {insightResult.readinessScore}/100
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#E8F1FF]/90 leading-relaxed">
            {insightResult.correlationVerdict}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0B1220] border border-[#1E3A5F] space-y-1">
              <div className="font-bold text-[#60A5FA]">Workout RPE Impact</div>
              <p className="text-[#8BA3C7] leading-relaxed">{insightResult.rpeImpactSummary}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0B1220] border border-[#1E3A5F] space-y-1">
              <div className="font-bold text-[#34D399]">Performance &amp; Volume Impact</div>
              <p className="text-[#8BA3C7] leading-relaxed">{insightResult.performanceImpactSummary}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-bold text-[#E8F1FF]">Observed Patterns</div>
              <ul className="space-y-1.5 text-[#8BA3C7] list-disc pl-4">
                {(insightResult.keyPatterns || []).map((pattern, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {pattern}
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-[#E8F1FF]">Recommended Adjustments</div>
              <ul className="space-y-1.5 text-[#8BA3C7] list-disc pl-4">
                {(insightResult.actionableRecommendations || []).map((rec, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#132238]/80 border border-[#1E3A5F] text-xs">
            <span className="font-bold text-[#60A5FA] mr-1.5">Today&apos;s Training Guidance:</span>
            <span className="text-[#E8F1FF] leading-relaxed">{insightResult.todayTrainingGuidance}</span>
          </div>
        </div>
      )}
    </section>
  );
};
