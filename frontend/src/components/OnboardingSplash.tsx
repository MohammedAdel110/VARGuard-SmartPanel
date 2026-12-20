import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion } from 'framer-motion';
import { CheckCircle2, Loader2, ShieldCheck, SkipForward } from 'lucide-react';
import { VARGuardLogo } from './VARGuardLogo';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { WsConnectionState } from '../hooks/useLivePanel';

interface OnboardingSplashProps {
  wsState: WsConnectionState;
  hasSnapshot: boolean;
  hardwareOnline: boolean;
  panelId: string;
  onComplete: () => void;
}

export function OnboardingSplash({
  wsState,
  hasSnapshot,
  hardwareOnline,
  panelId,
  onComplete,
}: OnboardingSplashProps) {
  const { t, lang } = useLanguage();
  const { isDark } = useTheme();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef<boolean>(false);
  const [stage, setStage] = useState<'assembling' | 'handshake' | 'ready'>('assembling');

  const finishSafely = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  // GSAP precision timeline for Stage 1 (0.0s - 1.8s) & Stage 2 (1.8s - 3.0s)
  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });

      // Initial hidden assembly positions
      gsap.set('#v-letter', { x: -78, y: -26, opacity: 0, scale: 0.9, transformOrigin: 'center center' });
      gsap.set('#r-letter', { x: 78, y: 26, opacity: 0, scale: 0.9, transformOrigin: 'center center' });
      gsap.set('#lightning-bolt', {
        y: -58,
        x: 34,
        scale: 0.65,
        opacity: 0,
        transformOrigin: 'center center',
      });
      gsap.set('#orbital-arc', {
        opacity: 0,
        scale: 0.78,
        rotation: -24,
        transformOrigin: 'center center',
      });
      gsap.set('#wordmark-var', { y: 18, opacity: 0 });
      gsap.set('#wordmark-guard', { y: 18, x: -10, opacity: 0 });
      gsap.set('[data-onboarding-pulse]', { scale: 0.5, opacity: 0 });
      gsap.set('[data-onboarding-sub]', { y: 14, opacity: 0 });
      gsap.set('[data-onboarding-boot]', { y: 12, opacity: 0 });

      // Stage 1: V & R glide inward from opposing angles (0.05s - 0.85s)
      tl.to('#v-letter', { x: 0, y: 0, opacity: 1, scale: 1, duration: 0.85 }, 0.08)
        .to('#r-letter', { x: 0, y: 0, opacity: 1, scale: 1, duration: 0.85 }, 0.08)
        // Electric Cyan Lightning Bolt strikes diagonally down the seam (0.62s - 1.15s)
        .to(
          '#lightning-bolt',
          {
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.52,
            ease: 'expo.out',
          },
          0.62,
        )
        // Cyan energy shockwave pulse at strike impact
        .to(
          '[data-onboarding-pulse]',
          {
            scale: 1.38,
            opacity: 0.55,
            duration: 0.36,
            ease: 'power2.out',
          },
          0.74,
        )
        .to(
          '[data-onboarding-pulse]',
          {
            scale: 1.85,
            opacity: 0,
            duration: 0.6,
            ease: 'power2.inOut',
          },
          1.05,
        )
        // Orbital Energy Arc sweeps around V-R monogram (0.95s - 1.75s)
        .to(
          '#orbital-arc',
          {
            opacity: 1,
            scale: 1,
            rotation: 0,
            duration: 0.8,
            ease: 'power3.out',
          },
          0.95,
        )
        // Stage 2: Brand Wordmark & Handshake Reveal (1.72s - 2.45s)
        .call(() => setStage('handshake'), undefined, 1.72)
        .to('#wordmark-var', { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 1.74)
        .to('#wordmark-guard', { y: 0, x: 0, opacity: 1, duration: 0.55, ease: 'power3.out' }, 1.86)
        .to('[data-onboarding-sub]', { y: 0, opacity: 1, duration: 0.45, ease: 'power2.out' }, 2.02)
        .to('[data-onboarding-boot]', { y: 0, opacity: 1, duration: 0.45, ease: 'power2.out' }, 2.12)
        .call(() => setStage('ready'), undefined, 2.75);
    }, container);

    const autoTimer = window.setTimeout(() => {
      finishSafely();
    }, 3350);

    return () => {
      window.clearTimeout(autoTimer);
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bootStatusLabel = (() => {
    if (stage === 'assembling') return t.onboarding.connecting;
    if (stage === 'handshake') {
      return hasSnapshot ? t.onboarding.verifyingSafety : t.onboarding.syncingTelemetry;
    }
    if (hasSnapshot && (wsState === 'connected' || hardwareOnline)) {
      return t.onboarding.ready;
    }
    return t.onboarding.offlineStandby;
  })();

  const isSynced = stage === 'ready' && hasSnapshot;

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center vg-dot-grid overflow-hidden"
      style={{
        backgroundColor: 'var(--vg-canvas)',
        color: 'var(--vg-text)',
      }}
      data-testid="onboarding-splash"
    >
      {/* Subtle architectural radial ambient glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 50% 45%, rgba(0, 94, 255, 0.14) 0%, rgba(0, 220, 255, 0.04) 32%, transparent 66%)'
            : 'radial-gradient(circle at 50% 45%, rgba(0, 94, 255, 0.08) 0%, rgba(0, 220, 255, 0.04) 35%, transparent 66%)',
        }}
      />

      {/* Top Corner Metadata & Skip Button */}
      <div className="absolute top-6 inset-x-6 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[var(--vg-text-muted)]">
          <ShieldCheck className="w-4 h-4 text-[#005EFF]" />
          <span className="vg-num">{panelId}</span>
          <span className="opacity-40">•</span>
          <span>{t.onboarding.version}</span>
        </div>

        <button
          type="button"
          onClick={finishSafely}
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer border"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text-muted)',
          }}
        >
          <span>{t.onboarding.skip}</span>
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center Stage: Animated Multi-Layer SVG Logo */}
      <div className="relative flex flex-col items-center justify-center px-6 max-w-2xl w-full">
        {/* Cyan Lightning Impact Pulse Ring */}
        <div
          data-onboarding-pulse
          className="pointer-events-none absolute top-[26%] w-56 h-56 rounded-full"
          style={{
            border: '2px solid rgba(0, 220, 255, 0.55)',
            boxShadow: '0 0 60px rgba(0, 220, 255, 0.32)',
          }}
        />

        <div className="w-full max-w-[420px] sm:max-w-[460px]">
          <VARGuardLogo variant="full" exposePartIds className="w-full h-auto" />
        </div>

        {/* Localized Brand Subtitle */}
        <p
          data-onboarding-sub
          className={`mt-4 text-center font-semibold tracking-tight text-base sm:text-lg ${
            lang === 'ar' ? 'leading-relaxed' : ''
          }`}
          style={{ color: 'var(--vg-text-secondary)' }}
        >
          {t.brand.subtitle}
        </p>

        {/* Stage 2: Live System Handshake Bar */}
        <div
          data-onboarding-boot
          className="mt-7 w-full max-w-md rounded-2xl px-4 py-3 border flex flex-col gap-2.5"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
            boxShadow: 'var(--vg-card-shadow)',
          }}
        >
          <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-medium">
            <div className="flex items-center gap-2.5 min-w-0">
              {isSynced ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981]" />
              ) : (
                <Loader2 className="w-4 h-4 shrink-0 text-[#005EFF] animate-spin" />
              )}
              <span className="truncate" style={{ color: 'var(--vg-text)' }}>
                {bootStatusLabel}
              </span>
            </div>
            <span
              className="vg-num text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
              style={{
                backgroundColor: isSynced ? 'rgba(16, 185, 129, 0.12)' : 'rgba(0, 94, 255, 0.12)',
                color: isSynced ? '#10B981' : '#005EFF',
              }}
            >
              {wsState === 'connected' ? 'WS OK' : 'SYNC'}
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--vg-border)]">
            <motion.div
              className="h-full rounded-full"
              style={{
                backgroundImage: isSynced
                  ? 'linear-gradient(90deg, #005EFF 0%, #00DCFF 55%, #10B981 100%)'
                  : 'linear-gradient(90deg, #005EFF 0%, #00DCFF 100%)',
              }}
              initial={{ width: '12%' }}
              animate={{
                width: stage === 'assembling' ? '38%' : stage === 'handshake' ? '78%' : '100%',
              }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
