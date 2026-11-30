import type { LanguagePreference } from '../shared/types';

export type MicErrorCode =
  | 'permission_denied'
  | 'not_found'
  | 'unsupported'
  | 'capture_failed';

export type MicVadStatus = 'calibrating' | 'ready' | 'speaking' | 'pause_tail';

export class MicrophoneError extends Error {
  code: MicErrorCode;
  constructor(code: MicErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface MicrophoneStatus {
  supported: boolean;
  hasDevice: boolean;
  permissionState: 'granted' | 'denied' | 'prompt' | 'unknown';
}

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

export interface AudioCaptureResult {
  base64: string;
  mimeType: string;
  durationMs: number;
  peakRms: number;
  hadSpeech: boolean;
}

export interface AudioRecorderController {
  stop: () => Promise<AudioCaptureResult | null>;
  cancel: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export async function listAudioInputDevices(): Promise<AudioInputDeviceInfo[]> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Microphone ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export async function detectMicrophoneAvailability(): Promise<MicrophoneStatus> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return { supported: false, hasDevice: false, permissionState: 'unknown' };
  }

  let hasDevice = true;
  try {
    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput');
      if (devices.length > 0 && audioInputs.length === 0) {
        hasDevice = false;
      }
    }
  } catch {
    hasDevice = true;
  }

  let permissionState: MicrophoneStatus['permissionState'] = 'unknown';
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      permissionState = status.state;
    }
  } catch {
    permissionState = 'unknown';
  }

  return { supported: true, hasDevice, permissionState };
}

export function createVoiceConditionedMicStream(
  rawStream: MediaStream,
  sensitivity: 'normal' | 'boost' = 'normal',
  sampleRate?: number
): {
  audioCtx: AudioContext;
  analyser: AnalyserNode;
  processedStream: MediaStream;
  compressor: DynamicsCompressorNode;
} {
  const audioCtx = sampleRate ? new AudioContext({ sampleRate }) : new AudioContext();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }

  const source = audioCtx.createMediaStreamSource(rawStream);

  // 100Hz high-pass removes ceiling fan, AC hum, fridge motor & road rumble
  const highPass = audioCtx.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 100;
  highPass.Q.value = 0.72;

  // +3.5dB 2.2kHz speech-presence boost sharpens Hindi/English consonants for noisy counters
  const presenceEq = audioCtx.createBiquadFilter();
  presenceEq.type = 'peaking';
  presenceEq.frequency.value = 2200;
  presenceEq.Q.value = 1.1;
  presenceEq.gain.value = sensitivity === 'boost' ? 4.5 : 3.5;

  const gainNode = audioCtx.createGain();
  gainNode.gain.value = sensitivity === 'boost' ? 1.85 : 1.2;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -30;
  compressor.knee.value = 20;
  compressor.ratio.value = 4.5;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.14;

  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.68;

  source.connect(highPass);
  highPass.connect(presenceEq);
  presenceEq.connect(gainNode);
  gainNode.connect(compressor);
  compressor.connect(analyser);

  let processedStream = rawStream;
  if (typeof audioCtx.createMediaStreamDestination === 'function') {
    const dest = audioCtx.createMediaStreamDestination();
    compressor.connect(dest);
    processedStream = dest.stream;
  }

  return { audioCtx, analyser, processedStream, compressor };
}

export async function startAudioCapture(
  onLevels: (levels: number[], rmsLevel?: number) => void,
  options: {
    deviceId?: string;
    sensitivity?: 'normal' | 'boost';
    autoStopOnSilence?: boolean;
    silenceDurationMs?: number;
    noSpeechTimeoutMs?: number;
    onSilenceDetected?: () => void;
    onNoSpeechTimeout?: () => void;
    onStatusChange?: (
      status: MicVadStatus,
      telemetry: { rms: number; noiseFloor: number; elapsedMs: number; pauseProgress: number }
    ) => void;
  } = {}
): Promise<AudioRecorderController> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new MicrophoneError(
      'unsupported',
      'Microphone recording is not supported in this browser. Type your command below instead.'
    );
  }

  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    ...(options.deviceId && options.deviceId !== 'default'
      ? { deviceId: { ideal: options.deviceId } }
      : {}),
  };

  let rawStream: MediaStream;
  try {
    rawStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  } catch (err) {
    const domErr = err as { name?: string };
    if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
      throw new MicrophoneError(
        'permission_denied',
        'Microphone permission was denied. Enable mic access in your browser bar and tap Retry.'
      );
    }
    if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
      throw new MicrophoneError(
        'not_found',
        'No microphone hardware was detected on this device. Connect a mic or type your command below.'
      );
    }
    throw new MicrophoneError(
      'capture_failed',
      'Unable to open microphone audio stream. Please check your device settings or type below.'
    );
  }

  const { audioCtx, analyser, processedStream: recordStream } = createVoiceConditionedMicStream(
    rawStream,
    options.sensitivity || 'normal'
  );

  const freqArray = new Uint8Array(analyser.frequencyBinCount);
  const timeArray = new Uint8Array(analyser.fftSize);
  let rafId = 0;
  let cancelled = false;
  let hasDetectedSpeech = false;
  let silenceStartedAt = 0;
  let silenceTriggered = false;
  let noSpeechTriggered = false;
  let peakRms = 0;

  const startedAt = performance.now();
  const calibrationWindowMs = 280;
  const noiseSamples: number[] = [];
  let noiseFloor = 0.022;
  let lastVadStatus: MicVadStatus = 'calibrating';
  let lastProgressEmitAt = 0;

  const silenceThresholdMs = options.silenceDurationMs ?? 1750;
  const noSpeechTimeoutMs = options.noSpeechTimeoutMs ?? 8000;

  options.onStatusChange?.('calibrating', { rms: 0, noiseFloor, elapsedMs: 0, pauseProgress: 0 });

  const tick = () => {
    if (cancelled) return;
    const now = performance.now();
    const elapsedMs = now - startedAt;

    analyser.getByteFrequencyData(freqArray);
    analyser.getByteTimeDomainData(timeArray);

    let sumSq = 0;
    for (let i = 0; i < timeArray.length; i++) {
      const normalized = (timeArray[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / timeArray.length) * 3.7);
    if (rms > peakRms) peakRms = rms;

    // Fast 280ms ambient noise calibration, plus continuous slow leaky tracking during quiet gaps
    if (elapsedMs <= calibrationWindowMs) {
      noiseSamples.push(rms);
      const avg = noiseSamples.reduce((a, b) => a + b, 0) / noiseSamples.length;
      noiseFloor = Math.min(0.11, Math.max(0.012, avg));
    }

    const onsetThreshold = Math.max(0.048, noiseFloor * 2.05);
    const holdThreshold = Math.max(0.03, noiseFloor * 1.4);

    if (elapsedMs > calibrationWindowMs && rms < onsetThreshold) {
      noiseFloor = Math.min(0.11, Math.max(0.012, noiseFloor * 0.96 + rms * 0.04));
    }

    const bars: number[] = [];
    for (let i = 0; i < 20; i++) {
      const v = freqArray[i % freqArray.length] / 255;
      bars.push(Math.max(0.14, Math.min(1, v * 1.45)));
    }
    onLevels(bars, rms);

    let nextStatus: MicVadStatus = lastVadStatus;
    let pauseProgress = 0;

    // Allow immediate onset even inside calibration if clear voice starts right away
    if (elapsedMs <= calibrationWindowMs && rms < 0.095) {
      nextStatus = 'calibrating';
    } else if (!hasDetectedSpeech) {
      if (rms >= onsetThreshold) {
        hasDetectedSpeech = true;
        silenceStartedAt = 0;
        nextStatus = 'speaking';
      } else {
        nextStatus = 'ready';
        if (options.autoStopOnSilence && !noSpeechTriggered && elapsedMs >= noSpeechTimeoutMs) {
          noSpeechTriggered = true;
          options.onNoSpeechTimeout?.();
          return;
        }
      }
    } else {
      if (rms >= holdThreshold) {
        silenceStartedAt = 0;
        nextStatus = 'speaking';
      } else {
        if (silenceStartedAt === 0) {
          silenceStartedAt = now;
        }
        nextStatus = 'pause_tail';
        pauseProgress = Math.min(1, Math.max(0, (now - silenceStartedAt) / silenceThresholdMs));
        if (options.autoStopOnSilence && !silenceTriggered && now - silenceStartedAt >= silenceThresholdMs) {
          silenceTriggered = true;
          options.onSilenceDetected?.();
          return;
        }
      }
    }

    if (nextStatus !== lastVadStatus || (nextStatus === 'pause_tail' && now - lastProgressEmitAt > 90)) {
      lastVadStatus = nextStatus;
      lastProgressEmitAt = now;
      options.onStatusChange?.(nextStatus, { rms, noiseFloor, elapsedMs, pauseProgress });
    }

    rafId = requestAnimationFrame(tick);
  };
  tick();

  const mimeCandidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  const preferredMime =
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
      : '';
  const recorder = preferredMime
    ? new MediaRecorder(recordStream, { mimeType: preferredMime })
    : new MediaRecorder(recordStream);
  const actualMime = recorder.mimeType || preferredMime || 'audio/webm';
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(250);

  const cleanup = () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
    rawStream.getTracks().forEach((t) => t.stop());
    if (recordStream !== rawStream) {
      recordStream.getTracks().forEach((t) => t.stop());
    }
    audioCtx.close().catch(() => undefined);
  };

  return {
    stop: () =>
      new Promise((resolve) => {
        const durationMs = Math.round(performance.now() - startedAt);
        if (recorder.state === 'inactive') {
          cleanup();
          resolve(null);
          return;
        }
        recorder.onstop = async () => {
          cleanup();
          const blob = new Blob(chunks, { type: actualMime });
          if (blob.size < 200) {
            resolve(null);
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = reader.result as string;
            const base64 = result.split(',')[1] || '';
            resolve({
              base64,
              mimeType: actualMime.split(';')[0],
              durationMs,
              peakRms,
              hadSpeech: hasDetectedSpeech,
            });
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        };
        recorder.stop();
      }),
    cancel: () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (recorder.state !== 'inactive') {
        recorder.onstop = null;
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
    },
  };
}

let currentAudio: HTMLAudioElement | null = null;
let ttsSpeaking = false;
const ttsListeners = new Set<(speaking: boolean) => void>();

function setTtsSpeaking(next: boolean): void {
  if (ttsSpeaking === next) return;
  ttsSpeaking = next;
  for (const listener of ttsListeners) {
    listener(next);
  }
}

export function subscribeTtsState(listener: (speaking: boolean) => void): () => void {
  ttsListeners.add(listener);
  listener(ttsSpeaking);
  return () => {
    ttsListeners.delete(listener);
  };
}

/**
 * Unlocks browser audio playback synchronously inside a user tap/click so
 * asynchronous Gemini TTS replies play reliably on iOS Safari and mobile Chrome.
 */
export function unlockAudioOutput(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
      setTimeout(() => {
        ctx.close().catch(() => undefined);
      }, 250);
    }
  } catch {
    // ignore audio unlock errors in headless/restricted environments
  }
}

export function stopSpokenAudio(): void {
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  setTtsSpeaking(false);
}

export async function speakConfirmation(
  text: string,
  language: LanguagePreference,
  options: { isOnline: boolean; muted?: boolean; onComplete?: () => void }
): Promise<'gemini_tts' | 'browser_tts' | 'muted'> {
  if (options.muted || !text.trim()) {
    setTtsSpeaking(false);
    options.onComplete?.();
    return 'muted';
  }
  stopSpokenAudio();
  setTtsSpeaking(true);

  const finish = () => {
    setTtsSpeaking(false);
    options.onComplete?.();
  };

  if (options.isOnline) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string; provider: string };
        if (data.audioBase64 && data.provider === 'gemini') {
          const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
          currentAudio = audio;
          audio.onended = () => {
            if (currentAudio === audio) currentAudio = null;
            finish();
          };
          audio.onerror = () => {
            if (currentAudio === audio) currentAudio = null;
            finish();
          };
          await audio.play();
          return 'gemini_tts';
        }
      }
    } catch {
      if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
      }
      // fall through cleanly to browser speechSynthesis
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'en' ? 'en-IN' : 'hi-IN';
      utterance.rate = 0.96;
      utterance.onend = () => finish();
      utterance.onerror = () => finish();
      window.speechSynthesis.speak(utterance);
      return 'browser_tts';
    } catch {
      finish();
      return 'muted';
    }
  }

  finish();
  return 'muted';
}
