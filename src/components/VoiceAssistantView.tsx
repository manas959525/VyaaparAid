import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Phone,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AudioRecorderController,
  type AudioInputDeviceInfo,
  MicrophoneError,
  type MicrophoneStatus,
  type MicVadStatus,
  detectMicrophoneAvailability,
  listAudioInputDevices,
  speakConfirmation,
  startAudioCapture,
  stopSpokenAudio,
  subscribeTtsState,
  unlockAudioOutput,
} from '../lib/audio';
import { GUIDED_DEMO_STEPS, type AppTab, useStore } from '../lib/StoreContext';
import { formatINR, toPaise } from '../shared/finance';
import type { ParsedVoiceIntent, VoiceConversationContext, VoiceOutputMode } from '../shared/types';
import { parseVoiceCommandLocally } from '../shared/voiceParser';
import { BusinessAdvisorChat } from './BusinessAdvisorChat';
import { LiveVoiceConversationPanel } from './LiveVoiceConversationPanel';
import { StockAdjustmentPanel } from './StockAdjustmentPanel';

type VoiceUIState = 'idle' | 'listening' | 'processing' | 'clarifying' | 'confirmation' | 'success' | 'error';
type AssistantMode = 'smart_agent' | 'live_call' | 'advisor_chat';

const READ_ONLY_QUERY_INTENTS = new Set<ParsedVoiceIntent['intent']>([
  'profit_query',
  'revenue_query',
  'gst_query',
  'stock_query',
  'price_query',
  'expiry_query',
  'credit_query',
  'cash_balance_query',
  'online_payment_query',
  'reorder_query',
  'daily_summary',
  'top_product_query',
  'business_question',
]);

const SUGGESTED_COMMANDS = [
  {
    label: 'Stock Check (Context Step 1)',
    text: 'Mere stock mein kitne Maggi packets bache hain?',
  },
  {
    label: 'Follow-Up Add (Context Step 2)',
    text: '10 aur add kar do.',
  },
  {
    label: '500g Weight Sale (Grams → kg)',
    text: '500 gram sugar bechi cash mein',
  },
  {
    label: 'Product Rate Lookup',
    text: 'Maggi ka rate kya hai?',
  },
  {
    label: 'Expiry & Shelf-Life Check',
    text: 'Kaun sa saman expire hone wala hai?',
  },
  {
    label: 'Noisy ASR / Previous Month Profit',
    text: 'Pickle mahine kitten ka profit hub?',
  },
  {
    label: 'Monthly GST & ITC Check',
    text: 'Is mahine ka GST kitna banta hai?',
  },
  {
    label: 'Supplier Purchase Order',
    text: '20 kg Basmati Rice order kar do',
  },
  {
    label: 'Split Hindi Sale',
    text: 'आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।',
  },
  {
    label: 'Customer Udhar Entry',
    text: 'Ramesh ne 500 rupaye udhaar liye.',
  },
];

export const VoiceAssistantView: React.FC<{ initialPrompt?: string | null; onConsumedPrompt?: () => void }> = ({
  initialPrompt,
  onConsumedPrompt,
}) => {
  const {
    state,
    effectiveOnline,
    voiceMuted,
    setVoiceMuted,
    commitParsedIntent,
    recordCashClosing,
    setActiveTab,
    notify,
    demoTourActive,
    demoStepIndex,
    setDemoStepIndex,
    setDemoTourActive,
  } = useStore();

  const [assistantMode, setAssistantMode] = useState<AssistantMode>('smart_agent');
  const [uiState, setUiState] = useState<VoiceUIState>('idle');
  const [waveform, setWaveform] = useState<number[]>(Array(20).fill(0.16));
  const [rmsVolume, setRmsVolume] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [parsed, setParsed] = useState<ParsedVoiceIntent | null>(null);
  const [providerLabel, setProviderLabel] = useState<'gemini' | 'local_deterministic'>('local_deterministic');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [busyCommit, setBusyCommit] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Smart Microphone & Universal Multilingual Settings
  const [micStatus, setMicStatus] = useState<MicrophoneStatus | null>(null);
  const [micDevices, setMicDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('default');
  const [micSensitivity, setMicSensitivity] = useState<'normal' | 'boost'>('normal');
  const [silenceDurationMs, setSilenceDurationMs] = useState<1200 | 1800 | 2600>(1800);
  const [showMicSettings, setShowMicSettings] = useState(false);
  const [vadStatus, setVadStatus] = useState<MicVadStatus | null>(null);
  const [noiseFloorRms, setNoiseFloorRms] = useState(0);
  const [pauseProgress, setPauseProgress] = useState(0);
  const [autoStopOnSilence, setAutoStopOnSilence] = useState(true);
  const [handsFreeLoop, setHandsFreeLoop] = useState(false);
  const [voiceOutputMode, setVoiceOutputMode] = useState<VoiceOutputMode>('auto');
  const [conversationContext, setConversationContext] = useState<VoiceConversationContext>({
    activeScreen: 'voice',
    recentTurns: [],
  });

  // Editable confirmation states
  const [editCashRs, setEditCashRs] = useState('');
  const [editUpiRs, setEditUpiRs] = useState('');
  const [editCreditRs, setEditCreditRs] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [actualCashInputRs, setActualCashInputRs] = useState('');

  const recorderRef = useRef<AudioRecorderController | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const liveTranscriptRef = useRef('');
  const finalSegmentsRef = useRef('');
  const listeningActiveRef = useRef(false);
  const spaceHeldRef = useRef(false);
  const rearmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopListeningRef = useRef<() => Promise<void>>(async () => undefined);
  const startListeningRef = useRef<() => Promise<void>>(async () => undefined);
  const uiStateRef = useRef<VoiceUIState>(uiState);
  uiStateRef.current = uiState;
  const assistantModeRef = useRef<AssistantMode>(assistantMode);
  assistantModeRef.current = assistantMode;
  const handsFreeLoopRef = useRef(handsFreeLoop);
  handsFreeLoopRef.current = handsFreeLoop;
  const contextRef = useRef<VoiceConversationContext>(conversationContext);
  contextRef.current = conversationContext;

  const clearRearmTimer = () => {
    if (rearmTimeoutRef.current) {
      clearTimeout(rearmTimeoutRef.current);
      rearmTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    detectMicrophoneAvailability().then(setMicStatus).catch(() => undefined);
    listAudioInputDevices().then(setMicDevices).catch(() => undefined);
    const unsubTts = subscribeTtsState(setIsSpeaking);
    return () => {
      unsubTts();
      listeningActiveRef.current = false;
      clearRearmTimer();
      speechRecRef.current?.stop();
      recorderRef.current?.cancel();
      stopSpokenAudio();
    };
  }, []);

  useEffect(() => {
    const isTypingTarget = (target: HTMLElement | null) => {
      const tag = target?.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (assistantMode !== 'smart_agent') return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (uiStateRef.current === 'listening') {
          stopListeningRef.current().catch(() => undefined);
        } else if (uiStateRef.current !== 'processing') {
          startListeningRef.current().catch(() => undefined);
        }
      } else if (
        e.code === 'Space' &&
        !e.repeat &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.target as HTMLElement | null)?.tagName?.toLowerCase() !== 'button'
      ) {
        e.preventDefault();
        if (uiStateRef.current !== 'listening' && uiStateRef.current !== 'processing') {
          spaceHeldRef.current = true;
          startListeningRef.current().catch(() => undefined);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceHeldRef.current) {
        spaceHeldRef.current = false;
        if (uiStateRef.current === 'listening') {
          stopListeningRef.current().catch(() => undefined);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [assistantMode]);

  const hydrateEditableFields = (p: ParsedVoiceIntent) => {
    if (p.sale) {
      setEditCashRs(String(p.sale.cashPaise / 100));
      setEditUpiRs(String(p.sale.upiPaise / 100));
      setEditCreditRs(String(p.sale.creditPaise / 100));
      setEditCustomerName(p.sale.customerName || '');
    }
    if (p.credit) {
      setEditCustomerName(p.credit.customerName);
      setEditCreditRs(String(p.credit.amountPaise / 100));
    }
    if (p.intent === 'cash_closing' && p.queryResult) {
      const numeric = p.queryResult.valueText.replace(/[^0-9.]/g, '');
      setActualCashInputRs(numeric);
    }
  };

  const updateContextFromResult = (userText: string, result: ParsedVoiceIntent) => {
    setConversationContext((prev) => ({
      ...prev,
      lastProductId: result.contextUpdate?.productId ?? prev.lastProductId,
      lastProductName: result.contextUpdate?.productName ?? prev.lastProductName,
      lastCustomerId: result.contextUpdate?.customerId ?? prev.lastCustomerId,
      lastCustomerName: result.contextUpdate?.customerName ?? prev.lastCustomerName,
      lastIntent: result.intent,
      lastTimePeriod: result.contextUpdate?.timePeriod ?? result.timePeriod ?? prev.lastTimePeriod,
      pendingDraft: result.needsClarification ? result : undefined,
      activeScreen: 'voice',
      recentTurns: [
        ...prev.recentTurns,
        {
          userText,
          assistantText: result.spokenResponse,
          intent: result.intent,
        },
      ].slice(-6),
    }));
  };

  const processTranscript = async (spokenText: string) => {
    if (!state || !spokenText.trim()) return;
    const clean = spokenText.trim();
    setTranscript(clean);
    setUiState('processing');
    setErrorMessage('');

    const currentCtx = contextRef.current;

    try {
      let resultParsed: ParsedVoiceIntent;
      let provider: 'gemini' | 'local_deterministic' = 'local_deterministic';

      if (effectiveOnline) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8500);
          const res = await fetch('/api/voice/interpret', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              transcript: clean,
              preferredLanguage: state.shop.language,
              conversationContext: currentCtx,
              voiceOutputMode,
            }),
            signal: controller.signal,
          }).finally(() => clearTimeout(timeoutId));
          if (res.ok) {
            const data = (await res.json()) as {
              parsed: ParsedVoiceIntent;
              provider: 'gemini' | 'local_deterministic';
            };
            resultParsed = data.parsed;
            provider = data.provider;
          } else {
            resultParsed = parseVoiceCommandLocally(
              clean,
              state,
              state.shop.language,
              currentCtx,
              voiceOutputMode
            );
          }
        } catch {
          resultParsed = parseVoiceCommandLocally(
            clean,
            state,
            state.shop.language,
            currentCtx,
            voiceOutputMode
          );
        }
      } else {
        resultParsed = parseVoiceCommandLocally(
          clean,
          state,
          state.shop.language,
          currentCtx,
          voiceOutputMode
        );
      }

      setParsed(resultParsed);
      setProviderLabel(provider);
      hydrateEditableFields(resultParsed);
      updateContextFromResult(clean, resultParsed);

      // Immediate Voice Navigation Intent
      if (resultParsed.intent === 'navigate' && resultParsed.targetTab) {
        setSuccessMessage(resultParsed.spokenResponse);
        setUiState('success');
        speakConfirmation(resultParsed.spokenResponse, resultParsed.detectedLanguage, {
          isOnline: effectiveOnline,
          muted: voiceMuted,
        }).catch(() => undefined);

        if (resultParsed.targetTab !== 'voice') {
          notify(resultParsed.spokenResponse, 'info');
          setActiveTab(resultParsed.targetTab as AppTab);
        }
        return;
      }

      // Low-risk analytical / read-only queries execute immediately and synchronize visual + audio output
      if (READ_ONLY_QUERY_INTENTS.has(resultParsed.intent)) {
        setSuccessMessage(resultParsed.spokenResponse);
        setUiState('success');
        speakConfirmation(resultParsed.spokenResponse, resultParsed.detectedLanguage, {
          isOnline: effectiveOnline,
          muted: voiceMuted,
          onComplete: () => {
            if (handsFreeLoopRef.current && assistantModeRef.current === 'smart_agent') {
              clearRearmTimer();
              rearmTimeoutRef.current = setTimeout(() => {
                if (handsFreeLoopRef.current && assistantModeRef.current === 'smart_agent') {
                  startListeningRef.current().catch(() => undefined);
                }
              }, 450);
            }
          },
        }).catch(() => undefined);
        return;
      }

      if (resultParsed.needsClarification || resultParsed.intent === 'clarification_needed') {
        setUiState('clarifying');
        speakConfirmation(
          resultParsed.clarificationQuestion || resultParsed.spokenResponse,
          resultParsed.detectedLanguage,
          { isOnline: effectiveOnline, muted: voiceMuted }
        ).catch(() => undefined);
        return;
      }

      if (resultParsed.intent === 'unknown') {
        const msg = resultParsed.clarificationQuestion || 'Command could not be understood.';
        setErrorMessage(msg);
        setUiState('error');
        speakConfirmation(resultParsed.spokenResponse || msg, resultParsed.detectedLanguage, {
          isOnline: effectiveOnline,
          muted: voiceMuted,
        }).catch(() => undefined);
        return;
      }

      // Business-changing mutations require safe visual review + confirmation
      setUiState('confirmation');
      speakConfirmation(resultParsed.spokenResponse, resultParsed.detectedLanguage, {
        isOnline: effectiveOnline,
        muted: voiceMuted,
      }).catch(() => undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process voice command.';
      setErrorMessage(msg);
      setUiState('error');
    }
  };

  useEffect(() => {
    if (initialPrompt && state) {
      setAssistantMode('smart_agent');
      setTextInput(initialPrompt);
      processTranscript(initialPrompt);
      onConsumedPrompt?.();
    }
  }, [initialPrompt, state]);

  const stopListening = async () => {
    listeningActiveRef.current = false;
    clearRearmTimer();
    speechRecRef.current?.stop();
    speechRecRef.current = null;
    setWaveform(Array(20).fill(0.16));
    setRmsVolume(0);
    setVadStatus(null);
    setPauseProgress(0);

    const controller = recorderRef.current;
    recorderRef.current = null;
    const interimText = liveTranscriptRef.current.trim();

    if (!controller) {
      if (interimText) {
        await processTranscript(interimText);
      } else {
        setUiState('idle');
      }
      return;
    }

    setUiState('processing');
    const audio = await controller.stop();

    if (audio && (!audio.hadSpeech || audio.durationMs < 250) && !interimText) {
      setErrorMessage(
        'No speech detected clearly. Tap the mic, wait for "Ready — speak now", or switch sensitivity to Boost Quiet Voice.'
      );
      setUiState('error');
      return;
    }

    // Prefer reliable server-side vocabulary-biased Gemini Hindi/English transcription with interim hint fusion
    if (audio && effectiveOnline) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);
        const res = await fetch('/api/voice/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: audio.base64,
            mimeType: audio.mimeType,
            speechHint: interimText || undefined,
          }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));
        if (res.ok) {
          const data = (await res.json()) as { transcript: string; provider: string };
          if (data.transcript && data.provider === 'gemini') {
            await processTranscript(data.transcript);
            return;
          }
        }
      } catch {
        // fallback to browser interim transcript
      }
    }

    if (interimText) {
      await processTranscript(interimText);
    } else {
      setErrorMessage(
        'No speech was captured clearly. Speak closer to the microphone or use the quick text/preset bar below.'
      );
      setUiState('error');
    }
  };

  stopListeningRef.current = stopListening;

  const cancelListening = () => {
    listeningActiveRef.current = false;
    clearRearmTimer();
    speechRecRef.current?.stop();
    speechRecRef.current = null;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setWaveform(Array(20).fill(0.16));
    setRmsVolume(0);
    setVadStatus(null);
    setPauseProgress(0);
    setTranscript('');
    liveTranscriptRef.current = '';
    finalSegmentsRef.current = '';
    setUiState('idle');
  };

  const handleNoSpeechTimeout = () => {
    listeningActiveRef.current = false;
    clearRearmTimer();
    speechRecRef.current?.stop();
    speechRecRef.current = null;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setWaveform(Array(20).fill(0.16));
    setRmsVolume(0);
    setVadStatus(null);
    setPauseProgress(0);
    setErrorMessage('No speech heard within 8 seconds. Tap the mic when you are ready to speak.');
    setUiState('error');
  };

  const startListening = async () => {
    clearRearmTimer();
    stopSpokenAudio();
    unlockAudioOutput();
    setErrorMessage('');
    setParsed(null);
    setTranscript('');
    setVadStatus('calibrating');
    setPauseProgress(0);
    liveTranscriptRef.current = '';
    finalSegmentsRef.current = '';
    listeningActiveRef.current = true;

    const availability = await detectMicrophoneAvailability();
    setMicStatus(availability);
    if (!availability.supported) {
      listeningActiveRef.current = false;
      setVadStatus(null);
      setErrorMessage(
        'Audio recording is not supported in this browser. You can still type or tap a voice command below.'
      );
      setUiState('error');
      return;
    }
    if (!availability.hasDevice) {
      listeningActiveRef.current = false;
      setVadStatus(null);
      setErrorMessage(
        'No microphone device was found. Please connect a microphone or type your command below.'
      );
      setUiState('error');
      return;
    }

    setUiState('listening');

    // Live interim speech captioning with automatic browser restart recovery
    type SpeechResultItem = ArrayLike<{ transcript: string }> & { isFinal?: boolean };
    type SpeechRecognitionInstance = {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: (e: { resultIndex?: number; results: ArrayLike<SpeechResultItem> }) => void;
      onerror?: (e: { error?: string }) => void;
      onend?: () => void;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };

    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (SR) {
      try {
        const rec = new SR();
        rec.lang = state?.shop.language === 'en' ? 'en-IN' : 'hi-IN';
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (e) => {
          let interimChunk = '';
          let newFinals = '';
          const startIdx = e.resultIndex ?? 0;
          for (let i = 0; i < e.results.length; i++) {
            const res = e.results[i];
            const textPart = res[0]?.transcript || '';
            if (res.isFinal) {
              if (i >= startIdx) newFinals += textPart + ' ';
            } else {
              interimChunk += textPart + ' ';
            }
          }
          if (newFinals.trim()) {
            finalSegmentsRef.current = `${finalSegmentsRef.current} ${newFinals.trim()}`.trim();
          }
          const combined = `${finalSegmentsRef.current} ${interimChunk.trim()}`.trim();
          liveTranscriptRef.current = combined;
          setTranscript(combined);
        };
        rec.onerror = (e) => {
          // Silently recover transient no-speech / aborted browser events while recorder stays active
          if (e?.error === 'no-speech' || e?.error === 'aborted') return;
        };
        rec.onend = () => {
          if (listeningActiveRef.current) {
            try {
              rec.start();
            } catch {
              // ignore restart error if already stopping
            }
          }
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        // ignore if SpeechRecognition is unavailable
      }
    }

    try {
      const controller = await startAudioCapture(
        (bars, rms = 0) => {
          setWaveform(bars);
          setRmsVolume(rms);
        },
        {
          deviceId: selectedDeviceId,
          sensitivity: micSensitivity,
          autoStopOnSilence,
          silenceDurationMs,
          noSpeechTimeoutMs: 8000,
          onStatusChange: (status, telemetry) => {
            setVadStatus(status);
            setNoiseFloorRms(telemetry.noiseFloor);
            setPauseProgress(telemetry.pauseProgress);
          },
          onSilenceDetected: () => {
            stopListeningRef.current().catch(() => undefined);
          },
          onNoSpeechTimeout: () => {
            handleNoSpeechTimeout();
          },
        }
      );
      recorderRef.current = controller;
      listAudioInputDevices().then(setMicDevices).catch(() => undefined);
    } catch (err) {
      listeningActiveRef.current = false;
      speechRecRef.current?.stop();
      speechRecRef.current = null;
      setWaveform(Array(20).fill(0.16));
      setRmsVolume(0);
      setVadStatus(null);
      setPauseProgress(0);
      if (err instanceof MicrophoneError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          'Microphone access was unavailable or blocked. Enable permissions and retry, or type your command below.'
        );
      }
      setUiState('error');
    }
  };

  startListeningRef.current = startListening;

  const handleConfirmOperation = async () => {
    if (!parsed) return;
    setBusyCommit(true);

    try {
      if (parsed.intent === 'cash_closing') {
        const ok = await recordCashClosing(
          toPaise(Number(actualCashInputRs) || 0),
          'Confirmed via VyaaparAid AI voice closing',
          effectiveOnline ? 'Voice' : 'Offline Voice Entry'
        );
        if (ok) {
          const msg = `आज का गल्ला मिलान (${formatINR(toPaise(Number(actualCashInputRs) || 0))}) दर्ज हो गया है।`;
          setSuccessMessage(msg);
          setUiState('success');
          speakConfirmation(msg, parsed.detectedLanguage, { isOnline: effectiveOnline, muted: voiceMuted });
        }
        return;
      }

      const updatedParsed: ParsedVoiceIntent = structuredClone(parsed);
      if (updatedParsed.sale) {
        const cashPaise = toPaise(Number(editCashRs) || 0);
        const upiPaise = toPaise(Number(editUpiRs) || 0);
        const creditPaise = toPaise(Number(editCreditRs) || 0);
        const totalPaise = cashPaise + upiPaise + creditPaise;
        updatedParsed.sale.cashPaise = cashPaise;
        updatedParsed.sale.upiPaise = upiPaise;
        updatedParsed.sale.creditPaise = creditPaise;
        updatedParsed.sale.totalPaise = totalPaise;
        updatedParsed.sale.customerName = editCustomerName || undefined;
        updatedParsed.sale.paymentMethod =
          [cashPaise > 0, upiPaise > 0, creditPaise > 0].filter(Boolean).length > 1
            ? 'split'
            : creditPaise > 0
              ? 'credit'
              : upiPaise > 0
                ? 'upi'
                : 'cash';
      }
      if (updatedParsed.credit) {
        updatedParsed.credit.customerName = editCustomerName || updatedParsed.credit.customerName;
        updatedParsed.credit.amountPaise = toPaise(Number(editCreditRs) || 0);
      }

      const res = await commitParsedIntent(updatedParsed, transcript);
      if (res.ok) {
        setConversationContext((prev) => ({ ...prev, pendingDraft: undefined }));
        setSuccessMessage(res.message);
        setUiState('success');
      } else {
        setErrorMessage('Could not save transaction. Please review values and try again.');
        setUiState('error');
      }
    } finally {
      setBusyCommit(false);
    }
  };

  const resolveClarificationQuick = (choice: 'cash' | 'upi' | 'credit', customer?: string) => {
    if (!parsed) return;
    const next: ParsedVoiceIntent = structuredClone(parsed);
    next.needsClarification = false;

    if (next.sale) {
      const amt = next.sale.totalPaise || 0;
      next.intent = 'record_sale';
      next.sale.paymentMethod = choice;
      next.sale.cashPaise = choice === 'cash' ? amt : 0;
      next.sale.upiPaise = choice === 'upi' ? amt : 0;
      next.sale.creditPaise = choice === 'credit' ? amt : 0;
      if (customer) next.sale.customerName = customer;
    } else if (next.credit && customer) {
      next.intent = 'credit_given';
      next.credit.customerName = customer;
    }

    setConversationContext((prev) => ({ ...prev, pendingDraft: undefined }));
    setParsed(next);
    hydrateEditableFields(next);
    setUiState('confirmation');
  };

  if (!state) return null;

  const currentTourStep = GUIDED_DEMO_STEPS[demoStepIndex];

  return (
    <div className="space-y-6">
      {/* Assistant Workspace Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#173F35]/15 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAssistantMode('smart_agent')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              assistantMode === 'smart_agent'
                ? 'bg-[#173F35] text-[#F8F5EE]'
                : 'bg-[#F8F5EE] text-[#242521] hover:bg-[#EEE6D7]'
            }`}
          >
            <Mic className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Smart Voice Agent
          </button>
          <button
            type="button"
            onClick={() => setAssistantMode('live_call')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              assistantMode === 'live_call'
                ? 'bg-[#173F35] text-[#F8F5EE]'
                : 'bg-[#F8F5EE] text-[#242521] hover:bg-[#EEE6D7]'
            }`}
          >
            <Phone className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Live Voice Call
          </button>
          <button
            type="button"
            onClick={() => setAssistantMode('advisor_chat')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              assistantMode === 'advisor_chat'
                ? 'bg-[#173F35] text-[#F8F5EE]'
                : 'bg-[#F8F5EE] text-[#242521] hover:bg-[#EEE6D7]'
            }`}
          >
            <Bot className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Business Advisor Chat
          </button>
        </div>

        <p className="text-[11px] font-medium text-[#242521]/65">
          Understands natural Hindi &amp; English voice commands
        </p>
      </div>

      {assistantMode === 'live_call' && <LiveVoiceConversationPanel />}
      {assistantMode === 'advisor_chat' && <BusinessAdvisorChat />}

      {assistantMode === 'smart_agent' && (
        <>
          {/* Guided Demo Banner */}
          {demoTourActive && currentTourStep && (
            <div className="rounded-2xl border border-[#E8A83E]/50 bg-[#EEE6D7] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-[#C65A3A]">
                  Guided Demo · Step {currentTourStep.step} of {GUIDED_DEMO_STEPS.length}
                </p>
                <p className="font-display text-lg font-semibold text-[#0C2923]">{currentTourStep.title}</p>
                <p className="text-xs text-[#242521]/80">{currentTourStep.instruction}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {currentTourStep.suggestedCommand && (
                  <button
                    type="button"
                    onClick={() => processTranscript(currentTourStep.suggestedCommand!)}
                    className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923] whitespace-nowrap"
                  >
                    Run Demo Voice Command
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (demoStepIndex < GUIDED_DEMO_STEPS.length - 1) {
                      const nextIdx = demoStepIndex + 1;
                      setDemoStepIndex(nextIdx);
                      const nextTarget = GUIDED_DEMO_STEPS[nextIdx].targetTab;
                      if (nextTarget !== 'voice') setActiveTab(nextTarget);
                    } else {
                      setDemoTourActive(false);
                    }
                  }}
                  className="rounded-xl border border-[#173F35]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#173F35] hover:bg-[#F8F5EE] whitespace-nowrap"
                >
                  {demoStepIndex < GUIDED_DEMO_STEPS.length - 1 ? 'Next Step' : 'Finish Tour'}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left/Center: VyaaparAid Universal Voice AI Stage */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-6">
                {/* Stage Header & Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173F35]/10 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-2xl font-semibold text-[#0C2923]">VyaaparAid Voice AI</h2>
                      {micStatus && (
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                            !micStatus.supported || !micStatus.hasDevice || micStatus.permissionState === 'denied'
                              ? 'bg-[#C65A3A]/15 text-[#C65A3A]'
                              : 'bg-[#D8E8D8] text-[#173F35]'
                          }`}
                        >
                          {!micStatus.supported || !micStatus.hasDevice
                            ? 'No Mic Hardware'
                            : micStatus.permissionState === 'denied'
                              ? 'Mic Blocked'
                              : 'Mic Ready'}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#242521]/70">
                      {effectiveOnline ? 'Hindi & English AI + Verified Ledger Engine' : 'Offline Local Voice Mode'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Voice Reply Language Selector */}
                    <div
                      role="group"
                      aria-label="Voice response language mode"
                      className="flex items-center rounded-xl bg-[#EEE6D7] p-1 text-[11px] font-semibold"
                    >
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'hi', label: 'हिंदी' },
                          { id: 'en', label: 'EN' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setVoiceOutputMode(mode.id)}
                          className={`rounded-lg px-2.5 py-1 transition-colors ${
                            voiceOutputMode === mode.id ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowMicSettings((v) => !v)}
                      aria-expanded={showMicSettings}
                      aria-label="Toggle microphone tuning controls"
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        showMicSettings
                          ? 'border-[#173F35] bg-[#173F35] text-white'
                          : 'border-[#173F35]/15 bg-white text-[#242521] hover:bg-[#EEE6D7]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      Mic Tune
                    </button>

                    {isSpeaking && (
                      <button
                        type="button"
                        onClick={() => stopSpokenAudio()}
                        aria-label="Stop speaking voice response"
                        className="flex items-center gap-1.5 rounded-xl border border-[#C65A3A]/35 bg-[#C65A3A]/10 px-3 py-1.5 text-xs font-semibold text-[#C65A3A] hover:bg-[#C65A3A]/20"
                      >
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                        Stop Audio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setVoiceMuted(!voiceMuted)}
                      aria-label={voiceMuted ? 'Unmute spoken responses' : 'Mute spoken responses'}
                      className="flex items-center gap-1.5 rounded-xl border border-[#173F35]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#242521] hover:bg-[#EEE6D7]"
                    >
                      {voiceMuted ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5 text-[#C65A3A]" aria-hidden="true" />
                          Muted
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5 text-[#173F35]" aria-hidden="true" />
                          Voice On
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Collapsible Smart Microphone Tuning Bar */}
                {showMicSettings && (
                  <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#173F35]/15 bg-white p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <label htmlFor="mic-device-select" className="block text-[11px] font-semibold text-[#242521]/70">
                        Input Microphone
                      </label>
                      <select
                        id="mic-device-select"
                        value={selectedDeviceId}
                        onChange={(e) => setSelectedDeviceId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#173F35]/20 bg-[#F8F5EE] px-2.5 py-1.5 text-xs text-[#0C2923]"
                      >
                        <option value="default">System Default Mic</option>
                        {micDevices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-[#242521]/70">Voice Gain &amp; Filter</span>
                      <div className="mt-1 flex rounded-lg bg-[#EEE6D7] p-0.5">
                        <button
                          type="button"
                          onClick={() => setMicSensitivity('normal')}
                          className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                            micSensitivity === 'normal' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                          }`}
                        >
                          Normal
                        </button>
                        <button
                          type="button"
                          onClick={() => setMicSensitivity('boost')}
                          className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                            micSensitivity === 'boost' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                          }`}
                        >
                          Boost Quiet
                        </button>
                      </div>
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-[#242521]/70">Natural Pause Wait</span>
                      <div className="mt-1 flex rounded-lg bg-[#EEE6D7] p-0.5">
                        {(
                          [
                            { ms: 1200, label: 'Fast 1.2s' },
                            { ms: 1800, label: '1.8s' },
                            { ms: 2600, label: '2.6s' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.ms}
                            type="button"
                            onClick={() => setSilenceDurationMs(opt.ms)}
                            className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                              silenceDurationMs === opt.ms ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Active Multi-Turn Conversation Context Pill */}
                {(conversationContext.lastProductName || conversationContext.lastCustomerName) && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#173F35]/12 bg-white px-3.5 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[#0C2923]">
                      <span className="font-semibold text-[#C65A3A]">Active Memory:</span>
                      {conversationContext.lastProductName && (
                        <span className="rounded-md bg-[#EEE6D7] px-2 py-0.5 font-medium">
                          Product: {conversationContext.lastProductName}
                        </span>
                      )}
                      {conversationContext.lastCustomerName && (
                        <span className="rounded-md bg-[#EEE6D7] px-2 py-0.5 font-medium">
                          Customer: {conversationContext.lastCustomerName}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConversationContext({ activeScreen: 'voice', recentTurns: [] })
                      }
                      className="text-[11px] font-semibold text-[#173F35] hover:underline"
                    >
                      Clear Context
                    </button>
                  </div>
                )}

                {/* Smart Microphone & Acoustic Waveform Centerpiece */}
                <div className="py-6 flex flex-col items-center text-center">
                  <div className="relative flex items-center justify-center">
                    {uiState === 'listening' && (
                      <div
                        className={`absolute h-28 w-28 rounded-full bg-[#C65A3A]/25 animate-pulse transition-transform duration-100 ${
                          rmsVolume > 0.3 ? 'scale-125' : rmsVolume > 0.12 ? 'scale-110' : 'scale-100'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    {uiState === 'idle' && (
                      <div
                        className="absolute h-24 w-24 rounded-full bg-[#173F35]/12 animate-pulse"
                        aria-hidden="true"
                      />
                    )}

                    <button
                      type="button"
                      onClick={uiState === 'listening' ? stopListening : startListening}
                      disabled={uiState === 'processing'}
                      aria-label={
                        uiState === 'listening' ? 'Stop listening and process speech' : 'Start speaking command'
                      }
                      className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 ${
                        uiState === 'listening'
                          ? 'bg-[#C65A3A] text-white'
                          : uiState === 'processing'
                            ? 'bg-[#E8A83E] text-[#0C2923]'
                            : 'bg-[#173F35] text-[#F8F5EE] hover:bg-[#0C2923]'
                      }`}
                    >
                      {uiState === 'listening' ? (
                        <MicOff className="h-8 w-8" aria-hidden="true" />
                      ) : uiState === 'processing' ? (
                        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
                      ) : (
                        <Mic className="h-8 w-8" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* 20-Bar Live Spectrum Waveform */}
                  <div className="mt-5 flex h-10 items-center justify-center gap-1" aria-hidden="true">
                    {waveform.map((level, i) => (
                      <motion.span
                        key={i}
                        animate={{
                          scaleY: uiState === 'listening' ? level : uiState === 'processing' ? 0.38 : 0.18,
                        }}
                        transition={{ duration: 0.09 }}
                        className={`h-8 w-1 origin-center rounded-full ${
                          uiState === 'listening'
                            ? 'bg-[#C65A3A]'
                            : uiState === 'processing'
                              ? 'bg-[#E8A83E]'
                              : 'bg-[#173F35]/30'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Live VAD Status Telemetry, Hands-Free Loop & Silence Auto-Stop Controls */}
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#242521]/75">
                      <input
                        type="checkbox"
                        checked={autoStopOnSilence}
                        onChange={(e) => setAutoStopOnSilence(e.target.checked)}
                        className="rounded border-[#173F35]/30 accent-[#173F35]"
                      />
                      Auto-finish on pause ({(silenceDurationMs / 1000).toFixed(1)}s)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#173F35] font-medium">
                      <input
                        type="checkbox"
                        checked={handsFreeLoop}
                        onChange={(e) => {
                          setHandsFreeLoop(e.target.checked);
                          if (!e.target.checked) clearRearmTimer();
                        }}
                        className="rounded border-[#173F35]/30 accent-[#173F35]"
                      />
                      Hands-Free Loop
                    </label>
                    {uiState === 'listening' && (
                      <>
                        <span
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            vadStatus === 'speaking'
                              ? 'bg-[#D8E8D8] text-[#173F35]'
                              : vadStatus === 'pause_tail'
                                ? 'bg-[#E8A83E]/25 text-[#0C2923]'
                                : 'bg-white text-[#242521]/75'
                          }`}
                        >
                          {vadStatus === 'calibrating'
                            ? 'Calibrating room noise…'
                            : vadStatus === 'speaking'
                              ? 'Voice detected'
                              : vadStatus === 'pause_tail'
                                ? 'Natural pause…'
                                : 'Ready — speak now'}
                        </span>
                        {vadStatus === 'pause_tail' && autoStopOnSilence && (
                          <progress
                            value={Math.round(pauseProgress * 100)}
                            max={100}
                            aria-label="Auto-finish silence countdown"
                            className="h-1.5 w-20 overflow-hidden rounded-full accent-[#C65A3A]"
                          />
                        )}
                        <span className="font-mono text-[#C65A3A] tabular-nums">
                          Lvl {Math.round(rmsVolume * 100)}% · Floor {Math.round(noiseFloorRms * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={cancelListening}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C65A3A]/35 bg-white px-2.5 py-1 font-semibold text-[#C65A3A] hover:bg-[#C65A3A]/10"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          Cancel
                        </button>
                      </>
                    )}
                  </div>

                  <p className="mt-2 text-sm font-medium text-[#0C2923]">
                    {uiState === 'idle' &&
                      'Tap mic, press M, or hold Space to speak naturally in Hindi or English'}
                    {uiState === 'listening' &&
                      (autoStopOnSilence
                        ? '100Hz + 2.2kHz voice filter active · Pause naturally when done or tap mic'
                        : 'Listening… Tap mic again when finished')}
                    {uiState === 'processing' && 'Understanding intent, context & store records…'}
                    {uiState === 'clarifying' && 'Quick clarification needed before saving'}
                    {uiState === 'confirmation' && 'Review interpreted details and confirm'}
                    {uiState === 'success' && 'Completed'}
                    {uiState === 'error' && 'Voice capture or understanding paused'}
                  </p>

                  {transcript && (
                    <div className="mt-3 w-full max-w-xl rounded-xl border border-[#173F35]/10 bg-white px-4 py-2.5 text-sm text-[#242521]">
                      <span className="text-xs font-medium text-[#242521]/55">Heard: </span>
                      &ldquo;{transcript}&rdquo;
                    </div>
                  )}
                </div>

                {/* Dynamic Interaction State Panels */}
                <AnimatePresence mode="wait">
                  {uiState === 'clarifying' && parsed && (
                    <motion.div
                      key="clarifying"
                      initial={{ opacity: 0.92, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.12 }}
                      className="mt-2 rounded-2xl border border-[#E8A83E]/50 bg-[#EEE6D7]/70 p-5"
                    >
                      <p className="text-xs font-semibold text-[#C65A3A]">Confirmation / Clarification Needed</p>
                      <p className="mt-1 font-display text-lg font-semibold text-[#0C2923]">
                        {parsed.clarificationQuestion}
                      </p>
                      {parsed.translatedMeaning && (
                        <p className="mt-1 text-xs text-[#242521]/70">
                          Interpreted: {parsed.translatedMeaning}
                        </p>
                      )}
                      {parsed.sale && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => resolveClarificationQuick('cash')}
                            className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                          >
                            Cash Sale ({formatINR(parsed.sale.totalPaise || 0)})
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveClarificationQuick('upi')}
                            className="rounded-xl border border-[#173F35]/25 bg-white px-4 py-2 text-xs font-semibold text-[#173F35] hover:bg-[#F8F5EE]"
                          >
                            UPI Payment
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveClarificationQuick('credit', state.customers[0]?.name)}
                            className="rounded-xl border border-[#C65A3A]/35 bg-white px-4 py-2 text-xs font-semibold text-[#C65A3A] hover:bg-[#F8F5EE]"
                          >
                            Customer Credit (उधार)
                          </button>
                        </div>
                      )}
                      {parsed.credit && !parsed.credit.customerId && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {state.customers.slice(0, 4).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => resolveClarificationQuick('credit', c.name)}
                              className="rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#0C2923] hover:bg-[#173F35] hover:text-white"
                            >
                              {c.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}

                  {uiState === 'confirmation' &&
                    parsed &&
                    (parsed.intent === 'stock_add' || parsed.intent === 'stock_remove') &&
                    parsed.stock && (
                      <StockAdjustmentPanel
                        key="stock-panel"
                        productName={parsed.stock.productName}
                        unit={parsed.stock.unit}
                        currentQuantity={parsed.stock.currentQuantity || 0}
                        deltaQuantity={parsed.stock.quantity}
                        purchasePricePaise={parsed.stock.purchasePricePaise || 0}
                        isRemoval={parsed.intent === 'stock_remove'}
                        busy={busyCommit}
                        onCancel={() => setUiState('idle')}
                        onConfirm={async (deltaQty, costPaise) => {
                          const updated: ParsedVoiceIntent = structuredClone(parsed);
                          if (updated.stock) {
                            updated.stock.quantity = Math.abs(deltaQty);
                            updated.stock.purchasePricePaise = costPaise;
                            updated.stock.updatedQuantity = Math.max(
                              0,
                              (updated.stock.currentQuantity || 0) + deltaQty
                            );
                          }
                          setBusyCommit(true);
                          const res = await commitParsedIntent(updated, transcript);
                          setBusyCommit(false);
                          if (res.ok) {
                            setConversationContext((prev) => ({ ...prev, pendingDraft: undefined }));
                            setSuccessMessage(res.message);
                            setUiState('success');
                          }
                        }}
                      />
                    )}

                  {uiState === 'confirmation' &&
                    parsed &&
                    parsed.intent !== 'stock_add' &&
                    parsed.intent !== 'stock_remove' && (
                      <motion.div
                        key="generic-confirm"
                        initial={{ opacity: 0.92, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.12 }}
                        className="mt-2 rounded-2xl border border-[#173F35]/20 bg-white p-5"
                      >
                        <div className="flex items-start justify-between gap-3 border-b border-[#173F35]/10 pb-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#242521]/65">
                              <span>
                                <Languages className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                {parsed.detectedLanguageName || parsed.detectedLanguage.toUpperCase()} ·{' '}
                                {providerLabel === 'gemini' ? 'Gemini AI' : 'Local Verified Parser'}
                              </span>
                              <span className="rounded-md bg-[#EEE6D7] px-2 py-0.5 text-[10px] font-semibold text-[#173F35]">
                                {Math.round((parsed.confidence || 0.9) * 100)}% confidence
                              </span>
                            </div>
                            <h3 className="mt-1 font-display text-xl font-semibold text-[#0C2923]">
                              {parsed.summaryTitle}
                            </h3>
                            <p className="mt-1 text-xs text-[#173F35]">{parsed.spokenResponse}</p>
                          </div>
                        </div>

                        {parsed.sale && (
                          <div className="mt-4 space-y-4">
                            {parsed.sale.items.length > 0 && (
                              <div className="rounded-xl bg-[#F8F5EE] p-3 text-sm">
                                <p className="text-xs font-medium text-[#242521]/65 mb-2">Matched Items</p>
                                {parsed.sale.items.map((item, idx) => (
                                  <div key={idx} className="flex justify-between py-1 font-mono text-xs tabular-nums">
                                    <span>
                                      {item.productName} ({item.quantity} {item.unit})
                                    </span>
                                    <span>{formatINR(Math.round(item.quantity * (item.unitPricePaise || 0)))}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <div className="rounded-xl border border-[#173F35]/15 p-3">
                                <label htmlFor="conf-cash" className="block text-xs text-[#242521]/65">
                                  Cash Received (₹)
                                </label>
                                <input
                                  id="conf-cash"
                                  type="number"
                                  min="0"
                                  value={editCashRs}
                                  onChange={(e) => setEditCashRs(e.target.value)}
                                  className="mt-1 w-full font-mono text-lg font-semibold text-[#0C2923] tabular-nums focus:outline-none"
                                />
                              </div>
                              <div className="rounded-xl border border-[#173F35]/15 p-3">
                                <label htmlFor="conf-upi" className="block text-xs text-[#242521]/65">
                                  UPI Received (₹)
                                </label>
                                <input
                                  id="conf-upi"
                                  type="number"
                                  min="0"
                                  value={editUpiRs}
                                  onChange={(e) => setEditUpiRs(e.target.value)}
                                  className="mt-1 w-full font-mono text-lg font-semibold text-[#0C2923] tabular-nums focus:outline-none"
                                />
                              </div>
                              <div className="rounded-xl border border-[#173F35]/15 p-3">
                                <label htmlFor="conf-credit" className="block text-xs text-[#242521]/65">
                                  Customer Udhar (₹)
                                </label>
                                <input
                                  id="conf-credit"
                                  type="number"
                                  min="0"
                                  value={editCreditRs}
                                  onChange={(e) => setEditCreditRs(e.target.value)}
                                  className="mt-1 w-full font-mono text-lg font-semibold text-[#C65A3A] tabular-nums focus:outline-none"
                                />
                              </div>
                            </div>

                            {Number(editCreditRs) > 0 && (
                              <div>
                                <label htmlFor="conf-cust" className="block text-xs text-[#242521]/65">
                                  Customer Name for Udhar
                                </label>
                                <select
                                  id="conf-cust"
                                  value={editCustomerName}
                                  onChange={(e) => setEditCustomerName(e.target.value)}
                                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-[#F8F5EE] px-3 py-2 text-sm"
                                >
                                  <option value="">Select customer...</option>
                                  {state.customers.map((c) => (
                                    <option key={c.id} value={c.name}>
                                      {c.name} (Current: {formatINR(c.balancePaise)})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}

                        {parsed.credit && (
                          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-xl border border-[#173F35]/15 p-3">
                              <label htmlFor="khata-cust" className="block text-xs text-[#242521]/65">
                                Customer Name
                              </label>
                              <input
                                id="khata-cust"
                                type="text"
                                value={editCustomerName}
                                onChange={(e) => setEditCustomerName(e.target.value)}
                                className="mt-1 w-full text-sm font-semibold text-[#0C2923] focus:outline-none"
                              />
                            </div>
                            <div className="rounded-xl border border-[#173F35]/15 p-3">
                              <label htmlFor="khata-amt" className="block text-xs text-[#242521]/65">
                                Amount (₹)
                              </label>
                              <input
                                id="khata-amt"
                                type="number"
                                min="1"
                                value={editCreditRs}
                                onChange={(e) => setEditCreditRs(e.target.value)}
                                className="mt-1 w-full font-mono text-lg font-semibold text-[#0C2923] tabular-nums focus:outline-none"
                              />
                            </div>
                          </div>
                        )}

                        {parsed.expense && (
                          <div className="mt-4 rounded-xl bg-[#F8F5EE] p-4 font-mono text-sm tabular-nums">
                            <p className="font-semibold text-[#0C2923]">
                              {parsed.expense.category}: {formatINR(parsed.expense.amountPaise)}
                            </p>
                            <p className="mt-1 font-sans text-xs text-[#242521]/75">
                              {parsed.expense.description} · Paid via {parsed.expense.paymentMethod.toUpperCase()}
                            </p>
                          </div>
                        )}

                        {parsed.reminder && (
                          <div className="mt-4 rounded-xl bg-[#F8F5EE] p-4 text-sm">
                            <p className="font-semibold text-[#0C2923]">{parsed.reminder.title}</p>
                            <p className="mt-1 text-xs text-[#242521]/70">
                              Due: {new Date(parsed.reminder.dueAt).toLocaleString('en-IN')}
                            </p>
                          </div>
                        )}

                        {parsed.cashMovement && (
                          <div className="mt-4 rounded-xl bg-[#F8F5EE] p-4 font-mono text-sm tabular-nums">
                            <p className="font-semibold text-[#0C2923]">
                              {parsed.cashMovement.type === 'deposit' || parsed.cashMovement.type === 'cash_received'
                                ? 'Drawer Cash Deposit'
                                : 'Drawer Cash Withdrawal'}
                              : {formatINR(parsed.cashMovement.amountPaise)}
                            </p>
                            <p className="mt-1 font-sans text-xs text-[#242521]/75">
                              {parsed.cashMovement.description}
                            </p>
                          </div>
                        )}

                        {parsed.purchaseOrder && (
                          <div className="mt-4 rounded-xl bg-[#F8F5EE] p-4 text-sm">
                            <p className="font-semibold text-[#0C2923]">
                              Supplier: {parsed.purchaseOrder.supplierName}
                            </p>
                            <p className="mt-1 font-mono text-xs text-[#173F35] tabular-nums">
                              {parsed.purchaseOrder.productName} · {parsed.purchaseOrder.quantity}{' '}
                              {parsed.purchaseOrder.unit} · Est. Total{' '}
                              {formatINR(parsed.purchaseOrder.estimatedTotalPaise)}
                            </p>
                          </div>
                        )}

                        {parsed.customerCreate && (
                          <div className="mt-4 rounded-xl bg-[#F8F5EE] p-4 text-sm">
                            <p className="font-semibold text-[#0C2923]">
                              New Khata Customer: {parsed.customerCreate.name}
                            </p>
                            <p className="mt-1 font-mono text-xs text-[#242521]/75 tabular-nums">
                              Default Credit Limit:{' '}
                              {formatINR(parsed.customerCreate.creditLimitPaise || 300000)}
                            </p>
                          </div>
                        )}

                        {parsed.intent === 'cash_closing' && parsed.queryResult && (
                          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-xl bg-[#EEE6D7]/70 p-3">
                              <p className="text-xs text-[#242521]/65">Expected Drawer Cash</p>
                              <p className="mt-1 font-mono text-xl font-semibold text-[#0C2923] tabular-nums">
                                {parsed.queryResult.valueText}
                              </p>
                            </div>
                            <div className="rounded-xl border border-[#173F35]/20 p-3">
                              <label htmlFor="actual-cash-close" className="block text-xs text-[#242521]/65">
                                Actual Counted Cash (₹)
                              </label>
                              <input
                                id="actual-cash-close"
                                type="number"
                                value={actualCashInputRs}
                                onChange={(e) => setActualCashInputRs(e.target.value)}
                                className="mt-1 w-full font-mono text-xl font-semibold text-[#173F35] tabular-nums focus:outline-none"
                              />
                            </div>
                          </div>
                        )}

                        <div className="mt-5 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setUiState('idle')}
                            className="rounded-xl border border-[#173F35]/20 px-4 py-2 text-sm font-medium text-[#242521] hover:bg-[#F8F5EE]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyCommit}
                            onClick={handleConfirmOperation}
                            className="flex items-center gap-2 rounded-xl bg-[#173F35] px-5 py-2.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Confirm &amp; Save
                          </button>
                        </div>
                      </motion.div>
                    )}

                  {uiState === 'success' && (
                    <motion.div
                      key="success"
                      initial={{ opacity: 0.92, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.12 }}
                      className="mt-2 rounded-2xl border border-[#173F35]/25 bg-[#D8E8D8]/70 p-5"
                    >
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="h-6 w-6 shrink-0 text-[#173F35]" aria-hidden="true" />
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-display text-lg font-semibold text-[#0C2923]">
                              {parsed?.queryResult ? parsed.queryResult.headline : 'Transaction Confirmed'}
                            </h4>
                            <div className="flex items-center gap-1.5">
                              {parsed?.detectedLanguageName && (
                                <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#173F35]">
                                  {parsed.detectedLanguageName}
                                </span>
                              )}
                              {parsed?.queryResult?.dateRangeLabel && (
                                <span className="rounded-md bg-[#173F35]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0C2923]">
                                  {parsed.queryResult.dateRangeLabel}
                                </span>
                              )}
                            </div>
                          </div>

                          {parsed?.translatedMeaning && (
                            <p className="mt-1 text-xs text-[#242521]/70">
                              Understood: {parsed.translatedMeaning}
                            </p>
                          )}

                          {parsed?.queryResult && (
                            <p className="mt-1.5 font-mono text-2xl font-bold text-[#173F35] tabular-nums">
                              {parsed.queryResult.valueText}
                            </p>
                          )}

                          <p className="mt-1.5 text-sm text-[#0C2923]">{successMessage}</p>

                          {parsed?.queryResult?.details && parsed.queryResult.details.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs text-[#242521]/80">
                              {parsed.queryResult.details.map((d, idx) => (
                                <li key={idx}>• {d}</li>
                              ))}
                            </ul>
                          )}

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                speakConfirmation(successMessage, parsed?.detectedLanguage || 'hi', {
                                  isOnline: effectiveOnline,
                                  muted: false,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-3.5 py-2 text-xs font-semibold text-[#F8F5EE]"
                            >
                              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Speak Again
                            </button>
                            {parsed?.queryResult?.suggestedTab && parsed.queryResult.suggestedTab !== 'voice' && (
                              <button
                                type="button"
                                onClick={() => setActiveTab(parsed.queryResult!.suggestedTab as AppTab)}
                                className="inline-flex items-center gap-1 rounded-xl border border-[#173F35]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
                              >
                                Open Screen
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setUiState('idle');
                                setParsed(null);
                                setTranscript('');
                              }}
                              className="rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2923]"
                            >
                              New Voice Command
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {uiState === 'error' && (
                    <motion.div
                      key="error"
                      initial={{ opacity: 0.92, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.12 }}
                      className="mt-2 rounded-2xl border border-[#C65A3A]/35 bg-[#C65A3A]/10 p-5"
                    >
                      <div className="flex items-start gap-3">
                        <AlertCircle className="h-5 w-5 shrink-0 text-[#C65A3A]" aria-hidden="true" />
                        <div>
                          <p className="text-sm font-semibold text-[#0C2923]">Could not process voice request</p>
                          <p className="mt-1 text-xs text-[#242521]/80">{errorMessage}</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {transcript && (
                              <button
                                type="button"
                                onClick={() => processTranscript(transcript)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-3.5 py-2 text-xs font-semibold text-[#F8F5EE]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Retry Transcript
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setUiState('idle')}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2923]"
                            >
                              Try Speaking Again
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Accessibility / Fallback Text Entry */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (textInput.trim()) {
                      unlockAudioOutput();
                      const submitted = textInput;
                      setTextInput('');
                      processTranscript(submitted);
                    }
                  }}
                  className="mt-6 flex items-center gap-2 border-t border-[#173F35]/10 pt-4"
                >
                  <label htmlFor="voice-text-fallback" className="sr-only">
                    Type a command in Hindi or English
                  </label>
                  <input
                    id="voice-text-fallback"
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Speak or type (e.g., Maggi ke kitne packet hain? / 10 aur add kar do)"
                    className="flex-1 rounded-xl border border-[#173F35]/20 bg-white px-4 py-2.5 text-sm text-[#242521] placeholder:text-[#242521]/45 focus:border-[#173F35] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Run voice text command"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] whitespace-nowrap"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Run
                  </button>
                </form>
              </div>
            </div>

            {/* Right: Suggested Voice Commands & Conversation History */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-2xl border border-[#173F35]/15 bg-white p-5">
                <div className="flex items-center gap-2 text-[#173F35]">
                  <Sparkles className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-[#0C2923]">Suggested Voice Commands</h3>
                </div>
                <p className="mt-1 text-xs text-[#242521]/70">
                  Tap in sequence (try Step 1 then Step 2) to see multi-turn context awareness in action.
                </p>
                <div className="mt-3 space-y-2">
                  {SUGGESTED_COMMANDS.map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      onClick={() => {
                        setTextInput(cmd.text);
                        processTranscript(cmd.text);
                      }}
                      className="w-full rounded-xl border border-[#173F35]/12 bg-[#F8F5EE] px-3.5 py-2.5 text-left hover:border-[#173F35]/35 hover:bg-[#EEE6D7]/70 transition-colors"
                    >
                      <p className="text-[11px] font-semibold text-[#C65A3A]">{cmd.label}</p>
                      <p className="mt-0.5 text-xs font-medium text-[#0C2923]">{cmd.text}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#173F35]/15 bg-white p-5">
                <h3 className="font-display text-lg font-semibold text-[#0C2923]">Recent Voice History</h3>
                <div className="mt-3 space-y-3 max-h-72 overflow-y-auto pr-1">
                  {state.voiceHistory.length === 0 ? (
                    <p className="text-xs text-[#242521]/65 py-4 text-center">
                      No confirmed voice transactions yet. Speak or run a command above.
                    </p>
                  ) : (
                    state.voiceHistory.slice(0, 8).map((vh) => (
                      <div key={vh.id} className="border-b border-[#173F35]/10 pb-2.5 last:border-b-0">
                        <p className="text-xs font-medium text-[#0C2923]">&ldquo;{vh.transcript}&rdquo;</p>
                        <p className="mt-1 text-xs text-[#173F35]">{vh.responseText}</p>
                        <p className="mt-1 text-[11px] text-[#242521]/55">
                          {vh.detectedLanguage.toUpperCase()} ·{' '}
                          {new Date(vh.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
