export interface VoiceSpeechCallbacks {
  onTranscript: (text: string) => void;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export type StartLocalVoice = (callbacks: VoiceSpeechCallbacks) => Promise<() => void>;
