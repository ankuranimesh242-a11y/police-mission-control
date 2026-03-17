export type HandsfreeState = 'idle' | 'listening' | 'triggered' | 'transmitting' | 'ended' | 'error';

export interface HandsfreeConfig {
  startPhrase: string;
  endPhrase: string;
}

export interface HandsfreeStatus {
  state: HandsfreeState;
  listening: boolean;
  transmitting: boolean;
  last_transcript: string;
  last_heard_at: string | null;
  last_state_change_at: string | null;
  error: string | null;
  started_at: string | null;
  stopped_at: string | null;
  audio_level: number;
  startPhrase?: string;
  endPhrase?: string;
  updated_at?: string;
}

export interface HandsfreeEvent {
  type: 'status';
  payload: HandsfreeStatus;
  ts: string;
}
