import { ExamData, Question, QuestionOption, QuestionType } from '../types/exam';
import { DEFAULT_EXAM_DATA } from '../data/defaultExamData';
import { buildWordDocumentHtml } from '../utils/exportDocument';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

const APP_FOLDER_NAME = 'Bank Soal Bahasa Arab — SD IT Qudwah';
const QUESTIONS_SHEET_TITLE = 'Bank_Soal';
const CONFIG_SHEET_TITLE = 'Pengaturan';

export interface DriveSavedFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

async function fetchGoogleJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let message = `Permintaan Google API gagal (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Finds or creates the dedicated "Bank Soal Bahasa Arab — SD IT Qudwah" folder in Google Drive.
 */
export async function ensureAppDriveFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${APP_FOLDER_NAME.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const existing = await fetchGoogleJson<{ files?: Array<{ id: string }> }>(
    `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  if (existing.files && existing.files.length > 0) {
    return existing.files[0].id;
  }

  const created = await fetchGoogleJson<{ id: string }>(
    `${DRIVE_API_BASE}/files?fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: APP_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
  return created.id;
}

/**
 * Lists files created/managed by this app in Google Drive.
 */
export async function listAppDriveFiles(accessToken: string): Promise<DriveSavedFile[]> {
  const query = encodeURIComponent(
    `trashed=false and mimeType!='application/vnd.google-apps.folder'`
  );
  const data = await fetchGoogleJson<{ files?: DriveSavedFile[] }>(
    `${DRIVE_API_BASE}/files?q=${query}&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=30`,
    accessToken
  );
  return data.files || [];
}

/**
 * Uploads the exam paper or answer key to Google Drive as Word (.doc) or Google Doc (for native PDF export).
 */
export async function saveExamToGoogleDrive(
  accessToken: string,
  data: ExamData,
  options: {
    format: 'word' | 'gdoc' | 'pdf';
    includeAnswerKey: boolean;
    answerKeyOnly?: boolean;
  }
): Promise<DriveSavedFile> {
  const folderId = await ensureAppDriveFolder(accessToken);
  const html = await buildWordDocumentHtml(data, {
    includeAnswerKey: options.includeAnswerKey,
    answerKeyOnly: options.answerKeyOnly,
  });

  const suffix = options.answerKeyOnly
    ? 'Kunci Jawaban'
    : options.includeAnswerKey
    ? 'Naskah + Kunci'
    : 'Naskah Soal';
  const baseTitle = `${data.identity.subject} ${data.identity.className} (${data.paperSize}) - ${suffix}`;
  const isPdf = options.format === 'pdf';
  const fileName = options.format === 'word' ? `${baseTitle}.doc` : isPdf ? `${baseTitle}.pdf` : baseTitle;

  const boundary = `-------banksoal_${Date.now()}`;
  const metadata: Record<string, unknown> = {
    name: isPdf ? `${baseTitle} (sementara)` : fileName,
    parents: [folderId],
    mimeType: options.format === 'word' ? 'application/msword' : 'application/vnd.google-apps.document',
  };
  const contentMime = options.format === 'word' ? 'application/msword' : 'text/html';
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${contentMime}; charset=UTF-8`,
    '',
    `\ufeff${html}`,
    `--${boundary}--`,
  ].join('\r\n');

  const created = await fetchGoogleJson<DriveSavedFile>(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  if (!isPdf) return created;

  const pdfResponse = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(created.id)}/export?mimeType=application/pdf`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!pdfResponse.ok) throw new Error(`Gagal membuat PDF dari Google Drive (${pdfResponse.status}).`);
  const pdfBlob = await pdfResponse.blob();
  const pdfBoundary = `-------banksoal_pdf_${Date.now()}`;
  const pdfMetadata = { name: fileName, parents: [folderId], mimeType: 'application/pdf' };
  const pdfBody = new Blob([
    `--${pdfBoundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(pdfMetadata)}\r\n`,
    `--${pdfBoundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    pdfBlob,
    `\r\n--${pdfBoundary}--`,
  ]);
  const savedPdf = await fetchGoogleJson<DriveSavedFile>(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${pdfBoundary}` },
      body: pdfBody,
    }
  );
  await fetchGoogleJson<void>(`${DRIVE_API_BASE}/files/${encodeURIComponent(created.id)}`, accessToken, { method: 'DELETE' });
  return savedPdf;
}


/** Uploads the exact PDF blob generated from the visible exam sheet. */
export async function savePdfBlobToGoogleDrive(
  accessToken: string,
  data: ExamData,
  pdfBlob: Blob
): Promise<DriveSavedFile> {
  const folderId = await ensureAppDriveFolder(accessToken);
  const safeName = (value: string) =>
    value.trim().replace(/[\\\\/:*?"<>|]+/g, '-').replace(/\\s+/g, '-').replace(/^-|-$/g, '');
  const now = new Date();
  const downloadDate = [
    String(now.getDate()).padStart(2, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    now.getFullYear(),
  ].join('-');
  const className = safeName(data.identity.className || 'Tanpa-Kelas');
  const fileName = `Bank-Soal-Bahasa-Arab-Kelas-${className}-${downloadDate}-Naskah-Soal.pdf`;
  const boundary = `-------banksoal_pdf_${Date.now()}`;
  const metadata = { name: fileName, parents: [folderId], mimeType: 'application/pdf' };
  // Multipart requests require real CRLF separators, not the literal characters "\\r\\n".
  const body = new Blob([
    `--${boundary}\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n${JSON.stringify(metadata)}\\r\\n`,
    `--${boundary}\\r\\nContent-Type: application/pdf\\r\\n\\r\\n`,
    pdfBlob,
    `\\r\\n--${boundary}--\\r\\n`,
  ], { type: `multipart/related; boundary=${boundary}` });
  return await fetchGoogleJson<DriveSavedFile>(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
}

/**
 * Exports a Google Doc saved in Drive directly as a native PDF file.
 */
export async function downloadGoogleDocAsPdf(
  accessToken: string,
  fileId: string,
  fileName: string
): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Gagal mengekspor PDF dari Google Drive (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName.replace(/\.pdf$/i, '')}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Deletes a file from Google Drive (must only be called after explicit user confirmation).
 */
export async function deleteAppDriveFile(accessToken: string, fileId: string): Promise<void> {
  await fetchGoogleJson<void>(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, accessToken, {
    method: 'DELETE',
  });
}

// ============================================================================
// GOOGLE SHEETS DATABASE (Bank_Soal & Pengaturan)
// ============================================================================

function serializeQuestionsToRows(data: ExamData): string[][] {
  const header = [
    'ID',
    'Jenis_Soal',
    'Topik',
    'Teks_Soal_Arab',
    'Catatan_Latin',
    'Opsi_Alif',
    'Opsi_Ba',
    'Opsi_Jim',
    'Opsi_Dal',
    'Kunci_Jawaban',
    'Alternatif_Jawaban',
    'Pembahasan_Latin',
    'Aktif_Di_Naskah',
    'Urutan',
    'Font_Pertanyaan',
    'Ukuran_Font_Pertanyaan',
    'HTML_Pertanyaan',
    'Kelas', 'HTML_Opsi_Alif', 'HTML_Opsi_Ba', 'HTML_Opsi_Jim', 'HTML_Opsi_Dal',
  ];

  const rows = data.questions.map((q) => {
    const getOpt = (k: 'أ' | 'ب' | 'ج' | 'د') =>
      q.options?.find((o) => o.key === k)?.text || '';
    return [
      q.id,
      q.type,
      q.topic,
      q.promptArabic,
      q.promptNoteLatin || '',
      getOpt('أ'),
      getOpt('ب'),
      getOpt('ج'),
      getOpt('د'),
      q.answerKey,
      (q.acceptedAlternatives || []).join(' | '),
      q.explanationLatin || '',
      q.includedInExam ? 'YA' : 'TIDAK',
      String(q.order),
      q.promptFontFamily || 'Traditional Arabic',
      String(q.promptFontSize || 20),
      q.promptHtml || '',
      String(q.gradeLevel || 3),
      q.options?.find(o=>o.key==='أ')?.html || '', q.options?.find(o=>o.key==='ب')?.html || '', q.options?.find(o=>o.key==='ج')?.html || '', q.options?.find(o=>o.key==='د')?.html || '',
    ];
  });

  return [header, ...rows];
}

function serializeConfigToRows(data: ExamData): string[][] {
  return [
    ['Kunci_Pengaturan', 'Nilai_JSON'],
    ['kop', JSON.stringify(data.kop)],
    ['identity', JSON.stringify(data.identity)],
    ['examSchedule', JSON.stringify(data.examSchedule || null)],
    ['generalInstructions', JSON.stringify(data.generalInstructions)],
    ['sections', JSON.stringify(data.sections)],
    ['scores', JSON.stringify(data.scores)],
    ['numberingMode', JSON.stringify(data.numberingMode)],
    ['mcOptionLayout', JSON.stringify(data.mcOptionLayout)],
    ['paperSize', JSON.stringify(data.paperSize)],
  ];
}

/**
 * Creates a new Google Sheets database inside the app Drive folder and populates it with current Bank Soal.
 */
export async function createBankSoalSpreadsheet(
  accessToken: string,
  data: ExamData
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const title = `Database Bank Soal Bahasa Arab — ${data.kop.schoolName}`;
  const created = await fetchGoogleJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: QUESTIONS_SHEET_TITLE } },
        { properties: { title: CONFIG_SHEET_TITLE } },
      ],
    }),
  });

  // Move spreadsheet into our app folder in Drive (best effort)
  try {
    const folderId = await ensureAppDriveFolder(accessToken);
    await fetchGoogleJson(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(created.spreadsheetId)}?addParents=${encodeURIComponent(folderId)}&fields=id`,
      accessToken,
      { method: 'PATCH' }
    );
  } catch {
    // non-fatal if moving parent fails
  }

  await syncExamDataToSpreadsheet(accessToken, created.spreadsheetId, data);

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: created.properties?.title || title,
  };
}

/**
 * Ensures required tabs exist (checking spreadsheet metadata first) and writes all Bank Soal & Pengaturan data.
 */
export async function syncExamDataToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  data: ExamData
): Promise<void> {
  // Always inspect metadata first instead of assuming sheet tab names
  const meta = await fetchGoogleJson<{
    sheets?: Array<{ properties: { title: string; sheetId: number } }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties`,
    accessToken
  );

  const existingTitles = new Set((meta.sheets || []).map((s) => s.properties.title));
  const addSheetRequests: Array<Record<string, unknown>> = [];

  if (!existingTitles.has(QUESTIONS_SHEET_TITLE)) {
    addSheetRequests.push({ addSheet: { properties: { title: QUESTIONS_SHEET_TITLE } } });
  }
  if (!existingTitles.has(CONFIG_SHEET_TITLE)) {
    addSheetRequests.push({ addSheet: { properties: { title: CONFIG_SHEET_TITLE } } });
  }

  if (addSheetRequests.length > 0) {
    await fetchGoogleJson(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: addSheetRequests }),
      }
    );
  }

  // Clear existing ranges before writing fresh rows
  await fetchGoogleJson(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ranges: [`${QUESTIONS_SHEET_TITLE}!A1:V1000`, `${CONFIG_SHEET_TITLE}!A1:B100`],
      }),
    }
  );

  // Batch update values
  await fetchGoogleJson(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${QUESTIONS_SHEET_TITLE}!A1`,
            values: serializeQuestionsToRows(data),
          },
          {
            range: `${CONFIG_SHEET_TITLE}!A1`,
            values: serializeConfigToRows(data),
          },
        ],
      }),
    }
  );
}

/**
 * Loads Bank Soal and Pengaturan from a connected Google Sheets database.
 */
export async function loadExamDataFromSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<ExamData> {
  const meta = await fetchGoogleJson<{
    sheets?: Array<{ properties: { title: string } }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    accessToken
  );

  const sheetTitles = (meta.sheets || []).map((s) => s.properties.title);
  const questionsTab = sheetTitles.includes(QUESTIONS_SHEET_TITLE)
    ? QUESTIONS_SHEET_TITLE
    : sheetTitles[0];

  if (!questionsTab) {
    throw new Error('Spreadsheet tidak memiliki lembar kerja (sheet) yang dapat dibaca.');
  }

  const ranges = [encodeURIComponent(`${questionsTab}!A1:V1000`)];
  const hasConfigTab = sheetTitles.includes(CONFIG_SHEET_TITLE);
  if (hasConfigTab) {
    ranges.push(encodeURIComponent(`${CONFIG_SHEET_TITLE}!A1:B100`));
  }

  const res = await fetchGoogleJson<{
    valueRanges?: Array<{ values?: string[][] }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${ranges
      .map((r) => `ranges=${r}`)
      .join('&')}`,
    accessToken
  );

  const questionRows = res.valueRanges?.[0]?.values || [];
  const configRows = hasConfigTab ? res.valueRanges?.[1]?.values || [] : [];

  const parsedQuestions: Question[] = questionRows
    .slice(1)
    .filter((row) => row && row[3] && row[3].trim().length > 0)
    .map((row, idx) => {
      const rawType = (row[1] || 'pilihan_ganda').trim();
      const type: QuestionType =
        rawType === 'isian_singkat' || rawType === 'essay' ? rawType : 'pilihan_ganda';

      let options: QuestionOption[] | undefined;
      if (type === 'pilihan_ganda') {
        const opts: QuestionOption[] = [
          { key: 'أ', text: row[5] || '' },
          { key: 'ب', text: row[6] || '' },
          { key: 'ج', text: row[7] || '' },
        ];
        if ((row[8] || '').trim().length > 0) {
          opts.push({ key: 'د', text: row[8] });
        }
        options = opts;
      }

      const alts = (row[10] || '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);

      return {
        id: (row[0] || `sheet-${idx + 1}`).trim(),
        type,
        topic: (row[2] || 'Umum').trim(),
        promptArabic: row[3].trim(),
        promptNoteLatin: (row[4] || '').trim() || undefined,
        options,
        answerKey: (row[9] || (type === 'pilihan_ganda' ? 'أ' : '')).trim(),
        acceptedAlternatives: alts.length > 0 ? alts : undefined,
        explanationLatin: (row[11] || '').trim(),
        includedInExam: (row[12] || 'YA').trim().toUpperCase() !== 'TIDAK',
        order: Number(row[13]) || idx + 1,
        promptFontFamily: row[14] === 'Times New Roman' ? 'Times New Roman' : 'Traditional Arabic',
        promptFontSize: Number(row[15]) === 12 ? 12 : 20,
        promptHtml: row[16] ? String(row[16]) : undefined,
        gradeLevel: ([3, 4, 5, 6].includes(Number(row[17])) ? Number(row[17]) : 3) as 3 | 4 | 5 | 6,
        options: options?.map((o, i) => ({...o, html: row[18+i] || undefined})),
      };
    });

  const nextData: ExamData = {
    ...DEFAULT_EXAM_DATA,
    questions: parsedQuestions.length > 0 ? parsedQuestions : DEFAULT_EXAM_DATA.questions,
  };

  configRows.slice(1).forEach((row) => {
    if (!row || !row[0] || !row[1]) return;
    try {
      const val = JSON.parse(row[1]);
      const key = row[0].trim();
      if (key === 'kop') nextData.kop = { ...DEFAULT_EXAM_DATA.kop, ...val };
      if (key === 'identity') nextData.identity = { ...DEFAULT_EXAM_DATA.identity, ...val };
      if (key === 'examSchedule' && val) nextData.examSchedule = val;
      if (key === 'generalInstructions' && Array.isArray(val)) nextData.generalInstructions = val;
      if (key === 'sections') nextData.sections = { ...DEFAULT_EXAM_DATA.sections, ...val };
      if (key === 'scores') nextData.scores = { ...DEFAULT_EXAM_DATA.scores, ...val };
      if (key === 'numberingMode') nextData.numberingMode = val;
      if (key === 'mcOptionLayout') nextData.mcOptionLayout = val;
      if (key === 'paperSize') nextData.paperSize = val;
    } catch {
      // ignore malformed config entry
    }
  });

  return nextData;
}
