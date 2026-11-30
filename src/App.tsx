/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { Printer } from 'lucide-react';
import { DEFAULT_EXAM_DATA } from './data/defaultExamData';
import { ExamData, GradeLevel, MultipleChoiceLayout, PaperSize } from './types/exam';
import { ExamPaperView } from './components/ExamPaperView';
import { AnswerKeyView } from './components/AnswerKeyView';
import { PracticeExamView } from './components/PracticeExamView';
import { AdminPanel, AdminSection } from './components/AdminPanel';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { applyPrintPaperSize, downloadExamAsWord } from './utils/exportDocument';
import { createExamPdfBlob, downloadExamElementAsPdf } from './utils/exportPdf';
import {
  initGoogleAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from './services/googleAuth';
import {
  loadExamDataFromSpreadsheet,
  savePdfBlobToGoogleDrive,
  syncExamDataToSpreadsheet,
} from './services/googleWorkspace';

const STORAGE_KEY = 'bank_soal_bahasa_arab_qudwah_v1';
const SHEET_LINK_STORAGE_KEY = 'bank_soal_bahasa_arab_sheet_link_v1';
// Spreadsheet utama milik arsipadm.qudwah@gmail.com
const DEFAULT_DATABASE_SHEET_ID = '1pdN_FYltteC0IjQ7mvVXLiP-MI77QFXQY11J9mlPxcs';
const DEFAULT_DATABASE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_DATABASE_SHEET_ID}/edit`;

type ActiveTab = 'naskah' | 'kunci' | 'latihan' | 'admin';

function normalizeLogoPath(url: string | undefined, fallback: string): string {
  if (!url) return fallback;
  if (url === '/assets/logo-yayasan.png') return './assets/logo-yayasan.png';
  if (url === '/assets/logo-sit.png') return './assets/logo-sit.png';
  return url;
}

function loadInitialExamData(): ExamData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_EXAM_DATA;
    const parsed = JSON.parse(raw) as Partial<ExamData>;
    const mergedKop = { ...DEFAULT_EXAM_DATA.kop, ...(parsed.kop || {}) };
    mergedKop.leftLogoUrl = normalizeLogoPath(mergedKop.leftLogoUrl, DEFAULT_EXAM_DATA.kop.leftLogoUrl);
    mergedKop.rightLogoUrl = normalizeLogoPath(mergedKop.rightLogoUrl, DEFAULT_EXAM_DATA.kop.rightLogoUrl);
    return {
      ...DEFAULT_EXAM_DATA,
      ...parsed,
      kop: mergedKop,
      identity: { ...DEFAULT_EXAM_DATA.identity, ...(parsed.identity || {}) },
      sections: { ...DEFAULT_EXAM_DATA.sections, ...(parsed.sections || {}) },
      scores: { ...DEFAULT_EXAM_DATA.scores, ...(parsed.scores || {}) },
      mcOptionLayout: parsed.mcOptionLayout || DEFAULT_EXAM_DATA.mcOptionLayout,
      paperSize: parsed.paperSize || DEFAULT_EXAM_DATA.paperSize,
      questions: Array.isArray(parsed.questions) ? parsed.questions : DEFAULT_EXAM_DATA.questions,
    };
  } catch {
    return DEFAULT_EXAM_DATA;
  }
}

function loadSavedSheetLink(): { id: string; url: string } {
  try {
    const raw = localStorage.getItem(SHEET_LINK_STORAGE_KEY);
    if (!raw) return { id: DEFAULT_DATABASE_SHEET_ID, url: DEFAULT_DATABASE_SHEET_URL };
    const parsed = JSON.parse(raw) as { id?: string; url?: string };
    return {
      id: parsed.id || DEFAULT_DATABASE_SHEET_ID,
      url: parsed.url || DEFAULT_DATABASE_SHEET_URL,
    };
  } catch {
    return { id: '', url: '' };
  }
}

function getInitialUrlParams(): { studentOnlyMode: boolean; initialTab: ActiveTab; sheetParam: string } {
  if (typeof window === 'undefined') {
    return { studentOnlyMode: false, initialTab: 'naskah', sheetParam: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  const sheetParam = params.get('sheet')?.trim() || '';
  if (view === 'latihan') {
    return { studentOnlyMode: true, initialTab: 'latihan', sheetParam };
  }
  if (view === 'kunci' || view === 'admin' || view === 'naskah') {
    return { studentOnlyMode: false, initialTab: view, sheetParam };
  }
  return { studentOnlyMode: false, initialTab: 'naskah', sheetParam };
}

export default function App() {
  const urlParams = getInitialUrlParams();
  const [studentOnlyMode] = useState<boolean>(urlParams.studentOnlyMode);
  const [examData, setExamData] = useState<ExamData>(loadInitialExamData);
  const [activeTab, setActiveTab] = useState<ActiveTab>(urlParams.initialTab);
  const [adminInitialSection, setAdminInitialSection] = useState<AdminSection>('bank_soal');
  const [showInlineAnswerKey, setShowInlineAnswerKey] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel | 'semua'>('semua');
  const manuscriptData: ExamData = {
    ...examData,
    questions: examData.questions.filter((question) =>
      selectedGrade === 'semua' || question.gradeLevel === selectedGrade
    ),
    identity: {
      ...examData.identity,
      className: selectedGrade === 'semua' ? examData.identity.className : String(selectedGrade),
    },
  };

  // Google Workspace Auth State (accessToken kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [cloudDatabaseReady, setCloudDatabaseReady] = useState(false);
  const cloudLoadRequest = useRef(0);
  const cloudSaveTimer = useRef<number | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [sheetLink, setSheetLink] = useState<{ id: string; url: string }>(() => {
    const saved = loadSavedSheetLink();
    if (urlParams.sheetParam) {
      return {
        id: urlParams.sheetParam,
        url: `https://docs.google.com/spreadsheets/d/${urlParams.sheetParam}/edit`,
      };
    }
    return saved;
  });

  // Quick Drive Save Confirmation Modal from Naskah toolbar
  const [quickSaveModalOpen, setQuickSaveModalOpen] = useState(false);
  const [isQuickSaving, setIsQuickSaving] = useState(false);
  const [globalNotice, setGlobalNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(examData));
    } catch {
      // ignore storage quota errors
    }
  }, [examData]);

  useEffect(() => {
    applyPrintPaperSize(examData.paperSize);
  }, [examData.paperSize]);

  // Saat admin terhubung ke Google, muat database pusat sebelum mengizinkan
  // sinkronisasi otomatis. Ini mencegah data awal perangkat menimpa database.
  useEffect(() => {
    if (!googleAccessToken || !sheetLink.id) {
      setCloudDatabaseReady(false);
      return;
    }

    const requestId = ++cloudLoadRequest.current;
    setCloudDatabaseReady(false);
    showGlobalNotice('success', 'Menghubungkan dan memuat Bank Soal dari Google Sheets...');

    void loadExamDataFromSpreadsheet(googleAccessToken, sheetLink.id)
      .then((loaded) => {
        if (requestId !== cloudLoadRequest.current) return;
        setExamData(loaded);
        setCloudDatabaseReady(true);
        showGlobalNotice(
          'success',
          `Database online terhubung. ${loaded.questions.length} soal berhasil dimuat.`
        );
      })
      .catch((error) => {
        if (requestId !== cloudLoadRequest.current) return;
        setCloudDatabaseReady(false);
        showGlobalNotice(
          'error',
          error instanceof Error
            ? `Database Google Sheets belum dapat dimuat: ${error.message}`
            : 'Database Google Sheets belum dapat dimuat.'
        );
      });

    return () => {
      cloudLoadRequest.current += 1;
    };
  }, [googleAccessToken, sheetLink.id]);

  // Setiap perubahan setelah database pusat berhasil dimuat akan disimpan
  // otomatis ke Google Sheets dengan jeda singkat agar tidak mengirim tiap ketikan.
  useEffect(() => {
    if (!googleAccessToken || !cloudDatabaseReady || !sheetLink.id) return;
    if (cloudSaveTimer.current !== null) {
      window.clearTimeout(cloudSaveTimer.current);
    }

    cloudSaveTimer.current = window.setTimeout(() => {
      void syncExamDataToSpreadsheet(googleAccessToken, sheetLink.id, examData)
        .then(() => {
          showGlobalNotice('success', 'Perubahan berhasil disimpan ke database online.');
        })
        .catch((error) => {
          showGlobalNotice(
            'error',
            error instanceof Error
              ? `Gagal menyimpan ke Google Sheets: ${error.message}`
              : 'Gagal menyimpan perubahan ke Google Sheets.'
          );
        });
    }, 1800);

    return () => {
      if (cloudSaveTimer.current !== null) {
        window.clearTimeout(cloudSaveTimer.current);
      }
    };
  }, [examData, googleAccessToken, cloudDatabaseReady, sheetLink.id]);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleAccessToken(token);
      },
      (user) => {
        setGoogleUser(user);
        setGoogleAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const showGlobalNotice = (kind: 'success' | 'error', text: string) => {
    setGlobalNotice({ kind, text });
    window.setTimeout(() => setGlobalNotice(null), 4500);
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    try {
      const res = await signInWithGoogleWorkspace();
      setGoogleUser(res.user);
      setGoogleAccessToken(res.accessToken);
      showGlobalNotice('success', `Berhasil masuk dengan akun Google (${res.user.email}).`);
    } catch (err) {
      showGlobalNotice(
        'error',
        err instanceof Error ? err.message : 'Gagal masuk ke akun Google.'
      );
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setGoogleUser(null);
    setGoogleAccessToken(null);
    showGlobalNotice('success', 'Anda telah keluar dari akun Google.');
  };

  const handleUpdateSpreadsheetLink = (id: string, url: string) => {
    setSheetLink({ id, url });
    try {
      localStorage.setItem(SHEET_LINK_STORAGE_KEY, JSON.stringify({ id, url }));
    } catch {
      // ignore
    }
  };

  const handlePrintPdf = async () => {
    const tabToExport = activeTab === 'kunci' ? 'kunci' : 'naskah';
    if (activeTab !== 'naskah' && activeTab !== 'kunci') {
      setActiveTab(tabToExport);
      await new Promise((resolve) => window.setTimeout(resolve, 300));
    }

    try {
      const paper = document.querySelector<HTMLElement>('.exam-paper-sheet');
      if (!paper) {
        throw new Error('Lembar soal belum siap. Buka tab Naskah atau Kunci Jawaban lalu coba lagi.');
      }

      const safeName = (value: string) =>
        value.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');
      const documentType = tabToExport === 'kunci' ? 'Kunci-Jawaban' : 'Naskah-Soal';
      const className = safeName(manuscriptData.identity.className || 'Tanpa-Kelas');
      const now = new Date();
      const downloadDate = [
        String(now.getDate()).padStart(2, '0'),
        String(now.getMonth() + 1).padStart(2, '0'),
        now.getFullYear(),
      ].join('-');
      const filename = `Bank-Soal-Bahasa-Arab-Kelas-${className}-${downloadDate}-${documentType}.pdf`;

      showGlobalNotice('success', 'Menyiapkan tampilan cetak PDF. Pilih “Simpan sebagai PDF” pada dialog cetak.');
      await downloadExamElementAsPdf(paper, examData.paperSize, filename);
      showGlobalNotice('success', 'Dialog cetak telah dibuka. Pilih “Simpan sebagai PDF” untuk mengunduh dokumen.');
    } catch (error) {
      showGlobalNotice(
        'error',
        error instanceof Error ? error.message : 'PDF gagal dibuat. Periksa koneksi internet dan coba lagi.'
      );
    }
  };



  const handleRequestQuickSaveDrive = () => {
    if (!googleAccessToken) {
      setAdminInitialSection('google_workspace');
      setActiveTab('admin');
      showGlobalNotice(
        'error',
        'Masuk dengan akun Google terlebih dahulu di Panel Admin > Google Drive & Sheets.'
      );
      return;
    }
    setQuickSaveModalOpen(true);
  };

  const handleConfirmQuickSaveDrive = async () => {
    if (!googleAccessToken) return;
    setIsQuickSaving(true);
    try {
      const paper = document.querySelector<HTMLElement>('.exam-paper-sheet');
      if (!paper) throw new Error('Lembar soal belum siap. Buka tab Naskah Soal lalu coba lagi.');
      const pdfBlob = await createExamPdfBlob(paper, examData.paperSize);
      const saved = await savePdfBlobToGoogleDrive(googleAccessToken, examData, pdfBlob);
      setQuickSaveModalOpen(false);
      showGlobalNotice(
        'success',
        `File PDF "${saved.name}" tersimpan di Google Drive (folder Bank Soal Bahasa Arab).`
      );
    } catch (err) {
      setQuickSaveModalOpen(false);
      showGlobalNotice(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan file ke Google Drive.'
      );
    } finally {
      setIsQuickSaving(false);
    }
  };

  const handleChangeMcLayout = (layout: MultipleChoiceLayout) => {
    setExamData((prev) => ({ ...prev, mcOptionLayout: layout }));
  };

  const handleChangePaperSize = (size: PaperSize) => {
    setExamData((prev) => ({ ...prev, paperSize: size }));
  };

  const handleResetDefault = () => {
    setExamData(DEFAULT_EXAM_DATA);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F5] text-[#14211C]">
      {/* Strict 3-Zone Top Bar Contract (Hidden on Print) */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-[#DCE4E0]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab(studentOnlyMode ? 'latihan' : 'naskah')}
            className="text-base font-bold tracking-tight text-[#14211C] hover:text-[#0E6B47] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bank Soal Bahasa Arab
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav
            aria-label="Navigasi utama"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {(studentOnlyMode
              ? ([{ id: 'latihan', label: 'Simulasi Ujian' }] as const)
              : ([
                  { id: 'naskah', label: 'Naskah Soal' },
                  { id: 'kunci', label: 'Kunci Jawaban' },
                  { id: 'latihan', label: 'Simulasi' },
                  { id: 'admin', label: 'Panel Admin' },
                ] as const)
            ).map((nav) => {
              const isActive = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[#0E6B47] text-[#0E6B47] font-semibold'
                      : 'border-transparent text-[#495D54] hover:text-[#14211C]'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0E6B47] rounded-md hover:bg-[#0A5437] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Unduh PDF
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-6 pt-6">
        {globalNotice && (
          <div className="no-print max-w-[1160px] mx-auto mb-4">
            <div
              className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                globalNotice.kind === 'success'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              <span>{globalNotice.text}</span>
              <button
                type="button"
                onClick={() => setGlobalNotice(null)}
                className="text-xs font-medium underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {activeTab === 'naskah' && (
          <ExamPaperView
            data={manuscriptData}
            selectedGrade={selectedGrade}
            onChangeGrade={setSelectedGrade}
            showAnswerKey={showInlineAnswerKey}
            onToggleAnswerKey={() => setShowInlineAnswerKey((v) => !v)}
            onChangeMcLayout={handleChangeMcLayout}
            onChangePaperSize={handleChangePaperSize}
            onRequestSaveToDrive={handleRequestQuickSaveDrive}
            onPrint={handlePrintPdf}
          />
        )}

        {activeTab === 'kunci' && (
          <AnswerKeyView
            data={manuscriptData}
            onChangePaperSize={handleChangePaperSize}
            onPrint={handlePrintPdf}
          />
        )}

        {activeTab === 'latihan' && <PracticeExamView data={examData} />}

        {activeTab === 'admin' && (
          <AdminPanel
            key={adminInitialSection}
            data={examData}
            initialSection={adminInitialSection}
            googleUser={googleUser}
            googleAccessToken={googleAccessToken}
            isGoogleSigningIn={isGoogleSigningIn}
            spreadsheetId={sheetLink.id}
            spreadsheetUrl={sheetLink.url}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onUpdateSpreadsheetLink={handleUpdateSpreadsheetLink}
            onUpdateData={setExamData}
            onResetDefault={handleResetDefault}
            onPreviewExam={() => setActiveTab('naskah')}
          />
        )}
      </main>

      {/* Quiet Footer (Hidden on Print) */}
      <footer className="no-print border-t border-[#E2E8E5] bg-white py-4 px-6 mt-auto">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A6E65]">
          <span>
            {examData.kop.schoolName} · {examData.identity.subject} Kelas{' '}
            {examData.identity.className}
          </span>
          <span>
            Kertas {examData.paperSize} · Traditional Arabic 20pt (RTL) · Times New Roman 12pt
          </span>
        </div>
      </footer>

      {/* Mandatory Confirmation Dialog for Quick Google Drive Upload */}
      <ConfirmActionModal
        isOpen={quickSaveModalOpen}
        title="Simpan Naskah Soal PDF ke Google Drive?"
        description="File naskah soal akan disimpan dalam format PDF ke folder Google Drive Anda."
        details={[
          `Ukuran kertas: ${examData.paperSize === 'F4' ? 'F4 / Folio (215 × 330 mm)' : 'A4 (210 × 297 mm)'}`,
          `Konten: ${showInlineAnswerKey ? 'Naskah Soal + Kunci Jawaban' : 'Naskah Soal'}`,
          `Tata letak PG: ${examData.mcOptionLayout === 'single_row' ? '1 Baris (أ ب ج د)' : 'Bersusun 2 (أ·ج / ب·د)'}`,
        ]}
        confirmLabel="Simpan PDF ke Drive"
        isBusy={isQuickSaving}
        onCancel={() => setQuickSaveModalOpen(false)}
        onConfirm={() => void handleConfirmQuickSaveDrive()}
      />
    </div>
  );
}
