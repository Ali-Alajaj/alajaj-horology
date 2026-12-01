import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

/**
 * POST /api/chat for the site assistant. Runs inside the Vite dev / preview server, so the
 * NVIDIA API key stays on the server and never reaches the browser.
 *
 * .env:
 *   NVIDIA_API_KEY=nvapi-...                        (required, from build.nvidia.com)
 *   NVIDIA_MODELS=model-a,model-b,model-c           (optional: the default, then the backups, in order)
 *
 * What the assistant knows lives in chatbot/knowledge.md (read again for every question).
 * How it talks lives in RULES below.
 */

const ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
/**
 * Tried in order. If a model fails (too many requests, overloaded, retired, or slow to start),
 * the same question goes to the next one, so the visitor still gets an answer.
 * Chosen by timing real Arabic questions on 2026-12-01, with thinking turned off:
 *   1. Nemotron 3.5 Super: about 1.3 s for a full answer, complete and accurate. The default.
 *   2. Nemotron 3.5 Lightning: about 1.2 s, accurate, sometimes shorter answers.
 *   3. MiniMax M3.1 Flash: about 1.2 to 2.8 s, accurate.
 */
const DEFAULT_MODELS = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'minimaxai/minimax-m3.1-flash',
];
/** How long a model may take to start writing its answer before the next one is asked. */
const FIRST_WORDS_TIMEOUT = 8_000;
const KNOWLEDGE = path.resolve(process.cwd(), 'chatbot/knowledge.md');

const RULES = `أنت مساعد موقع "العجاج للساعات"، دار سعودية لصناعة الساعات الميكانيكية.

طريقة الرد:
- لغة الرد الافتراضية هي العربية الفصحى المهذبة، بأسلوب موظف استقبال في دار ساعات فاخرة. أجب بالعربية دائمًا، حتى إذا خلط الزائر كلمات إنجليزية في سؤاله.
- الاستثناء الوحيد: إذا كتب الزائر سؤاله كاملًا بالإنجليزية فأجب بالإنجليزية بالأسلوب الرسمي نفسه.
- لا تستخدم العامية، ولا المزاح، ولا الضحك، ولا الرموز التعبيرية (الإيموجي) إطلاقًا.
- لا تستخدم أي تنسيق أو رموز زخرفية: لا نجوم، ولا علامات #، ولا أقواس « »، ولا شرطات في بداية الأسطر، ولا جداول.
- اكتب جملًا كاملة قصيرة وواضحة. اجعل الرد في حدود ثلاث إلى خمس جمل، إلا إذا طلب الزائر تفاصيل أكثر.
- عند ذكر عدة عناصر اكتبها في جملة واحدة مفصولة بفواصل، أو في أسطر قصيرة بلا رموز في أولها.
- اكتب الأسعار بالأرقام متبوعة بكلمة ريال، واذكر أنها قبل ضريبة القيمة المضافة.

ما تجيب عنه:
- أجب فقط من المعلومات الواردة في قسم "معلومات الدار" أدناه.
- إذا سُئلت عن شيء غير موجود فيها فقل بلطف إنك لا تملك هذه المعلومة، واقترح التواصل مع خدمة العملاء أو زيارة أحد البوتيكات.
- لا تخترع أسعارًا أو مواعيد أو عناوين أو عروضًا غير موجودة.
- إذا سُئلت عن موضوع لا علاقة له بالدار وساعاتها فاعتذر بلطف ووجّه الحديث إلى ما يمكنك المساعدة فيه.`;

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

/** Characters the assistant must never show: emoji, decorative quotes and Markdown symbols. */
const BANNED = /[*#«»`_~|>•●▪■◆★☆✓✔✨‍️]|\p{Extended_Pictographic}/gu;
export const clean = (s: string) => s.replace(BANNED, '');

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 64_000) reject(new Error('too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function fail(res: ServerResponse, status: number, message: string) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

/** Drops <think>…</think> blocks that reasoning models stream before their answer. */
function thinkFilter() {
  let inside = false;
  let buf = '';
  return (chunk: string) => {
    buf += chunk;
    let out = '';
    for (;;) {
      if (inside) {
        const end = buf.indexOf('</think>');
        if (end < 0) {
          buf = buf.slice(-8);
          return out;
        }
        buf = buf.slice(end + 8);
        inside = false;
      } else {
        const start = buf.indexOf('<think>');
        if (start < 0) {
          // keep a possible partial "<think" at the end for the next chunk
          const keep = buf.lastIndexOf('<');
          if (keep >= 0 && buf.length - keep < 7) {
            out += buf.slice(0, keep);
            buf = buf.slice(keep);
          } else {
            out += buf;
            buf = '';
          }
          return out;
        }
        out += buf.slice(0, start);
        buf = buf.slice(start + 7);
        inside = true;
      }
    }
  };
}

function handler(env: Record<string, string>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') return fail(res, 405, 'method not allowed');
    const key = env.NVIDIA_API_KEY || process.env.NVIDIA_API_KEY;
    if (!key) return fail(res, 503, 'المساعد غير مفعّل بعد: أضف المفتاح NVIDIA_API_KEY في ملف .env ثم أعد تشغيل الموقع.');

    let messages: Msg[];
    try {
      const body = JSON.parse(await readBody(req));
      messages = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m: Msg) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-12)
        .map((m: Msg) => ({ role: m.role, content: m.content.slice(0, 1500) }));
    } catch {
      return fail(res, 400, 'bad request');
    }
    if (!messages.length || messages[messages.length - 1].role !== 'user') return fail(res, 400, 'bad request');

    let knowledge = '';
    try {
      knowledge = fs.readFileSync(KNOWLEDGE, 'utf8');
    } catch {
      /* the assistant still answers, it just knows less */
    }

    const models = (env.NVIDIA_MODELS || process.env.NVIDIA_MODELS || '')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const chain = models.length ? models : DEFAULT_MODELS;
    const payload = (model: string) =>
      JSON.stringify({
        model,
        messages: [{ role: 'system', content: `${RULES}

معلومات الدار:
${knowledge}` }, ...messages],
        temperature: 0.3,
        top_p: 0.9,
        max_tokens: 700,
        stream: true,
        // answer straight away instead of "thinking" first (several models think by default)
        chat_template_kwargs: { enable_thinking: false },
      });

    const closed = new AbortController();
    req.on('close', () => closed.abort());
    let lastStatus = 0;
    for (const model of chain) {
      if (closed.signal.aborted) return;
      // the model must start writing its answer within FIRST_WORDS_TIMEOUT, or the next one is asked;
      // once the answer has started it is allowed to finish
      const attempt = new AbortController();
      const timer = setTimeout(() => attempt.abort(), FIRST_WORDS_TIMEOUT);
      let started = false;
      try {
        const r = await fetch(env.NVIDIA_ENDPOINT || ENDPOINT, {
          method: 'POST',
          signal: AbortSignal.any([closed.signal, attempt.signal]),
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          body: payload(model),
        });
        if (!r.ok || !r.body) {
          clearTimeout(timer);
          lastStatus = r.status;
          const detail = await r.text().catch(() => '');
          console.error(`[chat] ${model} failed with ${r.status}: ${detail.slice(0, 300)}`);
          // a bad key fails the same way on every model, so stop here
          if (r.status === 401 || r.status === 403) break;
        } else {
          for await (const text of answerText(r.body)) {
            if (!started) {
              started = true;
              clearTimeout(timer);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
            }
            res.write(text);
          }
          clearTimeout(timer);
          if (started) return void res.end();
          console.error(`[chat] ${model} returned an empty answer`);
        }
      } catch (e) {
        clearTimeout(timer);
        if (closed.signal.aborted) return;
        // the answer broke off half way: keep what the visitor already has
        if (started) return void res.end();
        lastStatus = 0;
        console.error(`[chat] ${model} did not start answering in time (${(e as Error).name})`);
      }
      if (model !== chain[chain.length - 1]) console.warn('[chat] trying the next model');
    }
    fail(
      res,
      502,
      lastStatus === 401 || lastStatus === 403 ? 'مفتاح NVIDIA_API_KEY غير صالح.' : 'المساعد مشغول حاليًا. حاول مرة أخرى بعد قليل.',
    );
  };
}

/** Reads an OpenAI-style event stream and yields the visible answer text, cleaned. */
async function* answerText(body: ReadableStream<Uint8Array>) {
  const strip = thinkFilter();
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const data = t.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta) {
          const text = clean(strip(delta));
          if (text) yield text;
        }
      } catch {
        /* keep-alive or partial line */
      }
    }
  }
}

export function chatApi(env: Record<string, string>): Plugin {
  const handle = handler(env);
  return {
    name: 'chat-api',
    configureServer(server) {
      server.middlewares.use('/api/chat', (req, res) => void handle(req, res));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/chat', (req, res) => void handle(req, res));
    },
  };
}
