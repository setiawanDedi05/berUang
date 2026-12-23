import { afterEach, describe, expect, it, vi } from 'vitest';
import { startLocalIndonesianSpeech } from './local-speech-recognition';

const previousSpeechRecognition = window.SpeechRecognition;
const previousWebkitSpeechRecognition = window.webkitSpeechRecognition;

class FakeRecognition extends EventTarget {
  static latest: FakeRecognition | null = null;
  static available = vi.fn<(...args: unknown[]) => Promise<'available' | 'downloadable' | 'unavailable'>>();
  static install = vi.fn<(...args: unknown[]) => Promise<boolean>>();
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  processLocally = false;
  onresult: ((event: { resultIndex: number; results: { length: number; 0: { transcript: string } }[] }) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  constructor() {
    super();
    FakeRecognition.latest = this;
  }
}

Object.defineProperty(FakeRecognition.prototype, 'processLocally', { value: false, writable: true });

afterEach(() => {
  window.SpeechRecognition = previousSpeechRecognition;
  window.webkitSpeechRecognition = previousWebkitSpeechRecognition;
  FakeRecognition.latest = null;
  vi.restoreAllMocks();
});

describe('local Indonesian speech recognition', () => {
  it('requires on-device support and starts with local processing enabled', async () => {
    FakeRecognition.available.mockResolvedValue('available');
    window.SpeechRecognition = FakeRecognition as unknown as Window['SpeechRecognition'];
    const transcript = vi.fn();
    const end = vi.fn();

    const stop = await startLocalIndonesianSpeech({ onTranscript: transcript, onStatus: vi.fn(), onError: vi.fn(), onEnd: end });

    const instance = FakeRecognition.latest!;
    expect(instance.processLocally).toBe(true);
    expect(instance.lang).toBe('id-ID');
    expect(instance.continuous).toBe(true);
    expect(instance.start).toHaveBeenCalledOnce();
    instance.onresult?.({ resultIndex: 0, results: [{ length: 1, 0: { transcript: 'Indomie sepuluh ribu dari budget makan' } }] });
    expect(transcript).not.toHaveBeenCalled();
    stop();
    expect(instance.stop).toHaveBeenCalledOnce();
    instance.onend?.();
    expect(transcript).toHaveBeenCalledWith('Indomie sepuluh ribu dari budget makan');
    expect(end).toHaveBeenCalledOnce();
  });

  it('does not start a server-based recognizer when local speech is unavailable', async () => {
    FakeRecognition.available.mockResolvedValue('unavailable');
    window.SpeechRecognition = FakeRecognition as unknown as Window['SpeechRecognition'];

    await expect(startLocalIndonesianSpeech({ onTranscript: vi.fn(), onStatus: vi.fn(), onError: vi.fn(), onEnd: vi.fn() }))
      .rejects.toThrow('Paket pengenalan suara lokal bahasa Indonesia belum tersedia.');
    expect(FakeRecognition.latest).toBeNull();
  });
});
