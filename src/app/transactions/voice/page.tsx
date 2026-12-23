'use client';

import { VoiceTransactionChatView, startLocalIndonesianSpeech } from '@/features/receipt';

export default function VoiceTransactionPage() {
  return <VoiceTransactionChatView startVoice={startLocalIndonesianSpeech} />;
}
