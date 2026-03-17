/**
 * Python Integration Types
 * 
 * These types define the contract between the React dashboard
 * and the external Python server. The Python server must implement
 * endpoints that accept/return data matching these types.
 */

export interface PythonServerConfig {
  url: string;
  pollingInterval: number; // ms
  enabled: boolean;
}

export type PythonConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/** Data the Python server can push to the dashboard */
export interface PythonIncomingData {
  officers?: PythonOfficerUpdate[];
  transcripts?: PythonTranscriptEntry[];
  alerts?: PythonAlertEntry[];
  mapMarkers?: PythonMapMarker[];
  systemHealth?: {
    gps?: boolean;
    audio?: boolean;
    aiTranscription?: boolean;
  };
}

export interface PythonOfficerUpdate {
  id: string; // P1, P2, P3, P4
  heartRate?: number;
  position?: { x: number; y: number };
  status?: 'IN_FIELD' | 'ELEVATED_STRESS' | 'MAYDAY' | 'OFFLINE' | 'STANDBY';
  connectionQuality?: number;
  gpsConnected?: boolean;
  audioConnected?: boolean;
}

export interface PythonTranscriptEntry {
  officerId: string;
  text: string;
  isUrgent?: boolean;
  confidence?: number;
  keywords?: string[];
}

export interface PythonAlertEntry {
  type: 'GUNSHOT' | 'SHOUTING' | 'STRESS' | 'MAYDAY' | 'WEAPON' | 'SUSPICIOUS';
  description: string;
  confidence: number;
  source?: 'records' | 'model' | 'dispatch' | 'unknown';
  officerId?: string;
}

export interface PythonMapMarker {
  id: string;
  x: number;
  y: number;
  label: string;
  color?: string;
  type?: 'threat' | 'poi' | 'perimeter';
}

/** Data the dashboard can send to the Python server */
export interface PythonOutgoingCommand {
  type: 'status_override' | 'alert_feedback' | 'incident_action' | 'custom';
  payload: Record<string, unknown>;
  timestamp: string;
}

/** Response from the Python /status endpoint */
export interface PythonStatusResponse {
  status: 'ok' | 'error';
  server_name?: string;
  version?: string;
  capabilities?: string[];
  uptime_seconds?: number;
}
