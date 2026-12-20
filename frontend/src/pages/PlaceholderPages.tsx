import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Cpu, Globe, Moon, Smartphone, Sun } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { VARGuardLogo } from '../components/VARGuardLogo';
import { ModeSwitcherPill } from '../components/ModeSwitcherPill';

function MilestonePlaceholder({ mode }: { mode: 'mobile' | 'simulator' }) {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();

  const isMobile = mode === 'mobile';
  const Icon = isMobile ? Smartphone : Cpu;
  const title = isMobile ? t.placeholder.mobileTitle : t.placeholder.simTitle;
  const badge = isMobile ? t.placeholder.mobileBadge : t.placeholder.simBadge;
  const desc = isMobile ? t.placeholder.mobileDesc : t.placeholder.simDesc;
  const features = isMobile ? t.placeholder.mobileFeatures : t.placeholder.simFeatures;

  return (
    <div
      className="min-h-screen w-full flex flex-col p-6 vg-dot-grid"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
    >
      {/* Top Bar */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-4">
        <VARGuardLogo variant="horizontal" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
            }}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Moon className="w-3.5 h-3.5 text-[#005EFF]" />}
            <span>{isDark ? t.topbar.dayMode : t.topbar.nightMode}</span>
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
            }}
          >
            <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
            <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
          </button>
        </div>
      </div>

      {/* Main Card */}
      <main className="flex-1 flex items-center justify-center py-10">
        <div className="vg-card max-w-2xl w-full rounded-3xl p-7 sm:p-9 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="w-12 h-12 rounded-2xl bg-[#005EFF]/12 text-[#005EFF] flex items-center justify-center">
              <Icon className="w-6 h-6" />
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#005EFF]/12 text-[#005EFF] border border-[#005EFF]/30">
              {badge}
            </span>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{title}</h1>
            <p className="mt-2.5 text-sm sm:text-base leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
              {desc}
            </p>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {features.map((feat) => (
              <li
                key={feat}
                className="rounded-xl p-3 border text-xs sm:text-sm font-medium flex items-start gap-2"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                }}
              >
                <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2">
            <Link
              to="/kiosk"
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white bg-[#005EFF] hover:bg-[#004ED6] transition-colors"
            >
              <ArrowLeft className={`w-4 h-4 ${lang === 'ar' ? 'rotate-180' : ''}`} />
              <span>{t.placeholder.backToKiosk}</span>
            </Link>
          </div>
        </div>
      </main>

      <ModeSwitcherPill />
    </div>
  );
}

export function MobilePlaceholderPage() {
  return <MilestonePlaceholder mode="mobile" />;
}

export function SimulatorPlaceholderPage() {
  return <MilestonePlaceholder mode="simulator" />;
}
