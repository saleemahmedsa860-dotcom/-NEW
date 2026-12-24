import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  RotateCcw,
  Copy,
  Check,
  Square,
  MessageCircle,
  Scale,
  AlertCircle,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const STARTER_QUESTIONS = [
  'كيف تحسب المذاهب الإسلامية وقت صلاة العصر بموضوعية؟',
  'أشعر بضغط يومي، كيف أنظّم وقتي وأستعيد هدوئي؟',
  'ما أوجه التشابه والاختلاف في مفهوم الصيام بين الأديان السماوية؟',
  'أريد التحدث معك عن موضوع عام، كيف تساعدني؟',
];

const INITIAL_GREETING: ChatMessage = {
  id: 'akhi-welcome',
  role: 'model',
  text: 'أهلاً بك، أنا «أخي». يسعدني التحاور معك والإجابة عن أسئلتك في أي موضوع عام أو معرفي أو فكري بهدوء ووضوح وحياد تام، دون تبنّي أي مذهب أو دين. بمَ تحب أن نبدأ حديثنا اليوم؟',
};

export const AkhiChatView: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const resetChat = () => {
    stopGeneration();
    setMessages([INITIAL_GREETING]);
    setErrorMsg('');
    setInput('');
  };

  const copyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard?.writeText(msg.text);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;
    if (text.length > 2000) {
      setErrorMsg('يرجى اختصار الرسالة لتكون أقل من 2000 حرف.');
      return;
    }

    setErrorMsg('');
    if (!overrideText) setInput('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
    };
    const modelMsgId = `m_${Date.now() + 1}`;
    const placeholderModelMsg: ChatMessage = {
      id: modelMsgId,
      role: 'model',
      text: '',
    };

    const historyForApi = [...messages.filter((m) => m.id !== INITIAL_GREETING.id), userMsg]
      .slice(-24)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg, placeholderModelMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/akhi/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: historyForApi }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let serverError = 'تعذر الحصول على رد من «أخي» حالياً.';
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) serverError = errJson.error;
        } catch {
          // ignore JSON parse failure
        }
        setErrorMsg(serverError);
        setMessages((prev) => prev.filter((m) => m.id !== modelMsgId));
        return;
      }

      if (!response.body) {
        setErrorMsg('لم يتم استلام بث الاستجابة من الخادم.');
        setMessages((prev) => prev.filter((m) => m.id !== modelMsgId));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';

      const processSseEvent = (evt: string) => {
        const line = evt
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) return;

        try {
          const payload = JSON.parse(line.slice(6)) as {
            text?: string;
            done?: boolean;
            error?: string;
          };
          if (payload.error) {
            setErrorMsg(payload.error);
          } else if (payload.text) {
            setMessages((prev) =>
              prev.map((m) => (m.id === modelMsgId ? { ...m, text: m.text + payload.text } : m))
            );
          }
        } catch {
          // ignore partial SSE line
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split('\n\n');
        sseBuffer = events.pop() ?? '';

        for (const evt of events) {
          processSseEvent(evt);
        }
      }
      if (sseBuffer.trim()) {
        processSseEvent(sseBuffer);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setErrorMsg('تعذر الاتصال بالخادم. يرجى التحقق من الشبكة والمحاولة مرة أخرى.');
        setMessages((prev) =>
          prev.filter((m) => m.id !== modelMsgId || m.text.trim().length > 0)
        );
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const hasUserMessages = messages.some((m) => m.role === 'user');

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Header Banner */}
      <div className="surface-card p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#09644C] to-[#042E22] dark:from-[#EBD082] dark:to-[#C89E3B] text-amber-200 dark:text-[#05291E] flex items-center justify-center shadow-md shrink-0">
            <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
              أخي — الحوار والمساعد الذكي
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-0.5 flex items-start sm:items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
              <span>محايد تماماً؛ يجيب عن أسئلتك بموضوعية دون تبنّي أي مذهب أو دين.</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetChat}
          className="btn-secondary w-full sm:w-auto py-2 px-3.5 text-xs sm:text-sm shrink-0"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>محادثة جديدة</span>
        </button>
      </div>

      {/* Chat Container */}
      <div className="surface-card flex flex-col h-[calc(100dvh-14.5rem)] sm:h-[calc(100dvh-15.5rem)] min-h-[380px] max-h-[760px] overflow-hidden">
        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const isEmptyStreaming = isStreaming && !isUser && msg.text.length === 0;

            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3.5 space-y-2 ${
                    isUser
                      ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white shadow-sm'
                      : 'bg-stone-50 dark:bg-[#07110E] border border-stone-200/80 dark:border-emerald-900/50 text-stone-900 dark:text-stone-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span
                      className={`text-[11px] font-bold ${
                        isUser
                          ? 'text-amber-200'
                          : 'text-emerald-800 dark:text-amber-300'
                      }`}
                    >
                      {isUser ? 'أنت' : 'أخي'}
                    </span>
                    {!isUser && msg.text.length > 0 && (
                      <button
                        type="button"
                        onClick={() => copyMessage(msg)}
                        className="text-stone-400 hover:text-emerald-800 dark:hover:text-amber-300 transition-colors cursor-pointer"
                        title="نسخ الرد"
                        aria-label="نسخ الرد"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-amber-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {isEmptyStreaming ? (
                    <div className="flex items-center gap-1.5 py-1 text-xs text-stone-500 dark:text-stone-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-amber-400 animate-pulse" />
                      <span>أخي يكتب الرد...</span>
                    </div>
                  ) : (
                    <p className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          {!hasUserMessages && (
            <div className="pt-2 space-y-2.5">
              <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                أمثلة يمكنك طرحها على أخي:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="btn-secondary justify-start text-right py-2.5 px-3.5 text-xs sm:text-sm leading-snug"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={scrollAnchorRef} />
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-4 sm:mx-6 mb-3 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-stone-200/80 dark:border-emerald-900/50 bg-stone-50/70 dark:bg-[#07110E]/80 p-2.5 sm:p-4 flex items-end gap-2 sm:gap-2.5"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={2000}
            placeholder="اسأل أخي عن أي موضوع أو تحدّث معه..."
            className="min-w-0 flex-1 resize-none rounded-2xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-3.5 sm:px-4 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-emerald-700 dark:focus:border-amber-400"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={stopGeneration}
              className="btn-gold min-h-[44px] py-3 px-4 shrink-0"
              aria-label="إيقاف التوليد"
            >
              <Square className="w-4 h-4 fill-current" />
              <span className="hidden sm:inline">إيقاف</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="btn-primary min-h-[44px] py-3 px-4 shrink-0"
              aria-label="إرسال"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">إرسال</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
