import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, Loader2, Sparkles } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { apiRequest } from '../services/api/client.ts';
import { formatReferenceRange } from '../utils/clinicalValidation.ts';
import {
  formatDataSource,
  formatFastingStatus,
  formatShortDate,
  getVerificationStatusDisplay,
} from '../utils/formatters.ts';

type RangeKey = '7d' | '30d' | '90d' | 'all';

interface AiExplainResponse {
  explanation: {
    plainLanguageSummary: string;
    trendObservation: string;
    contextConsiderations: string[];
    questionsForClinician: string[];
    urgentEscalationNotice: string;
  };
  readingsAnalyzed: number;
  containsSimulatedData: boolean;
  disclaimer: string;
}

const PRIORITY_SLUGS = [
  'glucose',
  'blood_pressure',
  'hemoglobin',
  'spo2',
  'heart_rate',
  'temperature',
];

function TrendChartTooltip({
  active,
  payload,
  unit,
  compareUnit,
}: {
  active?: boolean;
  payload?: {
    name?: string;
    value?: number;
    dataKey?: string;
    color?: string;
    payload?: {
      fullDate?: string;
      source?: string;
      fasting?: string;
      verification?: string;
    };
  }[];
  unit: string;
  compareUnit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const meta = payload[0]?.payload;
  return (
    <div className="rounded-lg bg-white dark:bg-[#0D1622] border border-[#D5E0EC] dark:border-[#1E2E42] px-3.5 py-2.5 text-xs shadow-lg max-w-[250px]">
      {meta && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-[#E2E8F0] dark:border-[#1E2E42] pb-1.5 mb-1.5 space-y-0.5">
          <div>{meta.fullDate}</div>
          <div className="font-mono text-[#005EB8] dark:text-sky-300">
            {meta.source} · {meta.verification}
          </div>
          {meta.fasting && meta.fasting !== 'Unspecified' && (
            <div className="text-[10px] text-slate-500">Context: {meta.fasting}</div>
          )}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-300 truncate">
              {entry.name}
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 shrink-0">
              {entry.value}{' '}
              {entry.dataKey === 'compareValue' ? compareUnit || '' : unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HealthTrendsPage() {
  const { measurements, patients, testCatalog } = useHemaData();
  const [range, setRange] = useState<RangeKey>('30d');
  const [patientFilter, setPatientFilter] = useState<string>('all');
  const [compareSlug, setCompareSlug] = useState<string>('none');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    slug: string;
    data: AiExplainResponse;
  } | null>(null);

  const availableSlugs = useMemo(() => {
    const withData = new Set(measurements.map((m) => m.testType));
    const ordered = [
      ...PRIORITY_SLUGS.filter((s) => withData.has(s)),
      ...Array.from(withData).filter((s) => !PRIORITY_SLUGS.includes(s)),
    ];
    return ordered.length > 0 ? ordered : PRIORITY_SLUGS;
  }, [measurements]);

  const [selectedSlug, setSelectedSlug] = useState<string>(availableSlugs[0]);

  const activeSlug = availableSlugs.includes(selectedSlug)
    ? selectedSlug
    : availableSlugs[0];

  const activeTest = testCatalog.find((t) => t.slug === activeSlug) || null;
  const compareTest =
    compareSlug !== 'none' && compareSlug !== activeSlug
      ? testCatalog.find((t) => t.slug === compareSlug) || null
      : null;

  const cutoffMs = useMemo(() => {
    const now = Date.now();
    if (range === '7d') return now - 7 * 86400000;
    if (range === '30d') return now - 30 * 86400000;
    if (range === '90d') return now - 90 * 86400000;
    return 0;
  }, [range]);

  const scopedMeasurements = useMemo(() => {
    return measurements.filter((m) => {
      if (
        patientFilter !== 'all' &&
        (patientFilter === 'self'
          ? m.patientRecordId !== null
          : String(m.patientRecordId) !== patientFilter)
      ) {
        return false;
      }
      if (cutoffMs > 0 && new Date(m.measuredAt).getTime() < cutoffMs) {
        return false;
      }
      return true;
    });
  }, [measurements, patientFilter, cutoffMs]);

  const filteredPrimary = useMemo(() => {
    return scopedMeasurements
      .filter((m) => m.testType === activeSlug)
      .slice()
      .sort(
        (a, b) =>
          new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
      );
  }, [scopedMeasurements, activeSlug]);

  const filteredCompare = useMemo(() => {
    if (!compareTest) return [];
    return scopedMeasurements
      .filter((m) => m.testType === compareTest.slug)
      .slice()
      .sort(
        (a, b) =>
          new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
      );
  }, [scopedMeasurements, compareTest]);

  const chartPoints = useMemo(() => {
    const compareByDate = new Map<string, number>();
    for (const c of filteredCompare) {
      compareByDate.set(formatShortDate(c.measuredAt), c.measuredValue);
    }

    return filteredPrimary.map((m) => {
      const label = formatShortDate(m.measuredAt);
      return {
        label,
        fullDate: new Date(m.measuredAt).toLocaleString(),
        value: m.measuredValue,
        secondary: m.secondaryValue,
        compareValue: compareByDate.get(label) ?? null,
        source: formatDataSource(m.dataSource),
        fasting: formatFastingStatus(m.fastingStatus),
        verification: m.verificationStatus || (m.isSimulated ? 'SIMULATED' : 'VERIFIED'),
      };
    });
  }, [filteredPrimary, filteredCompare]);

  const precision =
    activeSlug === 'creatinine' || activeSlug === 'lactate' ? 2 : 1;

  const stats = useMemo(() => {
    if (filteredPrimary.length === 0) return null;
    const vals = filteredPrimary.map((p) => p.measuredValue);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const latest = vals[vals.length - 1];
    const previous = vals.length > 1 ? vals[vals.length - 2] : null;
    const delta = previous !== null ? latest - previous : 0;

    const firstMs = new Date(filteredPrimary[0].measuredAt).getTime();
    const lastMs = new Date(
      filteredPrimary[filteredPrimary.length - 1].measuredAt,
    ).getTime();
    const spanWeeks = Math.max((lastMs - firstMs) / (7 * 86400000), 1);
    const freqPerWeek = (vals.length / spanWeeks).toFixed(1);

    const fastingCount = filteredPrimary.filter(
      (m) => m.fastingStatus === 'fasting',
    ).length;
    const simulatedCount = filteredPrimary.filter(
      (m) => m.isSimulated || m.dataSource === 'simulated_device',
    ).length;

    return {
      min: min.toFixed(precision),
      max: max.toFixed(precision),
      avg: avg.toFixed(precision),
      latest: latest.toFixed(precision),
      previous: previous !== null ? previous.toFixed(precision) : '—',
      delta: delta.toFixed(precision),
      deltaRaw: delta,
      freqPerWeek,
      fastingCount,
      simulatedCount,
      count: vals.length,
      latestVerification:
        filteredPrimary[filteredPrimary.length - 1].verificationStatus ||
        (filteredPrimary[filteredPrimary.length - 1].isSimulated
          ? 'SIMULATED'
          : 'VERIFIED'),
    };
  }, [filteredPrimary, precision]);

  const handleRequestAiExplanation = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const patientRecordId =
        patientFilter !== 'all' && patientFilter !== 'self'
          ? Number(patientFilter)
          : null;
      const res = await apiRequest<AiExplainResponse>('/api/intelligence/explain', {
        method: 'POST',
        body: {
          testType: activeSlug,
          patientRecordId,
        },
        timeoutMs: 150000,
      });
      setAiResult({ slug: activeSlug, data: res });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI trend explanation.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const activeAiResult =
    aiResult && aiResult.slug === activeSlug ? aiResult.data : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Hema Health Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Longitudinal biomarker telemetry, multi-biomarker overlay, context tags, and constrained trend explanations from stored records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {patients.length > 0 && (
            <select
              value={patientFilter}
              onChange={(e) => setPatientFilter(e.target.value)}
              aria-label="Filter by patient scope"
              className="h-10 px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] text-xs font-medium"
            >
              <option value="all">All Accessible Records</option>
              <option value="self">Personal Profile Only</option>
              {patients.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.fullName} ({p.uhid})
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-[#E2E8F0]/80 dark:bg-[#0D1622] border border-[#D5E0EC] dark:border-[#1E2E42] w-full sm:w-auto">
            {(
              [
                ['7d', '7D'],
                ['30d', '30D'],
                ['90d', '90D'],
                ['all', 'All'],
              ] as [RangeKey, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRange(id)}
                className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-medium transition-colors text-center ${
                  range === id
                    ? 'bg-white dark:bg-[#172436] text-[#005EB8] dark:text-sky-300 shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Horizontal Thumb-Scrollable Parameter Selector + Multi-Biomarker Overlay */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex md:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 md:mx-0 md:px-0 pb-1">
          {availableSlugs.map((slug) => {
            const meta = testCatalog.find((t) => t.slug === slug);
            const active = slug === activeSlug;
            return (
              <button
                key={slug}
                type="button"
                onClick={() => setSelectedSlug(slug)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'hn-btn-primary border-transparent'
                    : 'bg-white dark:bg-[#111B27] border-[#D5E0EC] dark:border-[#1E2E42] text-slate-700 dark:text-slate-300 hover:border-[#005EB8]/50'
                }`}
              >
                {meta?.testName || slug}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Overlay:
          </span>
          <select
            value={compareSlug}
            onChange={(e) => setCompareSlug(e.target.value)}
            aria-label="Compare second biomarker"
            className="h-10 px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] text-xs font-medium"
          >
            <option value="none">Single Biomarker View</option>
            {availableSlugs
              .filter((s) => s !== activeSlug)
              .map((s) => {
                const m = testCatalog.find((t) => t.slug === s);
                return (
                  <option key={s} value={s}>
                    Compare vs {m?.testName || s}
                  </option>
                );
              })}
          </select>
        </div>
      </div>

      {/* Expanded Clinical Summary Strip */}
      {stats && activeTest && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Latest ({getVerificationStatusDisplay(stats.latestVerification).label})
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums-mono">
              {stats.latest}{' '}
              <span className="text-xs font-normal text-slate-500">
                {activeTest.unit}
              </span>
            </div>
          </HemaCard>
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Previous
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums-mono">
              {stats.previous}
            </div>
          </HemaCard>
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Step Delta
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums-mono text-[#005EB8] dark:text-sky-300">
              {stats.count > 1
                ? `${stats.deltaRaw > 0 ? '+' : ''}${stats.delta}`
                : '—'}
            </div>
          </HemaCard>
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mean / Range
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums-mono">
              {stats.avg}{' '}
              <span className="text-[11px] font-normal text-slate-500">
                ({stats.min}–{stats.max})
              </span>
            </div>
          </HemaCard>
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Frequency
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums-mono">
              {stats.freqPerWeek}/wk
            </div>
          </HemaCard>
          <HemaCard className="p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Context Mix
            </div>
            <div className="mt-1 text-xs font-mono text-slate-700 dark:text-slate-300">
              {stats.fastingCount} fasting · {stats.simulatedCount} sim
            </div>
          </HemaCard>
        </section>
      )}

      {/* Clinical Line Chart Container */}
      <HemaCard className="p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 sm:mb-5">
          <div>
            <h2 className="font-display text-base font-semibold">
              {activeTest?.testName || activeSlug} ({activeTest?.unit || ''})
              {compareTest ? ` vs ${compareTest.testName} (${compareTest.unit})` : ''}
            </h2>
            {activeTest && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Normal Reference:{' '}
                <span className="font-mono text-teal-700 dark:text-teal-400 font-medium">
                  {formatReferenceRange(
                    activeTest.referenceRangeConfig,
                    activeTest.unit,
                    activeTest.secondaryUnit,
                  )}
                </span>
              </p>
            )}
          </div>
          {stats && (
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {stats.count} readings
            </span>
          )}
        </div>

        {chartPoints.length === 0 ? (
          <div className="py-12 sm:py-16 text-center">
            <Activity className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <div className="text-sm font-semibold">
              No {activeTest?.testName || activeSlug} readings in this timeframe
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Hema Nexus displays strictly authentic stored measurements. Record readings from your device, Simulated Mode, or Test Center to populate this clinical chart.
            </p>
          </div>
        ) : (
          <div className="h-64 sm:h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartPoints}
                margin={{ top: 10, right: compareTest ? 8 : 12, left: -16, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#94A3B8"
                  opacity={0.25}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                {compareTest && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#0D9488' }}
                    axisLine={false}
                    tickLine={false}
                  />
                )}
                {activeTest && (
                  <ReferenceArea
                    yAxisId="left"
                    y1={activeTest.referenceRangeConfig.minNormal}
                    y2={activeTest.referenceRangeConfig.maxNormal}
                    fill="#0D9488"
                    fillOpacity={0.08}
                  />
                )}
                <Tooltip
                  content={
                    <TrendChartTooltip
                      unit={activeTest?.unit || ''}
                      compareUnit={compareTest?.unit}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="value"
                  name={
                    activeSlug === 'blood_pressure'
                      ? 'Systolic (mmHg)'
                      : `${activeTest?.testName || 'Value'} (${activeTest?.unit || ''})`
                  }
                  stroke="#005EB8"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#005EB8' }}
                  activeDot={{ r: 6, fill: '#0284C7' }}
                />
                {activeSlug === 'blood_pressure' && (
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="secondary"
                    name="Diastolic (mmHg)"
                    stroke="#DC2626"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#DC2626' }}
                    activeDot={{ r: 6 }}
                  />
                )}
                {compareTest && (
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="compareValue"
                    connectNulls
                    name={`${compareTest.testName} (${compareTest.unit})`}
                    stroke="#0D9488"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={{ r: 3, fill: '#0D9488' }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </HemaCard>

      {/* AI Clinical Trend Summary (Strictly Grounded Server-Side Explainer) */}
      <HemaCard className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
              <span>Clinical Trend Intelligence Summary</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Educational plain-language analysis generated server-side from your stored {activeTest?.testName || activeSlug} readings and reference ranges.
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading || filteredPrimary.length === 0}
            onClick={() => void handleRequestAiExplanation()}
            className="min-h-[42px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 shrink-0"
          >
            {aiLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing Stored Series...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explain Stored Trend</span>
              </>
            )}
          </button>
        </div>

        {aiError && (
          <StatusBanner
            variant="error"
            message={aiError}
            onDismiss={() => setAiError(null)}
          />
        )}

        {activeAiResult && (
          <div className="space-y-4 pt-2 border-t border-[#E2E8F0] dark:border-[#1E2E42]">
            {activeAiResult.containsSimulatedData && (
              <StatusBanner
                variant="warning"
                message={`SIMULATED DATA INCLUDED: This summary analyzes ${activeAiResult.readingsAnalyzed} stored reading(s) that include Simulated Device Mode test data.`}
              />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#D5E0EC] dark:border-[#1E2E42] space-y-2">
                <div className="text-xs font-semibold text-[#005EB8] dark:text-sky-300">
                  Plain-Language Summary ({activeAiResult.readingsAnalyzed} readings)
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {activeAiResult.explanation.plainLanguageSummary}
                </p>
                <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E2E42] text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold">Pattern Observation: </span>
                  {activeAiResult.explanation.trendObservation}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#D5E0EC] dark:border-[#1E2E42] space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                    Measurement Context Considerations
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {activeAiResult.explanation.contextConsiderations.map(
                      (item, i) => (
                        <li key={i}>{item}</li>
                      ),
                    )}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                    Suggested Clinician Discussion Topics
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {activeAiResult.explanation.questionsForClinician.map(
                      (q, i) => (
                        <li key={i}>{q}</li>
                      ),
                    )}
                  </ul>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/75 dark:bg-amber-950/30 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div>{activeAiResult.explanation.urgentEscalationNotice}</div>
                <div className="text-[11px] opacity-85">
                  {activeAiResult.disclaimer}
                </div>
              </div>
            </div>
          </div>
        )}
      </HemaCard>
    </div>
  );
}
