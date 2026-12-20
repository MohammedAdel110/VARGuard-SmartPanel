import { Activity, Bell, Cpu, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export type MobileTabId = 'overview' | 'alerts' | 'assets' | 'engineers' | 'safety';

interface MobileBottomNavProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  unreadCount: number;
  hasFireEmergency: boolean;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  unreadCount,
  hasFireEmergency,
}: MobileBottomNavProps) {
  const { t } = useLanguage();
  const { isAdminOrAbove } = useAuth();

  const items: { id: MobileTabId; label: string; Icon: typeof Activity }[] = [
    { id: 'overview', label: t.mobile.tabs.overview, Icon: Activity },
    { id: 'alerts', label: t.mobile.tabs.alerts, Icon: Bell },
    { id: 'assets', label: t.mobile.tabs.assets, Icon: Cpu },
    {
      id: 'engineers',
      label: isAdminOrAbove ? t.mobile.tabs.manageTeam : t.mobile.tabs.myTeam,
      Icon: Users,
    },
    { id: 'safety', label: t.mobile.tabs.safety, Icon: ShieldCheck },
  ];

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <nav
      aria-label="Mobile Navigation"
      data-testid="mobile-bottom-nav"
      className="fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-lg pb-[env(safe-area-inset-bottom)]"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--vg-surface) 94%, transparent)',
        borderColor: 'var(--vg-border)',
        boxShadow: '0 -6px 24px -12px rgba(8, 24, 58, 0.2)',
      }}
    >
      <div className="max-w-lg mx-auto min-h-[64px] px-1.5 py-1.5 grid grid-cols-5 gap-1">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const showUnread = id === 'alerts' && unreadCount > 0;
          const showFireDot = id === 'safety' && hasFireEmergency;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              data-testid={`mobile-tab-${id}`}
              className="relative min-h-[50px] min-w-[44px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-all cursor-pointer select-none"
              style={{
                backgroundColor: isActive ? 'rgba(0, 94, 255, 0.12)' : 'transparent',
                color: isActive ? '#005EFF' : 'var(--vg-text-muted)',
              }}
            >
              {/* Active top indicator pill */}
              {isActive && (
                <span
                  className="absolute top-0.5 w-6 h-1 rounded-full"
                  style={{
                    backgroundImage: 'linear-gradient(90deg, #005EFF, #00DCFF)',
                  }}
                />
              )}

              <span className="relative inline-flex items-center justify-center">
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />

                {showUnread && (
                  <span
                    data-testid="alerts-unread-badge"
                    className="vg-num absolute -top-1.5 -end-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold flex items-center justify-center leading-none shadow-sm"
                  >
                    {badgeText}
                  </span>
                )}

                {showFireDot && (
                  <span
                    data-testid="safety-fire-dot"
                    className="absolute -top-1 -end-1.5 flex h-2.5 w-2.5"
                  >
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#EF4444] opacity-80" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#EF4444]" />
                  </span>
                )}
              </span>

              <span className={`text-[10px] leading-tight truncate max-w-full ${isActive ? 'font-extrabold' : 'font-semibold'}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
