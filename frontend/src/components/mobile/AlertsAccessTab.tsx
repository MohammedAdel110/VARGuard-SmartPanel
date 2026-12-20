import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Clock,
  DoorClosed,
  DoorOpen,
  Flame,
  HeartPulse,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useLanguage } from '../../context/LanguageContext';
import type { AccessLogItem, NotificationItem, PushConfig } from '../../schemas/mobile';
import type { NotificationEvent, RecentAccessLog } from '../../schemas/panel';
import { formatDuration, formatShortDate, formatShortTimestamp } from '../../utils/format';
import {
  getActivePushSubscription,
  getPushSupportState,
  subscribeBrowserPush,
  unsubscribeBrowserPush,
  type PushSupportState,
} from '../../utils/pwa';
import {
  getNativeFireMonitorStatus,
  isAndroidNative,
  openNativeFullScreenAlarmSettings,
  requestNativeNotificationPermission,
  type FireMonitorStatus,
} from '../../utils/nativeFireMonitor';
import { EngineerAvatar } from '../EngineerAvatar';

type Segment = 'notifications' | 'access';
type NotifFilter = 'ALL' | 'UNREAD' | 'CRITICAL' | 'FIRE' | 'HEALTH' | 'SECURITY' | 'MAINTENANCE';

interface AlertsAccessTabProps {
  initialSegment?: Segment;
  timezone: string;
  latestNotification: NotificationEvent | null;
  recentAccessLogs: RecentAccessLog[];
  onUnreadCountChanged: () => void;
}

function formatRelativeTime(
  iso: string | null | undefined,
  lang: 'en' | 'ar',
  labels: { justNow: string; minutesAgo: string; hoursAgo: string; daysAgo: string },
): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return labels.justNow;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'ar' ? `${mins} ${labels.minutesAgo}` : `${mins}${labels.minutesAgo}`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'ar' ? `${hrs} ${labels.hoursAgo}` : `${hrs}${labels.hoursAgo}`;
  const days = Math.floor(hrs / 24);
  return lang === 'ar' ? `${days} ${labels.daysAgo}` : `${days}${labels.daysAgo}`;
}

export function AlertsAccessTab({
  initialSegment = 'notifications',
  timezone,
  latestNotification,
  recentAccessLogs,
  onUnreadCountChanged,
}: AlertsAccessTabProps) {
  const { t, lang } = useLanguage();
  const [segment, setSegment] = useState<Segment>(initialSegment);
  const [filter, setFilter] = useState<NotifFilter>('ALL');

  // Notifications state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState<boolean>(true);
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  // Access logs state
  const [accessLogs, setAccessLogs] = useState<AccessLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(true);
  const [logsError, setLogsError] = useState<string | null>(null);

  // Web Push & Native Android Fire Monitor state
  const androidNative = isAndroidNative();
  const [pushSupport, setPushSupport] = useState<PushSupportState>(() => getPushSupportState());
  const [pushConfig, setPushConfig] = useState<PushConfig>({ enabled: false, vapid_public_key: null });
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [nativeStatus, setNativeStatus] = useState<FireMonitorStatus | null>(null);

  useEffect(() => {
    setSegment(initialSegment);
  }, [initialSegment]);

  const fetchNotifications = useCallback(async () => {
    setLoadingNotifs(true);
    setNotifError(null);
    try {
      const items = await panelApi.listNotifications({ limit: 80 });
      setNotifications(items);
    } catch (err) {
      setNotifError(err instanceof ApiError ? err.detail : t.onboarding.connectionErrorSubtitle);
    } finally {
      setLoadingNotifs(false);
    }
  }, [t.onboarding.connectionErrorSubtitle]);

  const fetchAccessLogs = useCallback(async () => {
    setLoadingLogs(true);
    setLogsError(null);
    try {
      const items = await panelApi.listAccessLogs(60);
      setAccessLogs(items);
    } catch (err) {
      setLogsError(err instanceof ApiError ? err.detail : t.onboarding.connectionErrorSubtitle);
    } finally {
      setLoadingLogs(false);
    }
  }, [t.onboarding.connectionErrorSubtitle]);

  // Load initial feeds + Web Push status
  useEffect(() => {
    void fetchNotifications();
    void fetchAccessLogs();

    let active = true;
    void (async () => {
      if (androidNative) {
        const st = await getNativeFireMonitorStatus();
        if (active) setNativeStatus(st);
        return;
      }
      try {
        const cfg = await panelApi.getPushConfig();
        if (active) setPushConfig(cfg);
      } catch {
        // fallback cleanly
      }
      const sub = await getActivePushSubscription();
      if (active) {
        setIsSubscribed(Boolean(sub));
        setPushSupport(getPushSupportState());
      }
    })();

    return () => {
      active = false;
    };
  }, [fetchNotifications, fetchAccessLogs, androidNative]);

  // Merge live incoming WS notification without duplicates
  useEffect(() => {
    if (!latestNotification) return;
    setNotifications((prev) => {
      if (prev.some((n) => n.id === latestNotification.id)) return prev;
      const incoming: NotificationItem = {
        id: latestNotification.id,
        created_at: latestNotification.created_at,
        category: latestNotification.category,
        severity: latestNotification.severity,
        title: latestNotification.title,
        message: latestNotification.message,
        metadata: latestNotification.metadata ?? {},
        is_read: latestNotification.is_read ?? false,
      };
      return [incoming, ...prev];
    });
  }, [latestNotification]);

  // Merge live snapshot recent_access_logs without duplicates
  const mergedAccessLogs = useMemo(() => {
    const byId = new Map<number, AccessLogItem>();
    for (const item of accessLogs) {
      byId.set(item.id, item);
    }
    for (const recent of recentAccessLogs) {
      if (!byId.has(recent.id)) {
        const isUnauth = recent.event_type === 'UNAUTHORIZED_ATTEMPT';
        byId.set(recent.id, {
          id: recent.id,
          timestamp: recent.timestamp,
          event_type: recent.event_type,
          biometric_id: null,
          auth_method: null,
          engineer_id: null,
          engineer_name: isUnauth ? null : recent.engineer_name,
          engineer_role: isUnauth ? null : recent.engineer_role,
          engineer_photo_url: isUnauth ? null : recent.engineer_photo_url,
          open_duration_seconds: recent.open_duration_seconds,
          message: recent.message,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => {
      const ta = a.timestamp ? Date.parse(a.timestamp) : 0;
      const tb = b.timestamp ? Date.parse(b.timestamp) : 0;
      return tb - ta || b.id - a.id;
    });
  }, [accessLogs, recentAccessLogs]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'ALL') return true;
      if (filter === 'UNREAD') return !n.is_read;
      if (filter === 'CRITICAL') return n.severity.toUpperCase() === 'CRITICAL';
      return n.category.toUpperCase() === filter;
    });
  }, [notifications, filter]);

  const unreadLocalCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.is_read) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
    );
    try {
      await panelApi.markNotificationRead(item.id);
      onUnreadCountChanged();
    } catch {
      // revert on failure
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: false } : n)),
      );
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadLocalCount === 0) return;
    setMarkingAll(true);
    try {
      await panelApi.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      onUnreadCountChanged();
    } catch (err) {
      setNotifError(err instanceof ApiError ? err.detail : 'Failed to mark all as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      if (isSubscribed) {
        const endpoint = await unsubscribeBrowserPush();
        if (endpoint) {
          await panelApi.unsubscribeWebPush(endpoint);
        }
        setIsSubscribed(false);
      } else {
        if (!pushConfig.vapid_public_key) {
          setPushFeedback(t.mobile.alerts.pushServerDisabledDesc);
          return;
        }
        const serialized = await subscribeBrowserPush(pushConfig.vapid_public_key);
        await panelApi.subscribeWebPush(serialized);
        setIsSubscribed(true);
      }
      setPushSupport(getPushSupportState());
    } catch (err) {
      setPushSupport(getPushSupportState());
      setPushFeedback(err instanceof Error ? err.message : 'Unable to update push subscription.');
    } finally {
      setPushBusy(false);
    }
  };

  const pushBadge = (() => {
    if (androidNative) {
      const permsOk =
        nativeStatus?.notificationsGranted !== false &&
        nativeStatus?.canUseFullScreenIntent !== false;
      if (nativeStatus?.running && permsOk) {
        return {
          label: lang === 'ar' ? 'المراقبة الأصيلة نشطة' : 'Native Monitor Active',
          color: '#10B981',
          desc:
            lang === 'ar'
              ? 'خدمة الخلفية الأصيلة تراقب إنذار الحريق مع صفارة الطوارئ وإيقاظ الشاشة.'
              : 'Android background fire monitor is active with lock-screen wake-up and alarm siren.',
        };
      }
      return {
        label: lang === 'ar' ? 'يلزم إذن التنبيهات' : 'Alarm Permission Needed',
        color: '#F59E0B',
        desc:
          lang === 'ar'
            ? 'فعّل إشعارات الإنذار والشاشة الكاملة لإيقاظ الهاتف وتشغيل الصفارة عند الحريق.'
            : 'Grant Full-Screen & Alarm Notifications so fire emergencies wake the phone with siren audio.',
      };
    }
    if (isSubscribed) return { label: t.mobile.alerts.pushEnabled, color: '#10B981', desc: t.mobile.alerts.pushActiveDesc };
    if (pushSupport === 'https-required' || pushSupport === 'unsupported') {
      return { label: t.mobile.alerts.pushHttpsRequired, color: '#F59E0B', desc: t.mobile.alerts.pushHttpsDesc };
    }
    if (pushSupport === 'blocked') {
      return { label: t.mobile.alerts.pushBlocked, color: '#EF4444', desc: t.mobile.alerts.pushBlockedDesc };
    }
    if (!pushConfig.enabled || !pushConfig.vapid_public_key) {
      return { label: t.mobile.alerts.pushServerDisabled, color: '#00B8E6', desc: t.mobile.alerts.pushServerDisabledDesc };
    }
    return { label: t.mobile.alerts.pushNotEnabled, color: '#005EFF', desc: t.mobile.alerts.pushReadyDesc };
  })();

  const canTogglePush =
    !androidNative &&
    (isSubscribed || (pushSupport === 'ready' && pushConfig.enabled && Boolean(pushConfig.vapid_public_key)));

  const filterChips: { id: NotifFilter; label: string }[] = [
    { id: 'ALL', label: t.mobile.alerts.filterAll },
    { id: 'UNREAD', label: t.mobile.alerts.filterUnread },
    { id: 'CRITICAL', label: t.mobile.alerts.filterCritical },
    { id: 'FIRE', label: t.mobile.alerts.filterFire },
    { id: 'HEALTH', label: t.mobile.alerts.filterHealth },
    { id: 'SECURITY', label: t.mobile.alerts.filterSecurity },
    { id: 'MAINTENANCE', label: t.mobile.alerts.filterMaintenance },
  ];

  return (
    <div className="flex flex-col gap-3.5" data-testid="mobile-alerts-tab">
      {/* Segmented Control */}
      <div
        className="grid grid-cols-2 p-1 rounded-2xl border"
        style={{
          backgroundColor: 'var(--vg-surface)',
          borderColor: 'var(--vg-border)',
        }}
      >
        <button
          type="button"
          onClick={() => setSegment('notifications')}
          data-testid="segment-notifications"
          className="h-10 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5"
          style={{
            backgroundColor: segment === 'notifications' ? '#005EFF' : 'transparent',
            color: segment === 'notifications' ? '#FFFFFF' : 'var(--vg-text-secondary)',
          }}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>{t.mobile.alerts.segmentNotifications}</span>
          {unreadLocalCount > 0 && (
            <span
              className="vg-num text-[10px] px-1.5 py-0.5 rounded-full font-extrabold"
              style={{
                backgroundColor: segment === 'notifications' ? 'rgba(255,255,255,0.22)' : 'rgba(239,68,68,0.16)',
                color: segment === 'notifications' ? '#FFFFFF' : '#EF4444',
              }}
            >
              {unreadLocalCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSegment('access')}
          data-testid="segment-access-log"
          className="h-10 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5"
          style={{
            backgroundColor: segment === 'access' ? '#005EFF' : 'transparent',
            color: segment === 'access' ? '#FFFFFF' : 'var(--vg-text-secondary)',
          }}
        >
          <DoorOpen className="w-3.5 h-3.5" />
          <span>{t.mobile.alerts.segmentAccessLog}</span>
        </button>
      </div>

      {segment === 'notifications' ? (
        <>
          {/* Web Push Control Card */}
          <section className="vg-card rounded-2xl p-3.5 flex flex-col gap-2.5" data-testid="web-push-card">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${pushBadge.color}1C`, color: pushBadge.color }}
                >
                  {isSubscribed ? (
                    <BellRing className="w-4 h-4" />
                  ) : pushSupport === 'blocked' ? (
                    <BellOff className="w-4 h-4" />
                  ) : (
                    <Bell className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs font-extrabold">{t.mobile.alerts.pushTitle}</h3>
                    <span
                      className="text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: `${pushBadge.color}1C`, color: pushBadge.color }}
                    >
                      {pushBadge.label}
                    </span>
                  </div>
                  <p className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
                    {pushBadge.desc}
                  </p>
                </div>
              </div>

              {androidNative && (
                <button
                  type="button"
                  onClick={async () => {
                    const granted = await requestNativeNotificationPermission();
                    if (!granted || nativeStatus?.canUseFullScreenIntent === false) {
                      await openNativeFullScreenAlarmSettings();
                    }
                    const updated = await getNativeFireMonitorStatus();
                    setNativeStatus(updated);
                  }}
                  className="shrink-0 h-9 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    borderColor: 'rgba(245, 158, 11, 0.45)',
                    color: '#F59E0B',
                  }}
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إعدادات الإنذار' : 'Alarm Settings'}</span>
                </button>
              )}

              {canTogglePush && (
                <button
                  type="button"
                  onClick={() => void handleTogglePush()}
                  disabled={pushBusy}
                  className="shrink-0 rounded-xl px-3 py-2 text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: isSubscribed ? 'var(--vg-surface-subtle)' : '#005EFF',
                    color: isSubscribed ? 'var(--vg-text)' : '#FFFFFF',
                    border: isSubscribed ? '1px solid var(--vg-border-strong)' : 'none',
                  }}
                >
                  {pushBusy
                    ? t.mobile.alerts.pushWorking
                    : isSubscribed
                      ? t.mobile.alerts.disablePushBtn
                      : t.mobile.alerts.enablePushBtn}
                </button>
              )}
            </div>

            {pushFeedback && (
              <p className="text-[11px] font-semibold text-[#F59E0B]">{pushFeedback}</p>
            )}
          </section>

          {/* Filter Chips & Actions */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className="shrink-0 h-8 px-3 rounded-full text-[11px] font-bold border transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? '#005EFF' : 'var(--vg-surface)',
                      borderColor: active ? '#005EFF' : 'var(--vg-border)',
                      color: active ? '#FFFFFF' : 'var(--vg-text-secondary)',
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-0.5">
              <button
                type="button"
                onClick={() => void fetchNotifications()}
                disabled={loadingNotifs}
                className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                style={{ color: 'var(--vg-text-muted)' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingNotifs ? 'animate-spin' : ''}`} />
                <span>{t.mobile.alerts.refresh}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                disabled={markingAll || unreadLocalCount === 0}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#005EFF] disabled:opacity-40 cursor-pointer"
              >
                {markingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5" />
                )}
                <span>{markingAll ? t.mobile.alerts.markingAll : t.mobile.alerts.markAllRead}</span>
              </button>
            </div>
          </div>

          {notifError && (
            <div className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444]">
              {notifError}
            </div>
          )}

          {/* Notification Feed */}
          {loadingNotifs && notifications.length === 0 ? (
            <div className="vg-card rounded-2xl p-6 flex items-center justify-center gap-2 text-xs font-semibold">
              <Loader2 className="w-4 h-4 text-[#005EFF] animate-spin" />
              <span>{t.mobile.common.loading}</span>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div
              className="vg-card rounded-2xl p-7 text-center text-xs font-semibold"
              style={{ color: 'var(--vg-text-muted)' }}
            >
              {t.mobile.alerts.emptyNotifications}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredNotifications.map((item) => {
                const sev = item.severity.toUpperCase();
                const cat = item.category.toUpperCase();
                const stripe =
                  sev === 'CRITICAL' || cat === 'FIRE'
                    ? '#EF4444'
                    : sev === 'WARNING'
                      ? '#F59E0B'
                      : '#005EFF';

                const CatIcon =
                  cat === 'FIRE'
                    ? Flame
                    : cat === 'SECURITY'
                      ? ShieldAlert
                      : cat === 'HEALTH'
                        ? HeartPulse
                        : cat === 'MAINTENANCE'
                          ? Wrench
                          : Bell;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleMarkRead(item)}
                    className="vg-card rounded-2xl p-3.5 text-start flex items-start gap-3 relative overflow-hidden transition-colors cursor-pointer"
                    style={{
                      opacity: item.is_read ? 0.78 : 1,
                    }}
                  >
                    <span
                      className="absolute inset-y-0 start-0 w-1"
                      style={{ backgroundColor: stripe }}
                    />
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ms-1"
                      style={{ backgroundColor: `${stripe}1A`, color: stripe }}
                    >
                      <CatIcon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-extrabold leading-snug">{item.title}</span>
                        {!item.is_read && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#005EFF] shrink-0 mt-1"
                            title={t.mobile.alerts.unreadLabel}
                          />
                        )}
                      </div>
                      <p
                        className="text-[11px] mt-1 leading-relaxed"
                        style={{ color: 'var(--vg-text-secondary)' }}
                      >
                        {item.message}
                      </p>
                      <div
                        className="mt-2 flex items-center justify-between gap-2 text-[10px] font-semibold"
                        style={{ color: 'var(--vg-text-muted)' }}
                      >
                        <span className="vg-num">
                          {formatRelativeTime(item.created_at, lang, t.mobile.alerts)} •{' '}
                          {formatShortTimestamp(item.created_at, timezone, lang)}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded font-bold"
                          style={{ backgroundColor: `${stripe}15`, color: stripe }}
                        >
                          {cat}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Access Log View */
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-end px-0.5">
            <button
              type="button"
              onClick={() => void fetchAccessLogs()}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--vg-text-muted)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              <span>{t.mobile.alerts.refresh}</span>
            </button>
          </div>

          {logsError && (
            <div className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444]">
              {logsError}
            </div>
          )}

          {loadingLogs && mergedAccessLogs.length === 0 ? (
            <div className="vg-card rounded-2xl p-6 flex items-center justify-center gap-2 text-xs font-semibold">
              <Loader2 className="w-4 h-4 text-[#005EFF] animate-spin" />
              <span>{t.mobile.common.loading}</span>
            </div>
          ) : mergedAccessLogs.length === 0 ? (
            <div
              className="vg-card rounded-2xl p-7 text-center text-xs font-semibold"
              style={{ color: 'var(--vg-text-muted)' }}
            >
              {t.mobile.alerts.emptyAccessLogs}
            </div>
          ) : (
            mergedAccessLogs.map((log) => {
              // SECURITY RULE: Never attribute UNAUTHORIZED_ATTEMPT to any engineer
              const isUnauthorized = log.event_type === 'UNAUTHORIZED_ATTEMPT';
              const isAjar = log.event_type === 'DOOR_AJAR';
              const isClosed = log.event_type === 'PANEL_CLOSED';

              const accent = isUnauthorized
                ? '#EF4444'
                : isAjar
                  ? '#F59E0B'
                  : isClosed
                    ? '#10B981'
                    : '#005EFF';

              const eventLabel =
                t.mobile.alerts.eventTypes[
                  log.event_type as keyof typeof t.mobile.alerts.eventTypes
                ] ?? log.event_type;

              return (
                <div
                  key={log.id}
                  data-testid={`access-log-item-${log.id}`}
                  className="vg-card rounded-2xl p-3.5 flex items-start gap-3"
                  style={{
                    borderColor: isUnauthorized ? 'rgba(239, 68, 68, 0.4)' : undefined,
                  }}
                >
                  {isUnauthorized ? (
                    <div className="w-10 h-10 rounded-xl bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/35 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                  ) : (
                    <EngineerAvatar
                      name={log.engineer_name}
                      photoUrl={log.engineer_photo_url}
                      size="sm"
                      ringColor={accent}
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                        style={{ backgroundColor: `${accent}1A`, color: accent }}
                      >
                        {isClosed ? (
                          <DoorClosed className="w-3 h-3" />
                        ) : isUnauthorized ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <DoorOpen className="w-3 h-3" />
                        )}
                        <span>{eventLabel}</span>
                      </span>

                      <span className="vg-num text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                        {formatShortDate(log.timestamp, timezone, lang)} •{' '}
                        {formatShortTimestamp(log.timestamp, timezone, lang)}
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs font-extrabold truncate" dir="auto">
                      {isUnauthorized
                        ? t.mobile.alerts.unauthorizedUnknown
                        : log.engineer_name || t.access.lastAuthorized}
                    </div>

                    {!isUnauthorized && log.engineer_role && (
                      <div className="text-[11px] truncate" style={{ color: 'var(--vg-text-muted)' }}>
                        {log.engineer_role}
                      </div>
                    )}

                    <p
                      className="text-[11px] mt-1 leading-relaxed"
                      style={{ color: 'var(--vg-text-secondary)' }}
                    >
                      {log.message}
                    </p>

                    <div className="mt-1.5 flex items-center gap-3 flex-wrap text-[10px] font-bold" style={{ color: 'var(--vg-text-muted)' }}>
                      {isUnauthorized && log.biometric_id && (
                        <span>
                          {t.mobile.alerts.unrecognizedCredential}:{' '}
                          <span className="vg-num text-[#EF4444]">{log.biometric_id}</span>
                        </span>
                      )}
                      {log.open_duration_seconds !== null && log.open_duration_seconds !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{t.mobile.alerts.durationLabel}:</span>
                          <span
                            className="font-mono tabular-nums"
                            dir={lang === 'ar' ? 'rtl' : 'ltr'}
                            style={{ color: 'var(--vg-text)' }}
                          >
                            {formatDuration(log.open_duration_seconds, lang)}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
