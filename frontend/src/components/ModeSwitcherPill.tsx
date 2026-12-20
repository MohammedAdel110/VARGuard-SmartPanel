import { Cpu, Monitor, Smartphone } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

interface ModeSwitcherPillProps {
  hidden?: boolean;
  inline?: boolean;
}

/**
 * Discreet navigation pill between /kiosk, /mobile, and /simulator.
 * Automatically hides when `?strict=1` is present in the URL (production kiosk lock)
 * or when `hidden` is true (e.g., during Fire Alarm, Onboarding, or Cover Mode).
 */
export function ModeSwitcherPill({ hidden = false, inline = false }: ModeSwitcherPillProps) {
  const { search } = useLocation();
  const { t } = useLanguage();

  const params = new URLSearchParams(search);
  if (hidden || params.get('strict') === '1') {
    return null;
  }

  const items = [
    { to: '/kiosk', label: t.nav.kiosk, Icon: Monitor },
    { to: '/mobile', label: t.nav.mobile, Icon: Smartphone },
    { to: '/simulator', label: t.nav.simulator, Icon: Cpu },
  ];

  const navEl = (
    <nav
      aria-label="Workspace Views"
      data-testid="mode-switcher-pill"
      className={`${
        inline ? '' : 'fixed bottom-3.5 end-4 z-30'
      } inline-flex items-center gap-1 rounded-full p-1 border backdrop-blur-md`}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--vg-surface) 90%, transparent)',
        borderColor: 'var(--vg-border-strong)',
        boxShadow: 'var(--vg-card-shadow)',
      }}
    >
      {items.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
              isActive
                ? 'bg-[#005EFF] text-white shadow-sm'
                : 'text-[var(--vg-text-muted)] hover:text-[var(--vg-text)]'
            }`
          }
        >
          <Icon className="w-3.5 h-3.5" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  if (inline) {
    return <div className="shrink-0 flex justify-center">{navEl}</div>;
  }
  return navEl;
}
