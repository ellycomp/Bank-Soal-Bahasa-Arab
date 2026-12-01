import { ExamData } from '../types/exam';

export const SHARED_DATABASE_API_URL = 'https://script.google.com/macros/s/AKfycbzh3UV8lh6test9n5RbCegH23qd96XPRvRYezijqqNT1lRsvGzJGcSkYpYrZ1OLvCf8fg/exec';

export interface SharedDatabaseResult {
  ok: boolean;
  error?: string;
  revision?: number;
  data?: ExamData | null;
  needsMigration?: boolean;
  conflict?: boolean;
  message?: string;
  identity?: { email: string; name: string; role: 'admin' | 'teacher' };
}

function submitToAppsScript(payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const requestId = `bs-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const iframeName = `bank_soal_api_${requestId.replace(/[^a-zA-Z0-9_]/g, '')}`;
    const iframe = document.createElement('iframe');
    iframe.name = iframeName;
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = SHARED_DATABASE_API_URL;
    form.target = iframeName;
    form.style.display = 'none';

    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'payload';
    input.value = JSON.stringify({ ...payload, requestId });
    form.appendChild(input);

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timeout);
      form.remove();
      iframe.remove();
    };

    const onMessage = (event: MessageEvent) => {
      const message = event.data;
      if (!message || message.requestId !== requestId || !message.result) return;
      cleanup();
      const result = message.result as SharedDatabaseResult;
      if (!result.ok) reject(new Error(result.error || 'Permintaan database gagal.'));
      else resolve(result);
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Server Google Apps Script tidak memberi jawaban. Pastikan deployment terbaru sudah diterbitkan dan akses Web App diatur ke Anyone.'));
    }, 30000);

    window.addEventListener('message', onMessage);
    document.body.appendChild(iframe);
    document.body.appendChild(form);
    form.submit();
  });
}

export async function readSharedDatabase(accessToken: string): Promise<SharedDatabaseResult> {
  return submitToAppsScript({ action: 'read', accessToken });
}

export async function saveSharedDatabase(
  accessToken: string,
  data: ExamData,
  baseRevision: number
): Promise<SharedDatabaseResult> {
  return submitToAppsScript({ action: 'save', accessToken, data, baseRevision });
}
