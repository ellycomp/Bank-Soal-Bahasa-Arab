import React, { useState } from 'react';
import { ExamIdentity, KopConfig } from '../types/exam';

interface ExamHeaderKopProps {
  kop: KopConfig;
  identity: ExamIdentity;
  totalQuestions: number;
  totalPoints: number;
  generalInstructions?: string[];
  /** Optional subtitle override for Kunci Jawaban sheet */
  documentSubtitle?: string;
  /** Whether to show the Nama field and Petunjuk section */
  showInstructions?: boolean;
  /** Optional student name filled in (e.g. during practice mode) */
  studentName?: string;
}

export const ExamHeaderKop: React.FC<ExamHeaderKopProps> = ({
  kop,
  identity,
  totalQuestions,
  totalPoints,
  generalInstructions = [],
  documentSubtitle,
  showInstructions = true,
  studentName,
}) => {
  const [leftLogoError, setLeftLogoError] = useState(false);
  const [rightLogoError, setRightLogoError] = useState(false);

  return (
    <div className="w-full select-text">
      {/* KOP SURAT BAKU */}
      <div className="grid grid-cols-[96px_1fr_96px] items-center gap-3 pb-1.5">
        {/* Left Logo */}
        <div className="flex items-center justify-center">
          {kop.leftLogoUrl && !leftLogoError ? (
            <img
              src={kop.leftLogoUrl}
              alt="Logo Yayasan SIT Qudwah"
              referrerPolicy="no-referrer"
              onError={() => setLeftLogoError(true)}
              className="w-[88px] h-[88px] object-contain"
            />
          ) : (
            <div className="w-[84px] h-[84px] rounded-full border border-neutral-300 bg-neutral-50 flex flex-col items-center justify-center text-center p-1">
              <span className="font-latin-kop text-[9px] font-bold leading-tight text-neutral-600">
                LOGO YAYASAN
              </span>
            </div>
          )}
        </div>

        {/* Center Official School Identity */}
        <div className="text-center font-latin-kop leading-tight">
          <div className="text-[12.5pt] tracking-wide uppercase font-normal text-[#595959]">
            {kop.yayasanName}
          </div>
          <div className="text-[15.5pt] font-bold tracking-wide uppercase text-[#595959] mt-0.5">
            {kop.schoolName}
          </div>
          <div className="text-[10.5pt] text-[#595959] mt-0.5">
            NPSN: {kop.npsn} <span className="mx-1.5">|</span> Akreditasi: {kop.akreditasi}
          </div>
          <div className="text-[10pt] text-[#595959] mt-0.5">{kop.addressLine1}</div>
          <div className="text-[10pt] text-[#595959]">{kop.addressLine2}</div>
          <div className="text-[10pt] text-[#595959]">
            Kode Pos {kop.postalCode}
            <span className="mx-2">e-mail: {kop.email}</span>
            <span>WA {kop.whatsapp}</span>
          </div>
          <div className="text-[10pt] text-[#595959]">
            Website Sekolah : {kop.website}
          </div>
        </div>

        {/* Right Logo */}
        <div className="flex items-center justify-center">
          {kop.rightLogoUrl && !rightLogoError ? (
            <img
              src={kop.rightLogoUrl}
              alt="Logo Sekolah Islam Terpadu Qudwah"
              referrerPolicy="no-referrer"
              onError={() => setRightLogoError(true)}
              className="w-[74px] h-[90px] object-contain"
            />
          ) : (
            <div className="w-[74px] h-[88px] border border-neutral-300 bg-neutral-50 flex flex-col items-center justify-center text-center p-1">
              <span className="font-latin-kop text-[9px] font-bold leading-tight text-neutral-600">
                LOGO SEKOLAH
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Double Horizontal Line matching official Kop */}
      <div className="kop-double-rule mb-2.5" />

      {/* Exam Title & Academic Year */}
      <div className="text-center font-latin-exam mb-2.5">
        <h1 className="text-[13.5pt] font-bold leading-snug text-black">
          {documentSubtitle ? `${documentSubtitle} — ${identity.examTitle}` : identity.examTitle}
        </h1>
        <p className="text-[12pt] text-black mt-0.5">
          Tahun Ajaran {identity.academicYear} · Semester {identity.semester}
        </p>
      </div>

      {/* Identitas Soal Table */}
      <table className="w-full font-latin-exam border-collapse mb-2.5 border-0" style={{ border: "none", borderCollapse: "collapse", borderSpacing: 0 }}>
        <tbody>
          <tr className="border-0" style={{ border: "none" }}>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 w-[19%] align-top whitespace-nowrap">Mata Pelajaran</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 w-[2%] align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 w-[31%] align-top">
              {identity.subject}
            </td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 w-[21%] align-top whitespace-nowrap">Kelas</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 w-[2%] align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 w-[25%] align-top">{identity.className}</td>
          </tr>
          <tr className="border-0" style={{ border: "none" }}>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top whitespace-nowrap">Hari/Tanggal</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top">
              {identity.dayDate}
            </td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top whitespace-nowrap">Waktu</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top">{identity.duration}</td>
          </tr>
          <tr className="border-0" style={{ border: "none" }}>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top whitespace-nowrap">Nama</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top">
              {studentName ? (
                <span className="font-semibold">{studentName}</span>
              ) : (
                <span className="tracking-wider text-neutral-700">
                  .......................................
                </span>
              )}
            </td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top whitespace-nowrap">Jumlah Soal/Poin</td>
            <td style={{ border: "none" }} className="py-1.5 px-1 align-top text-center">:</td>
            <td style={{ border: "none" }} className="py-1.5 px-2.5 align-top">
              {totalQuestions} soal / {totalPoints} poin
            </td>
          </tr>
        </tbody>
      </table>

      {/* Garis pemisah tipis sebelum petunjuk */}
      {showInstructions && generalInstructions.length > 0 && (
        <div className="border-t-[1.2px] border-neutral-500 w-full mt-0 mb-2" aria-hidden="true" />
      )}

      {/* Petunjuk Pengerjaan */}
      {showInstructions && generalInstructions.length > 0 && (
        <div className="font-latin-exam mb-1">
          <p className="font-bold uppercase tracking-normal mb-1">PETUNJUK:</p>
          <ol className="list-decimal pl-6 space-y-0.5">
            {generalInstructions.map((instruction, idx) => (
              <li key={idx} className="pl-1">
                {instruction}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};
