'use client';

import { ReceiptChatView, readReceiptImage } from '@/features/receipt';

export default function ReceiptTransactionPage() {
  return <ReceiptChatView readImage={readReceiptImage} />;
}
