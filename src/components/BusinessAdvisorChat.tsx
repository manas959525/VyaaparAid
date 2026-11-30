import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bot, Loader2, Mic, MicOff, RotateCcw, Send, Sparkles, User } from 'lucide-react';
import { AudioRecorderController, startAudioCapture } from '../lib/audio';
import { useStore } from '../lib/StoreContext';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
}

const ADVISOR_SUGGESTIONS = [
  'Which items are running low and need urgent supplier reorder?',
  'Draft a polite Hindi WhatsApp reminder for overdue customer khata.',
  'Summarize my GST Output tax versus Input ITC payable.',
  'How can I clear slow-moving stock without losing margin?',
];

export const BusinessAdvisorChat: React.FC = () => {
  const { state, effectiveOnline } = useStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [speedMode, setSpeedMode] = useState<'balanced' | 'fast'>('balanced');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<AudioRecorderController | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  if (!state) return null;

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || sending) return;
    if (!effectiveOnline) {
      setError('You appear to be offline. Reconnect to chat with the Gemini Business Advisor.');
      return;
    }

    setError('');
    if (!textToSend) setInput('');

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          speedMode,
          preferredLanguage: state.shop.language,
        }),
      });
      const data = (await res.json()) as { reply?: string; model?: string; error?: string };
      if (!res.ok || !data.reply) {
        setError(data.error || 'Advisor request failed.');
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply!,
          model: data.model,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error reaching advisor.');
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = async () => {
    if (recording) {
      const ctrl = recorderRef.current;
      recorderRef.current = null;
      setRecording(false);
      if (!ctrl) return;
      setTranscribing(true);
      try {
        const audio = await ctrl.stop();
        if (audio) {
          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: audio.base64, mimeType: audio.mimeType }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (res.ok && data.transcript) {
            setInput((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript!));
          } else {
            setError(data.error || 'Could not transcribe audio clip.');
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Audio transcription failed.');
      } finally {
        setTranscribing(false);
      }
      return;
    }

    setError('');
    try {
      const ctrl = await startAudioCapture(() => undefined);
      recorderRef.current = ctrl;
      setRecording(true);
    } catch {
      setError('Microphone permission unavailable or blocked. Type your question below.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8 flex flex-col rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173F35]/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#173F35] text-[#E8A83E]">
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0C2923]">VyaaparAid Business Advisor</h2>
              <p className="text-xs text-[#242521]/70">
                Grounded in {state.shop.name}&apos;s live sales, khata, stock &amp; GST ledger
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl bg-[#EEE6D7] p-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSpeedMode('balanced')}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  speedMode === 'balanced' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                }`}
              >
                Balanced
              </button>
              <button
                type="button"
                onClick={() => setSpeedMode('fast')}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  speedMode === 'fast' ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                }`}
              >
                Quick Lite
              </button>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError('');
                }}
                aria-label="Clear chat history"
                className="inline-flex items-center gap-1 rounded-xl border border-[#173F35]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#242521] hover:bg-[#EEE6D7]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div ref={scrollRef} className="h-[380px] overflow-y-auto px-6 py-5 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center max-w-md mx-auto">
              <Sparkles className="h-8 w-8 text-[#E8A83E]" aria-hidden="true" />
              <p className="mt-3 font-display text-lg font-semibold text-[#0C2923]">
                Ask anything about your dukaan numbers
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#242521]/70">
                Get multi-turn advice on reorder quantities, customer khata recovery messages, GST input credit, or
                profit margins using your real ledger figures.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    msg.role === 'user' ? 'bg-[#C65A3A] text-white' : 'bg-[#173F35] text-[#E8A83E]'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <User className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>

                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#173F35] text-[#F8F5EE]'
                      : 'border border-[#173F35]/15 bg-white text-[#242521]'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#242521]/65">
              <Loader2 className="h-4 w-4 animate-spin text-[#173F35]" aria-hidden="true" />
              Analyzing store ledger…
            </div>
          )}
        </div>

        {error && (
          <div className="mx-6 mb-3 flex items-start gap-2 rounded-xl border border-[#C65A3A]/35 bg-[#C65A3A]/10 px-4 py-2.5 text-xs text-[#0C2923]">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#C65A3A] mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2 border-t border-[#173F35]/10 p-4"
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={transcribing || sending}
            aria-label={recording ? 'Stop voice dictation' : 'Dictate question with microphone'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              recording
                ? 'border-[#C65A3A] bg-[#C65A3A] text-white'
                : 'border-[#173F35]/20 bg-white text-[#173F35] hover:bg-[#EEE6D7]'
            }`}
          >
            {transcribing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : recording ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <label htmlFor="advisor-chat-input" className="sr-only">
            Ask VyaaparAid Business Advisor
          </label>
          <input
            id="advisor-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about stock reorders, khata recovery, GST or margins..."
            className="flex-1 rounded-xl border border-[#173F35]/20 bg-white px-4 py-2.5 text-sm text-[#242521] placeholder:text-[#242521]/45 focus:border-[#173F35] focus:outline-none"
          />

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Send
          </button>
        </form>
      </div>

      {/* Right Column: Suggested Advisor Prompts */}
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-2xl border border-[#173F35]/15 bg-white p-5">
          <div className="flex items-center gap-2 text-[#173F35]">
            <Sparkles className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-[#0C2923]">Quick Advisor Prompts</h3>
          </div>
          <p className="mt-1 text-xs text-[#242521]/70">
            Click any topic to inspect insights grounded in your live store ledger.
          </p>
          <div className="mt-3 space-y-2">
            {ADVISOR_SUGGESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(prompt)}
                className="w-full rounded-xl border border-[#173F35]/12 bg-[#F8F5EE] px-3.5 py-2.5 text-left text-xs font-medium text-[#0C2923] hover:border-[#173F35]/35 hover:bg-[#EEE6D7]/70 transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
