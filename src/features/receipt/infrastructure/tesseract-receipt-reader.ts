'use client';

import { createWorker } from 'tesseract.js';
import { parseReceiptText, type ParsedReceipt } from '../application/parse-receipt-text';

export async function readReceiptImage(
  file: File,
  onProgress: (progress: number) => void,
): Promise<ParsedReceipt> {
  const worker = await createWorker('ind+eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text' && typeof message.progress === 'number') {
        onProgress(Math.min(100, Math.max(0, Math.round(message.progress * 100))));
      }
    },
  });
  try {
    const result = await worker.recognize(file);
    return parseReceiptText(result.data.text);
  } finally {
    await worker.terminate();
  }
}
