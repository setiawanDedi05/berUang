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

export async function startIndonesianSpeech(callbacks: VoiceSpeechCallbacks): Promise<() => void> {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition) throw new Error('Browser ini belum menyediakan pengenalan suara. Coba Chrome versi terbaru.');

  let processLocally = false;
  if ('processLocally' in Recognition.prototype && Recognition.available && Recognition.install) {
    try {
      const options: LocalSpeechOptions = { langs: ['id-ID'], processLocally: true };
      let availability = await Recognition.available(options);
      if (availability === 'downloadable') {
        callbacks.onStatus('Menyiapkan paket bahasa Indonesia di perangkat...');
        const installed = await Recognition.install(options);
        availability = installed ? await Recognition.available(options) : 'unavailable';
      }
      processLocally = availability === 'available';
    } catch {
      processLocally = false;
    }
  }

  const recognition = new Recognition();
  recognition.lang = 'id-ID';
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  if ('processLocally' in recognition) recognition.processLocally = processLocally;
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
  callbacks.onStatus(processLocally
    ? 'Pengenalan suara berjalan di perangkat. Ucapkan item, lalu tekan mikrofon lagi untuk selesai.'
    : 'Browser memakai layanan pengenalan suara online; audio dapat dikirim untuk transkripsi. Ucapkan item, lalu tekan mikrofon lagi untuk selesai.');
  try {
    recognition.start();
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
      throw new Error('Izin mikrofon ditolak. Izinkan mikrofon untuk browser dan situs ini di pengaturan Android.');
    }
    throw cause;
  }
  return () => recognition.stop();
}
