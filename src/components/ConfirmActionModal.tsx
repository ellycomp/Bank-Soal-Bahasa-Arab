import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  destructive?: boolean;
  isBusy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  description,
  details = [],
  confirmLabel = 'Konfirmasi & Lanjutkan',
  destructive = false,
  isBusy = false,
  onCancel,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="bg-white border border-[#D4DDD8] rounded-xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-[#E5ECE8] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                destructive ? 'text-[#DC2626]' : 'text-[#C26D1F]'
              }`}
            />
            <h3 id="confirm-action-title" className="text-sm font-semibold text-[#14211C]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="p-1 rounded text-[#54685F] hover:text-[#14211C] hover:bg-[#F2F5F3] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 text-sm text-[#364941]">
          <p className="leading-relaxed">{description}</p>
          {details.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-xs text-[#4F635B] bg-[#F7FAF8] border border-[#E2EAE6] rounded-md py-2.5 pr-3">
              {details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-5 py-3.5 bg-[#F8FAF9] border-t border-[#E5ECE8] flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#283B33] hover:bg-[#F2F5F3] transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-medium rounded-md text-white transition-colors cursor-pointer disabled:opacity-60 ${
              destructive
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#0E6B47] hover:bg-[#0A5437]'
            }`}
          >
            {isBusy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
