'use client';

import type { VoiceSpeechCallbacks } from '../domain/voice-speech-port';

type SpeechPackStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface LocalSpeechOptions {
  langs: string[];
  processLocally: true;
}

interface SpeechResultLike {
  length: number;
  [index: number]: { transcript: string };
}

interface SpeechEventLike {
  resultIndex: number;
  results: SpeechResultLike[];
}

interface LocalSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface LocalSpeechRecognitionConstructor {
  new(): LocalSpeechRecognition;
  prototype: LocalSpeechRecognition;
  available?: (options: LocalSpeechOptions) => Promise<SpeechPackStatus>;
  install?: (options: LocalSpeechOptions) => Promise<boolean>;
}

declare global {
  interface Window {
    SpeechRecognition?: LocalSpeechRecognitionConstructor;
    webkitSpeechRecognition?: LocalSpeechRecognitionConstructor;
  }
}

export async function startLocalIndonesianSpeech(callbacks: VoiceSpeechCallbacks): Promise<() => void> {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition || !('processLocally' in Recognition.prototype) || !Recognition.available || !Recognition.install) {
    throw new Error('Peramban ini belum mendukung pengenalan suara lokal.');
  }

  const options: LocalSpeechOptions = { langs: ['id-ID'], processLocally: true };
  let availability = await Recognition.available(options);
  if (availability === 'downloadable') {
    callbacks.onStatus('Menyiapkan paket bahasa Indonesia di perangkat...');
    const installed = await Recognition.install(options);
    if (!installed) throw new Error('Paket suara Indonesia belum tersedia di perangkat.');
    availability = await Recognition.available(options);
  }
  if (availability !== 'available') {
    throw new Error('Paket pengenalan suara lokal bahasa Indonesia belum tersedia.');
  }

  const recognition = new Recognition();
  recognition.lang = 'id-ID';
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.processLocally = true;
  let transcript = '';
  recognition.onresult = (event) => {
    transcript = Array.from(event.results)
      .map((result) => result[0]?.transcript ?? '')
      .join(' ')
      .trim();
  };
  recognition.onerror = (event) => {
    const message = event.error === 'not-allowed'
      ? 'Izin mikrofon ditolak. Izinkan mikrofon di pengaturan peramban lalu coba lagi.'
      : 'Ucapan belum terbaca. Coba bicara lebih dekat ke mikrofon.';
    callbacks.onError(message);
  };
  recognition.onend = () => {
    if (transcript) callbacks.onTranscript(transcript);
    callbacks.onEnd();
  };
  callbacks.onStatus('Silakan ucapkan item beserta nominal dan budgetnya, lalu tekan mikrofon lagi untuk selesai.');
  recognition.start();
  return () => recognition.stop();
}
