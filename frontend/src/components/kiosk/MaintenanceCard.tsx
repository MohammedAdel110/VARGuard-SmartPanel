import { motion } from 'framer-motion';
import { CalendarClock, CheckCircle2, Clock4, Wrench } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { MaintenanceSchedule } from '../../schemas/panel';
import { formatShortDate } from '../../utils/format';

interface MaintenanceCardProps {
  maintenance: MaintenanceSchedule;
  timezone: string;
}

export function MaintenanceCard({ maintenance, timezone }: MaintenanceCardProps) {
  const { t, lang } = useLanguage();

  const isOverdue = maintenance.status === 'OVERDUE';
  const isDueSoon = maintenance.status === 'DUE_SOON';

  const statusMeta = isOverdue
    ? {
        label: t.maintenance.statusOverdue,
        color: '#EF4444',
        bg: 'rgba(239, 68, 68, 0.13)',
        border: 'rgba(239, 68, 68, 0.36)',
        bar: 'linear-gradient(90deg, #DC2626 0%, #EF4444 100%)',
      }
    : isDueSoon
      ? {
          label: t.maintenance.statusDueSoon,
          color: '#F59E0B',
          bg: 'rgba(245, 158, 11, 0.13)',
          border: 'rgba(245, 158, 11, 0.36)',
          bar: 'linear-gradient(90deg, #D97706 0%, #F59E0B 100%)',
        }
      : {
          label: t.maintenance.statusOk,
          color: '#10B981',
          bg: 'rgba(16, 185, 129, 0.12)',
          border: 'rgba(16, 185, 129, 0.34)',
          bar: 'linear-gradient(90deg, #005EFF 0%, #00B8E6 55%, #10B981 100%)',
        };

  const hoursRatio =
    maintenance.interval_operating_hours > 0
      ? Math.min(100, Math.max(0, (maintenance.operating_hours_since_maintenance / maintenance.interval_operating_hours) * 100))
      : 0;

  const daysVal = Math.round(Math.abs(maintenance.days_remaining));
  const isNegativeDays = maintenance.days_remaining < 0;

  return (
    <section
      className="vg-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5"
      data-testid="maintenance-card"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#005EFF]/12 text-[#005EFF] flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-bold tracking-tight truncate" style={{ color: 'var(--vg-text)' }}>
            {t.maintenance.sectionTitle}
          </h2>
        </div>

        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border shrink-0"
          style={{
            backgroundColor: statusMeta.bg,
            borderColor: statusMeta.border,
            color: statusMeta.color,
          }}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {statusMeta.label}
        </span>
      </div>

      {/* Days Remaining + Next Service Date */}
      <div className="grid grid-cols-2 gap-2.5">
        <div
          className="rounded-xl px-3 py-2 border"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vg-text-subtle)' }}>
            {isNegativeDays ? t.maintenance.daysOverdue : t.maintenance.daysRemaining}
          </div>
          <div className="flex items-baseline gap-1.5 mt-0.5">
            <span className="vg-num text-2xl font-extrabold leading-none" style={{ color: statusMeta.color }}>
              {daysVal}
            </span>
            <span className="text-xs font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
              {t.health.daysUnit}
            </span>
          </div>
        </div>

        <div
          className="rounded-xl px-3 py-2 border flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider inline-flex items-center gap-1" style={{ color: 'var(--vg-text-subtle)' }}>
            <CalendarClock className="w-3 h-3" />
            {t.maintenance.nextServiceDate}
          </div>
          <div className="text-xs font-bold mt-1 truncate" style={{ color: 'var(--vg-text)' }}>
            {formatShortDate(maintenance.next_due_at, timezone, lang)}
          </div>
        </div>
      </div>

      {/* Operating Hours Progress Bar */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
            <Clock4 className="w-3 h-3" />
            {t.maintenance.operatingHours}
          </span>
          <span className="vg-num font-bold" style={{ color: 'var(--vg-text)' }}>
            {Math.round(maintenance.operating_hours_since_maintenance).toLocaleString('en-US')} /{' '}
            {Math.round(maintenance.interval_operating_hours).toLocaleString('en-US')} {t.health.hoursUnit}
          </span>
        </div>

        <div
          className="h-2.5 w-full rounded-full overflow-hidden border"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
          dir="ltr"
        >
          <motion.div
            className="h-full rounded-full"
            initial={false}
            animate={{ width: `${hoursRatio}%` }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            style={{ background: statusMeta.bar }}
          />
        </div>
      </div>
    </section>
  );
}
