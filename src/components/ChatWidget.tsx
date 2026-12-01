import { useEffect, useRef, useState, type FormEvent } from 'react';
import { lockScroll } from '../lib/scroll';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

const GREETING = 'مرحبًا بك في العجاج للساعات، أنا المساعد الآلي الذكي. يسعدني أن أجيب عن أسئلتك حول الساعات والأسعار والبوتيكات والتوصيل.';

/** Two of these are offered when the chat opens, picked at random on every page load. */
const SUGGESTIONS = [
  'أين يقع البوتيك الرئيسي؟',
  'كم أسعار ساعات المجموعة؟',
  'كم يستغرق وصول الساعة؟',
  'ما مدة الضمان؟',
  'ما طرق الدفع المتاحة؟',
  'هل يمكنني تصميم ساعة خاصة؟',
  'ما أوقات عمل البوتيك؟',
  'هل يمكن إرجاع الساعة؟',
];
const pickTwo = () => [...SUGGESTIONS].sort(() => Math.random() - 0.5).slice(0, 2);

/** Same filter as the server: no emoji, no Markdown or decorative symbols. */
const BANNED = /[*#«»`_~|>•●▪■◆★☆✓✔✨‍️]|\p{Extended_Pictographic}/gu;

/** A small robot face: antenna, two eyes and a smile. */
function ChatIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 4.5v3.5" />
      <circle cx="16" cy="4" r="1.6" className="chat-fill" />
      <rect x="6" y="8" width="20" height="17" rx="6" />
      <path d="M3.5 14.5v5M28.5 14.5v5" />
      <ellipse cx="12" cy="15.6" rx="2" ry="2.4" className="chat-fill chat-eye" />
      <ellipse cx="20" cy="15.6" rx="2" ry="2.4" className="chat-fill chat-eye" />
      <path d="M12.5 20.6c1.9 1.4 5.1 1.4 7 0" />
    </svg>
  );
}

/** Floating assistant: a round button bottom right that opens a chat window backed by /api/chat. */
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [suggestions] = useState(pickTwo);
  const [awayFromHero, setAwayFromHero] = useState(false);

  // phones: on the home page the button waits until the hero (and its buttons) has been scrolled past
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 767px)');
    const check = () => {
      const hero = document.getElementById('top');
      setAwayFromHero(!phone.matches || !hero || window.scrollY > window.innerHeight * 0.6);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('hashchange', check);
    phone.addEventListener('change', check);
    // the home page mounts after the fonts load, so look again shortly
    const t = setInterval(check, 1000);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('hashchange', check);
      phone.removeEventListener('change', check);
      clearInterval(t);
    };
  }, []);

  // phones: the window covers the screen, so the page underneath stays put
  useEffect(() => {
    if (!open) return;
    const phone = window.matchMedia('(max-width: 767px)').matches;
    if (phone) lockScroll(true);
    const t = setTimeout(() => field.current?.focus(), 80);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    return () => {
      if (phone) lockScroll(false);
      clearTimeout(t);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, busy]);

  useEffect(() => () => abort.current?.abort(), []);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history: Msg[] = [...messages, { role: 'user', content: q }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const write = (content: string) =>
      setMessages((m) => [...m.slice(0, -1), { role: 'assistant', content }]);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => null);
        write(err?.error ?? 'تعذّر الحصول على رد في الوقت الحالي. حاول مرة أخرى بعد قليل.');
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        write(answer.replace(BANNED, '').replace(/[ \t]{2,}/g, ' ').trimStart());
      }
      if (!answer.trim()) write('تعذّر الحصول على رد في الوقت الحالي. حاول مرة أخرى بعد قليل.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') write('تعذّر الاتصال بالمساعد. تأكد من اتصالك بالإنترنت ثم حاول مرة أخرى.');
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <>
      <button
        type="button"
        className={`chat-fab${open || !awayFromHero ? ' is-hidden' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="افتح المساعد"
        aria-expanded={open}
        aria-controls="chat-window"
      >
        <ChatIcon />
      </button>

      <section
        id="chat-window"
        className={`chat${open ? ' is-open' : ''}`}
        role="dialog"
        aria-label="مساعد العجاج الآلي"
        aria-hidden={!open}
        inert={!open}
      >
        <header className="chat__head">
          <span className="chat__avatar" aria-hidden="true">
            <ChatIcon />
          </span>
          <div className="chat__who">
            <p className="chat__title">مساعد العجاج الآلي</p>
          </div>
          <button type="button" className="icon-btn chat__close" onClick={() => setOpen(false)} aria-label="إغلاق المساعد">
            <svg viewBox="0 0 14 14">
              <path d="M1 1l12 12M13 1L1 13" />
            </svg>
          </button>
        </header>

        <div className="chat__list" ref={list} data-lenis-prevent aria-live="polite">
          <p className="chat__msg chat__msg--bot">{GREETING}</p>
          {messages.length === 0 && (
            <div className="chat__chips">
              {suggestions.map((s) => (
                <button key={s} type="button" className="chat__chip" onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {messages.map((m, i) =>
            m.role === 'assistant' && !m.content ? (
              <p key={i} className="chat__msg chat__msg--bot chat__typing" aria-label="يكتب الآن">
                <span />
                <span />
                <span />
              </p>
            ) : (
              <p key={i} className={`chat__msg chat__msg--${m.role === 'user' ? 'me' : 'bot'}`}>
                {m.content}
              </p>
            ),
          )}
        </div>

        <form className="chat__form" onSubmit={submit}>
          <textarea
            ref={field}
            className="chat__input"
            rows={1}
            value={input}
            maxLength={800}
            placeholder="اكتب سؤالك هنا"
            aria-label="سؤالك"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          <button type="submit" className="chat__send" disabled={busy || !input.trim()} aria-label="إرسال">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12H5M11 6l-6 6 6 6" />
            </svg>
          </button>
        </form>
      </section>
    </>
  );
}
