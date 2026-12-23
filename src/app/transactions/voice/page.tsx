'use client';

import { VoiceTransactionChatView, startIndonesianSpeech } from '@/features/receipt';

export default function VoiceTransactionPage() {
  return <VoiceTransactionChatView startVoice={startIndonesianSpeech} />;
}
