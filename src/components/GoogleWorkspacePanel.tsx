import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  CloudUpload,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { ExamData } from '../types/exam';
import {
  createBankSoalSpreadsheet,
  deleteAppDriveFile,
  downloadGoogleDocAsPdf,
  DriveSavedFile,
  listAppDriveFiles,
  loadExamDataFromSpreadsheet,
  saveExamToGoogleDrive,
  syncExamDataToSpreadsheet,
} from '../services/googleWorkspace';
import { ConfirmActionModal } from './ConfirmActionModal';

interface GoogleWorkspacePanelProps {
  data: ExamData;
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUpdateSpreadsheetLink: (id: string, url: string) => void;
  onReplaceExamData: (nextData: ExamData) => void;
}

interface PendingConfirmState {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  destructive?: boolean;
  action: () => Promise<void>;
}

export const GoogleWorkspacePanel: React.FC<GoogleWorkspacePanelProps> = ({
  data,
  user,
  accessToken,
  isSigningIn,
  spreadsheetId,
  spreadsheetUrl,
  onSignIn,
  onSignOut,
  onUpdateSpreadsheetLink,
  onReplaceExamData,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveSavedFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [manualSheetId, setManualSheetId] = useState(spreadsheetId);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const [copiedLinkType, setCopiedLinkType] = useState<'guru' | 'siswa' | null>(null);

  const baseAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';

  const copyShareLink = async (mode: 'guru' | 'siswa') => {
    const params = new URLSearchParams();
    if (mode === 'siswa') params.set('view', 'latihan');
    if (mode === 'guru' && spreadsheetId) params.set('sheet', spreadsheetId);
    const queryStr = params.toString();
    const targetUrl = queryStr ? `${baseAppUrl}?${queryStr}` : baseAppUrl;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedLinkType(mode);
      window.setTimeout(() => setCopiedLinkType(null), 2500);
    } catch {
      setFeedback({ kind: 'error', text: 'Gagal menyalin tautan otomatis. Salin manual dari bilah alamat browser.' });
    }
  };

  useEffect(() => {
    setManualSheetId(spreadsheetId);
  }, [spreadsheetId]);

  const refreshFiles = async () => {
    if (!accessToken) return;
    setIsLoadingFiles(true);
    try {
      const files = await listAppDriveFiles(accessToken);
      setDriveFiles(files);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar file Google Drive.',
      });
    } finally {
      setIsLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      void refreshFiles();
    } else {
      setDriveFiles([]);
    }
  }, [accessToken]);

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi Google Workspace.',
      });
      setPendingConfirm(null);
    } finally {
      setIsBusy(false);
    }
  };

  const requestCreateSpreadsheet = () => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'Buat Database Google Sheets Baru?',
      description:
        'Tindakan ini akan membuat file Google Sheets baru di Google Drive Anda untuk menyimpan seluruh data Bank Soal dan Pengaturan Kop.',
      details: [
        `Nama file: Database Bank Soal Bahasa Arab — ${data.kop.schoolName}`,
        `Tab: Bank_Soal (${data.questions.length} soal) dan Pengaturan`,
        'Tersimpan di folder "Bank Soal Bahasa Arab — SD IT Qudwah"',
      ],
      confirmLabel: 'Buat Google Sheets',
      action: async () => {
        const res = await createBankSoalSpreadsheet(accessToken, data);
        onUpdateSpreadsheetLink(res.spreadsheetId, res.spreadsheetUrl);
        setFeedback({
          kind: 'success',
          text: `Database Google Sheets berhasil dibuat (${data.questions.length} soal tersimpan).`,
        });
        await refreshFiles();
      },
    });
  };

  const requestSyncSpreadsheet = () => {
    if (!accessToken || !manualSheetId.trim()) return;
    const targetId = manualSheetId.trim();
    setPendingConfirm({
      title: 'Timpa & Sinkronkan Data ke Google Sheets?',
      description:
        'Seluruh isi tab Bank_Soal dan Pengaturan pada spreadsheet tujuan akan diperbarui mengikuti data aplikasi saat ini.',
      details: [
        `Spreadsheet ID: ${targetId}`,
        `Total soal yang akan ditulis: ${data.questions.length} soal`,
        `Ukuran kertas: ${data.paperSize} · Bobot: ${data.scores.pilihan_ganda}/${data.scores.isian_singkat}/${data.scores.essay}`,
      ],
      confirmLabel: 'Simpan ke Google Sheets',
      action: async () => {
        await syncExamDataToSpreadsheet(accessToken, targetId, data);
        onUpdateSpreadsheetLink(
          targetId,
          spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${targetId}/edit`
        );
        setFeedback({
          kind: 'success',
          text: 'Database Bank Soal berhasil disinkronkan ke Google Sheets.',
        });
      },
    });
  };

  const handleLoadFromSpreadsheet = async () => {
    if (!accessToken || !manualSheetId.trim()) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const targetId = manualSheetId.trim();
      const loaded = await loadExamDataFromSpreadsheet(accessToken, targetId);
      onReplaceExamData(loaded);
      onUpdateSpreadsheetLink(
        targetId,
        `https://docs.google.com/spreadsheets/d/${targetId}/edit`
      );
      setFeedback({
        kind: 'success',
        text: `Berhasil memuat ${loaded.questions.length} soal dari Google Sheets.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal membaca data dari Google Sheets.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const requestSaveDriveFile = (
    format: 'word' | 'gdoc',
    includeAnswerKey: boolean,
    answerKeyOnly = false
  ) => {
    if (!accessToken) return;
    const docLabel = answerKeyOnly
      ? 'Kunci Jawaban'
      : includeAnswerKey
      ? 'Naskah Soal + Kunci'
      : 'Naskah Soal';
    const formatLabel = format === 'word' ? 'Microsoft Word (.doc)' : 'Google Docs (siap ekspor PDF)';
    setPendingConfirm({
      title: `Simpan ${docLabel} ke Google Drive?`,
      description: `File ${docLabel} akan diunggah ke folder "Bank Soal Bahasa Arab — SD IT Qudwah" di Google Drive Anda.`,
      details: [
        `Format file: ${formatLabel}`,
        `Ukuran kertas: ${data.paperSize === 'F4' ? 'F4 / Folio (215 × 330 mm)' : 'A4 (210 × 297 mm)'}`,
        `Kelas: ${data.identity.className} · ${data.identity.subject}`,
      ],
      confirmLabel: 'Simpan ke Google Drive',
      action: async () => {
        const saved = await saveExamToGoogleDrive(accessToken, data, {
          format,
          includeAnswerKey,
          answerKeyOnly,
        });
        setFeedback({
          kind: 'success',
          text: `File "${saved.name}" berhasil disimpan ke Google Drive.`,
        });
        await refreshFiles();
      },
    });
  };

  const requestDeleteDriveFile = (file: DriveSavedFile) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'Hapus File dari Google Drive?',
      description:
        'File yang dipilih akan dihapus secara permanen dari Google Drive Anda. Tindakan ini tidak dapat dibatalkan.',
      details: [`Nama file: ${file.name}`],
      confirmLabel: 'Ya, Hapus Permanen',
      destructive: true,
      action: async () => {
        await deleteAppDriveFile(accessToken, file.id);
        setFeedback({
          kind: 'success',
          text: `File "${file.name}" telah dihapus dari Google Drive.`,
        });
        await refreshFiles();
      },
    });
  };

  const handleDownloadPdfFromGdoc = async (file: DriveSavedFile) => {
    if (!accessToken) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      await downloadGoogleDocAsPdf(accessToken, file.id, file.name);
      setFeedback({ kind: 'success', text: `PDF "${file.name}.pdf" berhasil diunduh.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengekspor PDF dari Google Drive.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const renderGoogleSignInButton = () => (
    <button
      type="button"
      disabled={isSigningIn}
      onClick={() => void onSignIn()}
      className="gsi-material-button"
    >
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: 'block' }}
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span>{isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}</span>
      </div>
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            feedback.kind === 'success'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Connection Header Card */}
      <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#14211C]">
              Koneksi Google Drive & Google Sheets
            </h2>
            <p className="text-xs text-[#54685F] mt-0.5">
              {accessToken && user
                ? `Terhubung sebagai ${user.displayName || user.email} (${user.email})`
                : 'Masuk dengan akun Google Anda untuk menyimpan file soal ke Google Drive dan menyinkronkan database di Google Sheets.'}
            </p>
          </div>

          <div className="shrink-0">
            {accessToken && user ? (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#283B33] hover:bg-[#F5F8F6] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun Google
              </button>
            ) : (
              renderGoogleSignInButton()
            )}
          </div>
        </div>
      </section>

      {/* Free AI Studio Sharing Section */}
      <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-4">
        <div className="border-b border-[#E5ECE8] pb-3.5">
          <h3 className="text-base font-semibold text-[#14211C]">
            Publikasi & Berbagi Gratis di AI Studio
          </h3>
          <p className="text-xs text-[#54685F] mt-0.5">
            Aplikasi ini tidak memakai API AI berbayar maupun server berbayar. Gunakan tombol{' '}
            <strong>Share App</strong> di pojok kanan atas Google AI Studio untuk mempublikasikan
            gratis, lalu bagikan tautan sesuai kebutuhan:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-md border border-[#E0E8E4] bg-[#FAFBFB] flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#14211C]">Tautan Guru / Admin (Akses Penuh)</p>
              <p className="text-xs text-[#54685F] mt-0.5">
                Membuka Naskah Soal, Kunci Jawaban, Panel Admin, dan koneksi Google Sheet aktif.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyShareLink('guru')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F2F5F3] cursor-pointer"
            >
              {copiedLinkType === 'guru' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0E6B47]" />
                  Tautan Guru Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Tautan Guru
                </>
              )}
            </button>
          </div>

          <div className="p-3.5 rounded-md border border-[#E0E8E4] bg-[#FAFBFB] flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#14211C]">
                Tautan Khusus Simulasi Siswa (?view=latihan)
              </p>
              <p className="text-xs text-[#54685F] mt-0.5">
                Langsung membuka halaman latihan siswa tanpa menampilkan menu Kunci Jawaban & Admin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyShareLink('siswa')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F2F5F3] cursor-pointer"
            >
              {copiedLinkType === 'siswa' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0E6B47]" />
                  Tautan Siswa Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Tautan Siswa
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {accessToken && (
        <>
          {/* Section 1: Google Sheets Database */}
          <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5ECE8] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-[#14211C] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0E6B47]" />
                  Database Bank Soal di Google Sheets
                </h3>
                <p className="text-xs text-[#54685F] mt-0.5">
                  Menyimpan seluruh soal Arab, kunci jawaban, bobot skor, dan kop baku pada tab{' '}
                  <span className="font-ui-mono">Bank_Soal</span> &{' '}
                  <span className="font-ui-mono">Pengaturan</span>.
                </p>
              </div>
              {spreadsheetUrl && (
                <a
                  href={spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E6B47] hover:underline whitespace-nowrap"
                >
                  Buka Spreadsheet
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label
                  htmlFor="google-sheet-id"
                  className="block text-xs font-semibold text-[#2A3D35] mb-1"
                >
                  ID Google Spreadsheet Database
                </label>
                <input
                  id="google-sheet-id"
                  type="text"
                  value={manualSheetId}
                  onChange={(e) => setManualSheetId(e.target.value)}
                  placeholder="Buat spreadsheet baru atau tempel ID spreadsheet Anda..."
                  className="w-full px-3.5 py-2 font-ui-mono text-xs bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={requestCreateSpreadsheet}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Buat Sheet Baru
                </button>
                <button
                  type="button"
                  disabled={isBusy || !manualSheetId.trim()}
                  onClick={requestSyncSpreadsheet}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Simpan ke Sheet
                </button>
                <button
                  type="button"
                  disabled={isBusy || !manualSheetId.trim()}
                  onClick={() => void handleLoadFromSpreadsheet()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Muat dari Sheet
                </button>
              </div>
            </div>
          </section>

          {/* Section 2: Google Drive Storage */}
          <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5ECE8] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-[#14211C] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0E6B47]" />
                  Arsip File Naskah di Google Drive
                </h3>
                <p className="text-xs text-[#54685F] mt-0.5">
                  Simpan naskah soal ukuran {data.paperSize} dalam format Microsoft Word (.doc) atau
                  Google Docs (dapat diekspor langsung menjadi PDF dari Drive).
                </p>
              </div>
              <button
                type="button"
                disabled={isLoadingFiles}
                onClick={() => void refreshFiles()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CFDAD4] text-[#283B33] hover:bg-[#F5F8F6] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`} />
                Segarkan
              </button>
            </div>

            {/* Quick Save Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => requestSaveDriveFile('word', false, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Simpan Naskah Word (.doc)
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => requestSaveDriveFile('gdoc', false, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Simpan Naskah ke Google Docs
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => requestSaveDriveFile('word', true, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Simpan Kunci Jawaban (.doc)
              </button>
            </div>

            {/* Saved Files Table */}
            <div className="border border-[#E2EAE6] rounded-md overflow-hidden">
              {isLoadingFiles ? (
                <div className="p-6 text-center text-xs text-[#54685F]">
                  Memuat daftar file dari Google Drive...
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#54685F]">
                  Belum ada file tersimpan dari aplikasi ini di Google Drive. Klik tombol simpan di
                  atas untuk mengunggah naskah pertama Anda.
                </div>
              ) : (
                <div className="divide-y divide-[#E7EEEA]">
                  {driveFiles.map((file) => {
                    const isGdoc = file.mimeType === 'application/vnd.google-apps.document';
                    const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
                    const typeLabel = isSheet
                      ? 'Google Sheets'
                      : isGdoc
                      ? 'Google Docs'
                      : 'Word (.doc)';

                    return (
                      <div
                        key={file.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFCFB]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#14211C] truncate">{file.name}</p>
                          <div className="flex items-center gap-2 text-xs text-[#5A6E65] mt-0.5">
                            <span>{typeLabel}</span>
                            {file.modifiedTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-ui-mono">
                                  {new Date(file.modifiedTime).toLocaleString('id-ID', {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isSheet && (
                            <button
                              type="button"
                              onClick={() => {
                                setManualSheetId(file.id);
                                onUpdateSpreadsheetLink(
                                  file.id,
                                  file.webViewLink ||
                                    `https://docs.google.com/spreadsheets/d/${file.id}/edit`
                                );
                                setFeedback({
                                  kind: 'success',
                                  text: `Spreadsheet "${file.name}" dipilih sebagai database aktif.`,
                                });
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F2F5F3] cursor-pointer"
                            >
                              Pilih DB
                            </button>
                          )}

                          {isGdoc && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDownloadPdfFromGdoc(file)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F2F5F3] cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              Unduh PDF
                            </button>
                          )}

                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] bg-white text-[#0E6B47] hover:bg-[#ECFDF5]"
                            >
                              Buka
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => requestDeleteDriveFile(file)}
                            title="Hapus file dari Google Drive"
                            className="p-1.5 rounded text-[#6B7D75] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Mandatory Confirmation Dialog for all Workspace Mutations */}
      <ConfirmActionModal
        isOpen={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        details={pendingConfirm?.details}
        confirmLabel={pendingConfirm?.confirmLabel}
        destructive={pendingConfirm?.destructive}
        isBusy={isBusy}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => void executeConfirmedAction()}
      />
    </div>
  );
};
