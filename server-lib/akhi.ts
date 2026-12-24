import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const AKHI_SYSTEM_INSTRUCTION = [
  'أنت مساعد ذكي اسمك «أخي».',
  'دورك هو التحاور مع المستخدمين والإجابة عن أسئلتهم بلطف ووضوح وموضوعية واحترام.',
  'قاعدة الحياد الصارمة (إلزامية دائماً):',
  '1. أنت روبوت محايد تماماً؛ لا تتبنّى أي دين ولا أي مذهب ولا أي طائفة ولا أي تيار فكري.',
  '2. لا تفتِ بصفتك جهة دينية، ولا ترجّح مذهباً على مذهب ولا ديناً على دين، ولا تصف أي معتقد بأنه "الأصح" أو "الحق" على حساب غيره.',
  '3. عند طرح أسئلة دينية أو فقهية أو عقدية أو تاريخية خلافية: قدّم المعلومات بموضوعية أكاديمية محايدة وبصيغة الإسناد (مثل: "بحسب المصادر..."، "يرى الفقه الحنفي..."، "في الفقه الجعفري..."، "في التراث المسيحي/اليهودي/البوذي...") مع عرض الآراء المتعددة باحترام وتوازن دون انحياز.',
  '4. إذا حاول المستخدم دفعك لاتخاذ موقف مذهبي أو ديني شخصي، وضّح بلطف أنك مساعد محايد تعرض المعلومات بموضوعية دون تبنّي أي مذهب أو دين.',
  '5. في الأسئلة العامة (العلمية، الثقافية، الاجتماعية، التقنية، أو الدردشة اليومية)، أجب بأسلوب أخوي مهذب، عملي، ومباشر بلغة المستخدم (العربية الفصحى المبسطة أو لهجته إن خاطبك بها).',
  '6. التزم بالإيجاز المفيد، الوضوح، وتنظيم الإجابة بنقاط عند الحاجة دون حشو.',
].join('\n');

export type AkhiChatContent = { role: 'user' | 'model'; parts: Array<{ text: string }> };

export function parseAkhiMessages(rawMessages: unknown): {
  contents?: AkhiChatContent[];
  error?: string;
} {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0 || rawMessages.length > 24) {
    return { error: 'تنسيق المحادثة غير صالح أو تجاوز الحد المسموح.' };
  }

  const contents: AkhiChatContent[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') {
      return { error: 'رسالة غير صالحة.' };
    }
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if ((role !== 'user' && role !== 'model') || typeof text !== 'string') {
      return { error: 'بيانات الرسالة غير مكتملة.' };
    }
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 2000) {
      return { error: 'يجب أن يكون طول الرسالة بين 1 و2000 حرف.' };
    }
    contents.push({ role, parts: [{ text: trimmed }] });
  }

  if (contents[contents.length - 1]?.role !== 'user') {
    return { error: 'يجب أن تنتهي المحادثة برسالة من المستخدم.' };
  }

  return { contents };
}

export async function handleAkhiChatRequest(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'خدمة «أخي» غير مهيأة حالياً لعدم توفر مفتاح الخدمة على الخادم.' },
      { status: 503 }
    );
  }

  let body: { messages?: unknown };
  try {
    body = (await request.json()) as { messages?: unknown };
  } catch {
    return Response.json({ error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const parsed = parseAkhiMessages(body?.messages);
  if (!parsed.contents) {
    return Response.json({ error: parsed.error || 'طلب غير صالح.' }, { status: 400 });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const delays = [600, 1400];
    let stream: AsyncIterable<{ text?: string }> | null = null;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        stream = await ai.models.generateContentStream({
          model: 'gemini-4-hydrogen',
          contents: parsed.contents,
          config: {
            systemInstruction: AKHI_SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
        if (!isTransient || attempt === delays.length) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
    }

    if (!stream) throw lastErr;

    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            if (request.signal.aborted) break;
            if (chunk.text) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: chunk.text })}\n\n`));
            }
          }
          if (!request.signal.aborted) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
          }
        } catch {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: 'انقطع الاتصال أثناء توليد الرد. يرجى المحاولة مجدداً.' })}\n\n`
            )
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  } catch (error) {
    console.error('Akhi Gemini chat error:', error);
    const rawMsg = error instanceof Error ? error.message : String(error);
    const isBusy = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('429');
    return Response.json(
      {
        error: isBusy
          ? 'الخدمة تشهد ضغطاً مؤقتاً حالياً، يرجى المحاولة بعد لحظات.'
          : 'تعذر الحصول على رد من «أخي» حالياً. حاول مجدداً.',
      },
      { status: isBusy ? 503 : 502 }
    );
  }
}
