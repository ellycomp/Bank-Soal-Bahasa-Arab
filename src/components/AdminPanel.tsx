import React, { useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Cloud,
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ArabicNumberingMode,
  GradeLevel,
  ExamType,
  ExamData,
  PaperSize,
  Question,
  QuestionType,
} from '../types/exam';
import { formatArabicQuestionNumber, getQuestionTypeLabel } from '../utils/arabic';
import { QuestionEditorModal } from './QuestionEditorModal';
import { GoogleWorkspacePanel } from './GoogleWorkspacePanel';

export type AdminSection = 'bank_soal' | 'bank_pg' | 'bank_isian' | 'bank_essay' | 'kop_identitas' | 'bobot_data' | 'google_workspace';

interface AdminPanelProps {
  data: ExamData;
  initialSection?: AdminSection;
  googleUser: User | null;
  googleAccessToken: string | null;
  isAdministrator: boolean;
  isGoogleSigningIn: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onUpdateSpreadsheetLink: (id: string, url: string) => void;
  onUpdateData: (updater: (prev: ExamData) => ExamData) => void;
  onResetDefault: () => void;
  onPreviewExam: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  data,
  initialSection = 'bank_soal',
  googleUser,
  googleAccessToken,
  isAdministrator,
  isGoogleSigningIn,
  spreadsheetId,
  spreadsheetUrl,
  onGoogleSignIn,
  onGoogleSignOut,
  onUpdateSpreadsheetLink,
  onUpdateData,
  onResetDefault,
  onPreviewExam,
}) => {
  const [activeSection, setActiveSection] = useState<AdminSection>(initialSection === 'bank_soal' ? 'bank_pg' : initialSection);
  const currentQuestionType: QuestionType = activeSection === 'bank_isian' ? 'isian_singkat' : activeSection === 'bank_essay' ? 'essay' : 'pilihan_ganda';
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'draft'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGrade, setFilterGrade] = useState<'all' | GradeLevel>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [modalDefaultType, setModalDefaultType] = useState<QuestionType>('pilihan_ganda');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(null), 3500);
  };

  // Summary Metrics
  const stats = useMemo(() => {
    const active = data.questions.filter((q) => q.includedInExam);
    const pgActive = active.filter((q) => q.type === 'pilihan_ganda').length;
    const isianActive = active.filter((q) => q.type === 'isian_singkat').length;
    const essayActive = active.filter((q) => q.type === 'essay').length;
    const totalPoints =
      pgActive * data.scores.pilihan_ganda +
      isianActive * data.scores.isian_singkat +
      essayActive * data.scores.essay;
    return {
      totalBank: data.questions.length,
      totalActive: active.length,
      pgActive,
      isianActive,
      essayActive,
      totalPoints,
    };
  }, [data.questions, data.scores]);

  // Filtered Questions for Table
  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return [...data.questions]
      .filter((q) => (filterGrade === 'all' ? true : (q.gradeLevel || 3) === filterGrade))
      .filter((q) => q.type === currentQuestionType)
      .filter((q) =>
        filterStatus === 'all'
          ? true
          : filterStatus === 'active'
          ? q.includedInExam
          : !q.includedInExam
      )
      .filter((q) => {
        if (!qLower) return true;
        return (
          q.promptArabic.includes(searchQuery.trim()) ||
          q.topic.toLowerCase().includes(qLower) ||
          q.answerKey.includes(searchQuery.trim()) ||
          q.explanationLatin.toLowerCase().includes(qLower)
        );
      })
      .sort((a, b) => {
        const typeOrder: Record<QuestionType, number> = {
          pilihan_ganda: 1,
          isian_singkat: 2,
          essay: 3,
        };
        if (typeOrder[a.type] !== typeOrder[b.type]) {
          return typeOrder[a.type] - typeOrder[b.type];
        }
        return a.order - b.order;
      });
  }, [data.questions, currentQuestionType, filterStatus, filterGrade, searchQuery]);

  // CRUD Handlers
  const handleOpenAddModal = (type: QuestionType = 'pilihan_ganda') => {
    setEditingQuestion(null);
    setModalDefaultType(type);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (q: Question) => {
    setEditingQuestion(q);
    setModalDefaultType(q.type);
    setIsModalOpen(true);
  };

  const handleSaveQuestion = (payload: Omit<Question, 'id' | 'order'>, existingId?: string) => {
    // Jenis halaman menjadi sumber kebenaran untuk soal baru. Ini mencegah
    // state editor yang tertinggal menyimpan Isian/Essay sebagai Pilihan Ganda.
    const savedPayload = {
      ...payload,
      type: existingId ? payload.type : modalDefaultType,
    };
    onUpdateData((prev) => {
      if (existingId) {
        return {
          ...prev,
          questions: prev.questions.map((q) =>
            q.id === existingId ? { ...q, ...savedPayload } : q
          ),
        };
      }
      const sameTypeCount = prev.questions.filter((q) => q.type === savedPayload.type).length;
      const newQuestion: Question = {
        ...savedPayload,
        id: `${savedPayload.type.slice(0, 2)}-${Date.now()}`,
        order: sameTypeCount + 1,
      };
      return {
        ...prev,
        questions: [...prev.questions, newQuestion],
      };
    });
    setIsModalOpen(false);
    showNotice(existingId ? 'Perubahan soal berhasil disimpan.' : 'Soal baru ditambahkan ke bank soal.');
  };

  const handleSetVisibleIncluded = (included: boolean) => {
    const ids = new Set(filteredQuestions.map((q) => q.id));
    if (!ids.size) return;
    onUpdateData((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => ids.has(q.id) ? { ...q, includedInExam: included } : q),
    }));
    showNotice(included ? `${ids.size} soal pada halaman ini dipilih untuk naskah.` : `${ids.size} soal pada halaman ini dikeluarkan dari naskah.`);
  };

  const handleToggleInclude = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === id ? { ...q, includedInExam: !q.includedInExam } : q
      ),
    }));
  };

  const handleDuplicateQuestion = (q: Question) => {
    onUpdateData((prev) => {
      const sameType = prev.questions.filter((item) => item.type === q.type);
      const copy: Question = {
        ...q,
        id: `${q.type.slice(0, 2)}-${Date.now()}`,
        order: sameType.length + 1,
        options: q.options ? q.options.map((o) => ({ ...o })) : undefined,
        acceptedAlternatives: q.acceptedAlternatives ? [...q.acceptedAlternatives] : undefined,
      };
      return {
        ...prev,
        questions: [...prev.questions, copy],
      };
    });
    showNotice('Soal berhasil diduplikasi.');
  };

  const handleDeleteQuestion = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== id),
    }));
    setConfirmDeleteId(null);
    showNotice('Soal dihapus dari bank soal.');
  };

  const handleDeleteCheckedQuestions = () => {
    const checkedIds = new Set(filteredQuestions.filter((q) => q.includedInExam).map((q) => q.id));
    if (!checkedIds.size) {
      setConfirmBulkDelete(false);
      showNotice('Tidak ada soal yang dicentang pada daftar yang terlihat.');
      return;
    }
    onUpdateData((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => !checkedIds.has(q.id)),
    }));
    setConfirmBulkDelete(false);
    showNotice(`${checkedIds.size} soal yang dicentang berhasil dihapus.`);
  };

  const handleMoveQuestion = (id: string, direction: 'up' | 'down') => {
    // Gunakan soal yang sedang terlihat agar tombol tetap terasa bekerja
    // ketika daftar sedang difilter atau dicari.
    const visibleIndex = filteredQuestions.findIndex((q) => q.id === id);
    const adjacentIndex = direction === 'up' ? visibleIndex - 1 : visibleIndex + 1;
    const adjacent = visibleIndex >= 0 ? filteredQuestions[adjacentIndex] : undefined;

    if (!adjacent || adjacent.type !== filteredQuestions[visibleIndex]?.type) {
      showNotice(direction === 'up'
        ? 'Soal ini sudah berada di posisi paling atas pada kelompok yang terlihat.'
        : 'Soal ini sudah berada di posisi paling bawah pada kelompok yang terlihat.');
      return;
    }

    onUpdateData((prev) => {
      const target = prev.questions.find((q) => q.id === id);
      const other = prev.questions.find((q) => q.id === adjacent.id);
      if (!target || !other || target.type !== other.type) return prev;

      // Tukar posisi kedua soal, lalu rapikan nomor urut seluruh jenis soal.
      const sameType = prev.questions
        .filter((q) => q.type === target.type)
        .sort((a, b) => a.order - b.order);
      const targetIndex = sameType.findIndex((q) => q.id === id);
      const otherIndex = sameType.findIndex((q) => q.id === adjacent.id);
      if (targetIndex < 0 || otherIndex < 0) return prev;

      const reordered = [...sameType];
      [reordered[targetIndex], reordered[otherIndex]] =
        [reordered[otherIndex], reordered[targetIndex]];

      const orderMap = new Map<string, number>();
      reordered.forEach((item, index) => orderMap.set(item.id, index + 1));

      return {
        ...prev,
        questions: prev.questions.map((q) => {
          const newOrder = orderMap.get(q.id);
          return newOrder === undefined ? q : { ...q, order: newOrder };
        }),
      };
    });
  };

  // Logo Upload Handler
  const handleLogoUpload = (side: 'leftLogoUrl' | 'rightLogoUrl', file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        onUpdateData((prev) => ({
          ...prev,
          kop: { ...prev.kop, [side]: result },
        }));
        showNotice('Logo kop berhasil diperbarui.');
      }
    };
    reader.readAsDataURL(file);
  };

  // Export & Import JSON
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bank-soal-bahasa-arab-${data.identity.className.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('File JSON bank soal berhasil diunduh.');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ExamData;
        if (!parsed.kop || !parsed.identity || !Array.isArray(parsed.questions)) {
          showNotice('Format file JSON tidak sesuai dengan struktur bank soal.');
          return;
        }
        onUpdateData(() => parsed);
        showNotice('Data bank soal berhasil diimpor.');
      } catch {
        showNotice('Gagal membaca file JSON. Pastikan format file benar.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-[1280px] mx-auto pb-12">
      {/* Admin Workspace Layout: Left Sidebar + Main Viewport */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
        {/* Left Navigation Sidebar */}
        <aside className="bg-white border border-[#DCE4E0] rounded-lg p-4 space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#5A6E65] px-2.5 mb-2">Panel Admin</p>
            <nav className="space-y-1">
              {(
                [
                  { id: 'bank_pg', label: 'Soal Pilihan Ganda', icon: FileText },
                  { id: 'bank_isian', label: 'Soal Isian', icon: FileText },
                  { id: 'bank_essay', label: 'Soal Essai', icon: FileText },
                  { id: 'kop_identitas', label: 'Kop Baku & Format', icon: Pencil },
                  { id: 'google_workspace', label: 'Google Drive & Sheets', icon: Cloud },
                  { id: 'bobot_data', label: 'Bobot Skor & JSON', icon: SlidersHorizontal },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors text-left cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF5] text-[#0E6B47]'
                        : 'text-[#33463E] hover:bg-[#F5F8F6] hover:text-[#14211C]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-[#E5ECE8] pt-4 px-2 space-y-2.5">
            <p className="text-xs font-semibold text-[#5A6E65]">Ringkasan Naskah Aktif</p>
            <div className="space-y-1.5 text-xs text-[#3C4F47]">
              <div className="flex justify-between">
                <span>Pilihan Ganda ({data.scores.pilihan_ganda} pt)</span>
                <span className="font-ui-mono font-medium text-[#14211C]">
                  {stats.pgActive} soal · {stats.pgActive * data.scores.pilihan_ganda}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Isian Singkat ({data.scores.isian_singkat} pt)</span>
                <span className="font-ui-mono font-medium text-[#14211C]">
                  {stats.isianActive} soal · {stats.isianActive * data.scores.isian_singkat}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Essay ({data.scores.essay} pt)</span>
                <span className="font-ui-mono font-medium text-[#14211C]">
                  {stats.essayActive} soal · {stats.essayActive * data.scores.essay}
                </span>
              </div>
              <div className="border-t border-[#E5ECE8] pt-2 mt-2 flex justify-between font-semibold text-[#14211C]">
                <span>Total Aktif</span>
                <span className="font-ui-mono">
                  {stats.totalActive} soal / {stats.totalPoints} poin
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onPreviewExam}
              className="w-full mt-2 px-3 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer"
            >
              Lihat Pratinjau Naskah A4
            </button>
          </div>
        </aside>

        {/* Right Main Content Viewport */}
        <div className="space-y-5 min-w-0">
          {/* Inline Notification Bar */}
          {statusNotice && (
            <div className="px-4 py-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-sm text-[#065F46] flex items-center justify-between">
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="text-xs font-medium underline ml-4 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* ===================== TAB 1: BANK SOAL ===================== */}
          {(activeSection === 'bank_soal' || activeSection === 'bank_pg' || activeSection === 'bank_isian' || activeSection === 'bank_essay') && (
            <div className="bg-white border border-[#DCE4E0] rounded-lg overflow-hidden">
              {/* Top Header */}
              <div className="px-6 py-5 border-b border-[#E5ECE8] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold text-[#14211C]">
                    {currentQuestionType === 'pilihan_ganda' ? 'Manajemen Soal Pilihan Ganda' : currentQuestionType === 'isian_singkat' ? 'Manajemen Soal Isian' : 'Manajemen Soal Essai'}
                  </h1>
                  <p className="text-xs text-[#54685F] mt-0.5">
                    {data.questions.filter((q) => q.type === currentQuestionType).length} soal tersimpan pada halaman ini · {filteredQuestions.filter((q) => q.includedInExam).length} dipilih pada tampilan ·{' '}
                    Skor total {stats.totalPoints} poin
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenAddModal(currentQuestionType)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Soal
                  </button>
                </div>
              </div>

              {/* Filter & Search Controls */}
              <div className="px-6 py-3.5 bg-[#FAFBFB] border-b border-[#E5ECE8] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Filter kelas soal" value={filterGrade} onChange={(e) => setFilterGrade(e.target.value === 'all' ? 'all' : Number(e.target.value) as GradeLevel)} className="px-3 py-2 text-xs border border-[#CFDAD4] rounded-md bg-white">
                    <option value="all">Semua Kelas</option><option value={3}>Kelas 3</option><option value={4}>Kelas 4</option><option value={5}>Kelas 5</option><option value={6}>Kelas 6</option>
                  </select>
                  {/* Type segmented filter */}
                  <div className="flex items-center gap-1 p-1 bg-[#EEF2F0] rounded-md">
                    <span className="px-3 py-1.5 text-xs font-semibold rounded bg-white text-[#0E6B47] shadow-xs">{currentQuestionType === 'pilihan_ganda' ? 'Pilihan Ganda' : currentQuestionType === 'isian_singkat' ? 'Isian Singkat' : 'Essai'}</span>
                  </div>

                  {/* Status filter */}
                  <select
                    aria-label="Filter status naskah"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'draft')}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D4DDD8] rounded-md text-[#283B33] focus:outline-none focus:border-[#0E6B47]"
                  >
                    <option value="all">Semua Status</option>
                    <option value="active">Aktif di Naskah</option>
                    <option value="draft">Cadangan Bank Soal</option>
                  </select>
                  <label className="ml-auto inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#0E6B47] bg-white border border-[#CFDAD4] rounded-md cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua soal yang terlihat"
                      checked={filteredQuestions.length > 0 && filteredQuestions.every((q) => q.includedInExam)}
                      disabled={filteredQuestions.length === 0}
                      onChange={(e) => handleSetVisibleIncluded(e.target.checked)}
                      className="h-4 w-4 accent-[#0E6B47] cursor-pointer"
                    />
                    Pilih Semua
                  </label>
                  {isAdministrator && (
                    <>
                      <button
                        type="button"
                        disabled={!filteredQuestions.some((q) => q.includedInExam)}
                        onClick={() => setConfirmBulkDelete(true)}
                        className="px-3 py-2 text-xs font-semibold rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Hapus yang Dicentang ({filteredQuestions.filter((q) => q.includedInExam).length})
                      </button>
                      {confirmBulkDelete && (
                        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2">
                          <span className="text-xs text-red-800">Hapus permanen semua soal yang dicentang dan terlihat?</span>
                          <button type="button" onClick={handleDeleteCheckedQuestions} className="px-2 py-1 text-xs font-semibold rounded bg-red-600 text-white">Ya, Hapus</button>
                          <button type="button" onClick={() => setConfirmBulkDelete(false)} className="px-2 py-1 text-xs rounded border border-gray-300 bg-white">Batal</button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Live Search */}
                <div className="relative min-w-[220px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#697E74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari soal Arab, topik, kunci..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DDD8] rounded-md focus:outline-none focus:border-[#0E6B47]"
                  />
                </div>
              </div>

              {/* Question Rows */}
              {filteredQuestions.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-medium text-[#2A3D35]">
                    Tidak ada soal yang cocok dengan filter saat ini.
                  </p>
                  <p className="text-xs text-[#61756C] mt-1">
                    Ubah kata kunci pencarian atau tambahkan soal Bahasa Arab baru.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleOpenAddModal(currentQuestionType)}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Buat Soal Pertama
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E7EEEA]">
                  {filteredQuestions.map((q) => {
                    const sameTypeActive = data.questions
                      .filter((item) => item.type === q.type && item.includedInExam)
                      .sort((a, b) => a.order - b.order);
                    const activeIndex = sameTypeActive.findIndex((item) => item.id === q.id);
                    const unitPoint = data.scores[q.type];
                    const matchedOption =
                      q.type === 'pilihan_ganda'
                        ? q.options?.find((o) => o.key === q.answerKey)
                        : null;

                    return (
                      <div
                        key={q.id}
                        className={`px-6 py-4 transition-colors hover:bg-[#FAFCFB] ${
                          q.includedInExam ? '' : 'bg-[#FAFAFA]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          {/* Left Metadata & Actions */}
                          <div className="flex items-center gap-3 text-xs text-[#54685F]">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={q.includedInExam}
                                onChange={() => handleToggleInclude(q.id)}
                                className="w-4 h-4 accent-[#0E6B47] cursor-pointer"
                              />
                              <span
                                className={`font-semibold ${
                                  q.includedInExam ? 'text-[#0E6B47]' : 'text-[#6D7E76]'
                                }`}
                              >
                                {q.includedInExam ? 'Aktif di Naskah' : 'Cadangan'}
                              </span>
                            </label>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#1F312A]">
                              {getQuestionTypeLabel(q.type)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{q.topic}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-ui-mono text-[#14211C]">{unitPoint} poin</span>
                          </div>

                          {/* Row Action Buttons */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(q.id, 'up')}
                              title="Geser ke atas"
                              className="p-1.5 rounded text-[#54685F] hover:text-[#14211C] hover:bg-[#EDF2EF] transition-colors cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(q.id, 'down')}
                              title="Geser ke bawah"
                              className="p-1.5 rounded text-[#54685F] hover:text-[#14211C] hover:bg-[#EDF2EF] transition-colors cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(q)}
                              title="Edit soal"
                              className="px-2.5 py-1.5 rounded text-xs font-medium text-[#1D3028] hover:bg-[#EDF2EF] inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateQuestion(q)}
                              title="Duplikat soal"
                              className="p-1.5 rounded text-[#54685F] hover:text-[#14211C] hover:bg-[#EDF2EF] transition-colors cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>

                            {isAdministrator && confirmDeleteId === q.id ? (
                              <div className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(q.id)}
                                  className="px-2 py-1 text-xs font-medium rounded bg-[#DC2626] text-white hover:bg-[#B91C1C] cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium rounded border border-[#D4DDD8] bg-white text-[#3C4F47] cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : isAdministrator ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(q.id)}
                                title="Hapus soal"
                                className="p-1.5 rounded text-[#6B7D75] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* RTL Question Preview */}
                        <div dir="rtl" className="mt-2.5 flex items-baseline gap-2.5 font-arabic-exam">
                          <span className="font-bold text-[#0E6B47] shrink-0">
                            {activeIndex >= 0
                              ? formatArabicQuestionNumber(activeIndex + 1, data.numberingMode)
                              : '—'}
                          </span>
                          <span className="text-[#111916]">{q.promptArabic}</span>
                        </div>

                        {/* Options preview for PG */}
                        {q.type === 'pilihan_ganda' && q.options && (
                          <div
                            dir="rtl"
                            className="mt-1.5 pr-7 grid grid-cols-2 sm:grid-cols-4 gap-2 font-arabic-inline text-[17pt]"
                          >
                            {q.options.map((opt) => (
                              <div
                                key={opt.key}
                                className={`px-2 py-0.5 rounded ${
                                  q.answerKey === opt.key
                                    ? 'bg-[#ECFDF5] text-[#0A5437] font-bold'
                                    : 'text-[#3C4F47]'
                                }`}
                              >
                                {opt.key}. {opt.text}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Answer Key line */}
                        <div className="mt-2.5 pt-2 border-t border-[#F0F4F2] flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <div className="text-[#495C54] max-w-2xl">
                            <span className="font-semibold text-[#1E3129]">Kunci Jawaban: </span>
                            <span
                              dir="rtl"
                              className="font-arabic-inline text-[17pt] text-[#0E6B47] font-bold mx-1.5 inline-block"
                            >
                              {q.type === 'pilihan_ganda'
                                ? `${q.answerKey} (${matchedOption?.text || ''})`
                                : q.answerKey}
                            </span>
                          </div>
                          {q.explanationLatin && (
                            <span className="font-latin-exam text-[10.5pt] text-[#566860] truncate max-w-md">
                              {q.explanationLatin}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom action: add a question without scrolling back to the header */}
              <div className="px-6 py-4 border-t border-[#E5ECE8] bg-[#FAFBFB] flex justify-center">
                <button
                  type="button"
                  onClick={() => handleOpenAddModal(currentQuestionType)}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-w-[220px] px-6 py-3 text-sm font-semibold rounded-lg bg-[#0E6B47] text-white hover:bg-[#0A5437] shadow-sm transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Soal
                </button>
              </div>
            </div>
          )}

          {/* ===================== TAB 2: KOP BAKU & IDENTITAS ===================== */}
          {activeSection === 'kop_identitas' && (
            <div className="space-y-6">
              {/* Kop Surat Baku Form */}
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
                <div className="border-b border-[#E5ECE8] pb-3.5 mb-5">
                  <h2 className="text-base font-semibold text-[#14211C]">
                    Pengaturan Kop Surat Baku
                  </h2>
                  <p className="text-xs text-[#54685F] mt-0.5">
                    Perubahan langsung diterapkan pada lembar Naskah Soal dan Kunci Jawaban A4.
                  </p>
                </div>

                {/* Logo Upload Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5 pb-5 border-b border-[#EEF3F0]">
                  {(
                    [
                      { key: 'leftLogoUrl', label: 'Logo Kiri (Yayasan)', defaultPath: './assets/logo-yayasan.png' },
                      { key: 'rightLogoUrl', label: 'Logo Kanan (Sekolah)', defaultPath: './assets/logo-sit.png' },
                    ] as const
                  ).map((logoItem) => (
                    <div
                      key={logoItem.key}
                      className="flex items-center gap-4 p-3.5 rounded-lg border border-[#E0E8E4] bg-[#FAFBFB]"
                    >
                      <img
                        src={data.kop[logoItem.key]}
                        alt={logoItem.label}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 object-contain bg-white border border-[#E2E8E5] rounded p-1 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#14211C]">{logoItem.label}</p>
                        <div className="flex items-center gap-2 mt-2">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] bg-white text-[#283B33] hover:bg-[#F2F5F3] cursor-pointer">
                            <Upload className="w-3 h-3" />
                            Ganti Logo
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleLogoUpload(logoItem.key, e.target.files?.[0])
                              }
                            />
                          </label>
                          {data.kop[logoItem.key] !== logoItem.defaultPath && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateData((prev) => ({
                                  ...prev,
                                  kop: { ...prev.kop, [logoItem.key]: logoItem.defaultPath },
                                }))
                              }
                              className="text-xs text-[#54685F] hover:text-[#14211C] underline cursor-pointer"
                            >
                              Default
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Kop Text Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Nama Yayasan (Baris 1)
                    </label>
                    <input
                      type="text"
                      value={data.kop.yayasanName}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, yayasanName: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Nama Sekolah (Baris 2 — Tebal)
                    </label>
                    <input
                      type="text"
                      value={data.kop.schoolName}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, schoolName: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">NPSN</label>
                    <input
                      type="text"
                      value={data.kop.npsn}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, npsn: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Akreditasi
                    </label>
                    <input
                      type="text"
                      value={data.kop.akreditasi}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, akreditasi: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Alamat Baris 1
                    </label>
                    <input
                      type="text"
                      value={data.kop.addressLine1}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, addressLine1: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Alamat Baris 2
                    </label>
                    <input
                      type="text"
                      value={data.kop.addressLine2}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          kop: { ...prev.kop, addressLine2: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                        Kode Pos
                      </label>
                      <input
                        type="text"
                        value={data.kop.postalCode}
                        onChange={(e) =>
                          onUpdateData((prev) => ({
                            ...prev,
                            kop: { ...prev.kop, postalCode: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                        WhatsApp
                      </label>
                      <input
                        type="text"
                        value={data.kop.whatsapp}
                        onChange={(e) =>
                          onUpdateData((prev) => ({
                            ...prev,
                            kop: { ...prev.kop, whatsapp: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                        E-mail
                      </label>
                      <input
                        type="text"
                        value={data.kop.email}
                        onChange={(e) =>
                          onUpdateData((prev) => ({
                            ...prev,
                            kop: { ...prev.kop, email: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                        Website Sekolah
                      </label>
                      <input
                        type="text"
                        value={data.kop.website}
                        onChange={(e) =>
                          onUpdateData((prev) => ({
                            ...prev,
                            kop: { ...prev.kop, website: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Jadwal Ujian */}
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-4">
                <div className="border-b border-[#E5ECE8] pb-3">
                  <h2 className="text-base font-semibold text-[#14211C]">Penyusunan Jadwal Ujian</h2>
                  <p className="text-xs text-[#54685F] mt-1">Data jadwal mengisi identitas ujian yang sudah tersedia. Nama pengawas disimpan sebagai data administrasi dan tidak menambah baris atau kolom pada lembar soal.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div><label className="block text-xs font-semibold mb-1">Jenis Ujian</label>
                    <select value={data.examSchedule?.examType || 'Harian'} onChange={(e) => {
                      const examType = e.target.value as ExamType;
                      onUpdateData(prev => ({...prev, examSchedule:{examType, semester:prev.examSchedule?.semester || 'Ganjil', academicYear:prev.examSchedule?.academicYear || prev.identity.academicYear, examDate:prev.examSchedule?.examDate || '', supervisor:prev.examSchedule?.supervisor || '', gradeLevel:prev.examSchedule?.gradeLevel || 3}, identity:{...prev.identity, examTitle:examType}}));
                    }} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md bg-white">
                      <option>Harian</option><option>Sumatif Tengah Semester</option><option>Sumatif Akhir Semester</option><option>Sumatif Akhir Tahun</option>
                    </select>
                  </div>
                  <div><label className="block text-xs font-semibold mb-1">Semester</label>
                    <select value={data.examSchedule?.semester || 'Ganjil'} onChange={e=>onUpdateData(prev=>{const semester=e.target.value as 'Ganjil'|'Genap';return {...prev,examSchedule:{examType:prev.examSchedule?.examType||'Harian',semester,academicYear:prev.examSchedule?.academicYear||prev.identity.academicYear,examDate:prev.examSchedule?.examDate||'',supervisor:prev.examSchedule?.supervisor||'',gradeLevel:prev.examSchedule?.gradeLevel||3},identity:{...prev.identity,semester}}})} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md bg-white"><option>Ganjil</option><option>Genap</option></select>
                  </div>
                  <div><label className="block text-xs font-semibold mb-1">Tahun Ajaran</label>
                    <input type="text" placeholder="Contoh: 2026/2027" value={data.examSchedule?.academicYear ?? data.identity.academicYear} onChange={e=>onUpdateData(prev=>({...prev,examSchedule:{examType:prev.examSchedule?.examType||'Harian',semester:prev.examSchedule?.semester||'Ganjil',academicYear:e.target.value,examDate:prev.examSchedule?.examDate||'',supervisor:prev.examSchedule?.supervisor||'',gradeLevel:prev.examSchedule?.gradeLevel||3},identity:{...prev.identity,academicYear:e.target.value}}))} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md"/>
                  </div>
                  <div><label className="block text-xs font-semibold mb-1">Kelas Ujian</label>
                    <select value={data.examSchedule?.gradeLevel || 3} onChange={e=>onUpdateData(prev=>{const gradeLevel=Number(e.target.value) as GradeLevel;return {...prev,examSchedule:{examType:prev.examSchedule?.examType||'Harian',semester:prev.examSchedule?.semester||'Ganjil',academicYear:prev.examSchedule?.academicYear||prev.identity.academicYear,examDate:prev.examSchedule?.examDate||'',supervisor:prev.examSchedule?.supervisor||'',gradeLevel},identity:{...prev.identity,className:`Kelas ${gradeLevel}`}}})} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md bg-white"><option value={3}>Kelas 3</option><option value={4}>Kelas 4</option><option value={5}>Kelas 5</option><option value={6}>Kelas 6</option></select>
                  </div>
                  <div><label className="block text-xs font-semibold mb-1">Tanggal Pelaksanaan</label>
                    <input type="date" value={data.examSchedule?.examDate || ''} onChange={e=>onUpdateData(prev=>{const examDate=e.target.value;const dayDate=examDate?new Date(examDate+'T00:00:00').toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'';return {...prev,examSchedule:{examType:prev.examSchedule?.examType||'Harian',semester:prev.examSchedule?.semester||'Ganjil',academicYear:prev.examSchedule?.academicYear||prev.identity.academicYear,examDate,supervisor:prev.examSchedule?.supervisor||'',gradeLevel:prev.examSchedule?.gradeLevel||3},identity:{...prev.identity,dayDate}}})} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md"/>
                  </div>
                  <div><label className="block text-xs font-semibold mb-1">Nama Pengawas Ujian</label>
                    <input type="text" placeholder="Nama lengkap pengawas" value={data.examSchedule?.supervisor || ''} onChange={e=>onUpdateData(prev=>({...prev,examSchedule:{examType:prev.examSchedule?.examType||'Harian',semester:prev.examSchedule?.semester||'Ganjil',academicYear:prev.examSchedule?.academicYear||prev.identity.academicYear,examDate:prev.examSchedule?.examDate||'',supervisor:e.target.value,gradeLevel:prev.examSchedule?.gradeLevel||3}}))} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md"/>
                  </div>
                </div>
              </section>

              {/* Identitas Ujian Form */}
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
                <div className="border-b border-[#E5ECE8] pb-3.5 mb-5">
                  <h2 className="text-base font-semibold text-[#14211C]">
                    Identitas Ujian & Penomoran Arab
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Judul Ujian
                    </label>
                    <input
                      type="text"
                      value={data.identity.examTitle}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, examTitle: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Tahun Ajaran
                    </label>
                    <input
                      type="text"
                      value={data.identity.academicYear}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, academicYear: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Semester
                    </label>
                    <input
                      type="text"
                      value={data.identity.semester}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, semester: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Mata Pelajaran
                    </label>
                    <input
                      type="text"
                      value={data.identity.subject}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, subject: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">Kelas</label>
                    <input
                      type="text"
                      value={data.identity.className}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, className: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Hari / Tanggal
                    </label>
                    <input
                      type="text"
                      value={data.identity.dayDate}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, dayDate: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">Waktu</label>
                    <input
                      type="text"
                      value={data.identity.duration}
                      onChange={(e) =>
                        onUpdateData((prev) => ({
                          ...prev,
                          identity: { ...prev.identity, duration: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-[#2A3D35] mb-1">
                      Format Penomoran Soal (Kanan ke Kiri)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'angka_arab', label: 'Angka Arab (١.  ٢.  ٣.)' },
                          { id: 'huruf_arab', label: 'Huruf Arab Abjadiyah (أ.  ب.  ج.)' },
                        ] as Array<{ id: ArabicNumberingMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateData((prev) => ({ ...prev, numberingMode: opt.id }))
                          }
                          className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors text-left cursor-pointer ${
                            data.numberingMode === opt.id
                              ? 'bg-[#ECFDF5] border-[#0E6B47] text-[#0E6B47]'
                              : 'bg-white border-[#CFDAD4] text-[#3C4F47] hover:bg-[#F5F8F6]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="md:col-span-3 pt-2 border-t border-[#EEF3F0] grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1.5">
                        Tata Letak Opsi Pilihan Ganda (Dari Kanan ke Kiri)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateData((prev) => ({ ...prev, mcOptionLayout: 'single_row' }))
                          }
                          className={`p-3 rounded-md border transition-colors text-left cursor-pointer ${
                            data.mcOptionLayout === 'single_row'
                              ? 'bg-[#ECFDF5] border-[#0E6B47] text-[#0A4D33]'
                              : 'bg-white border-[#CFDAD4] text-[#3C4F47] hover:bg-[#F5F8F6]'
                          }`}
                        >
                          <div className="text-xs font-semibold">Satu Baris (أ ب ج د)</div>
                          <div dir="rtl" className="font-arabic-inline text-[14pt] text-[#42554D] mt-1">
                            أ. .... &nbsp; ب. .... &nbsp; ج. .... &nbsp; د. ....
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateData((prev) => ({ ...prev, mcOptionLayout: 'two_rows' }))
                          }
                          className={`p-3 rounded-md border transition-colors text-left cursor-pointer ${
                            data.mcOptionLayout === 'two_rows'
                              ? 'bg-[#ECFDF5] border-[#0E6B47] text-[#0A4D33]'
                              : 'bg-white border-[#CFDAD4] text-[#3C4F47] hover:bg-[#F5F8F6]'
                          }`}
                        >
                          <div className="text-xs font-semibold">
                            Bersusun 2 (Atas: أ & ج · Bawah: ب & د)
                          </div>
                          <div dir="rtl" className="font-arabic-inline text-[14pt] text-[#42554D] mt-1 grid grid-cols-2 max-w-[210px]">
                            <span>أ. ....</span>
                            <span>ج. ....</span>
                            <span>ب. ....</span>
                            <span>د. ....</span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#2A3D35] mb-1.5">
                        Ukuran Kertas Cetak & Word
                      </label>
                      <div className="space-y-2">
                        {(
                          [
                            { id: 'A4', label: 'A4 (210 × 297 mm)' },
                            { id: 'F4', label: 'F4 / Folio (215 × 330 mm)' },
                          ] as Array<{ id: PaperSize; label: string }>
                        ).map((paper) => (
                          <button
                            key={paper.id}
                            type="button"
                            onClick={() =>
                              onUpdateData((prev) => ({ ...prev, paperSize: paper.id }))
                            }
                            className={`w-full px-3 py-2 text-xs font-medium rounded-md border transition-colors text-left cursor-pointer ${
                              data.paperSize === paper.id
                                ? 'bg-[#ECFDF5] border-[#0E6B47] text-[#0E6B47]'
                                : 'bg-white border-[#CFDAD4] text-[#3C4F47] hover:bg-[#F5F8F6]'
                            }`}
                          >
                            {paper.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Petunjuk Umum & Pembagian Jenis Soal */}
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-6">
                <div>
                  <div className="flex items-center justify-between border-b border-[#E5ECE8] pb-3 mb-4">
                    <h2 className="text-base font-semibold text-[#14211C]">
                      Petunjuk Umum Pengerjaan
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateData((prev) => ({
                          ...prev,
                          generalInstructions: [...prev.generalInstructions, 'Petunjuk baru...'],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] text-[#1D3028] hover:bg-[#F5F8F6] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Baris
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {data.generalInstructions.map((line, idx) => (
                      <div key={idx} className="flex items-center gap-2.5">
                        <span className="font-ui-mono text-xs text-[#5A6E65] w-5 text-right shrink-0">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={line}
                          onChange={(e) =>
                            onUpdateData((prev) => ({
                              ...prev,
                              generalInstructions: prev.generalInstructions.map((item, i) =>
                                i === idx ? e.target.value : item
                              ),
                            }))
                          }
                          className="flex-1 px-3 py-1.5 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateData((prev) => ({
                              ...prev,
                              generalInstructions: prev.generalInstructions.filter(
                                (_, i) => i !== idx
                              ),
                            }))
                          }
                          title="Hapus petunjuk"
                          className="p-1.5 text-[#6B7D75] hover:text-[#DC2626] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pembagian 3 Jenis Soal */}
                <div className="pt-2 border-t border-[#E5ECE8]">
                  <h2 className="text-base font-semibold text-[#14211C] mb-4">
                    Pembagian & Perintah 3 Jenis Soal
                  </h2>
                  <div className="space-y-4">
                    {(['pilihan_ganda', 'isian_singkat', 'essay'] as QuestionType[]).map((secKey) => (
                      <div
                        key={secKey}
                        className="grid grid-cols-1 md:grid-cols-[80px_200px_1fr] gap-3 items-start"
                      >
                        <input
                          type="text"
                          value={data.sections[secKey].label}
                          onChange={(e) =>
                            onUpdateData((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                [secKey]: { ...prev.sections[secKey], label: e.target.value },
                              },
                            }))
                          }
                          className="px-3 py-2 text-sm font-semibold border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                        />
                        <input
                          type="text"
                          value={data.sections[secKey].title}
                          onChange={(e) =>
                            onUpdateData((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                [secKey]: { ...prev.sections[secKey], title: e.target.value },
                              },
                            }))
                          }
                          className="px-3 py-2 text-sm font-medium border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                        />
                        <input
                          type="text"
                          value={data.sections[secKey].instruction}
                          onChange={(e) =>
                            onUpdateData((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                [secKey]: { ...prev.sections[secKey], instruction: e.target.value },
                              },
                            }))
                          }
                          className="px-3 py-2 text-sm italic border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* ===================== TAB 3: GOOGLE DRIVE & SHEETS ===================== */}
          {activeSection === 'google_workspace' && (
            <GoogleWorkspacePanel
              data={data}
              user={googleUser}
              accessToken={googleAccessToken}
              isSigningIn={isGoogleSigningIn}
              spreadsheetId={spreadsheetId}
              spreadsheetUrl={spreadsheetUrl}
              onSignIn={onGoogleSignIn}
              onSignOut={onGoogleSignOut}
              onUpdateSpreadsheetLink={onUpdateSpreadsheetLink}
              onReplaceExamData={(next) => onUpdateData(() => next)}
            />
          )}

          {/* ===================== TAB 4: BOBOT SKOR & DATA ===================== */}
          {activeSection === 'bobot_data' && (
            <div className="space-y-6">
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5ECE8] pb-3.5 mb-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#14211C]">
                      Pengaturan Bobot Skor per Soal
                    </h2>
                    <p className="text-xs text-[#54685F] mt-0.5">
                      Ketentuan baku: Pilihan Ganda 10 poin, Isian Singkat 10 poin, Essay 20 poin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateData((prev) => ({
                        ...prev,
                        scores: { pilihan_ganda: 10, isian_singkat: 10, essay: 20 },
                      }));
                      showNotice('Bobot skor dikembalikan ke ketentuan baku (10 / 10 / 20).');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CFDAD4] text-[#283B33] hover:bg-[#F5F8F6] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset ke 10 / 10 / 20
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(
                    [
                      { key: 'pilihan_ganda', title: 'A. Pilihan Ganda', count: stats.pgActive },
                      { key: 'isian_singkat', title: 'B. Isian Singkat', count: stats.isianActive },
                      { key: 'essay', title: 'C. Essay (Uraian)', count: stats.essayActive },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="p-4 rounded-lg border border-[#E0E8E4] bg-[#FAFBFB] space-y-2.5"
                    >
                      <p className="text-sm font-semibold text-[#14211C]">{item.title}</p>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={data.scores[item.key]}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            onUpdateData((prev) => ({
                              ...prev,
                              scores: { ...prev.scores, [item.key]: val },
                            }));
                          }}
                          className="w-24 px-3 py-1.5 font-ui-mono text-sm font-semibold bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
                        />
                        <span className="text-xs text-[#54685F]">poin / soal</span>
                      </div>
                      <p className="text-xs text-[#54685F] font-ui-mono">
                        {item.count} soal aktif = {item.count * data.scores[item.key]} poin
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-5 pt-4 border-t border-[#E5ECE8] flex items-center justify-between text-sm">
                  <span className="text-[#42554D]">Total Skor Maksimal Naskah Aktif</span>
                  <span className="font-ui-mono text-base font-bold text-[#0E6B47]">
                    {stats.totalActive} soal / {stats.totalPoints} poin
                  </span>
                </div>
              </section>

              {/* Backup & Restore */}
              <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
                <div className="border-b border-[#E5ECE8] pb-3.5 mb-5">
                  <h2 className="text-base font-semibold text-[#14211C]">
                    Cadangkan & Pulihkan Data Bank Soal
                  </h2>
                  <p className="text-xs text-[#54685F] mt-0.5">
                    Semua perubahan otomatis tersimpan di browser ini. Anda juga dapat mengekspor
                    atau mengimpor paket soal dalam format JSON.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Ekspor Bank Soal (.json)
                  </button>

                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#1D3028] hover:bg-[#F5F8F6] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Impor Bank Soal (.json)
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={handleImportJson}
                  />

                  {isAdministrator && confirmReset ? (
                    <div className="inline-flex items-center gap-2 ml-auto">
                      <span className="text-xs text-[#991B1B] font-medium">
                        Kembalikan seluruh data ke contoh awal?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onResetDefault();
                          setConfirmReset(false);
                          showNotice('Seluruh data dikembalikan ke paket contoh awal.');
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded bg-[#DC2626] text-white hover:bg-[#B91C1C] cursor-pointer"
                      >
                        Ya, Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-3 py-1.5 text-xs font-medium rounded border border-[#CFDAD4] bg-white text-[#3C4F47] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : isAdministrator ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors ml-auto cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Data Contoh
                    </button>
                  ) : null}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Question Modal */}
      <QuestionEditorModal
        key={`${modalDefaultType}-${editingQuestion?.id || 'new'}`}
        isOpen={isModalOpen}
        editingQuestion={editingQuestion}
        scores={data.scores}
        defaultType={modalDefaultType}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveQuestion}
      />
    </div>
  );
};
