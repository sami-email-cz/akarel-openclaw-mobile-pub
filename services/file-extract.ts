import * as FileSystem from 'expo-file-system/legacy';

declare const atob: (data: string) => string;

// Best-effort text extraction for PDF and DOCX on-device.
// Falls back to plain text for text-like files. For binary files, returns empty string.

type ExtractResult = { text: string; meta?: { pages?: number; words?: number } };

const isPdf = (mime?: string, name?: string) => (mime?.includes('pdf') || (name || '').toLowerCase().endsWith('.pdf'));
const isDocx = (mime?: string, name?: string) => (mime?.includes('word') || mime?.includes('officedocument') || (name || '').toLowerCase().endsWith('.docx'));

async function extractPdf(data: Uint8Array): Promise<ExtractResult> {
  try {
    // Lazy-load pdfjs to avoid bundling cost when unused
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf');
    // @ts-ignore - worker not used in RN, must be disabled
    pdfjs.GlobalWorkerOptions.workerSrc = undefined;

    const doc = await pdfjs.getDocument({ data }).promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((it: any) => it.str || '').join(' ');
      text += pageText + '\n';
    }
    return { text, meta: { pages: doc.numPages } };
  } catch (e) {
    console.warn('[file-extract] PDF extraction failed', e);
    return { text: '' };
  }
}

async function extractDocx(data: ArrayBuffer): Promise<ExtractResult> {
  try {
    const mammoth = await import('mammoth/mammoth.browser');
    const result = await mammoth.extractRawText({ arrayBuffer: data });
    return { text: result.value || '' };
  } catch (e) {
    console.warn('[file-extract] DOCX extraction failed', e);
    return { text: '' };
  }
}

export async function extractFileText(uri: string, mime?: string, name?: string): Promise<ExtractResult> {
  try {
    // For obvious text-like files, read as UTF-8 directly
    const lowerMime = (mime || '').toLowerCase();
    const isTextLike = lowerMime.startsWith('text/') || ['application/json', 'application/xml', 'application/xhtml+xml', 'application/x-yaml', 'application/yaml', 'application/javascript'].includes(lowerMime);
    if (isTextLike) {
      const content = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
      return { text: content };
    }

    // PDF
    if (isPdf(mime, name)) {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const binary = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      return extractPdf(binary);
    }

    // DOCX
    if (isDocx(mime, name)) {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const binary = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      return extractDocx(binary.buffer);
    }

    return { text: '' };
  } catch (e) {
    console.warn('[file-extract] extraction error', e);
    return { text: '' };
  }
}
