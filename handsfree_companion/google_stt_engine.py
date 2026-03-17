from __future__ import annotations

import base64
import binascii
import logging
import os
from dataclasses import asdict, dataclass
from typing import Any

logger = logging.getLogger(__name__)

DEFAULT_LANGUAGES = ("en-US",)


@dataclass
class STTError:
    code: str
    message: str
    retryable: bool = False
    details: dict[str, Any] | None = None


@dataclass
class STTResult:
    ok: bool
    provider: str
    transcript: str = ""
    language: str | None = None
    confidence: float | None = None
    error: STTError | None = None

    def as_payload(self) -> dict[str, Any]:
        payload = asdict(self)
        if self.error is None:
            payload["error"] = None
        return payload


class GoogleSTTEngine:
    """Chunk-level Google Speech-to-Text v2 helper, designed for easy upgrade to streaming."""

    def __init__(self) -> None:
        self._api_key_env = "GOOGLE_CLOUD_SPEECH_API_KEY"
        self._project_env = "GOOGLE_CLOUD_PROJECT"
        self._location_env = "GOOGLE_CLOUD_SPEECH_LOCATION"
        self._recognizer_env = "GOOGLE_CLOUD_SPEECH_RECOGNIZER"
        self._model_env = "GOOGLE_CLOUD_SPEECH_MODEL"
        self._auth_mode_env = "GOOGLE_CLOUD_SPEECH_AUTH_MODE"  # adc|api_key|auto

        self._client: Any | None = None
        self._cloud_speech: Any | None = None
        self._client_auth_mode: str | None = None
        self._init_error: STTError | None = None
        self._last_error: STTError | None = None

    def status_payload(self) -> dict[str, Any]:
        project = (os.getenv(self._project_env) or "").strip() or None
        auth_mode = self._requested_auth_mode()
        creds_path = (os.getenv("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
        credentials_source = "adc+service_account_json" if creds_path else "gcloud_adc"

        ok = bool(project)
        if not ok:
            message = (
                "STT misconfigured: GOOGLE_CLOUD_PROJECT is missing. "
                "Set GOOGLE_APPLICATION_CREDENTIALS + GOOGLE_CLOUD_PROJECT and restart API."
            )
        else:
            message = f"Google STT ready (project: {project})."

        last_error = asdict(self._last_error) if self._last_error else None
        return {
            "provider": "google_speech_v2",
            "stt_provider": "google_speech_v2",
            "auth_mode": auth_mode,
            "project_id": project,
            "project_id_present": bool(project),
            "credentials_source": credentials_source,
            "last_error": last_error,
            "last_stt_error": last_error,
            "ok": ok,
            "message": message,
        }

    def transcribe_base64_chunk(
        self,
        audio_base64: str,
        *,
        mime_type: str | None = None,
        encoding: str | None = None,
        sample_rate_hz: int | None = None,
        language_hints: list[str] | None = None,
    ) -> dict[str, Any]:
        audio_result = self._decode_base64_audio(audio_base64)
        if audio_result["error"] is not None:
            return STTResult(
                ok=False,
                provider="google_speech_v2",
                error=audio_result["error"],
            ).as_payload()

        return self.transcribe_chunk(
            audio_result["audio_bytes"],
            mime_type=mime_type,
            encoding=encoding,
            sample_rate_hz=sample_rate_hz,
            language_hints=language_hints,
        )

    def transcribe_chunk(
        self,
        audio_bytes: bytes,
        *,
        mime_type: str | None = None,
        encoding: str | None = None,
        sample_rate_hz: int | None = None,
        language_hints: list[str] | None = None,
    ) -> dict[str, Any]:
        if not audio_bytes:
            return STTResult(
                ok=False,
                provider="google_speech_v2",
                error=STTError(code="bad_audio", message="Audio payload is empty."),
            ).as_payload()

        request_payload = {
            "mime_type": mime_type,
            "encoding": encoding,
            "sample_rate_hz": sample_rate_hz,
            "language_hints": language_hints,
        }

        client_bundle = self._client_bundle()
        if client_bundle["error"] is not None:
            self._last_error = client_bundle["error"]
            return STTResult(
                ok=False,
                provider="google_speech_v2",
                error=client_bundle["error"],
            ).as_payload()

        recognize_response = self._recognize_with_client(
            client=client_bundle["client"],
            cloud_speech=client_bundle["cloud_speech"],
            audio_bytes=audio_bytes,
            **request_payload,
        )

        # API-key auth can initialize but then fail with IAM-gated recognize calls.
        # If that happens, log and retry exactly once with ADC.
        if (
            recognize_response["error"] is not None
            and self._client_auth_mode == "api_key"
            and recognize_response["error"].code in {"consumer_invalid", "permission_denied", "unauthenticated"}
        ):
            logger.warning(
                "Google STT v2 API-key mode failed at recognize (%s). Falling back to ADC.",
                recognize_response["error"].code,
            )
            self._client = None
            self._cloud_speech = None
            self._client_auth_mode = None
            self._init_error = None

            adc_bundle = self._client_bundle(force_auth_mode="adc")
            if adc_bundle["error"] is None:
                recognize_response = self._recognize_with_client(
                    client=adc_bundle["client"],
                    cloud_speech=adc_bundle["cloud_speech"],
                    audio_bytes=audio_bytes,
                    **request_payload,
                )

        if recognize_response["error"] is not None:
            self._last_error = recognize_response["error"]
            return STTResult(
                ok=False,
                provider="google_speech_v2",
                error=recognize_response["error"],
            ).as_payload()

        response = recognize_response["response"]
        transcript_parts: list[str] = []
        language: str | None = None
        confidences: list[float] = []
        for result in getattr(response, "results", []) or []:
            if language is None:
                language = getattr(result, "language_code", None)
            alternatives = list(getattr(result, "alternatives", []) or [])
            if not alternatives:
                continue
            best = alternatives[0]
            text = (getattr(best, "transcript", "") or "").strip()
            if text:
                transcript_parts.append(text)
            confidence = getattr(best, "confidence", None)
            if confidence is not None:
                try:
                    confidences.append(float(confidence))
                except (TypeError, ValueError):
                    pass

        transcript = " ".join(part for part in transcript_parts if part).strip()
        if not transcript:
            self._last_error = STTError(
                code="no_transcript",
                message="Google Speech-to-Text returned no transcript for this audio chunk.",
            )
            return STTResult(
                ok=False,
                provider="google_speech_v2",
                error=self._last_error,
            ).as_payload()

        confidence: float | None = None
        if confidences:
            confidence = sum(confidences) / len(confidences)

        self._last_error = None
        return STTResult(
            ok=True,
            provider="google_speech_v2",
            transcript=transcript,
            language=language,
            confidence=confidence,
        ).as_payload()

    def _decode_base64_audio(self, audio_base64: str) -> dict[str, Any]:
        raw = (audio_base64 or "").strip()
        if not raw:
            return {
                "audio_bytes": b"",
                "error": STTError(code="bad_payload", message="audioBase64/audio_chunk_base64 is required."),
            }
        if raw.startswith("data:") and "," in raw:
            raw = raw.split(",", 1)[1]

        try:
            return {"audio_bytes": base64.b64decode(raw, validate=True), "error": None}
        except (binascii.Error, ValueError):
            return {
                "audio_bytes": b"",
                "error": STTError(code="bad_audio", message="Invalid base64 audio payload."),
            }

    def _recognize_with_client(
        self,
        *,
        client: Any,
        cloud_speech: Any,
        audio_bytes: bytes,
        mime_type: str | None,
        encoding: str | None,
        sample_rate_hz: int | None,
        language_hints: list[str] | None,
    ) -> dict[str, Any]:
        request = cloud_speech.RecognizeRequest(
            recognizer=self._recognizer_path(),
            config=self._recognition_config(
                cloud_speech=cloud_speech,
                mime_type=mime_type,
                encoding=encoding,
                sample_rate_hz=sample_rate_hz,
                language_hints=language_hints,
            ),
            content=audio_bytes,
        )

        try:
            response = client.recognize(request=request, timeout=15.0)
            return {"response": response, "error": None}
        except Exception as exc:
            logger.exception("Google STT recognize call failed")
            return {"response": None, "error": self._classify_recognize_error(exc)}

    def _classify_recognize_error(self, exc: Exception) -> STTError:
        raw_message = str(exc)
        upper_message = raw_message.upper()
        details = {
            "exception_type": exc.__class__.__name__,
            "raw": raw_message,
            "auth_mode": self._client_auth_mode,
        }
        retryable = True
        code = "provider_call_failed"
        if "FAILED TO TRANSCODE AUDIO" in upper_message or "ENSURE AUDIO FILE IS VALID" in upper_message:
            code = "bad_audio"
            retryable = False
        elif "INVALID_ARGUMENT" in upper_message and ("AUDIO" in upper_message or "TRANSCODE" in upper_message):
            code = "bad_audio"
            retryable = False
        elif "INVALID_ARGUMENT" in upper_message:
            code = "bad_payload"
            retryable = False
        elif "CONSUMER_INVALID" in upper_message:
            code = "consumer_invalid"
            retryable = False
        elif "IAM_PERMISSION_DENIED" in upper_message or "PERMISSION_DENIED" in upper_message:
            code = "permission_denied"
            retryable = False
        elif "UNAUTHENTICATED" in upper_message:
            code = "unauthenticated"
            retryable = False

        return STTError(
            code=code,
            message=f"Google Speech-to-Text request failed: {raw_message}",
            retryable=retryable,
            details=details,
        )

    def _requested_auth_mode(self) -> str:
        raw = (os.getenv(self._auth_mode_env) or "").strip().lower()
        if raw in {"adc", "api_key"}:
            return raw
        return "adc"

    def _client_bundle(self, *, force_auth_mode: str | None = None) -> dict[str, Any]:
        project = (os.getenv(self._project_env) or "").strip()
        if not project:
            return {
                "client": None,
                "cloud_speech": None,
                "error": STTError(
                    code="missing_project",
                    message=(
                        f"{self._project_env} is not set; Google STT v2 requires a real GCP project id "
                        "for recognizer path + IAM credentials."
                    ),
                ),
            }

        if self._client is not None and self._cloud_speech is not None:
            return {"client": self._client, "cloud_speech": self._cloud_speech, "error": None}

        if self._init_error is not None:
            return {"client": None, "cloud_speech": None, "error": self._init_error}

        requested_mode = force_auth_mode or self._requested_auth_mode()

        if requested_mode == "api_key":
            api_result = self._build_api_key_client()
            if api_result["error"] is None:
                logger.info("Google STT v2 initialized in API-key mode (explicit request).")
                return api_result
            logger.warning("Explicit API-key mode requested but init failed; falling back to ADC: %s", api_result["error"])

        adc_result = self._build_adc_client()
        if adc_result["error"] is None:
            return adc_result

        if requested_mode != "api_key":
            # If someone really wants a key, they can opt into it via GOOGLE_CLOUD_SPEECH_AUTH_MODE=api_key.
            # In default mode we do not silently prefer key auth.
            api_fallback = self._build_api_key_client()
            if api_fallback["error"] is None:
                logger.warning(
                    "ADC init failed; temporarily using API-key mode. "
                    "If recognizer calls fail with IAM permissions, set up ADC and/or set auth mode to adc."
                )
                return api_fallback

        self._init_error = STTError(
            code="auth_unavailable",
            message=(
                "Google STT v2 auth unavailable. Run `gcloud auth application-default login` "
                "or provide GOOGLE_APPLICATION_CREDENTIALS service-account JSON."
            ),
            details={
                "adc_error": adc_result["error"],
                "api_key_present": bool((os.getenv(self._api_key_env) or "").strip()),
                "requested_auth_mode": requested_mode,
            },
        )
        return {"client": None, "cloud_speech": None, "error": self._init_error}

    def _build_adc_client(self) -> dict[str, Any]:
        try:
            import google.auth
            from google.cloud import speech_v2
            from google.cloud.speech_v2.types import cloud_speech

            creds, discovered_project = google.auth.default(
                scopes=["https://www.googleapis.com/auth/cloud-platform"],
            )
            if discovered_project and not os.getenv(self._project_env):
                os.environ[self._project_env] = discovered_project

            self._client = speech_v2.SpeechClient(credentials=creds, transport="rest")
            self._cloud_speech = cloud_speech
            self._client_auth_mode = "adc"
            return {"client": self._client, "cloud_speech": self._cloud_speech, "error": None}
        except Exception as exc:
            logger.warning("ADC init failed for Google STT v2: %s", exc)
            return {"client": None, "cloud_speech": None, "error": str(exc)}

    def _build_api_key_client(self) -> dict[str, Any]:
        api_key = (os.getenv(self._api_key_env) or "").strip()
        if not api_key:
            return {"client": None, "cloud_speech": None, "error": "api_key_missing"}

        try:
            from google.api_core.client_options import ClientOptions
            from google.cloud import speech_v2
            from google.cloud.speech_v2.types import cloud_speech

            client_options = ClientOptions(api_key=api_key)
            self._client = speech_v2.SpeechClient(client_options=client_options, transport="rest")
            self._cloud_speech = cloud_speech
            self._client_auth_mode = "api_key"
            return {"client": self._client, "cloud_speech": self._cloud_speech, "error": None}
        except Exception as exc:
            logger.warning("API-key init failed for Google STT v2: %s", exc)
            return {"client": None, "cloud_speech": None, "error": str(exc)}

    def _recognizer_path(self) -> str:
        project = (os.getenv(self._project_env) or "").strip()
        location = (os.getenv(self._location_env) or "global").strip() or "global"
        recognizer = (os.getenv(self._recognizer_env) or "_").strip() or "_"

        if recognizer.startswith("projects/"):
            return recognizer

        if not project:
            project = "_"

        return f"projects/{project}/locations/{location}/recognizers/{recognizer}"

    def _recognition_config(
        self,
        *,
        cloud_speech: Any,
        mime_type: str | None,
        encoding: str | None,
        sample_rate_hz: int | None,
        language_hints: list[str] | None,
    ) -> Any:
        language_codes = [code.strip() for code in (language_hints or []) if isinstance(code, str) and code.strip()]
        if not language_codes:
            language_codes = list(DEFAULT_LANGUAGES)

        selected_encoding = self._normalize_encoding(encoding=encoding, mime_type=mime_type) or "LINEAR16"
        model = (os.getenv(self._model_env) or "latest_short").strip() or "latest_short"
        rate = int(sample_rate_hz) if sample_rate_hz and sample_rate_hz > 0 else 16_000

        if selected_encoding in {"LINEAR16", "WEBM_OPUS"}:
            enum_value = getattr(cloud_speech.ExplicitDecodingConfig.AudioEncoding, selected_encoding, None)
            if enum_value is not None:
                return cloud_speech.RecognitionConfig(
                    explicit_decoding_config=cloud_speech.ExplicitDecodingConfig(
                        encoding=enum_value,
                        sample_rate_hertz=rate,
                        audio_channel_count=1,
                    ),
                    language_codes=language_codes,
                    model=model,
                )

        return cloud_speech.RecognitionConfig(
            auto_decoding_config=cloud_speech.AutoDetectDecodingConfig(),
            language_codes=language_codes,
            model=model,
        )

    def _normalize_encoding(self, *, encoding: str | None, mime_type: str | None) -> str | None:
        raw = (encoding or "").strip().upper()
        if raw in {"LINEAR16", "PCM16", "PCM_S16LE"}:
            return "LINEAR16"
        if raw == "WEBM_OPUS":
            return "WEBM_OPUS"

        mime = (mime_type or "").split(";")[0].strip().lower()
        if mime in {"audio/webm", "audio/webm;codecs=opus"} or "opus" in mime:
            return "WEBM_OPUS"
        if mime in {"audio/wav", "audio/x-wav", "audio/l16", "audio/pcm"}:
            return "LINEAR16"
        return None
