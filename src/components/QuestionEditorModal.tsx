import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { ExamFontSize, GradeLevel, Question, QuestionOption, QuestionType, ScoreConfig, StatementNumbering } from '../types/exam';
import { ARABIC_QUICK_SYMBOLS, OPTION_KEYS } from '../utils/arabic';

interface QuestionEditorModalProps {
  isOpen: boolean;
  editingQuestion: Question | null;
  scores: ScoreConfig;
  defaultType?: QuestionType;
  onClose: () => void;
  onSave: (question: Omit<Question, 'id' | 'order'>, existingId?: string) => void;
}

const getEditorPlainText = (editor: HTMLElement): string => {
  const collect = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent || '').replace(/\u200B/g, '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const element = node as HTMLElement;
    if (element.tagName === 'BR') return '\n';
    const content = Array.from(node.childNodes).map(collect).join('');
    return content;
  };
  return Array.from(editor.childNodes).map(collect).join('').replace(/\r\n?/g, '\n');
};

const cleanPromptHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (node: ParentNode) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (el.tagName !== 'SPAN' && el.tagName !== 'BR') {
          el.replaceWith(...Array.from(el.childNodes));
          return;
        }
        if (el.tagName === 'SPAN') {
          const family = el.style.fontFamily.includes('Times New Roman') ? 'Times New Roman' :
            el.style.fontFamily.includes('Amiri Quran') ? 'Amiri Quran' : '';
          const parsedSize = Number.parseFloat(el.style.fontSize);
          const size = Number.isInteger(parsedSize) && parsedSize >= 8 && parsedSize <= 20 ? `${parsedSize}pt` : '';
          Array.from(el.attributes).forEach((attr) => el.removeAttribute(attr.name));
          if (family) {
            el.style.fontFamily = family;
            el.dir = family === 'Times New Roman' ? 'ltr' : 'rtl';
            el.style.direction = family === 'Times New Roman' ? 'ltr' : 'rtl';
            el.style.unicodeBidi = 'isolate';
            if (family === 'Times New Roman') el.style.display = 'inline-block';
          }
          if (size) el.style.fontSize = size;
        } else {
          Array.from(el.attributes).forEach((attr) => el.removeAttribute(attr.name));
        }
        walk(el);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.parentNode?.removeChild(child);
      }
    });
  };
  walk(doc.body);
  return doc.body.innerHTML;
};

type SavedTextSelection = { start: number; end: number };

function getEditorTextOffset(root: HTMLElement, target: Node, offset: number): number {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node === target) return total + offset;
    total += node.textContent?.length || 0;
  }
  return total;
}

function makeRangeFromTextOffsets(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  let startNode: Node | null = null;
  let endNode: Node | null = null;
  let startOffset = 0;
  let endOffset = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const length = node.textContent?.length || 0;
    if (!startNode && start <= total + length) {
      startNode = node;
      startOffset = Math.max(0, start - total);
    }
    if (end <= total + length) {
      endNode = node;
      endOffset = Math.max(0, end - total);
      break;
    }
    total += length;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, Math.min(startOffset, startNode.textContent?.length || 0));
  range.setEnd(endNode, Math.min(endOffset, endNode.textContent?.length || 0));
  return range;
}


/** Otomatis membungkus rangkaian huruf Arab/Latin dengan font dan ukuran masing-masing. */
function applyAutomaticMixedFonts(editor: HTMLElement): void {
  const selection = window.getSelection();
  const getOffset = (container: Node, offset: number) => {
    // Range handles both text-node offsets and element-child offsets. The old
    // TreeWalker-only method treated an element caret (common with Arabic
    // harakat/IME input) as the end of the editor.
    const range = document.createRange();
    range.selectNodeContents(editor);
    try {
      range.setEnd(container, offset);
      return range.toString().length;
    } catch {
      return 0;
    }
  };

  let caretStart = 0;
  let caretEnd = 0;
  if (selection?.rangeCount) {
    const range = selection.getRangeAt(0);
    if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
      caretStart = getOffset(range.startContainer, range.startOffset);
      caretEnd = getOffset(range.endContainer, range.endOffset);
    }
  }

  // Remove only spans generated by this formatter so typing can be rebuilt
  // from the actual character sequence without nested bidi containers.
  editor.querySelectorAll<HTMLElement>('span[data-auto-script]').forEach((span) => {
    span.replaceWith(...Array.from(span.childNodes));
  });

  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) nodes.push(current as Text);

  // A complete quoted Latin phrase (e.g. 'dua', "orange") is one LTR unit.
  // Arabic remains ordinary RTL text; it is not wrapped character by character.
  const latinRun = /['"“‘]?[A-Za-z0-9]+(?:[ \t]+[A-Za-z0-9]+)*['"”’]?(?:[.,!?;:]+)?/g;
  nodes.forEach((textNode) => {
    const value = textNode.data;
    if (!value || !textNode.parentNode) return;
    const matches = Array.from(value.matchAll(latinRun));
    if (!matches.length) return;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    matches.forEach((match) => {
      const token = match[0];
      const index = match.index ?? 0;
      if (index > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, index)));

      const span = document.createElement('span');
      span.dataset.autoScript = 'latin';
      span.dir = 'ltr';
      span.style.direction = 'ltr';
      span.style.unicodeBidi = 'isolate';
      span.style.display = 'inline';
      span.style.fontFamily = 'Times New Roman';
      span.style.fontSize = '11pt';
      span.appendChild(document.createTextNode(token));
      fragment.appendChild(span);
      cursor = index + token.length;
    });
    if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
    textNode.replaceWith(fragment);
  });

  const locate = (target: number) => {
    const tw = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let total = 0;
    let node: Node | null;
    while ((node = tw.nextNode())) {
      const length = node.textContent?.length || 0;
      if (target <= total + length) return { node, offset: Math.max(0, target - total) };
      total += length;
    }
    return { node: editor, offset: editor.childNodes.length };
  };

  const text = editor.textContent || '';
  const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
  const hasLatin = /[A-Za-z0-9]/.test(text);
  // Arab-only: RTL. Latin-only: LTR, aligned to the right edge.
  // Mixed script: RTL paragraph flow, with each Latin run isolated as LTR.
  const direction = hasArabic && hasLatin ? 'rtl' : hasArabic ? 'rtl' : 'ltr';
  editor.dir = direction;
  editor.style.direction = direction;
  editor.style.unicodeBidi = 'plaintext';
  editor.style.textAlign = 'right';

  if (selection) {
    const a = locate(caretStart);
    const b = locate(caretEnd);
    const restored = document.createRange();
    restored.setStart(a.node, Math.min(a.offset, a.node.textContent?.length ?? a.node.childNodes.length));
    restored.setEnd(b.node, Math.min(b.offset, b.node.textContent?.length ?? b.node.childNodes.length));
    selection.removeAllRanges();
    selection.addRange(restored);
  }
}

const DEFAULT_OPTIONS: QuestionOption[] = [
  { key: 'أ', text: '' },
  { key: 'ب', text: '' },
  { key: 'ج', text: '' },
  { key: 'د', text: '' },
];

type FocusedField =
  | { kind: 'prompt' }
  | { kind: 'option'; key: 'أ' | 'ب' | 'ج' | 'د' }
  | { kind: 'answerKey' }
  | { kind: 'alternatives' }
  | { kind: 'explanation' };

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  isOpen,
  editingQuestion,
  scores,
  defaultType = 'pilihan_ganda',
  onClose,
  onSave,
}) => {
  const [type, setType] = useState<QuestionType>(defaultType);
  const [topic, setTopic] = useState('');
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>(3);
  const [promptArabic, setPromptArabic] = useState('');
  const [promptFontFamily, setPromptFontFamily] = useState<'Amiri Quran' | 'Times New Roman'>('Amiri Quran');
  const [promptFontSize, setPromptFontSize] = useState<ExamFontSize>(18);
  const [promptHtml, setPromptHtml] = useState('');
  const promptSelection = useRef<Range | null>(null);
  const optionEditorRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const optionSelections = useRef<Record<string, Range | null>>({});
  const activeOptionKey = useRef<string | null>(null);
  const [optionFontFamily, setOptionFontFamily] = useState<'Amiri Quran' | 'Times New Roman'>('Amiri Quran');
  const [optionFontSize, setOptionFontSize] = useState<ExamFontSize>(18);
  const [promptNoteLatin, setPromptNoteLatin] = useState('');
  const [statements, setStatements] = useState('');
  const [statementNumbering, setStatementNumbering] = useState<StatementNumbering>('none');
  const [illustrationUrl, setIllustrationUrl] = useState('');
  const [illustrationError, setIllustrationError] = useState('');
  const [optionCount, setOptionCount] = useState<3 | 4>(4);
  const [options, setOptions] = useState<QuestionOption[]>(DEFAULT_OPTIONS);
  const [answerKey, setAnswerKey] = useState('أ');
  const [alternativesText, setAlternativesText] = useState('');
  const [explanationLatin, setExplanationLatin] = useState('');
  const [includedInExam, setIncludedInExam] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [focusedField, setFocusedField] = useState<FocusedField>({ kind: 'prompt' });
  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const promptEditableRef = useRef<HTMLDivElement | null>(null);
  const answerKeyEditorRef = useRef<HTMLDivElement | null>(null);
  const alternativesEditorRef = useRef<HTMLDivElement | null>(null);
  const explanationEditorRef = useRef<HTMLDivElement | null>(null);
  const answerSelection = useRef<Range | null>(null);
  const alternativesSelection = useRef<Range | null>(null);
  const explanationSelection = useRef<Range | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const rememberEditorRange = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);

      // Simpan posisi kursor/seleksi prompt, termasuk posisi kursor tunggal
      // yang diperlukan untuk menempelkan harakat tepat setelah huruf.
      const promptEditor = promptEditableRef.current;
      if (focusedField.kind === 'prompt' && promptEditor &&
          promptEditor.contains(range.startContainer) && promptEditor.contains(range.endContainer)) {
        promptSelection.current = range.cloneRange();
        return;
      }

      const key = activeOptionKey.current;
      const editor = key ? optionEditorRefs.current[key] : null;
      if (editor && editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
        optionSelections.current[key!] = range.cloneRange();
        return;
      }

      // Simpan posisi kursor juga pada kolom kunci jawaban, alternatif,
      // dan pedoman essay. Ini penting pada tablet ketika tombol harakat
      // disentuh karena fokus visual dapat berpindah dari contentEditable.
      const editorFields = [
        { kind: 'answerKey', element: answerKeyEditorRef.current },
        { kind: 'alternatives', element: alternativesEditorRef.current },
        { kind: 'explanation', element: explanationEditorRef.current },
      ] as const;
      for (const field of editorFields) {
        if (focusedField.kind === field.kind && field.element &&
            field.element.contains(range.startContainer) && field.element.contains(range.endContainer)) {
          const savedRange = range.cloneRange();
          if (field.kind === 'answerKey') answerSelection.current = savedRange;
          else if (field.kind === 'alternatives') alternativesSelection.current = savedRange;
          else explanationSelection.current = savedRange;
          return;
        }
      }
    };
    document.addEventListener('selectionchange', rememberEditorRange);
    return () => document.removeEventListener('selectionchange', rememberEditorRange);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage('');
    if (editingQuestion) {
      setType(editingQuestion.type);
      setTopic(editingQuestion.topic);
      setGradeLevel(editingQuestion.gradeLevel || 3);
      setPromptArabic(editingQuestion.promptArabic);
      setPromptHtml(editingQuestion.promptHtml || '');
      if (promptEditableRef.current) promptEditableRef.current.innerHTML = editingQuestion.promptHtml || editingQuestion.promptArabic;
      setPromptFontFamily(editingQuestion.promptFontFamily === 'Times New Roman' ? 'Times New Roman' : 'Amiri Quran');
      setPromptFontSize(editingQuestion.promptFontSize || 20);
      setPromptNoteLatin(editingQuestion.promptNoteLatin || '');
      setStatements(editingQuestion.statements || '');
      setStatementNumbering(editingQuestion.statementNumbering || 'none');
      setIllustrationUrl(editingQuestion.illustrationUrl || '');
      setIllustrationError('');
      const existingLen = editingQuestion.options?.length === 3 ? 3 : 4;
      setOptionCount(existingLen);
      const mergedOptions = DEFAULT_OPTIONS.map((defOpt) => {
        const found = editingQuestion.options?.find((o) => o.key === defOpt.key);
        return found ? { ...found } : { ...defOpt };
      });
      setOptions(mergedOptions);
      setAnswerKey(editingQuestion.answerKey);
      setAlternativesText((editingQuestion.acceptedAlternatives || []).join('، '));
      setExplanationLatin(editingQuestion.explanationLatin || '');
      setIncludedInExam(editingQuestion.includedInExam);
    } else {
      setType(defaultType);
      setTopic('Bahasa Arab');
      setPromptArabic('');
      setPromptHtml('');
      if (promptEditableRef.current) promptEditableRef.current.innerHTML = '';
      setPromptFontFamily('Amiri Quran');
      setPromptFontSize(20);
      setPromptNoteLatin('');
      setStatements('');
      setStatementNumbering('none');
      setIllustrationUrl('');
      setIllustrationError('');
      setOptionCount(4);
      setOptions(DEFAULT_OPTIONS.map((o) => ({ ...o })));
      setAnswerKey(defaultType === 'pilihan_ganda' ? 'أ' : '');
      setAlternativesText('');
      setExplanationLatin('');
      setIncludedInExam(true);
    }
    setFocusedField({ kind: 'prompt' });
  }, [isOpen, editingQuestion, defaultType]);

  useEffect(() => {
    if (!isOpen || !editingQuestion) return;
    requestAnimationFrame(() => {
      editingQuestion.options?.forEach(opt => {
        const editor = optionEditorRefs.current[opt.key];
        if (editor) {
          // Pulihkan HTML tersimpan, lalu kenali ulang tiap karakter agar format
          // Arab 18pt dan Latin 11pt tetap benar setelah halaman/modal dibuka ulang.
          editor.innerHTML = opt.html || opt.text || '';
          applyAutomaticMixedFonts(editor);
          const normalizedHtml = cleanPromptHtml(editor.innerHTML);
          setOptions(prev => prev.map(item => item.key === opt.key
            ? { ...item, text: editor.innerText, html: normalizedHtml }
            : item));
        }
      });
      const promptEditor = promptEditableRef.current;
      if (promptEditor) {
        promptEditor.innerHTML = editingQuestion.promptHtml || editingQuestion.promptArabic || '';
        applyAutomaticMixedFonts(promptEditor);
        const normalizedPromptHtml = cleanPromptHtml(promptEditor.innerHTML);
        setPromptHtml(normalizedPromptHtml);
        setPromptArabic(getEditorPlainText(promptEditor));
      }
    });
  }, [isOpen, editingQuestion]);

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => {
      const sync = (editor: HTMLDivElement | null, value: string) => {
        if (editor && editor.textContent !== value) {
          editor.textContent = value;
          applyAutomaticMixedFonts(editor);
        }
      };
      sync(answerKeyEditorRef.current, answerKey);
      sync(alternativesEditorRef.current, alternativesText);
      sync(explanationEditorRef.current, explanationLatin);
    });
  // Sinkronkan isi editor hanya saat modal dibuka atau data soal berganti.
  // Jangan jalankan setiap perubahan state ketikan: hal itu menulis ulang
  // contentEditable dan membuat kursor meloncat sehingga kolom terasa terkunci.
  }, [isOpen, editingQuestion, type]);

  if (!isOpen) return null;

  const activeOptions = options.slice(0, optionCount);

  const handleOptionCountChange = (count: 3 | 4) => {
    setOptionCount(count);
    if (count === 3 && answerKey === 'د') {
      setAnswerKey('أ');
    }
  };

  const handleTypeChange = (nextType: QuestionType) => {
    setType(nextType);
    if (nextType === 'pilihan_ganda' && !OPTION_KEYS.includes(answerKey as 'أ' | 'ب' | 'ج' | 'د')) {
      setAnswerKey('أ');
    } else if (nextType !== 'pilihan_ganda' && OPTION_KEYS.includes(answerKey as 'أ' | 'ب' | 'ج' | 'د')) {
      setAnswerKey('');
    }
  };

  const insertArabicSymbol = (char: string) => {
    if (focusedField.kind === 'prompt') {
      const editor = promptEditableRef.current;
      if (!editor) return;

      editor.focus();
      const selection = window.getSelection();
      const range = promptSelection.current && editor.contains(promptSelection.current.commonAncestorContainer)
        ? promptSelection.current.cloneRange()
        : document.createRange();

      if (!promptSelection.current || !editor.contains(range.commonAncestorContainer)) {
        range.selectNodeContents(editor);
        range.collapse(false);
      }

      range.deleteContents();
      const textNode = document.createTextNode(char);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);

      selection?.removeAllRanges();
      selection?.addRange(range);
      promptSelection.current = range.cloneRange();
      applyAutomaticMixedFonts(editor);
      setPromptHtml(cleanPromptHtml(editor.innerHTML));
      setPromptArabic(getEditorPlainText(editor));
      return;
    }

    if (focusedField.kind === 'option' || activeOptionKey.current) {
      const optionKey = focusedField.kind === 'option' ? focusedField.key : activeOptionKey.current!;
      const editor = optionEditorRefs.current[optionKey];
      if (!editor) return;
      editor.focus();
      const selection = window.getSelection();
      const savedRange = optionSelections.current[optionKey];
      const range = savedRange && editor.contains(savedRange.commonAncestorContainer)
        ? savedRange.cloneRange()
        : document.createRange();
      if (!savedRange || !editor.contains(range.commonAncestorContainer)) {
        range.selectNodeContents(editor);
        range.collapse(false);
      }
      range.deleteContents();
      const textNode = document.createTextNode(char);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      optionSelections.current[optionKey] = range.cloneRange();
      applyAutomaticMixedFonts(editor);
      setOptions(prev => prev.map(opt => opt.key === optionKey
        ? { ...opt, text: editor.innerText, html: cleanPromptHtml(editor.innerHTML) }
        : opt));
    } else if (focusedField.kind === 'answerKey' || focusedField.kind === 'alternatives' || focusedField.kind === 'explanation') {
      const kind = focusedField.kind;
      const editor = kind === 'answerKey' ? answerKeyEditorRef.current
        : kind === 'alternatives' ? alternativesEditorRef.current : explanationEditorRef.current;
      const saved = kind === 'answerKey' ? answerSelection.current
        : kind === 'alternatives' ? alternativesSelection.current : explanationSelection.current;
      if (!editor) return;
      editor.focus();
      const selection = window.getSelection();
      const range = saved && editor.contains(saved.commonAncestorContainer)
        ? saved.cloneRange() : document.createRange();
      if (!saved || !editor.contains(range.commonAncestorContainer)) {
        range.selectNodeContents(editor);
        range.collapse(false);
      }
      range.deleteContents();
      const node = document.createTextNode(char);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      if (kind === 'answerKey') answerSelection.current = range.cloneRange();
      else if (kind === 'alternatives') alternativesSelection.current = range.cloneRange();
      else explanationSelection.current = range.cloneRange();
      applyAutomaticMixedFonts(editor);
      const value = getEditorPlainText(editor);
      if (kind === 'answerKey') setAnswerKey(value);
      else if (kind === 'alternatives') setAlternativesText(value);
      else setExplanationLatin(value);
    }
  };

  const rememberPromptSelection = () => {
    const selection = window.getSelection();
    const editor = promptEditableRef.current;
    if (selection && selection.rangeCount && editor &&
        editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      promptSelection.current = selection.getRangeAt(0).cloneRange();
    }
  };



  const applyPromptFormat = (font: string, size: ExamFontSize) => {
    const editor = promptEditableRef.current;
    const range = promptSelection.current;
    if (!editor || !range || range.collapsed || !editor.contains(range.commonAncestorContainer)) return;
    const span = document.createElement('span');
    span.style.fontFamily = font;
    span.style.fontSize = `${size}pt`;
    try {
      span.appendChild(range.extractContents());
      range.insertNode(span);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      selection?.addRange(nextRange);
      promptSelection.current = nextRange.cloneRange();
      setPromptHtml(editor.innerHTML);
      setPromptArabic(getEditorPlainText(editor));
    } catch {
      setErrorMessage('Pilih teks dalam satu bagian terlebih dahulu, lalu atur font dan ukurannya.');
    }
  };

  const handleIllustrationUpload = (file?: File) => {
    if (!file) return;
    setIllustrationError('');
    if (!file.type.startsWith('image/')) { setIllustrationError('Pilih berkas gambar.'); return; }
    const reader = new FileReader();
    reader.onerror = () => setIllustrationError('Gambar gagal dibaca.');
    reader.onload = () => {
      const source = new Image();
      source.onerror = () => setIllustrationError('Gambar tidak dapat dibuka.');
      source.onload = () => {
        const canvas = document.createElement('canvas');
        let width = source.width, height = source.height;
        const maxSide = 1200;
        if (Math.max(width, height) > maxSide) { const scale = maxSide / Math.max(width, height); width = Math.round(width * scale); height = Math.round(height * scale); }
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) { setIllustrationError('Browser tidak mendukung pemrosesan gambar.'); return; }
        context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); context.drawImage(source, 0, 0, width, height);
        let quality = 0.82, dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length * 0.75 > 100 * 1024 && quality > 0.25) { quality -= 0.08; dataUrl = canvas.toDataURL('image/jpeg', quality); }
        while (dataUrl.length * 0.75 > 100 * 1024 && width > 240 && height > 240) {
          width = Math.round(width * 0.82); height = Math.round(height * 0.82); canvas.width = width; canvas.height = height;
          context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); context.drawImage(source, 0, 0, width, height);
          dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
        if (dataUrl.length * 0.75 > 100 * 1024) { setIllustrationError('Gambar tidak dapat diperkecil hingga 100 kB. Pilih gambar lain.'); return; }
        setIllustrationUrl(dataUrl);
      };
      source.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const currentPrompt = promptEditableRef.current ? getEditorPlainText(promptEditableRef.current) : promptArabic;
    const currentPromptHtml = promptEditableRef.current?.innerHTML ?? promptHtml;
    const currentOptions = options.map((opt) => {
      const editor = optionEditorRefs.current[opt.key];
      return editor ? { ...opt, text: editor.innerText, html: editor.innerHTML } : opt;
    });
    if (!currentPrompt.trim()) {
      setErrorMessage('Teks soal berbahasa Arab wajib diisi.');
      return;
    }

    if (type === 'pilihan_ganda') {
      const visibleOpts = currentOptions.slice(0, optionCount);
      // Pilihan د bersifat opsional; pilihan أ، ب، ج tetap wajib diisi.
      const hasEmptyRequiredOption = visibleOpts.some(
        (opt) => opt.key !== 'د' && !opt.text.trim()
      );
      if (hasEmptyRequiredOption) {
        setErrorMessage(
          'Pilihan jawaban أ، ب، dan ج wajib diisi. Pilihan د boleh dikosongkan.'
        );
        return;
      }
      const allowedKeys = visibleOpts
        .filter((o) => o.text.trim())
        .map((o) => o.key);
      if (!allowedKeys.includes(answerKey as 'أ' | 'ب' | 'ج' | 'د')) {
        setErrorMessage(
          optionCount === 3
            ? 'Pilih salah satu huruf kunci jawaban (أ، ب، atau ج).'
            : 'Pilih salah satu huruf kunci jawaban (أ، ب، ج، atau د).'
        );
        return;
      }
    } else if (!answerKey.trim()) {
      setErrorMessage('Kunci jawaban bahasa Arab wajib diisi.');
      return;
    }

    const parsedAlternatives = alternativesText
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    onSave(
      {
        type,
        topic: topic.trim() || 'Umum',
        gradeLevel,
        promptArabic: currentPrompt.trim(),
        promptHtml: currentPromptHtml ? cleanPromptHtml(currentPromptHtml) : undefined,
        promptFontFamily,
        promptFontSize,
        promptNoteLatin: promptNoteLatin.trim() || undefined,
        statements: statements.trim() || undefined,
        statementNumbering,
        illustrationUrl: illustrationUrl || undefined,
        options:
          type === 'pilihan_ganda'
            ? currentOptions.slice(0, optionCount).map((o) => ({ ...o, text: o.text.trim(), html: o.html ? cleanPromptHtml(o.html) : undefined }))
            : undefined,
        answerKey: answerKey.trim(),
        acceptedAlternatives:
          type !== 'pilihan_ganda' && parsedAlternatives.length > 0 ? parsedAlternatives : undefined,
        explanationLatin: explanationLatin.trim(),
        includedInExam,
      },
      editingQuestion?.id
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-editor-title"
    >
      <div className="bg-white border border-[#D4DDD8] rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#E3EAE6] flex items-center justify-between gap-4">
          <div>
            <h2 id="question-editor-title" className="text-base font-semibold text-[#14211C]">
              {editingQuestion ? 'Edit Soal Bahasa Arab' : 'Tambah Soal Bahasa Arab Baru'}
            </h2>
            <p className="text-xs text-[#54685F] mt-0.5">
              Input kanan ke kiri (RTL) · Font Arab Amiri Quran 18pt · Latin Times New Roman 12pt
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor"
            className="p-2 rounded-md text-[#54685F] hover:text-[#14211C] hover:bg-[#F2F5F3] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form id="question-editor-form" onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5 flex-1">
          {errorMessage && (
            <div className="px-4 py-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
              {errorMessage}
            </div>
          )}

          {/* Row 1: Type & Topic */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#2A3D35] mb-1.5">
                Jenis Soal & Bobot Skor
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F2F5F3] rounded-lg border border-[#E0E7E3]">
                {(
                  [
                    { id: 'pilihan_ganda', label: `PG (${scores.pilihan_ganda})` },
                    { id: 'isian_singkat', label: `Isian (${scores.isian_singkat})` },
                    { id: 'essay', label: `Essay (${scores.essay})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTypeChange(item.id)}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      type === item.id
                        ? 'bg-white text-[#0E6B47] shadow-xs border border-[#D4E2DA]'
                        : 'text-[#4C6158] hover:text-[#14211C]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="question-topic"
                className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
              >
                Bab / Topik Materi
              </label>
              <input
                id="question-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Contoh: Peralatan Sekolah, Sapaan, Hewan"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
              />
            </div>
          </div>

          {/* Quick Arabic Harakat & Symbol Bar */}
          <div className="sticky top-0 z-30 bg-[#F7FAF8] border border-[#C9D8D0] border-b-2 rounded-lg p-3 shadow-md">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-[#344A40]">
                Bantuan Harakat & Simbol Arab (klik untuk menyisipkan ke kolom aktif)
              </span>
              <span className="text-xs text-[#64786F]">
                Kolom aktif:{' '}
                {focusedField.kind === 'prompt'
                  ? 'Teks Soal'
                  : focusedField.kind === 'option'
                  ? `Pilihan ${focusedField.key}`
                  : focusedField.kind === 'answerKey'
                  ? 'Kunci Jawaban'
                  : focusedField.kind === 'alternatives'
                  ? 'Alternatif Jawaban'
                  : 'Pembahasan / Terjemahan'}
              </span>
            </div>
            <div dir="rtl" className="flex flex-wrap gap-1.5">
              {ARABIC_QUICK_SYMBOLS.map((sym) => (
                <button
                  key={sym.name}
                  type="button"
                  title={sym.name}
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertArabicSymbol(sym.char)}
                  className="min-w-[34px] h-9 px-2 rounded bg-white border border-[#D5E0DA] hover:border-[#0E6B47] hover:bg-[#ECFDF5] font-arabic-inline text-[17pt] leading-none text-[#14211C] transition-colors cursor-pointer"
                >
                  {sym.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4 max-w-xs">
            <label className="block text-xs font-semibold text-[#2A3D35] mb-1">Klasifikasi Kelas Soal</label>
            <select value={gradeLevel} onChange={(e) => setGradeLevel(Number(e.target.value) as GradeLevel)} className="w-full px-3 py-2 text-sm border border-[#CFDAD4] rounded-md bg-white">
              <option value={3}>Kelas 3</option><option value={4}>Kelas 4</option><option value={5}>Kelas 5</option><option value={6}>Kelas 6</option>
            </select>
            <p className="text-[11px] text-[#718078] mt-1">Soal akan tersimpan dalam bank soal sesuai kelas yang dipilih.</p>
          </div>

          <section className="space-y-3 rounded-lg border border-[#DCE4E0] bg-[#FAFCFB] p-4">
            <div>
              <label className="block text-xs font-semibold text-[#2A3D35] mb-1.5">Pernyataan / Teks Pengantar Soal Cerita (opsional)</label>
              <textarea value={statements} onChange={(e) => setStatements(e.target.value)} rows={4} placeholder="Satu pernyataan setiap baris. Tekan Enter untuk baris baru." dir="auto" className="w-full min-h-[100px] px-3 py-2 text-sm border border-[#CFDAD4] rounded-md bg-white focus:outline-none focus:border-[#0E6B47] whitespace-pre-wrap" />
              <div className="mt-2 flex flex-wrap items-center gap-2"><label className="text-xs text-[#53675E]">Penomoran pernyataan</label>
                <select value={statementNumbering} onChange={(e) => setStatementNumbering(e.target.value as StatementNumbering)} className="text-xs border border-[#CFDAD4] rounded px-2 py-1.5 bg-white">
                  <option value="none">Tanpa penomoran</option><option value="latin">Huruf Latin (a, b, c)</option><option value="arab">Huruf Arab (أ، ب، ج)</option>
                </select>
              </div>
              <p className="text-[11px] text-[#718078] mt-1">Arah tulisan dan font Arab/Latin mengikuti aturan otomatis aplikasi.</p>
            </div>
            <div><label className="block text-xs font-semibold text-[#2A3D35] mb-1.5">Gambar Ilustrasi Soal (maksimal 100 kB)</label>
              <input type="file" accept="image/*" onChange={(e) => handleIllustrationUpload(e.target.files?.[0])} className="block w-full text-xs text-[#53675E]" />
              {illustrationError && <p className="text-xs text-red-700 mt-1">{illustrationError}</p>}
              {illustrationUrl && <div className="mt-2 flex items-start gap-3"><img src={illustrationUrl} alt="Pratinjau ilustrasi soal" className="max-w-[180px] max-h-[130px] object-contain border rounded bg-white" />
                <div><p className="text-[11px] text-[#64786F]">Ukuran sekitar {Math.round(illustrationUrl.length * 0.75 / 1024)} kB.</p><button type="button" onClick={() => setIllustrationUrl('')} className="text-xs text-red-700 underline">Hapus gambar</button></div>
              </div>}
            </div>
          </section>

          {/* Arabic Question Prompt */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="question-prompt-ar"
                className="text-xs font-semibold text-[#2A3D35]"
              >
                Teks Pertanyaan (Bahasa Arab — Kanan ke Kiri)
              </label>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#53675E]">Font</label>
                <select aria-label="Jenis font pertanyaan" value={promptFontFamily} onChange={(e) => setPromptFontFamily(e.target.value as 'Amiri Quran' | 'Times New Roman')} className="text-xs border border-[#CFDAD4] rounded px-2 py-1 bg-white">
                  <option value="Amiri Quran">Amiri Quran</option>
                  <option value="Times New Roman">Times New Roman</option>
                </select>
                <label className="text-xs text-[#53675E]">Ukuran</label>
                <select aria-label="Ukuran font pertanyaan" value={promptFontSize} onChange={(e) => setPromptFontSize(Number(e.target.value) as ExamFontSize)} className="text-xs border border-[#CFDAD4] rounded px-2 py-1 bg-white">
                                    <option value={8}>8 pt</option>
                  <option value={9}>9 pt</option>
                  <option value={10}>10 pt</option>
                  <option value={11}>11 pt</option>
                  <option value={12}>12 pt</option>
                  <option value={13}>13 pt</option>
                  <option value={14}>14 pt</option>
                  <option value={15}>15 pt</option>
                  <option value={16}>16 pt</option>
                  <option value={17}>17 pt</option>
                  <option value={18}>18 pt</option>
                  <option value={19}>19 pt</option>
                  <option value={20}>20 pt</option>
                </select>
              </div>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-[#F2F5F3] p-2">
              <span className="text-xs font-semibold text-[#344A40]">Format teks terpilih:</span>
              <select aria-label="Font teks terpilih" value={promptFontFamily} onChange={(e) => { setPromptFontFamily(e.target.value as 'Amiri Quran' | 'Times New Roman'); applyPromptFormat(e.target.value, promptFontSize); }} className="rounded border border-[#CFDAD4] bg-white px-2 py-1.5 text-xs">
                <option value="Amiri Quran">Amiri Quran</option><option value="Times New Roman">Times New Roman</option>
              </select>
              <select aria-label="Ukuran teks terpilih" value={promptFontSize} onChange={(e) => { const z=Number(e.target.value) as ExamFontSize; setPromptFontSize(z); applyPromptFormat(promptFontFamily,z); }} className="rounded border border-[#CFDAD4] bg-white px-2 py-1.5 text-xs">
                <option value={8}>8 pt</option><option value={9}>9 pt</option><option value={10}>10 pt</option><option value={11}>11 pt</option><option value={12}>12 pt</option><option value={13}>13 pt</option><option value={14}>14 pt</option><option value={15}>15 pt</option><option value={16}>16 pt</option><option value={17}>17 pt</option><option value={18}>18 pt</option><option value={19}>19 pt</option><option value={20}>20 pt</option>
              </select>
              <span className="text-[11px] text-[#64786F]">Blok huruf terlebih dahulu, lalu pilih format.</span>
            </div>
            <div
              id="question-prompt-ar"
              ref={(el) => { promptEditableRef.current = el; }}
              dir="rtl"
              contentEditable
              suppressContentEditableWarning
              onInput={(e) => {
                const el = e.currentTarget;
                if ((e.nativeEvent as InputEvent).isComposing) return;
                applyAutomaticMixedFonts(el);
                setPromptHtml(cleanPromptHtml(el.innerHTML));
                setPromptArabic(getEditorPlainText(el));
              }}
              onCompositionEnd={(e) => {
                const el = e.currentTarget;
                requestAnimationFrame(() => {
                  applyAutomaticMixedFonts(el);
                  setPromptHtml(cleanPromptHtml(el.innerHTML));
                  setPromptArabic(getEditorPlainText(el));
                });
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey) return;
                e.preventDefault();
                const editor = e.currentTarget;
                const selection = window.getSelection();
                if (!selection || !selection.rangeCount) return;
                const range = selection.getRangeAt(0);
                if (!editor.contains(range.commonAncestorContainer)) return;
                range.deleteContents();
                const br = document.createElement('br');
                range.insertNode(br);
                const next = document.createRange();
                next.setStartAfter(br);
                next.collapse(true);
                // A zero-width character keeps the caret on the new line in contenteditable.
                const spacer = document.createTextNode('\u200B');
                next.insertNode(spacer);
                next.setStartAfter(spacer);
                next.collapse(true);
                selection.removeAllRanges();
                selection.addRange(next);
                setPromptHtml(editor.innerHTML);
                setPromptArabic(getEditorPlainText(editor));
                promptSelection.current = next.cloneRange();
              }}
              onMouseUp={rememberPromptSelection}
              onKeyUp={rememberPromptSelection}
              onFocus={() => setFocusedField({ kind: 'prompt' })}
              data-placeholder="اُكْتُبْ نَصَّ السُّؤَالِ هُنَا..."
              className="question-rich-editor w-full min-h-[76px] px-4 py-2.5 bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
              style={{ fontFamily: promptFontFamily, fontSize: `${promptFontSize}pt`, lineHeight: 1.8, textAlign: "right" }}
            />
          </div>

          {/* Options Builder for Pilihan Ganda */}
          {type === 'pilihan_ganda' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#2A3D35]">
                  Pilihan Jawaban ({optionCount === 3 ? 'أ، ب، ج' : 'أ، ب، ج، د'}) & Kunci Jawaban
                </span>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1 p-0.5 bg-[#EEF2F0] rounded border border-[#DCE4E0]">
                    <button
                      type="button"
                      onClick={() => handleOptionCountChange(4)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                        optionCount === 4
                          ? 'bg-white text-[#0E6B47] shadow-xs'
                          : 'text-[#4F635B] hover:text-[#14211C]'
                      }`}
                    >
                      4 Opsi (أ – د)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOptionCountChange(3)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                        optionCount === 3
                          ? 'bg-white text-[#0E6B47] shadow-xs'
                          : 'text-[#4F635B] hover:text-[#14211C]'
                      }`}
                    >
                      3 Opsi (أ – ج)
                    </button>
                  </div>
                  <span className="text-xs text-[#0E6B47] font-medium">
                    Kunci: {answerKey}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#F2F5F3] p-2">
                <span className="text-xs font-semibold text-[#344A40]">Format pilihan:</span>
                <select aria-label="Font pilihan jawaban" value={optionFontFamily} onChange={e=>setOptionFontFamily(e.target.value as 'Amiri Quran'|'Times New Roman')} className="rounded border border-[#CFDAD4] bg-white px-2 py-1.5 text-xs"><option>Amiri Quran</option><option>Times New Roman</option></select>
                <select aria-label="Ukuran pilihan jawaban" value={optionFontSize} onChange={e=>setOptionFontSize(Number(e.target.value) as ExamFontSize)} className="rounded border border-[#CFDAD4] bg-white px-2 py-1.5 text-xs"><option value={8}>8 pt</option><option value={9}>9 pt</option><option value={10}>10 pt</option><option value={11}>11 pt</option><option value={12}>12 pt</option><option value={13}>13 pt</option><option value={14}>14 pt</option><option value={15}>15 pt</option><option value={16}>16 pt</option><option value={17}>17 pt</option><option value={18}>18 pt</option><option value={19}>19 pt</option><option value={20}>20 pt</option></select>
                <button
                  type="button"
                  onPointerDown={e=>e.preventDefault()}
                  onMouseDown={e=>e.preventDefault()}
                  onClick={()=>{
                    const key=activeOptionKey.current;
                    const editor=key?optionEditorRefs.current[key]:null;
                    const saved=key?optionSelections.current[key]:null;
                    if(!editor||!saved||saved.collapsed||!editor.contains(saved.startContainer)||!editor.contains(saved.endContainer)){
                      setErrorMessage('Blok teks pada salah satu pilihan jawaban terlebih dahulu, lalu tekan Terapkan.');
                      return;
                    }
                    try {
                      const range=saved.cloneRange();
                      const fragment=range.extractContents();
                      const span=document.createElement('span');
                      span.style.fontFamily=optionFontFamily;
                      span.style.fontSize=optionFontSize+'pt';
                      span.appendChild(fragment);
                      range.insertNode(span);
                      const next=document.createRange();
                      next.selectNodeContents(span);
                      const selection=window.getSelection();
                      selection?.removeAllRanges();
                      selection?.addRange(next);
                      optionSelections.current[key]=next.cloneRange();
                      setOptions(prev=>prev.map(o=>o.key===key?{...o,text:editor.innerText,html:editor.innerHTML}:o));
                      setErrorMessage('');
                    } catch {
                      setErrorMessage('Format gagal diterapkan. Silakan blok ulang teks jawaban, kemudian tekan Terapkan.');
                    }
                  }}
                  className="rounded bg-[#0E6B47] text-white px-3 py-1.5 text-xs"
                >Terapkan pada teks terpilih</button>
                <span className="text-[11px] text-[#64786F]">Pilih huruf pada salah satu jawaban, lalu terapkan font dan ukuran.</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3" dir="rtl">
                {activeOptions.map((opt) => {
                  const isSelected = answerKey === opt.key;
                  return (
                    <div
                      key={opt.key}
                      className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                        isSelected
                          ? 'bg-[#ECFDF5] border-[#0E6B47]'
                          : 'bg-white border-[#D6E0DA]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setAnswerKey(opt.key)}
                        title={`Tandai ${opt.key} sebagai kunci jawaban`}
                        className={`w-9 h-9 rounded-md shrink-0 flex items-center justify-center font-arabic-inline text-[18pt] leading-none border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0E6B47] text-white border-[#0E6B47]'
                            : 'bg-[#F5F8F6] text-[#14211C] border-[#CFDAD4] hover:border-[#0E6B47]'
                        }`}
                      >
                        {opt.key}
                      </button>
                      <div
                        ref={el=>{optionEditorRefs.current[opt.key]=el;}}
                        contentEditable
                        suppressContentEditableWarning
                        dir="rtl"
                        onFocus={() => { activeOptionKey.current=opt.key; setFocusedField({ kind: 'option', key: opt.key }); }}
                        onInput={e=>{
                           const el=e.currentTarget;
                           if ((e.nativeEvent as InputEvent).isComposing) return;
                           applyAutomaticMixedFonts(el);
                           setOptions(prev=>prev.map(item=>item.key===opt.key?{...item,text:el.innerText,html:cleanPromptHtml(el.innerHTML)}:item));
                         }}
                         onCompositionEnd={e=>{
                           const el=e.currentTarget;
                           requestAnimationFrame(()=>{
                             applyAutomaticMixedFonts(el);
                             setOptions(prev=>prev.map(item=>item.key===opt.key?{...item,text:el.innerText,html:cleanPromptHtml(el.innerHTML)}:item));
                           });
                         }}
                        onMouseUp={()=>{activeOptionKey.current=opt.key;const root=optionEditorRefs.current[opt.key];const sel=window.getSelection();if(root&&sel?.rangeCount&&!sel.isCollapsed&&root.contains(sel.anchorNode)&&root.contains(sel.focusNode))optionSelections.current[opt.key]=sel.getRangeAt(0).cloneRange();}}
                        onPointerUp={()=>{activeOptionKey.current=opt.key;const root=optionEditorRefs.current[opt.key];const sel=window.getSelection();if(root&&sel?.rangeCount&&!sel.isCollapsed&&root.contains(sel.anchorNode)&&root.contains(sel.focusNode))optionSelections.current[opt.key]=sel.getRangeAt(0).cloneRange();}}
                        onTouchEnd={()=>{activeOptionKey.current=opt.key;window.setTimeout(()=>{const root=optionEditorRefs.current[opt.key];const sel=window.getSelection();if(root&&sel?.rangeCount&&!sel.isCollapsed&&root.contains(sel.anchorNode)&&root.contains(sel.focusNode))optionSelections.current[opt.key]=sel.getRangeAt(0).cloneRange();},100);}}
                        onKeyUp={()=>{activeOptionKey.current=opt.key;const root=optionEditorRefs.current[opt.key];const sel=window.getSelection();if(root&&sel?.rangeCount&&!sel.isCollapsed&&root.contains(sel.anchorNode)&&root.contains(sel.focusNode))optionSelections.current[opt.key]=sel.getRangeAt(0).cloneRange();}}
                        data-placeholder={"Teks pilihan "+opt.key+"..."}
                        className="option-rich-editor flex-1 min-w-0 px-2.5 py-2 bg-transparent focus:outline-none"
                        style={{fontFamily:opt.fontFamily === "Times New Roman" ? "Times New Roman" : "Amiri Quran",fontSize:(opt.fontSize || 18)+"pt",lineHeight:1.6,textAlign:"right",direction:"rtl",unicodeBidi:"plaintext"}}
                      />
                      {isSelected && (
                        <span
                          dir="ltr"
                          className="text-[11px] font-semibold text-[#0E6B47] px-1.5 whitespace-nowrap"
                        >
                          Benar
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Answer Key for Isian Singkat & Essay */}
          {type !== 'pilihan_ganda' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="answer-key-ar"
                  className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
                >
                  {type === 'isian_singkat'
                    ? 'Kunci Jawaban Tepat (Bahasa Arab)'
                    : 'Model Kunci Jawaban Essay (Bahasa Arab)'}
                </label>
                <div
                  id="answer-key-ar"
                  ref={answerKeyEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline={type === 'essay'}
                  dir="rtl"
                  onFocus={() => setFocusedField({ kind: 'answerKey' })}
                  onKeyUp={() => { const s=window.getSelection(); if(s?.rangeCount) answerSelection.current=s.getRangeAt(0).cloneRange(); }}
                  onMouseUp={() => { const s=window.getSelection(); if(s?.rangeCount) answerSelection.current=s.getRangeAt(0).cloneRange(); }}
                  onInput={(e) => {
                    const el = e.currentTarget;
                    // Jangan mengubah DOM selama keyboard Android masih menyusun huruf/harakat.
                    if ((e.nativeEvent as InputEvent).isComposing) return;
                    const value = getEditorPlainText(el);
                    setAnswerKey(value);
                    applyAutomaticMixedFonts(el);
                    const s = window.getSelection();
                    if (s?.rangeCount && el.contains(s.anchorNode)) answerSelection.current = s.getRangeAt(0).cloneRange();
                  }}
                  onCompositionEnd={(e) => {
                    const el = e.currentTarget;
                    requestAnimationFrame(() => {
                      setAnswerKey(getEditorPlainText(el));
                      applyAutomaticMixedFonts(el);
                      const s = window.getSelection();
                      if (s?.rangeCount && el.contains(s.anchorNode)) answerSelection.current = s.getRangeAt(0).cloneRange();
                    });
                  }}
                  onPointerUp={() => { const s=window.getSelection(); if(s?.rangeCount && answerKeyEditorRef.current?.contains(s.anchorNode)) answerSelection.current=s.getRangeAt(0).cloneRange(); }}
                  onTouchEnd={() => { window.setTimeout(() => { const s=window.getSelection(); if(s?.rangeCount && answerKeyEditorRef.current?.contains(s.anchorNode)) answerSelection.current=s.getRangeAt(0).cloneRange(); }, 80); }}
                  data-placeholder={type === 'isian_singkat' ? 'اُكْتُبِ الإِجَابَةَ الصَّحِيحَةَ...' : 'اُكْتُبْ نَمُوذَجَ الإِجَابَةِ هُنَا...'}
                  className="mixed-script-editor w-full px-4 py-2 min-h-[42px] bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47] font-arabic-exam"
                  style={{textAlign:'right',whiteSpace:'pre-wrap'}}
                />
              </div>

              {type === 'isian_singkat' && (
                <div>
                  <label
                    htmlFor="answer-alt-ar"
                    className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
                  >
                    Alternatif Jawaban Diterima (opsional, pisahkan dengan koma)
                  </label>
                  <div
                    id="answer-alt-ar"
                    ref={alternativesEditorRef}
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-multiline="false"
                    dir="rtl"
                    onFocus={() => setFocusedField({ kind: 'alternatives' })}
                    onKeyUp={() => { const s=window.getSelection(); if(s?.rangeCount) alternativesSelection.current=s.getRangeAt(0).cloneRange(); }}
                    onMouseUp={() => { const s=window.getSelection(); if(s?.rangeCount) alternativesSelection.current=s.getRangeAt(0).cloneRange(); }}
                    onInput={(e) => {
                      const el = e.currentTarget;
                      if ((e.nativeEvent as InputEvent).isComposing) return;
                      setAlternativesText(getEditorPlainText(el));
                      applyAutomaticMixedFonts(el);
                      const s = window.getSelection();
                      if (s?.rangeCount && el.contains(s.anchorNode)) alternativesSelection.current = s.getRangeAt(0).cloneRange();
                    }}
                    onCompositionEnd={(e) => {
                      const el = e.currentTarget;
                      requestAnimationFrame(() => {
                        setAlternativesText(getEditorPlainText(el));
                        applyAutomaticMixedFonts(el);
                        const s = window.getSelection();
                        if (s?.rangeCount && el.contains(s.anchorNode)) alternativesSelection.current = s.getRangeAt(0).cloneRange();
                      });
                    }}
                    onPointerUp={() => { const s=window.getSelection(); if(s?.rangeCount && alternativesEditorRef.current?.contains(s.anchorNode)) alternativesSelection.current=s.getRangeAt(0).cloneRange(); }}
                    onTouchEnd={() => { window.setTimeout(() => { const s=window.getSelection(); if(s?.rangeCount && alternativesEditorRef.current?.contains(s.anchorNode)) alternativesSelection.current=s.getRangeAt(0).cloneRange(); }, 80); }}
                    data-placeholder="Contoh: بِخَيْرٍ، أَنَا بِخَيْرٍ"
                    className="mixed-script-editor w-full px-4 py-2 min-h-[42px] bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47] font-arabic-exam"
                    style={{textAlign:'right',whiteSpace:'pre-wrap'}}
                  />
                </div>
              )}
            </div>
          )}

          {/* Pembahasan / Rubrik (Times New Roman 12pt) */}
          <div>
            <label
              htmlFor="explanation-latin"
              className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
            >
              Pembahasan / Terjemahan / Pedoman Penskoran (Times New Roman 12pt)
            </label>
            <div
              id="explanation-latin"
              ref={explanationEditorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              dir="rtl"
              onFocus={() => setFocusedField({ kind: 'explanation' })}
              onKeyUp={() => { const s=window.getSelection(); if(s?.rangeCount) explanationSelection.current=s.getRangeAt(0).cloneRange(); }}
              onMouseUp={() => { const s=window.getSelection(); if(s?.rangeCount) explanationSelection.current=s.getRangeAt(0).cloneRange(); }}
              onInput={(e) => {
                const el = e.currentTarget;
                if ((e.nativeEvent as InputEvent).isComposing) return;
                setExplanationLatin(getEditorPlainText(el));
                applyAutomaticMixedFonts(el);
                const s = window.getSelection();
                if (s?.rangeCount && el.contains(s.anchorNode)) explanationSelection.current = s.getRangeAt(0).cloneRange();
              }}
              onCompositionEnd={(e) => {
                const el = e.currentTarget;
                requestAnimationFrame(() => {
                  setExplanationLatin(getEditorPlainText(el));
                  applyAutomaticMixedFonts(el);
                  const s = window.getSelection();
                  if (s?.rangeCount && el.contains(s.anchorNode)) explanationSelection.current = s.getRangeAt(0).cloneRange();
                });
              }}
              onPointerUp={() => { const s=window.getSelection(); if(s?.rangeCount && explanationEditorRef.current?.contains(s.anchorNode)) explanationSelection.current=s.getRangeAt(0).cloneRange(); }}
              onTouchEnd={() => { window.setTimeout(() => { const s=window.getSelection(); if(s?.rangeCount && explanationEditorRef.current?.contains(s.anchorNode)) explanationSelection.current=s.getRangeAt(0).cloneRange(); }, 80); }}
              data-placeholder="Tuliskan arti soal atau pedoman penilaian untuk guru..."
              className="mixed-script-editor w-full px-3.5 py-2 min-h-[64px] bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
              style={{textAlign:'right',whiteSpace:'pre-wrap'}}
            />
          </div>

          {/* Optional Latin note */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center pt-1">
            <div>
              <label
                htmlFor="prompt-note-latin"
                className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
              >
                Catatan Tambahan Latin di Bawah Soal (opsional)
              </label>
              <input
                id="prompt-note-latin"
                type="text"
                value={promptNoteLatin}
                onChange={(e) => setPromptNoteLatin(e.target.value)}
                placeholder="Kosongkan jika murni bahasa Arab"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
              />
            </div>

            <label className="flex items-center gap-2.5 pt-5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includedInExam}
                onChange={(e) => setIncludedInExam(e.target.checked)}
                className="w-4 h-4 accent-[#0E6B47] rounded cursor-pointer"
              />
              <span className="text-sm text-[#1F312A] font-medium">
                Tampilkan langsung pada Naskah Ujian aktif
              </span>
            </label>
          </div>
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-[#F8FAF9] border-t-2 border-[#C7D2CC] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#2A3D35] hover:bg-[#F2F5F3] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              const form = document.getElementById('question-editor-form') as HTMLFormElement | null;
              if (form) {
                if (typeof form.requestSubmit === 'function') form.requestSubmit();
                else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            {editingQuestion ? 'Simpan Perubahan' : 'Tambahkan ke Bank Soal'}
          </button>
        </div>
      </div>
    </div>
  );
};
