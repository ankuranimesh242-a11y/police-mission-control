import { pcmBytesToBase64, startPcm16Stream } from '@/lib/pcm16Stream';

export interface PcmChunkPayload {
  audioBase64: string;
  audio_chunk_base64: string;
  encoding: 'LINEAR16';
  mimeType: 'audio/l16';
  mime_type: 'audio/l16';
  sampleRateHz: number;
  sample_rate_hz: number;
  ts: string;
  chunkBytes: number;
  chunkSamples: number;
  chunkDurationMs: number;
}

export interface PcmCaptureController {
  stop: () => Promise<void>;
}

interface StartPcmCaptureOptions {
  deviceId?: string;
  targetSampleRate?: number;
  windowMs?: number;
  stepMs?: number;
  onChunk: (payload: PcmChunkPayload) => Promise<void> | void;
  onError?: (error: Error) => void;
}

export async function startPcm16Capture(options: StartPcmCaptureOptions): Promise<PcmCaptureController> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: options.deviceId ? { deviceId: { exact: options.deviceId } } : true,
  });

  let sendQueue = Promise.resolve();

  const controller = await startPcm16Stream({
    stream,
    targetSampleRateHz: options.targetSampleRate ?? 16_000,
    windowMs: options.windowMs ?? 1200,
    stepMs: options.stepMs ?? 300,
    onChunk: async ({ pcmBytes, sampleRateHz, sampleCount, durationMs }) => {
      const base64 = pcmBytesToBase64(pcmBytes);
      sendQueue = sendQueue
        .then(() => options.onChunk({
          audioBase64: base64,
          audio_chunk_base64: base64,
          encoding: 'LINEAR16',
          mimeType: 'audio/l16',
          mime_type: 'audio/l16',
          sampleRateHz: sampleRateHz,
          sample_rate_hz: sampleRateHz,
          ts: new Date().toISOString(),
          chunkBytes: pcmBytes.length,
          chunkSamples: sampleCount,
          chunkDurationMs: durationMs,
        }))
        .catch((err) => {
          if (options.onError) {
            options.onError(err instanceof Error ? err : new Error(String(err)));
          }
        });
      await sendQueue;
    },
    onError: options.onError,
  });

  return {
    stop: async () => {
      controller.stop();
      await sendQueue;
    },
  };
}
