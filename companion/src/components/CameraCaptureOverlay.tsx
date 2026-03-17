import { Camera, LoaderCircle, TriangleAlert, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCompanionSession } from '../context/CompanionSessionContext';

const IOS_GUM_FALLBACK_HINTS = ['avvideocapturesource', 'notallowederror', 'notfounderror'];
const PREVIEW_READY_TIMEOUT_MS = 1800;

export function CameraCaptureOverlay() {
  const { captureRequested, dismissCaptureRequest, uploadIdScanPhoto, idScanBusy, idScanError } = useCompanionSession();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewTimeoutRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [livePreviewAvailable, setLivePreviewAvailable] = useState(false);
  const [manualStartRequired, setManualStartRequired] = useState(false);
  const [previewStarting, setPreviewStarting] = useState(false);

  const clearPreviewTimeout = () => {
    if (previewTimeoutRef.current) {
      window.clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }
  };

  const stopCameraStream = () => {
    clearPreviewTimeout();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const verifyPreviewReadiness = (source: 'autoplay' | 'manual') => {
    clearPreviewTimeout();
    previewTimeoutRef.current = window.setTimeout(() => {
      const video = videoRef.current;
      const hasPixels = Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);

      if (!hasPixels) {
        console.warn('[CameraCaptureOverlay] Video stream started but preview has no frames yet', {
          source,
          readyState: video?.readyState,
          videoWidth: video?.videoWidth,
          videoHeight: video?.videoHeight,
        });
        setLivePreviewAvailable(false);
        setManualStartRequired(true);
        setCameraError('Camera is on but preview did not start. Tap “Start preview” below or use the fallback camera picker.');
        return;
      }

      setLivePreviewAvailable(true);
      setManualStartRequired(false);
      setCameraError(null);
    }, PREVIEW_READY_TIMEOUT_MS);
  };

  const attemptVideoPlay = async (source: 'autoplay' | 'manual') => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;

    setPreviewStarting(true);
    try {
      video.srcObject = streamRef.current;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', 'true');

      await video.play();
      console.info('[CameraCaptureOverlay] video.play() succeeded', { source });
      verifyPreviewReadiness(source);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Playback blocked';
      console.warn('[CameraCaptureOverlay] video.play() failed', { source, error });
      setLivePreviewAvailable(false);
      setManualStartRequired(true);
      setCameraError(`Unable to start live preview automatically (${message}). Tap “Start preview” or use the fallback camera picker.`);
    } finally {
      setPreviewStarting(false);
    }
  };

  useEffect(() => {
    if (!captureRequested) {
      stopCameraStream();
      setCameraError(null);
      setLivePreviewAvailable(false);
      setManualStartRequired(false);
      setPreviewStarting(false);
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        setCameraError(null);
        setLivePreviewAvailable(false);
        setManualStartRequired(false);

        await attemptVideoPlay('autoplay');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to access camera';
        const normalized = message.toLowerCase();
        const isKnownFallbackCase = IOS_GUM_FALLBACK_HINTS.some((hint) => normalized.includes(hint));

        console.warn('[CameraCaptureOverlay] getUserMedia failed', { error });

        setCameraError(
          isKnownFallbackCase
            ? `${message}. Use the fallback camera picker below.`
            : `${message}. Camera preview could not start. You can continue with the fallback camera picker below.`,
        );
        setLivePreviewAvailable(false);
        setManualStartRequired(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [captureRequested]);

  if (!captureRequested) return null;

  const handleClose = () => {
    if (idScanBusy) return;
    dismissCaptureRequest();
  };

  const handleManualStart = async () => {
    await attemptVideoPlay('manual');
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !livePreviewAvailable) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Camera capture context unavailable');
      return;
    }

    context.drawImage(video, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      setCameraError('Failed to capture frame');
      return;
    }

    const file = new File([blob], `id-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
    await uploadIdScanPhoto(file);
  };

  const handleFallbackPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await uploadIdScanPhoto(file);
    } finally {
      event.target.value = '';
    }
  };

  const showFallbackPicker = !livePreviewAvailable;

  return (
    <div className="camera-overlay" role="dialog" aria-modal="true" aria-label="ID scan capture">
      <button className="camera-overlay__close" type="button" onClick={handleClose} aria-label="Close capture overlay">
        <X size={22} />
      </button>

      <div className="camera-overlay__hud">
        <p className="camera-overlay__eyebrow">Bodycam capture requested</p>
        <h2>Photograph the ID document</h2>
        <p>Place the full ID inside the frame, hold steady, then capture.</p>
      </div>

      <div className="camera-overlay__viewport">
        <video ref={videoRef} autoPlay playsInline muted className="camera-overlay__video" />
        {livePreviewAvailable ? <div className="camera-overlay__frame" /> : null}

        {!livePreviewAvailable ? (
          <div className="live-empty camera-overlay__live-empty">
            <span className="live-panel__icon"><Camera size={26} /></span>
            <p>{manualStartRequired ? 'Preview is ready to start. Tap the button below.' : 'Starting camera preview…'}</p>
            {manualStartRequired ? (
              <button
                className="camera-overlay__manual-start"
                type="button"
                onClick={() => { void handleManualStart(); }}
                disabled={previewStarting || idScanBusy}
              >
                {previewStarting ? <LoaderCircle size={18} className="spin" /> : <Camera size={18} />}
                <span>{previewStarting ? 'Starting…' : 'Start preview'}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {(cameraError || idScanError) && (
        <div className="camera-overlay__error">
          <TriangleAlert size={18} />
          <span>{cameraError || idScanError}</span>
        </div>
      )}

      {showFallbackPicker ? (
        <div className="camera-overlay__actions" style={{ marginTop: 8 }}>
          <label className="camera-overlay__capture" style={{ cursor: idScanBusy ? 'not-allowed' : 'pointer', opacity: idScanBusy ? 0.7 : 1 }}>
            {idScanBusy ? <LoaderCircle size={20} className="spin" /> : <Upload size={20} />}
            <span>{idScanBusy ? 'Uploading…' : 'Open Camera & Take Photo'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                void handleFallbackPick(event);
              }}
              disabled={idScanBusy}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      ) : null}

      <div className="camera-overlay__actions">
        <button className="camera-overlay__ghost" type="button" onClick={handleClose} disabled={idScanBusy}>Cancel</button>
        <button className="camera-overlay__capture" type="button" onClick={() => { void handleCapture(); }} disabled={idScanBusy || !!cameraError || !livePreviewAvailable}>
          {idScanBusy ? <LoaderCircle size={20} className="spin" /> : <Camera size={20} />}
          <span>{idScanBusy ? 'Uploading…' : 'Capture ID'}</span>
        </button>
      </div>
      <canvas ref={canvasRef} hidden />
    </div>
  );
}
