/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { installLatestAndroidUpdate } from './services/appUpdater';
import { Printer, RefreshCw, Menu, X, LogIn, LogOut } from 'lucide-react';
import { DEFAULT_EXAM_DATA } from './data/defaultExamData';
import { ExamData, GradeLevel, MultipleChoiceLayout, PaperSize } from './types/exam';
import { ExamPaperView } from './components/ExamPaperView';
import { AnswerKeyView } from './components/AnswerKeyView';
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
} from './services/googleWorkspace';
import { readSharedDatabase, saveSharedDatabase } from './services/sharedDatabase';

const STORAGE_KEY = 'bank_soal_bahasa_arab_qudwah_v1';
const SHEET_LINK_STORAGE_KEY = 'bank_soal_bahasa_arab_sheet_link_v1';
// Spreadsheet utama milik arsipadm.qudwah@gmail.com
const DEFAULT_DATABASE_SHEET_ID = '1pdN_FYltteC0IjQ7mvVXLiP-MI77QFXQY11J9mlPxcs';
const DEFAULT_DATABASE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_DATABASE_SHEET_ID}/edit`;

type ActiveTab = 'naskah' | 'kunci' | 'admin';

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

function getInitialUrlParams(): { initialTab: ActiveTab; sheetParam: string } {
  if (typeof window === 'undefined') {
    return { initialTab: 'naskah', sheetParam: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  const sheetParam = params.get('sheet')?.trim() || '';
  if (view === 'kunci' || view === 'admin' || view === 'naskah') {
    return { initialTab: view, sheetParam };
  }
  return { initialTab: 'naskah', sheetParam };
}

export default function App() {
  const urlParams = getInitialUrlParams();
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
  const [cloudStatus, setCloudStatus] = useState('Belum terhubung ke database bersama.');
  const cloudLoadRequest = useRef(0);
  const cloudSaveTimer = useRef<number | null>(null);
  const cloudRevision = useRef(0);
  const cloudSaveInProgress = useRef(false);
  const ignoreNextCloudSave = useRef(false);
  const [cloudRole, setCloudRole] = useState<'admin' | 'teacher' | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [isUpdatingApp, setIsUpdatingApp] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  // Muat database pusat. Jika database baru, hanya administrator yang
  // boleh memindahkan data lama dari sheet Bank_Soal ke penyimpanan JSON pusat.
  useEffect(() => {
    if (!googleAccessToken) {
      setCloudDatabaseReady(false);
      setCloudRole(null);
      cloudRevision.current = 0;
      setCloudStatus(googleUser
        ? 'Akun Google sudah masuk, tetapi token akses belum tersedia. Buka Google Drive & Sheets lalu tekan Sign in with Google kembali.'
        : 'Belum masuk ke akun Google. Buka Panel Admin → Google Drive & Sheets.');
      return;
    }

    const requestId = ++cloudLoadRequest.current;
    setCloudDatabaseReady(false);
    setCloudStatus('Sedang menghubungkan ke database bersama…');
    showGlobalNotice('success', 'Menghubungkan ke database bersama...');

    void (async () => {
      try {
        let result = await readSharedDatabase(googleAccessToken);
        if (requestId !== cloudLoadRequest.current) return;

        if (!result.data) {
          if (result.identity?.role !== 'admin') {
            throw new Error('Database pusat belum diinisialisasi. Administrator harus masuk terlebih dahulu untuk memindahkan data lama.');
          }
          const legacyData = await loadExamDataFromSpreadsheet(googleAccessToken, sheetLink.id);
          const initialized = await saveSharedDatabase(googleAccessToken, legacyData, result.revision || 0);
          if (!initialized.data) throw new Error('Migrasi data lama tidak mengembalikan data.');
          result = initialized;
          showGlobalNotice('success', 'Migrasi data lama berhasil. Database bersama sudah dibuat.');
        }

        if (requestId !== cloudLoadRequest.current) return;
        cloudRevision.current = result.revision || 0;
        setCloudRole(result.identity?.role || null);
        ignoreNextCloudSave.current = true;
        setExamData(result.data as ExamData);
        setCloudDatabaseReady(true);
        setCloudStatus(`TERHUBUNG sebagai ${result.identity?.role === 'admin' ? 'Administrator' : 'Guru'} · ${result.data.questions.length} soal · Revisi ${result.revision || 0}`);
        showGlobalNotice(
          'success',
          `Database bersama terhubung. ${(result.data as ExamData).questions.length} soal dimuat sebagai ${result.identity?.role === 'admin' ? 'Administrator' : 'Guru'}.`
        );
      } catch (error) {
        if (requestId !== cloudLoadRequest.current) return;
        setCloudDatabaseReady(false);
        const message = error instanceof Error ? error.message : 'Gagal menghubungkan database bersama.';
        setCloudStatus(`GAGAL TERHUBUNG: ${message}`);
        showGlobalNotice('error', message);
      }
    })();

    return () => {
      cloudLoadRequest.current += 1;
    };
  }, [googleAccessToken, sheetLink.id]);

  // Simpan perubahan dengan nomor revisi. Server menolak penyimpanan bila
  // perangkat lain lebih dahulu mengubah database.
  useEffect(() => {
    if (!googleAccessToken || !cloudDatabaseReady) return;
    if (ignoreNextCloudSave.current) {
      ignoreNextCloudSave.current = false;
      return;
    }
    if (cloudSaveTimer.current !== null) window.clearTimeout(cloudSaveTimer.current);

    cloudSaveTimer.current = window.setTimeout(async () => {
      cloudSaveTimer.current = null;
      if (cloudSaveInProgress.current) return;
      cloudSaveInProgress.current = true;
      try {
        const saved = await saveSharedDatabase(googleAccessToken, examData, cloudRevision.current);
        if (saved.conflict) {
          cloudRevision.current = saved.revision || cloudRevision.current;
          setCloudDatabaseReady(false);
          setCloudStatus('PENYIMPANAN DIHENTIKAN: ada perubahan dari perangkat lain. Muat ulang halaman sebelum mengedit kembali.');
          showGlobalNotice('error', 'Ada perubahan dari perangkat lain. Demi keamanan, penyimpanan dihentikan. Muat ulang halaman dan periksa perubahan terbaru sebelum mengedit kembali.');
          return;
        }
        cloudRevision.current = saved.revision || cloudRevision.current;
        setCloudStatus(`TERHUBUNG · Perubahan tersimpan · Revisi ${cloudRevision.current}`);
        showGlobalNotice('success', 'Perubahan berhasil disimpan ke database bersama.');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menyimpan ke database bersama.';
        setCloudStatus(`GAGAL MENYIMPAN: ${message}`);
        showGlobalNotice('error', message);
      } finally {
        cloudSaveInProgress.current = false;
      }
    }, 1200);

    return () => {
      if (cloudSaveTimer.current !== null) window.clearTimeout(cloudSaveTimer.current);
    };
  }, [examData, googleAccessToken, cloudDatabaseReady]);

  // Periksa perubahan dari perangkat guru lain setiap 10 detik.
  useEffect(() => {
    if (!googleAccessToken || !cloudDatabaseReady) return;
    const timer = window.setInterval(async () => {
      if (cloudSaveInProgress.current || cloudSaveTimer.current !== null) return;
      try {
        const latest = await readSharedDatabase(googleAccessToken);
        const latestRevision = latest.revision || 0;
        if (latestRevision > cloudRevision.current && latest.data) {
          cloudRevision.current = latestRevision;
          ignoreNextCloudSave.current = true;
          setExamData(latest.data as ExamData);
          setCloudStatus(`TERHUBUNG · Data diperbarui dari perangkat lain · Revisi ${latestRevision}`);
          showGlobalNotice('success', 'Bank soal diperbarui dari perangkat lain.');
        }
      } catch {
        // Kegagalan pemeriksaan berkala tidak mengganggu pekerjaan yang sedang dibuka.
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [googleAccessToken, cloudDatabaseReady]);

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

  const handleAppUpdate = async () => {
    if (Capacitor.getPlatform() !== 'android') return;
    setIsUpdatingApp(true);
    try {
      const result = await installLatestAndroidUpdate();
      showGlobalNotice('success', result.message);
    } catch (error) {
      showGlobalNotice('error', error instanceof Error ? error.message : 'Pembaruan aplikasi gagal dimulai.');
    } finally {
      setIsUpdatingApp(false);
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
      {/* Header responsif: navigasi dan login selalu mudah dijangkau di HP */}
      <header className="no-print sticky top-0 z-40 bg-white border-b border-[#DCE4E0] shadow-sm">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 min-h-16 flex items-center justify-between gap-2">
          <button type="button" onClick={() => { setActiveTab('naskah'); setMobileMenuOpen(false); }} className="text-sm sm:text-base font-bold tracking-tight text-[#14211C] whitespace-nowrap shrink-0">
            <span className="flex items-center gap-2"><img src="./logo.svg" alt="Lambang Bank Soal Bahasa Arab" className="w-10 h-10 object-contain" /><span className="leading-tight"><span className="block">Bank Soal</span><span className="block text-[10px] sm:text-xs font-semibold text-[#0E6B47]">Bahasa Arab</span></span></span>
          </button>
          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-5 text-sm font-medium">
            {([{ id: 'naskah', label: 'Naskah Soal' }, { id: 'kunci', label: 'Kunci Jawaban' }, { id: 'admin', label: 'Panel Admin' }] as const).map((nav) => (
              <button key={nav.id} type="button" onClick={() => setActiveTab(nav.id)} className={`py-5 border-b-2 whitespace-nowrap ${activeTab === nav.id ? 'border-[#0E6B47] text-[#0E6B47] font-semibold' : 'border-transparent text-[#495D54] hover:text-[#14211C]'}`}>
                {nav.label}
              </button>
            ))}
          </nav>
          <div className="hidden md:flex items-center gap-2">
            {Capacitor.getPlatform() === 'android' && <button type="button" onClick={() => void handleAppUpdate()} disabled={isUpdatingApp} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0E6B47] bg-[#ECFDF5] border border-[#A7F3D0] rounded-md disabled:opacity-60 whitespace-nowrap"><RefreshCw className={`w-3.5 h-3.5 ${isUpdatingApp ? 'animate-spin' : ''}`} />{isUpdatingApp ? 'Memeriksa…' : 'Perbarui APK'}</button>}
            {googleUser ? <button type="button" onClick={() => void handleGoogleSignOut()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#475569] border border-[#CBD5E1] rounded-md"><LogOut className="w-3.5 h-3.5" />Keluar</button> : <button type="button" onClick={() => void handleGoogleSignIn()} disabled={isGoogleSigningIn} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0E6B47] rounded-md disabled:opacity-60"><LogIn className="w-3.5 h-3.5" />{isGoogleSigningIn ? 'Masuk…' : 'Login Google'}</button>}
            <button type="button" onClick={handlePrintPdf} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#0E6B47] rounded-md"><Printer className="w-3.5 h-3.5" />Unduh PDF</button>
          </div>
          <button type="button" onClick={() => setMobileMenuOpen(v => !v)} aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'} aria-expanded={mobileMenuOpen} className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#DCE4E0] text-[#0E6B47] bg-white">
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
        {mobileMenuOpen && <div className="md:hidden border-t border-[#E2E8E5] bg-white px-3 py-3 space-y-2 shadow-lg">
          <div className="grid grid-cols-1 gap-1">
            {([{ id: 'naskah', label: 'Naskah Soal' }, { id: 'kunci', label: 'Kunci Jawaban' }, { id: 'admin', label: 'Panel Admin' }] as const).map(nav => <button key={nav.id} type="button" onClick={() => { setActiveTab(nav.id); setMobileMenuOpen(false); }} className={`w-full text-left px-3 py-3 rounded-lg text-sm font-semibold ${activeTab === nav.id ? 'bg-[#ECFDF5] text-[#0E6B47]' : 'text-[#334155] hover:bg-[#F4F6F5]'}`}>{nav.label}</button>)}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E2E8E5]">
            {googleUser ? <button type="button" onClick={() => { void handleGoogleSignOut(); setMobileMenuOpen(false); }} className="col-span-2 inline-flex items-center justify-center gap-2 px-3 py-3 text-sm font-semibold text-[#475569] border border-[#CBD5E1] rounded-lg"><LogOut className="w-4 h-4" />Keluar dari {googleUser.email}</button> : <button type="button" onClick={() => { void handleGoogleSignIn(); setMobileMenuOpen(false); }} disabled={isGoogleSigningIn} className="col-span-2 inline-flex items-center justify-center gap-2 px-3 py-3 text-sm font-semibold text-white bg-[#0E6B47] rounded-lg disabled:opacity-60"><LogIn className="w-4 h-4" />{isGoogleSigningIn ? 'Sedang masuk…' : 'Login dengan Google'}</button>}
            <button type="button" onClick={() => { handlePrintPdf(); setMobileMenuOpen(false); }} className="inline-flex items-center justify-center gap-2 px-3 py-3 text-xs font-semibold text-white bg-[#0E6B47] rounded-lg"><Printer className="w-4 h-4" />Unduh PDF</button>
            {Capacitor.getPlatform() === 'android' && <button type="button" onClick={() => { void handleAppUpdate(); setMobileMenuOpen(false); }} disabled={isUpdatingApp} className="inline-flex items-center justify-center gap-2 px-2 py-3 text-xs font-semibold text-[#0E6B47] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg disabled:opacity-60"><RefreshCw className={`w-4 h-4 ${isUpdatingApp ? 'animate-spin' : ''}`} />Perbarui APK</button>}
          </div>
          <p className="px-2 pt-1 text-[11px] text-[#64748B] break-all">{googleUser ? `Masuk sebagai: ${googleUser.email}` : 'Belum login · Login diperlukan untuk mengakses database bersama.'}</p>
        </div>}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-6 pt-6">
        <div className={`no-print max-w-[1160px] mx-auto mb-4 px-4 py-3 rounded-lg border text-sm font-medium ${cloudDatabaseReady ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]' : cloudStatus.startsWith('GAGAL') || cloudStatus.startsWith('PENYIMPANAN') ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]' : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'}`}>
          <div>STATUS DATABASE BERSAMA: {cloudStatus}</div>
          <div className="mt-1 text-xs font-normal">Akun Google: {googleUser?.email || 'Belum masuk'}{cloudRole ? ` · Hak akses: ${cloudRole === 'admin' ? 'Administrator' : 'Guru'}` : ''}</div>
        </div>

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

        {activeTab === 'admin' && (
          <AdminPanel
            key={adminInitialSection}
            data={examData}
            initialSection={adminInitialSection}
            googleUser={googleUser}
            googleAccessToken={googleAccessToken}
            isAdministrator={cloudRole === 'admin'}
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
