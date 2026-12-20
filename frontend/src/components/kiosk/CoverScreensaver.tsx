import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { SystemStatus } from '../../schemas/panel';
import { formatFacilityClock, formatFacilityDate } from '../../utils/format';
import { VARGuardLogo } from '../VARGuardLogo';

interface CoverScreensaverProps {
  panelId: string;
  panelLocation: string;
  timezone: string;
  nowMs: number;
  systemStatus: SystemStatus;
  onWake: () => void;
}

const HALO_COLOR: Record<SystemStatus, string> = {
  NOMINAL: '#10B981',
  MAINTENANCE_ATTENTION: '#F59E0B',
  SECURITY_WARNING: '#F59E0B',
  HARDWARE_OFFLINE: '#F59E0B',
  CRITICAL_HEALTH: '#EF4444',
  FIRE_EMERGENCY: '#EF4444',
};

export function CoverScreensaver({
  panelId,
  panelLocation,
  timezone,
  nowMs,
  systemStatus,
  onWake,
}: CoverScreensaverProps) {
  const { t, lang } = useLanguage();
  const { isDark } = useTheme();
  const halo = HALO_COLOR[systemStatus];

  useEffect(() => {
    const handleKey = () => onWake();
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onWake]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onWake();
      }}
      role="button"
      tabIndex={0}
      aria-label={t.cover.enterHmi}
      data-testid="cover-screensaver"
      className="fixed inset-0 z-40 flex flex-col items-center justify-between p-8 vg-dot-grid cursor-pointer select-none overflow-hidden"
      style={{
        backgroundColor: 'var(--vg-canvas)',
        color: 'var(--vg-text)',
      }}
    >
      {/* Subtle Ambient Radial Spotlight */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? `radial-gradient(circle at 50% 44%, ${halo}22 0%, rgba(0, 94, 255, 0.08) 34%, transparent 70%)`
            : `radial-gradient(circle at 50% 44%, ${halo}18 0%, rgba(0, 94, 255, 0.06) 36%, transparent 70%)`,
        }}
      />

      {/* Top Panel Identity Strip */}
      <div className="relative z-10 w-full max-w-4xl flex items-center justify-between gap-4 flex-wrap">
        <div
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <ShieldCheck className="w-4 h-4" style={{ color: halo }} />
          <span className="vg-num font-bold">{panelId}</span>
          <span className="opacity-35">•</span>
          <span style={{ color: halo }}>{t.systemStatus[systemStatus]}</span>
        </div>

        <div
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 border text-xs font-medium"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text-muted)',
          }}
        >
          <MapPin className="w-3.5 h-3.5 text-[#00B8E6]" />
          <span dir="auto">{panelLocation}</span>
        </div>
      </div>

      {/* Center Adaptive Logo + Status Halo Ring + Live Clock */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center my-auto py-4">
        <div className="relative flex items-center justify-center">
          {/* Animated Status Halo Rings */}
          <div
            className="pointer-events-none absolute w-[330px] h-[330px] sm:w-[410px] sm:h-[410px] rounded-full vg-pulse-ring"
            style={{ border: `2px solid ${halo}` }}
          />
          <div
            className="pointer-events-none absolute w-[300px] h-[300px] sm:w-[370px] sm:h-[370px] rounded-full"
            style={{
              border: `1px solid ${halo}44`,
              boxShadow: `0 0 80px ${halo}1F`,
            }}
          />

          <div className="w-[300px] sm:w-[390px] px-4">
            <VARGuardLogo variant="full" className="w-full h-auto" />
          </div>
        </div>

        <p
          className="mt-4 text-sm sm:text-base font-semibold max-w-xl"
          style={{ color: 'var(--vg-text-secondary)' }}
        >
          {t.brand.subtitle}
        </p>

        {/* Live Facility Clock & Date */}
        <div className="mt-7 flex flex-col items-center">
          <div
            className="vg-num text-5xl sm:text-6xl font-extrabold tracking-tight leading-none"
            style={{ color: 'var(--vg-text)' }}
          >
            {formatFacilityClock(nowMs, timezone, lang)}
          </div>
          <div className="mt-2 text-sm font-medium" style={{ color: 'var(--vg-text-muted)' }}>
            {formatFacilityDate(nowMs, timezone, lang)}
            <span className="mx-2 opacity-40">•</span>
            <span className="vg-ltr inline-block">{timezone}</span>
          </div>
        </div>
      </div>

      {/* Bottom Wake Prompt */}
      <div className="relative z-10 flex flex-col items-center gap-2.5">
        <div
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-semibold border transition-transform hover:scale-[1.02]"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border-strong)',
            boxShadow: 'var(--vg-card-shadow)',
          }}
        >
          <span>{t.cover.enterHmi}</span>
          <ArrowRight className={`w-4 h-4 text-[#005EFF] ${lang === 'ar' ? 'rotate-180' : ''}`} />
        </div>
        <span className="text-[11px]" style={{ color: 'var(--vg-text-subtle)' }}>
          {t.cover.tapToWake}
        </span>
      </div>
    </motion.div>
  );
}
