import { useMemo } from 'react';
import { Activity, Clock, QrCode, UserCheck } from 'lucide-react';
import { HemaCard, SectionHeader } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { formatDateTime, formatMeasurementValue } from '../utils/formatters.ts';

export function FacilityDailyActivityPage() {
  const { measurements, facilityQueue, auditLogs } = useHemaData();

  const timeline = useMemo(() => {
    const events: {
      id: string;
      timestamp: string;
      category: string;
      title: string;
      detail: string;
    }[] = [];

    for (const q of facilityQueue.slice(0, 20)) {
      events.push({
        id: `q-${q.id}`,
        timestamp: q.startedAt,
        category: q.visitType === 'walk_in' ? 'Walk-In' : 'Session',
        title: `${q.patientName || 'Patient'} · ${q.sessionCode}`,
        detail: `${q.selectedParameters.join(', ')} (${q.queueStatus.replace(/_/g, ' ')})`,
      });
    }

    for (const m of measurements.slice(0, 20)) {
      events.push({
        id: `m-${m.id}`,
        timestamp: m.measuredAt,
        category: 'Result',
        title: `${m.testName}: ${formatMeasurementValue(m)} ${m.unit}`,
        detail: `${m.verificationStatus} · ${m.dataSource.replace(/_/g, ' ')}`,
      });
    }

    for (const a of auditLogs.slice(0, 20)) {
      if (
        a.action.startsWith('QR_SCAN_') ||
        a.action === 'WALK_IN_QUEUED' ||
        a.action.startsWith('CONSUMABLE_')
      ) {
        events.push({
          id: `a-${a.id}`,
          timestamp: a.createdAt,
          category: 'Audit',
          title: a.action,
          detail: `${a.actorRole} · ${a.entityType}${a.entityId ? ` #${a.entityId}` : ''}`,
        });
      }
    }

    return events
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      )
      .slice(0, 40);
  }, [facilityQueue, measurements, auditLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Daily Centre Activity
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Chronological operational feed of walk-ins, QR check-ins, completed tests, and consumables updates.
        </p>
      </div>

      <HemaCard className="p-4 sm:p-5 space-y-3">
        <SectionHeader
          title={`Operational Timeline (${timeline.length})`}
          subtitle="Live activity ordered newest first"
        />
        {timeline.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
            No daily activity logged for this diagnostic centre yet.
          </div>
        ) : (
          <div className="space-y-2">
            {timeline.map((ev) => (
              <div
                key={ev.id}
                className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-start justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-lg bg-[#EEF3F8] dark:bg-[#0D1622] flex items-center justify-center shrink-0 mt-0.5 text-[#005EB8] dark:text-sky-400">
                    {ev.category === 'Walk-In' ? (
                      <UserCheck className="w-3.5 h-3.5" />
                    ) : ev.category === 'Audit' ? (
                      <QrCode className="w-3.5 h-3.5" />
                    ) : (
                      <Activity className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{ev.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {ev.category} · {ev.detail}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  {formatDateTime(ev.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </HemaCard>
    </div>
  );
}
