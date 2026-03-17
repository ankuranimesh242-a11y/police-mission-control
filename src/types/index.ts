export type OfficerStatus = 'IN_FIELD' | 'ELEVATED_STRESS' | 'MAYDAY' | 'OFFLINE' | 'STANDBY';
export type IncidentStatus = 'ACTIVE' | 'CONTAINED' | 'RESOLVED' | 'NONE';
export type AlertType = 'GUNSHOT' | 'SHOUTING' | 'STRESS' | 'MAYDAY' | 'WEAPON' | 'SUSPICIOUS';
export type AlertStatus = 'NEW' | 'ACKNOWLEDGED' | 'RESOLVED';
export type AlertSource = 'records' | 'model' | 'dispatch' | 'unknown';
export type FeedbackType = 'CORRECT' | 'FALSE_ALARM' | null;

export interface Officer {
  id: string;
  callsign: string;
  name: string;
  status: OfficerStatus;
  heartRate: number;
  heartRateHistory: number[];
  connectionQuality: number; // 0-4
  position: { x: number; y: number };
  positionHistory: { x: number; y: number }[];
  color: string;
  gpsConnected: boolean;
  audioConnected: boolean;
}

export interface TranscriptLine {
  id: string;
  timestamp: Date;
  officerId: string;
  text: string;
  isUrgent: boolean;
  confidence?: number;
  keywords: string[];
}

export interface Alert {
  id: string;
  timestamp: Date;
  type: AlertType;
  description: string;
  confidence: number;
  source: AlertSource;
  status: AlertStatus;
  officerId?: string;
  feedback: FeedbackType;
}

export interface Incident {
  id: string;
  name: string;
  location: string;
  status: IncidentStatus;
  startTime: Date | null;
  endTime: Date | null;
}

export interface SystemHealth {
  gps: boolean;
  audio: boolean;
  aiTranscription: boolean;
}
