import { useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Cpu, ExternalLink, Globe, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { WsConnectionState } from '../../hooks/useLivePanel';
import { EngineerAvatar } from '../EngineerAvatar';
import { VARGuardLogo } from '../VARGuardLogo';
import { getRoleBadgeStyle } from './ProfileModal';

interface MobileHeaderProps {
  panelId: string;
  wsState: WsConnectionState;
  isHardwareStale: boolean;
  onOpenProfile: () => void;
}

export function MobileHeader({
  panelId,
  wsState,
  isHardwareStale,
  onOpenProfile,
}: MobileHeaderProps) {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { search } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isStrict = new URLSearchParams(search).get('strict') === '1';

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  const dotColor =
    wsState !== 'connected' ? '#EF4444' : isHardwareStale ? '#F59E0B' : '#10B981';

  const roleStyle = user ? getRoleBadgeStyle(user.role) : null;
  const roleLabel = user
    ? t.mobile.roles[user.role as keyof typeof t.mobile.roles] ?? user.role
    : '';

  return (
    <header
      className="sticky top-0 z-30 w-full border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--vg-surface) 92%, transparent)',
        borderColor: 'var(--vg-border)',
      }}
      data-testid="mobile-header"
    >
      <div className="max-w-lg mx-auto px-3 py-2 flex flex-col gap-1.5">
        {/* Top Row: Brand + Live Dot + Utility Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <VARGuardLogo variant="monogram" className="h-7 w-auto shrink-0" />
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="vg-num text-[11px] font-extrabold px-2 py-0.5 rounded-lg border truncate"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border-strong)',
                  color: 'var(--vg-text)',
                }}
              >
                {panelId}
              </span>
              <span
                className="relative flex h-2.5 w-2.5 shrink-0"
                title={
                  wsState !== 'connected'
                    ? t.topbar.disconnected
                    : isHardwareStale
                      ? t.topbar.hwOffline
                      : t.topbar.hwOnline
                }
              >
                {!isHardwareStale && wsState === 'connected' && (
                  <span
                    className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-60"
                    style={{ backgroundColor: dotColor }}
                  />
                )}
                <span
                  className="relative inline-flex rounded-full h-2.5 w-2.5"
                  style={{ backgroundColor: dotColor }}
                />
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
              title={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
              data-testid="mobile-theme-toggle"
              className="h-8 w-8 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border)',
              }}
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#005EFF]" />
              )}
            </button>

            {/* Language Toggle */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === 'en' ? 'التبديل إلى العربية' : 'Switch to English'}
              data-testid="mobile-lang-toggle"
              className="h-8 px-2 rounded-xl border inline-flex items-center gap-1 text-[11px] font-extrabold transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border)',
                color: 'var(--vg-text)',
              }}
            >
              <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
            </button>

            {/* Discreet Workspace View Switcher (hidden when ?strict=1) */}
            {!isStrict && (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label={t.mobile.header.quickSwitch}
                  aria-expanded={menuOpen}
                  title={t.mobile.header.quickSwitch}
                  data-testid="mobile-view-switcher"
                  className="h-8 w-8 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer"
                  style={{
                    backgroundColor: menuOpen ? 'rgba(0, 94, 255, 0.14)' : 'var(--vg-surface-subtle)',
                    borderColor: menuOpen ? 'rgba(0, 94, 255, 0.4)' : 'var(--vg-border)',
                    color: menuOpen ? '#005EFF' : 'var(--vg-text-secondary)',
                  }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>

                {menuOpen && (
                  <div
                    className="absolute end-0 mt-2 w-44 rounded-2xl border p-1.5 z-40"
                    style={{
                      backgroundColor: 'var(--vg-surface)',
                      borderColor: 'var(--vg-border-strong)',
                      boxShadow: 'var(--vg-card-shadow)',
                    }}
                  >
                    <Link
                      to="/kiosk"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold hover:bg-[var(--vg-surface-hover)] transition-colors"
                      style={{ color: 'var(--vg-text)' }}
                    >
                      <Monitor className="w-3.5 h-3.5 text-[#005EFF]" />
                      <span>{t.mobile.header.openKiosk}</span>
                    </Link>
                    <Link
                      to="/simulator"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold hover:bg-[var(--vg-surface-hover)] transition-colors"
                      style={{ color: 'var(--vg-text)' }}
                    >
                      <Cpu className="w-3.5 h-3.5 text-[#00B8E6]" />
                      <span>{t.mobile.header.openSimulator}</span>
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Logout Button */}
            <button
              type="button"
              onClick={logout}
              aria-label={t.mobile.header.logout}
              title={t.mobile.header.logout}
              data-testid="mobile-logout-btn"
              className="h-8 px-2 rounded-xl border inline-flex items-center gap-1 text-[11px] font-bold text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'rgba(239, 68, 68, 0.3)',
              }}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">{t.mobile.header.logout}</span>
            </button>
          </div>
        </div>

        {/* User Identity Strip: Avatar + Name + Role Pill + Team (opens My Profile) */}
        {user && roleStyle && (
          <button
            type="button"
            onClick={onOpenProfile}
            data-testid="mobile-user-badge"
            className="w-full rounded-2xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-start hover:bg-[var(--vg-surface-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <EngineerAvatar
                name={user.full_name}
                photoUrl={user.photo_url}
                size="sm"
                ringColor={roleStyle.color}
              />
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate" dir="auto">
                  {user.full_name}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold truncate" style={{ color: 'var(--vg-text-muted)' }}>
                  <span className="vg-num">{user.biometric_id}</span>
                  <span>•</span>
                  <span className="truncate">{user.team}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                data-testid="mobile-user-role-pill"
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
                style={{
                  backgroundColor: roleStyle.bg,
                  borderColor: roleStyle.border,
                  color: roleStyle.color,
                }}
              >
                {roleLabel}
              </span>
            </div>
          </button>
        )}
      </div>
    </header>
  );
}
