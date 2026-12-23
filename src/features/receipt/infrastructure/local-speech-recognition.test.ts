import { afterEach, describe, expect, it, vi } from 'vitest';
import { startIndonesianSpeech } from './local-speech-recognition';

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

class LegacyBrowserRecognition extends EventTarget {
  static latest: LegacyBrowserRecognition | null = null;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onresult: ((event: { resultIndex: number; results: { length: number; 0: { transcript: string } }[] }) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  constructor() {
    super();
    LegacyBrowserRecognition.latest = this;
  }
}

Object.defineProperty(FakeRecognition.prototype, 'processLocally', { value: false, writable: true });

afterEach(() => {
  window.SpeechRecognition = previousSpeechRecognition;
  window.webkitSpeechRecognition = previousWebkitSpeechRecognition;
  FakeRecognition.latest = null;
  LegacyBrowserRecognition.latest = null;
  vi.restoreAllMocks();
});

describe('Indonesian speech recognition', () => {
  it('uses on-device recognition when the local language pack is available', async () => {
    FakeRecognition.available.mockResolvedValue('available');
    window.SpeechRecognition = FakeRecognition as unknown as Window['SpeechRecognition'];
    const transcript = vi.fn();
    const end = vi.fn();

    const stop = await startIndonesianSpeech({ onTranscript: transcript, onStatus: vi.fn(), onError: vi.fn(), onEnd: end });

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

  it('falls back to browser recognition when local speech is unavailable', async () => {
    FakeRecognition.available.mockResolvedValue('unavailable');
    window.SpeechRecognition = FakeRecognition as unknown as Window['SpeechRecognition'];
    const transcript = vi.fn();
    const status = vi.fn();

    const stop = await startIndonesianSpeech({ onTranscript: transcript, onStatus: status, onError: vi.fn(), onEnd: vi.fn() });
    const instance = FakeRecognition.latest!;

    expect(instance.processLocally).toBe(false);
    expect(instance.start).toHaveBeenCalledOnce();
    expect(status).toHaveBeenCalledWith(expect.stringContaining('audio dapat dikirim'));
    instance.onresult?.({ resultIndex: 0, results: [{ length: 1, 0: { transcript: 'Produk A lima ribu dari Makan' } }] });
    stop();
    instance.onend?.();
    expect(transcript).toHaveBeenCalledWith('Produk A lima ribu dari Makan');
  });

  it('supports browsers without local-processing APIs using standard speech recognition', async () => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = LegacyBrowserRecognition as unknown as Window['webkitSpeechRecognition'];
    const status = vi.fn();
    const transcript = vi.fn();
    const end = vi.fn();

    const stop = await startIndonesianSpeech({ onTranscript: transcript, onStatus: status, onError: vi.fn(), onEnd: end });
    const instance = LegacyBrowserRecognition.latest!;
    expect(instance.start).toHaveBeenCalledOnce();
    expect(status).toHaveBeenCalledWith(expect.stringContaining('audio dapat dikirim'));
    instance.onresult?.({ resultIndex: 0, results: [{ length: 1, 0: { transcript: 'Produk B sepuluh ribu dari Primer' } }] });
    stop();
    instance.onend?.();
    expect(transcript).toHaveBeenCalledWith('Produk B sepuluh ribu dari Primer');
    expect(end).toHaveBeenCalledOnce();
  });

  it('shows a clear error when the browser has no speech recognition API', async () => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;

    await expect(startIndonesianSpeech({ onTranscript: vi.fn(), onStatus: vi.fn(), onError: vi.fn(), onEnd: vi.fn() }))
      .rejects.toThrow('Browser ini belum menyediakan pengenalan suara. Coba Chrome versi terbaru.');
  });
});
