import { Bell, CheckCheck, ShieldCheck } from 'lucide-react';
import { HemaCard, SectionHeader } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { formatDateTime } from '../utils/formatters.ts';

interface FacilityGovernancePageProps {
  mode: 'notifications' | 'audit-logs';
}

export function FacilityGovernancePage({ mode }: FacilityGovernancePageProps) {
  const {
    notifications,
    auditLogs,
    markNotificationRead,
    markAllNotificationsRead,
  } = useHemaData();

  if (mode === 'notifications') {
    const unread = notifications.filter((n) => !n.isRead).length;
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Clinical Notifications
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
              Critical reading alerts, analyzer connection notices, and report notifications.
            </p>
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="min-h-[40px] px-4 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Read ({unread})</span>
            </button>
          )}
        </div>

        <HemaCard className="p-4 sm:p-5 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <Bell className="w-6 h-6 mx-auto mb-2 text-slate-400" />
              No clinical alerts or device notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  n.isRead
                    ? 'border-[#E2E8F0] dark:border-[#1E2E42]'
                    : 'border-[#005EB8]/40 bg-sky-50/50 dark:bg-sky-950/20'
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold">{n.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {n.message}
                  </p>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {n.category} · {formatDateTime(n.createdAt)}
                  </div>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium shrink-0"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </HemaCard>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Facility Audit Logs
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Immutable security and clinical event ledger scoped to your hospital or clinic.
        </p>
      </div>

      <HemaCard className="p-4 sm:p-5 space-y-3">
        <SectionHeader
          title={`Recorded Security & Diagnostic Events (${auditLogs.length})`}
          subtitle="Includes QR verification scans, logins, staff changes, and diagnostic saves"
        />
        {auditLogs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            No facility audit entries recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E2E42] text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Actor Role</th>
                  <th className="py-2 pr-3 font-medium">Entity</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E2E42]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {log.actorRole}
                    </td>
                    <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                      {log.entityType}
                      {log.entityId ? ` #${log.entityId}` : ''}
                    </td>
                    <td className="py-2.5 text-[11px] text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HemaCard>
    </div>
  );
}
