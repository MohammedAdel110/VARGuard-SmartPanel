import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, Camera, Loader2, Upload } from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer } from '../../schemas/mobile';
import { EngineerAvatar } from '../EngineerAvatar';
import { MobileModal } from './MobileModal';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// Matches backend/app/services/storage.py MAX_PHOTO_SIZE_BYTES = 2 * 1024 * 1024
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

interface EngineerPhotoModalProps {
  engineer: Engineer | null;
  onClose: () => void;
  onUploaded: (updated: Engineer) => void;
}

export function EngineerPhotoModal({ engineer, onClose, onUploaded }: EngineerPhotoModalProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset when modal opens/closes or switches engineer
  useEffect(() => {
    setSelectedFile(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [engineer]);

  // Guaranteed URL.revokeObjectURL cleanup on file change or unmount
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  if (!engineer) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setSelectedFile(null);
      setError(t.mobile.engineers.photoInvalidType);
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setSelectedFile(null);
      setError(t.mobile.engineers.photoTooLarge);
      return;
    }
    setSelectedFile(file);
  };

  const executeUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const updated = await panelApi.uploadEngineerPhoto(engineer.id, file);
      onUploaded(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleClose = () => {
    if (!uploading) onClose();
  };

  return (
    <MobileModal
      open={Boolean(engineer)}
      title={t.mobile.engineers.photoModalTitle}
      subtitle={engineer.full_name}
      onClose={handleClose}
      dismissDisabled={uploading}
      testId="engineer-photo-modal"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={uploading}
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
            disabled={!selectedFile || uploading}
            onClick={() => selectedFile && void executeUpload(selectedFile)}
            className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-50 cursor-pointer transition-colors"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{uploading ? t.mobile.engineers.uploadingBtn : t.mobile.engineers.uploadPhotoBtn}</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 py-2">
        {error && (
          <div
            role="alert"
            className="w-full rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Current or Selected Preview */}
        <div className="relative">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={engineer.full_name}
              className="w-28 h-28 rounded-2xl object-cover border-2 border-[#005EFF]"
            />
          ) : (
            <div className="scale-125 my-3">
              <EngineerAvatar name={engineer.full_name} photoUrl={engineer.photo_url} size="lg" />
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
          data-testid="engineer-photo-input"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold border cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border-strong)',
            color: 'var(--vg-text)',
          }}
        >
          <Camera className="w-4 h-4 text-[#005EFF]" />
          <span>{t.mobile.engineers.choosePhotoBtn}</span>
        </button>

        {selectedFile && (
          <div className="vg-num text-[11px] font-semibold" style={{ color: 'var(--vg-text-secondary)' }}>
            {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
          </div>
        )}

        <p className="text-[11px] text-center leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
          {t.mobile.engineers.photoHint}
        </p>
      </div>
    </MobileModal>
  );
}
