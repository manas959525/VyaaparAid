import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type AudioInputDeviceInfo,
  createVoiceConditionedMicStream,
  detectMicrophoneAvailability,
  listAudioInputDevices,
} from '../lib/audio';
import { LivePcmPlayer, floatTo16BitPcmBase64 } from '../lib/liveAudio';
import { useStore } from '../lib/StoreContext';

type LiveStatus = 'idle' | 'connecting' | 'connected' | 'error';

interface TranscriptLine {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
}

export const LiveVoiceConversationPanel: React.FC = () => {
  const { state, effectiveOnline } = useStore();
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [error, setError] = useState('');
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [textTurn, setTextTurn] = useState('');
  const [liveLevel, setLiveLevel] = useState(0.15);
  const [micDevices, setMicDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('default');
  const [micSensitivity, setMicSensitivity] = useState<'normal' | 'boost'>('normal');

  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<LivePcmPlayer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micMutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  micMutedRef.current = micMuted;
  speakerMutedRef.current = speakerMuted;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  const cleanup = () => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    setLiveLevel(0.15);
  };

  useEffect(() => {
    listAudioInputDevices().then(setMicDevices).catch(() => undefined);
    return () => {
      cleanup();
    };
  }, []);

  if (!state) return null;

  const appendTranscript = (speaker: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setLines((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim() },
        ];
      }
      return [...prev, { id: `${speaker}-${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const startLiveSession = async () => {
    if (!effectiveOnline) {
      setError('Live Voice Call requires an active internet connection. Use Smart Voice Agent in offline mode.');
      setStatus('error');
      return;
    }

    cleanup();
    setError('');
    setLines([]);
    setStatus('connecting');

    const micCheck = await detectMicrophoneAvailability();
    if (!micCheck.supported || !micCheck.hasDevice) {
      setError('No working microphone was detected on this device. Connect a microphone to start a live call.');
      setStatus('error');
      return;
    }
    if (micCheck.permissionState === 'denied') {
      setError('Microphone permission is blocked. Allow microphone access in your browser settings and retry.');
      setStatus('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          ...(selectedDeviceId !== 'default' ? { deviceId: { ideal: selectedDeviceId } } : {}),
        },
      });
      streamRef.current = stream;
      listAudioInputDevices().then(setMicDevices).catch(() => undefined);

      const player = new LivePcmPlayer();
      playerRef.current = player;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-voice?lang=${state.shop.language}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as {
            ready?: boolean;
            audio?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            interrupted?: boolean;
            error?: string;
          };

          if (payload.error) {
            setError(payload.error);
            setStatus('error');
            cleanup();
            return;
          }
          if (payload.ready) {
            setStatus('connected');
          }
          if (payload.interrupted) {
            playerRef.current?.interrupt();
          }
          if (payload.audio && !speakerMutedRef.current) {
            playerRef.current?.enqueueBase64Pcm(payload.audio);
          }
          if (payload.inputTranscript) {
            appendTranscript('user', payload.inputTranscript);
          }
          if (payload.outputTranscript) {
            appendTranscript('assistant', payload.outputTranscript);
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onerror = () => {
        setError('Could not connect to live voice server. Please retry.');
        setStatus('error');
        cleanup();
      };

      ws.onclose = () => {
        setStatus((curr) => (curr === 'connected' || curr === 'connecting' ? 'idle' : curr));
      };

      const { audioCtx, compressor } = createVoiceConditionedMicStream(stream, micSensitivity, 16000);
      audioCtxRef.current = audioCtx;
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (micMutedRef.current) {
          setLiveLevel(0.12);
          return;
        }
        const channel = e.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < channel.length; i++) {
          sumSq += channel[i] * channel[i];
        }
        const rms = Math.min(1, Math.sqrt(sumSq / channel.length) * 4);
        setLiveLevel(Math.max(0.15, rms));

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const base64Pcm = floatTo16BitPcmBase64(channel);
          wsRef.current.send(JSON.stringify({ audio: base64Pcm }));
        }
      };

      compressor.connect(processor);
      const silentSink = audioCtx.createGain();
      silentSink.gain.value = 0;
      processor.connect(silentSink);
      silentSink.connect(audioCtx.destination);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone access was denied or unavailable for live voice.'
      );
      setStatus('error');
      cleanup();
    }
  };

  const stopLiveSession = () => {
    cleanup();
    setStatus('idle');
  };

  const sendTypedTurn = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textTurn.trim();
    if (!clean || status !== 'connected' || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: clean }));
    appendTranscript('user', clean);
    setTextTurn('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8 rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173F35]/10 pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                status === 'connected' ? 'bg-[#C65A3A] text-white' : 'bg-[#173F35] text-[#E8A83E]'
              }`}
            >
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0C2923]">VyaaparAid Live Voice Call</h2>
              <p className="text-xs text-[#242521]/70">
                Real-time two-way spoken conversation grounded in {state.shop.name}&apos;s live ledger
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status === 'connected' && (
              <>
                <button
                  type="button"
                  onClick={() => setMicMuted((m) => !m)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    micMuted
                      ? 'border-[#C65A3A]/35 bg-[#C65A3A]/10 text-[#C65A3A]'
                      : 'border-[#173F35]/15 bg-white text-[#173F35]'
                  }`}
                >
                  {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {micMuted ? 'Mic Muted' : 'Mic Live'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpeakerMuted((s) => {
                      if (!s) playerRef.current?.interrupt();
                      return !s;
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#242521]"
                >
                  {speakerMuted ? <VolumeX className="h-3.5 w-3.5 text-[#C65A3A]" /> : <Volume2 className="h-3.5 w-3.5 text-[#173F35]" />}
                  {speakerMuted ? 'Audio Off' : 'Audio On'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Audio Conditioning Controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#173F35]/10 bg-white px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="live-mic-select" className="font-semibold text-[#242521]/70">
              Mic:
            </label>
            <select
              id="live-mic-select"
              disabled={status === 'connected' || status === 'connecting'}
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="rounded-lg border border-[#173F35]/20 bg-[#F8F5EE] px-2 py-1 text-xs text-[#0C2923] disabled:opacity-60"
            >
              <option value="default">System Default</option>
              {micDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#EEE6D7] p-0.5">
            <button
              type="button"
              disabled={status === 'connected' || status === 'connecting'}
              onClick={() => setMicSensitivity('normal')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 ${
                micSensitivity === 'normal' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
              }`}
            >
              Normal Filter
            </button>
            <button
              type="button"
              disabled={status === 'connected' || status === 'connecting'}
              onClick={() => setMicSensitivity('boost')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 ${
                micSensitivity === 'boost' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
              }`}
            >
              Boost Quiet
            </button>
          </div>
        </div>

        {/* Center Call Stage */}
        <div className="py-6 flex flex-col items-center text-center">
          <div className="relative flex items-center justify-center">
            {status === 'connected' && (
              <div
                className="absolute h-28 w-28 rounded-full bg-[#C65A3A]/25 animate-pulse"
                aria-hidden="true"
              />
            )}
            <button
              type="button"
              onClick={status === 'connected' || status === 'connecting' ? stopLiveSession : startLiveSession}
              className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 ${
                status === 'connected' || status === 'connecting'
                  ? 'bg-[#C65A3A] text-white'
                  : 'bg-[#173F35] text-[#F8F5EE] hover:bg-[#0C2923]'
              }`}
              aria-label={status === 'connected' ? 'End live voice call' : 'Start live voice call'}
            >
              {status === 'connected' || status === 'connecting' ? (
                <PhoneOff className="h-8 w-8" aria-hidden="true" />
              ) : (
                <Phone className="h-8 w-8" aria-hidden="true" />
              )}
            </button>
          </div>

          <p className="mt-4 text-sm font-medium text-[#0C2923]">
            {status === 'idle' && 'Start a natural hands-free call with your store assistant'}
            {status === 'connecting' && 'Connecting real-time audio channel…'}
            {status === 'connected' && 'Live call active — speak naturally or interrupt anytime'}
            {status === 'error' && 'Live call disconnected'}
          </p>

          {/* Acoustic equalizer visualization */}
          <div className="mt-4 flex h-8 items-center justify-center gap-1" aria-hidden="true">
            {Array.from({ length: 16 }).map((_, idx) => {
              const factor = Math.sin((idx / 15) * Math.PI) * 0.65 + 0.35;
              return (
                <motion.span
                  key={idx}
                  animate={{
                    scaleY: status === 'connected' ? Math.max(0.18, liveLevel * factor) : 0.16,
                  }}
                  transition={{ duration: 0.1 }}
                  className={`h-7 w-1 rounded-full ${
                    status === 'connected' ? 'bg-[#C65A3A]' : 'bg-[#173F35]/25'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#C65A3A]/35 bg-[#C65A3A]/10 px-4 py-3 text-xs text-[#0C2923]">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#C65A3A] mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Live Transcript Stream */}
        <div
          ref={scrollRef}
          className="h-64 overflow-y-auto rounded-2xl border border-[#173F35]/10 bg-white p-4 space-y-3"
        >
          {lines.length === 0 ? (
            <p className="py-16 text-center text-xs text-[#242521]/55">
              Live speech &amp; assistant captions will appear here as you speak.
            </p>
          ) : (
            lines.map((line) => (
              <div
                key={line.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  line.speaker === 'user'
                    ? 'ml-auto max-w-[82%] bg-[#173F35] text-[#F8F5EE]'
                    : 'mr-auto max-w-[82%] bg-[#EEE6D7] text-[#0C2923]'
                }`}
              >
                <span className="block text-[10px] font-semibold opacity-70 mb-0.5">
                  {line.speaker === 'user' ? 'You' : 'VyaaparAid Live'}
                </span>
                {line.text}
              </div>
            ))
          )}
        </div>

        {/* Typed Turn Fallback during active call */}
        <form onSubmit={sendTypedTurn} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={textTurn}
            onChange={(e) => setTextTurn(e.target.value)}
            disabled={status !== 'connected'}
            placeholder={
              status === 'connected'
                ? 'Or type a quick question during the live call...'
                : 'Start the live call above to send live turns'
            }
            className="flex-1 rounded-xl border border-[#173F35]/20 bg-white px-4 py-2.5 text-sm text-[#242521] disabled:opacity-60 focus:border-[#173F35] focus:outline-none"
          />
          <button
            type="submit"
            disabled={status !== 'connected' || !textTurn.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2.5 text-sm font-semibold text-[#F8F5EE] disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Send
          </button>
        </form>
      </div>

      {/* Right Side Guide */}
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-2xl border border-[#173F35]/15 bg-white p-5 space-y-3">
          <h3 className="font-display text-lg font-semibold text-[#0C2923]">Hands-Free Counter Mode</h3>
          <p className="text-xs leading-relaxed text-[#242521]/75">
            Use Live Voice Call when you want continuous conversational answers without tapping the mic for every turn—ideal during morning inventory checks or evening galla closing.
          </p>
          <ul className="space-y-2 text-xs text-[#242521]/80 border-t border-[#173F35]/10 pt-3">
            <li>• Ask naturally in Hindi or English</li>
            <li>• Interrupt mid-sentence whenever you need a quick answer</li>
            <li>• Grounded strictly in {state.shop.name}&apos;s live numbers</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
