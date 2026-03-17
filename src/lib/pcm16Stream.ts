export interface Pcm16Chunk {
  pcmBytes: Uint8Array;
  sampleRateHz: number;
  channels: number;
  sampleCount: number;
  durationMs: number;
}

export interface StartPcm16StreamOptions {
  stream: MediaStream;
  targetSampleRateHz?: number;
  windowMs?: number;
  stepMs?: number;
  onChunk: (chunk: Pcm16Chunk) => void | Promise<void>;
  onError?: (error: Error) => void;
}

export interface Pcm16StreamController {
  stop: () => void;
}

const DEFAULT_SAMPLE_RATE = 16_000;
const DEFAULT_WINDOW_MS = 1200;
const DEFAULT_STEP_MS = 300;

function floatToInt16Sample(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!input.length || fromRate <= 0 || toRate <= 0) return new Float32Array();
  if (fromRate === toRate) return input;

  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const sourceIndex = i * ratio;
    const index0 = Math.floor(sourceIndex);
    const index1 = Math.min(index0 + 1, input.length - 1);
    const frac = sourceIndex - index0;
    out[i] = input[index0] + ((input[index1] - input[index0]) * frac);
  }

  return out;
}

function int16ToBytes(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i];
    bytes[i * 2] = value & 0xff;
    bytes[(i * 2) + 1] = (value >> 8) & 0xff;
  }
  return bytes;
}

function concatFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Float32Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    output.set(chunk, offset);
    offset += chunk.length;
  });
  return output;
}

export function pcmBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const part = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...part);
  }
  return btoa(binary);
}

export async function startPcm16Stream(options: StartPcm16StreamOptions): Promise<Pcm16StreamController> {
  const targetSampleRateHz = options.targetSampleRateHz ?? DEFAULT_SAMPLE_RATE;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const stepMs = options.stepMs ?? DEFAULT_STEP_MS;
  const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('WebAudio is unavailable in this browser.');
  }

  const context = new AudioCtx();
  await context.resume();

  const source = context.createMediaStreamSource(options.stream);
  const processor = context.createScriptProcessor(4096, 1, 1);

  const targetSamplesPerWindow = Math.max(1, Math.round((targetSampleRateHz * windowMs) / 1000));
  const targetSamplesPerStep = Math.max(1, Math.round((targetSampleRateHz * stepMs) / 1000));

  let pending = new Float32Array();
  let stopping = false;
  let chain = Promise.resolve();

  const emitChunks = (resampled: Float32Array) => {
    if (resampled.length === 0) return;

    const merged = new Float32Array(pending.length + resampled.length);
    merged.set(pending, 0);
    merged.set(resampled, pending.length);

    let offset = 0;
    while (offset + targetSamplesPerWindow <= merged.length) {
      const slice = merged.subarray(offset, offset + targetSamplesPerWindow);
      const int16 = new Int16Array(slice.length);
      for (let i = 0; i < slice.length; i += 1) {
        int16[i] = floatToInt16Sample(slice[i]);
      }
      const pcmBytes = int16ToBytes(int16);
      chain = chain
        .then(() => options.onChunk({
          pcmBytes,
          sampleRateHz: targetSampleRateHz,
          channels: 1,
          sampleCount: slice.length,
          durationMs: Math.round((slice.length / targetSampleRateHz) * 1000),
        }))
        .catch((err) => {
          if (options.onError) {
            options.onError(err instanceof Error ? err : new Error('PCM chunk callback failed'));
          }
        });
      offset += targetSamplesPerStep;
    }

    pending = merged.subarray(offset);
  };

  processor.onaudioprocess = (event) => {
    if (stopping) return;
    try {
      const input = event.inputBuffer.getChannelData(0);
      const mono = new Float32Array(input);
      const resampled = resampleLinear(mono, context.sampleRate, targetSampleRateHz);
      emitChunks(resampled);
    } catch (err) {
      if (options.onError) {
        options.onError(err instanceof Error ? err : new Error('PCM audio processing failed'));
      }
    }
  };

  const muteNode = context.createGain();
  muteNode.gain.value = 0;

  source.connect(processor);
  processor.connect(muteNode);
  muteNode.connect(context.destination);

  return {
    stop: () => {
      if (stopping) return;
      stopping = true;
      try {
        source.disconnect();
      } catch {
        // no-op
      }
      try {
        processor.disconnect();
      } catch {
        // no-op
      }
      processor.onaudioprocess = null;
      void context.close();
    },
  };
}
