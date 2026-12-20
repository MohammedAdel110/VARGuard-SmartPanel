import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Edit3,
  Loader2,
  Mail,
  Phone,
  Power,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer } from '../../schemas/mobile';
import { EngineerAvatar } from '../EngineerAvatar';
import { EngineerFormModal } from './EngineerFormModal';
import { EngineerPhotoModal } from './EngineerPhotoModal';
import { MobileModal } from './MobileModal';
import { getRoleBadgeStyle } from './ProfileModal';

interface EngineersTabProps {
  engineers: Engineer[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function EngineersTab({ engineers, loading, onRefresh }: EngineersTabProps) {
  const { t } = useLanguage();
  const { user, isSuperAdmin, isAdminOrAbove } = useAuth();

  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingEngineer, setEditingEngineer] = useState<Engineer | null>(null);
  const [photoEngineer, setPhotoEngineer] = useState<Engineer | null>(null);
  const [deletingEngineer, setDeletingEngineer] = useState<Engineer | null>(null);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showBanner = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
    if (type === 'ok') {
      window.setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 4500);
    }
  };

  const canManageTarget = (target: Engineer): boolean => {
    if (isSuperAdmin) return true;
    if (isAdminOrAbove) return target.role === 'ENGINEER';
    return false;
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return engineers;
    return engineers.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        e.team.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.biometric_id.toLowerCase().includes(q),
    );
  }, [engineers, query]);

  const handleToggleActive = async (eng: Engineer) => {
    if (busyId !== null || !canManageTarget(eng)) return;
    setBusyId(eng.id);
    setBanner(null);
    try {
      await panelApi.updateEngineer(eng.id, { is_active: !eng.is_active });
      await onRefresh();
      showBanner('ok', t.mobile.engineers.updatedSuccess);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        showBanner('err', err.detail || t.mobile.auth.permissionDenied);
      } else if (err instanceof ApiError && err.status === 409) {
        showBanner('err', t.mobile.engineers.lastAdminError);
      } else {
        showBanner('err', err instanceof ApiError ? err.detail : 'Failed to update account.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const executeDelete = async (eng: Engineer) => {
    if (!canManageTarget(eng)) return;
    setDeleteBusy(true);
    setBanner(null);
    try {
      await panelApi.deleteEngineer(eng.id);
      setDeletingEngineer(null);
      await onRefresh();
      showBanner('ok', t.mobile.engineers.deletedSuccess);
    } catch (err) {
      setDeletingEngineer(null);
      if (err instanceof ApiError && err.status === 403) {
        showBanner('err', err.detail || t.mobile.auth.permissionDenied);
      } else if (err instanceof ApiError && err.status === 409) {
        showBanner('err', t.mobile.engineers.lastAdminError);
      } else {
        showBanner('err', err instanceof ApiError ? err.detail : 'Failed to delete account.');
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5" data-testid="mobile-engineers-tab">
      {/* Section Header */}
      <div className="px-0.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#005EFF] shrink-0" />
            <h1 className="text-sm font-extrabold tracking-tight truncate">
              {isAdminOrAbove
                ? t.mobile.engineers.manageTeamTitle
                : `${t.mobile.engineers.myTeamTitle} (${user?.team ?? 'Team A'})`}
            </h1>
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
            {isAdminOrAbove
              ? t.mobile.engineers.manageTeamSubtitle
              : t.mobile.engineers.myTeamReadOnlyHint}
          </p>
        </div>
        <span
          className="vg-num shrink-0 text-[11px] font-extrabold px-2.5 py-1 rounded-full border"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text-secondary)',
          }}
        >
          {filtered.length} {t.mobile.engineers.countLabel}
        </span>
      </div>

      {/* Search + Add CTA (Admin / Super Admin only) */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
            style={{ color: 'var(--vg-text-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.mobile.engineers.searchPlaceholder}
            data-testid="engineers-search-input"
            className="w-full h-11 rounded-2xl border ps-9 pe-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text)',
            }}
          />
        </div>

        {isAdminOrAbove && (
          <button
            type="button"
            onClick={() => {
              setEditingEngineer(null);
              setFormOpen(true);
            }}
            data-testid="add-engineer-btn"
            className="h-11 px-3.5 rounded-2xl text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t.mobile.engineers.addEngineer}</span>
          </button>
        )}
      </div>

      {banner && (
        <div
          role={banner.type === 'err' ? 'alert' : 'status'}
          className="rounded-2xl p-3 border text-xs font-bold flex items-start gap-2"
          style={{
            backgroundColor:
              banner.type === 'ok' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
            borderColor:
              banner.type === 'ok' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.45)',
            color: banner.type === 'ok' ? '#10B981' : '#EF4444',
          }}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Engineer Cards */}
      {loading && engineers.length === 0 ? (
        <div className="vg-card rounded-2xl p-6 flex items-center justify-center gap-2 text-xs font-semibold">
          <Loader2 className="w-4 h-4 text-[#005EFF] animate-spin" />
          <span>{t.mobile.common.loading}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="vg-card rounded-2xl p-7 text-center text-xs font-semibold"
          style={{ color: 'var(--vg-text-muted)' }}
        >
          {query.trim() ? t.mobile.engineers.emptySearch : t.mobile.engineers.emptyList}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((eng) => {
            const isToggling = busyId === eng.id;
            const roleStyle = getRoleBadgeStyle(eng.role);
            const roleLabel =
              t.mobile.roles[eng.role as keyof typeof t.mobile.roles] ?? eng.role;
            const manageable = canManageTarget(eng);

            return (
              <article
                key={eng.id}
                data-testid={`engineer-card-${eng.biometric_id}`}
                className="vg-card rounded-3xl p-4 flex flex-col gap-3"
                style={{ opacity: eng.is_active ? 1 : 0.78 }}
              >
                <div className="flex items-start gap-3">
                  <EngineerAvatar
                    name={eng.full_name}
                    photoUrl={eng.photo_url}
                    size="md"
                    ringColor={eng.is_active ? roleStyle.color : '#64748B'}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold truncate" dir="auto">
                        {eng.full_name}
                      </h3>
                      <span
                        className="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: eng.is_active
                            ? 'rgba(16, 185, 129, 0.14)'
                            : 'rgba(100, 116, 139, 0.16)',
                          color: eng.is_active ? '#10B981' : '#64748B',
                        }}
                      >
                        {eng.is_active ? t.mobile.engineers.activeBadge : t.mobile.engineers.inactiveBadge}
                      </span>
                    </div>

                    <p className="text-xs font-medium truncate mt-0.5" style={{ color: 'var(--vg-text-secondary)' }}>
                      {eng.department}
                    </p>

                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span
                        className="vg-num text-[10px] font-extrabold px-2 py-0.5 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--vg-surface-subtle)',
                          borderColor: 'var(--vg-border)',
                        }}
                      >
                        {eng.biometric_id}
                      </span>

                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border"
                        style={{
                          backgroundColor: roleStyle.bg,
                          borderColor: roleStyle.border,
                          color: roleStyle.color,
                        }}
                      >
                        <Shield className="w-2.5 h-2.5" />
                        <span>{roleLabel}</span>
                      </span>

                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-lg border"
                        style={{
                          backgroundColor: 'rgba(0, 184, 230, 0.1)',
                          borderColor: 'rgba(0, 184, 230, 0.3)',
                          color: '#00B8E6',
                        }}
                      >
                        {eng.team}
                      </span>
                    </div>

                    {(eng.email || eng.phone) && (
                      <div
                        className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
                        style={{ color: 'var(--vg-text-muted)' }}
                      >
                        {eng.email && (
                          <span className="inline-flex items-center gap-1 truncate" dir="ltr">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{eng.email}</span>
                          </span>
                        )}
                        {eng.phone && (
                          <span className="vg-num inline-flex items-center gap-1" dir="ltr">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{eng.phone}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Strip (Visible ONLY when actor has permission over target) */}
                {manageable && (
                  <div
                    className="grid grid-cols-4 gap-1.5 pt-2.5 border-t"
                    style={{ borderColor: 'var(--vg-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEngineer(eng);
                        setFormOpen(true);
                      }}
                      className="h-9 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
                      style={{
                        backgroundColor: 'var(--vg-surface-subtle)',
                        borderColor: 'var(--vg-border)',
                      }}
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#005EFF]" />
                      <span className="truncate">{t.mobile.engineers.editEngineer}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPhotoEngineer(eng)}
                      className="h-9 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
                      style={{
                        backgroundColor: 'var(--vg-surface-subtle)',
                        borderColor: 'var(--vg-border)',
                      }}
                    >
                      <Camera className="w-3.5 h-3.5 text-[#00B8E6]" />
                      <span className="truncate">{t.mobile.engineers.uploadPhoto}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleActive(eng)}
                      disabled={isToggling}
                      className="h-9 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 hover:bg-[var(--vg-surface-hover)] transition-colors"
                      style={{
                        backgroundColor: 'var(--vg-surface-subtle)',
                        borderColor: 'var(--vg-border)',
                        color: eng.is_active ? '#F59E0B' : '#10B981',
                      }}
                    >
                      {isToggling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Power className="w-3.5 h-3.5" />
                      )}
                      <span className="truncate">
                        {eng.is_active ? t.mobile.engineers.deactivate : t.mobile.engineers.activate}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingEngineer(eng)}
                      className="h-9 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors"
                      style={{
                        backgroundColor: 'var(--vg-surface-subtle)',
                        borderColor: 'rgba(239, 68, 68, 0.3)',
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="truncate">{t.mobile.engineers.deleteEngineer}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Admin Modals */}
      {isAdminOrAbove && (
        <>
          <EngineerFormModal
            open={formOpen}
            engineer={editingEngineer}
            onClose={() => {
              setFormOpen(false);
              setEditingEngineer(null);
            }}
            onSaved={(_saved, isNew) => {
              void onRefresh();
              showBanner(
                'ok',
                isNew ? t.mobile.engineers.createdSuccess : t.mobile.engineers.updatedSuccess,
              );
            }}
          />

          <EngineerPhotoModal
            engineer={photoEngineer}
            onClose={() => setPhotoEngineer(null)}
            onUploaded={() => {
              void onRefresh();
              showBanner('ok', t.mobile.engineers.photoUpdatedSuccess);
            }}
          />

          <MobileModal
            open={Boolean(deletingEngineer)}
            title={t.mobile.engineers.deleteConfirmTitle}
            subtitle={deletingEngineer ? `${deletingEngineer.full_name} (${deletingEngineer.biometric_id})` : undefined}
            onClose={() => !deleteBusy && setDeletingEngineer(null)}
            testId="delete-engineer-modal"
            footer={
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingEngineer(null)}
                  disabled={deleteBusy}
                  className="rounded-xl px-4 py-2.5 text-xs font-bold border cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--vg-surface)',
                    borderColor: 'var(--vg-border)',
                    color: 'var(--vg-text-secondary)',
                  }}
                >
                  {t.mobile.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => deletingEngineer && void executeDelete(deletingEngineer)}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white bg-[#EF4444] hover:bg-[#DC2626] disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {deleteBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{deleteBusy ? t.mobile.engineers.deletingBtn : t.mobile.engineers.confirmDeleteBtn}</span>
                </button>
              </div>
            }
          >
            <p className="text-xs leading-relaxed" style={{ color: 'var(--vg-text-secondary)' }}>
              {t.mobile.engineers.deleteConfirmBody}
            </p>
          </MobileModal>
        </>
      )}
    </div>
  );
}
