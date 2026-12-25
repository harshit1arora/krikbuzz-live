import { useEffect, useRef, useState } from 'react'
import { Sparkles, ArrowUp, BookOpen, Mic, Square, Volume2 } from 'lucide-react'
import { answer, inningsSummary, type Answer } from '@krikbuzz/shared'
import { authorized, api, HttpError } from '../session'
import { type Ball, pageSchema, summary, total } from './model'
import type { AuthProps } from './Game'
import './ask.css'
import { useVoice, type Language } from './voice'
import './voice.css'

type Props = AuthProps & {
  cycle: number
  archived: boolean
  id: string
  events: EventTarget
  balls: Ball[]
}
function Evidence({
  hi,
  start,
  end,
  cycle,
  id,
}: {
  hi: boolean
  start: number
  end: number
  cycle: number
  id: string
}) {
  const [rows, save] = useState<Ball[]>([])
  const [loading, state] = useState('')
  async function open() {
    if (rows.length || loading === 'Loading…') return
    state('Loading…')
    try {
      const data = pageSchema.parse(
        await api('matches/' + id + '/balls?since=' + (start - 1) + '&through=' + end, 'GET'),
      )
      if (
        data.balls.length !== end - start + 1 ||
        data.balls.some((b, i) => b.cycle !== cycle || b.seq !== start + i)
      )
        throw Error()
      save(data.balls)
      state('')
    } catch {
      state('Source unavailable. Close and reopen to retry.')
    }
  }
  return (
    <details
      className="proof"
      onToggle={(e) => {
        if (e.currentTarget.open) void open()
      }}
    >
      <summary>
        {hi
          ? start === end
            ? 'गेंद #' + start
            : 'गेंदें #' + start + '–' + end
          : start === end
            ? 'Delivery #' + start
            : 'Deliveries #' + start + '–' + end}
      </summary>
      <div>
        {hi && loading
          ? loading === 'Loading…'
            ? 'लोड हो रहा है…'
            : 'जानकारी उपलब्ध नहीं है। फिर से खोलें।'
          : loading}
        {rows.map((b) => (
          <p key={b.seq}>
            <b>
              #{b.seq} · {total(b.score)}
            </b>{' '}
            {hi
              ? b.bowler +
                ' की गेंद पर ' +
                b.batter +
                ' · ' +
                (b.wicket ? 'विकेट · ' : '') +
                (b.bat_runs + b.extras) +
                ' रन'
              : b.bowler + ' to ' + b.batter + ' · ' + summary(b)}
          </p>
        ))}
      </div>
    </details>
  )
}
const suggestions = [
  'Who is the top scorer?',
  'Last 3 balls',
  'How many boundaries?',
  'Who took wickets?',
  'Run rate',
]
export default function Ask({ session, setSession, cycle, archived, id, events, balls }: Props) {
  const voice = useVoice(change, archived)
  const { hi, lang, listening } = voice
  const base = 'matches/' + id + '/'
  const key = 'kb:ask:' + id
  const [question, edit] = useState(() => sessionStorage.getItem(key) ?? '')
  const [last, show] = useState<{ question: string; value: Answer; lang: Language }>()
  const [busy, wait] = useState(false)
  const [problem, report] = useState('')
  const [records, save] = useState<ReturnType<typeof inningsSummary.parse>[]>([])
  const [error, fail] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  const completed = balls.filter((b) => b.score.complete).length
  useEffect(() => {
    alive.current = true
    input.current?.closest('.askbox')?.scrollIntoView({ block: 'nearest' })
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    let current = true
    async function load() {
      try {
        const data = await api(base + 'summaries?cycle=' + cycle, 'GET')
        if (current) {
          save(inningsSummary.array().parse(data.summaries))
          fail(false)
        }
      } catch {
        if (current) fail(true)
      }
    }
    void load()
    events.addEventListener('summary', load)
    const timer = setInterval(load, 15000)
    return () => {
      current = false
      clearInterval(timer)
      events.removeEventListener('summary', load)
    }
  }, [events, base, cycle, completed])
  function change(text: string) {
    edit(text)
    report('')
    if (text) sessionStorage.setItem(key, text)
    else sessionStorage.removeItem(key)
  }
  async function submit() {
    if (busy || archived || listening) return
    if (!session) {
      sessionStorage.setItem('kb:play', 'ask:' + id)
      location.hash = 'account'
      return
    }
    if (!question.trim()) return
    const read = voice.automatic || voice.dictated
    voice.reset()
    wait(true)
    report('')
    try {
      const response = await authorized(session, base + 'ask', { question, language: lang }, 'POST')
      if (!alive.current) return
      if (response.session.token !== session.token) setSession(response.session)
      const value = answer.parse(response.result)
      show({ question, value, lang })
      if (read) voice.play(value.answer, lang)
      change('')
    } catch (e) {
      if (!alive.current) return
      if (e instanceof HttpError && e.status === 401) setSession(null)
      report(
        hi
          ? 'जवाब नहीं मिल सका। थोड़ी देर में फिर कोशिश करें।'
          : e instanceof HttpError
            ? e.message
            : 'Could not reach the match. Please retry.',
      )
    } finally {
      wait(false)
    }
  }
  const result = last?.value
  const list = records.filter((x) => x.cycle === cycle)
  return (
    <div className="sheet askbox" lang={lang}>
      <div className="asktop">
        <h2>
          <Sparkles size={23} /> {hi ? 'क्रिकबज़ से पूछें' : 'Ask Krikbuzz'}
        </h2>
        <p>
          {archived
            ? hi
              ? 'पिछले मैच का नतीजा। सवाल पूछने के लिए लाइव मैच पर लौटें।'
              : 'Viewing the previous result. Return to live to ask a question.'
            : hi
              ? 'इस मैच के बारे में पूछें। हर जवाब के साथ संबंधित गेंदें देखें।'
              : 'Ask about this match. Check the deliveries behind each answer.'}
        </p>
        {!archived && (
          <>
            <div className="voice-row">
              <div className="voice-options" role="group" aria-label="Answer language">
                {(['en', 'hi'] as const).map((l) => (
                  <button
                    key={l}
                    lang={l}
                    aria-pressed={lang === l}
                    disabled={busy}
                    onClick={() => voice.switchLanguage(l)}
                  >
                    {l === 'hi' ? 'हिन्दी' : 'English'}
                  </button>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={voice.automatic || voice.dictated}
                  disabled={busy}
                  onChange={(e) => {
                    voice.auto(e.target.checked)
                  }}
                />
                {hi ? 'जवाब सुनाएँ' : 'Read aloud'}
              </label>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              {voice.available && (
                <button
                  className="mic-action"
                  type="button"
                  aria-label={
                    listening
                      ? hi
                        ? 'सुनना बंद करें'
                        : 'Stop listening'
                      : hi
                        ? 'सवाल बोलें'
                        : 'Speak question'
                  }
                  aria-pressed={listening}
                  disabled={busy}
                  onClick={voice.toggle}
                >
                  {listening ? <Square /> : <Mic />}
                </button>
              )}
              <input
                ref={input}
                lang={lang}
                aria-label={hi ? 'मैच के बारे में पूछें' : 'Ask about this match'}
                placeholder={
                  listening
                    ? hi
                      ? 'सुन रहे हैं…'
                      : 'Listening…'
                    : hi
                      ? 'स्कोर क्या है?'
                      : 'What’s the score?'
                }
                maxLength={280}
                readOnly={busy || listening}
                value={listening ? voice.partial : question}
                onChange={(e) => change(e.target.value)}
              />
              <button
                disabled={
                  busy || listening || session === undefined || (!!session && !question.trim())
                }
              >
                {hi
                  ? busy
                    ? 'जाँच…'
                    : session
                      ? 'पूछें'
                      : 'लॉग इन'
                  : busy
                    ? 'Checking…'
                    : session
                      ? 'Ask'
                      : 'Sign in'}
                <ArrowUp size={17} />
              </button>
            </form>
            <p className="voice-hint">
              {voice.available
                ? hi
                  ? 'बोलने के लिए माइक दबाएँ। आपका ब्राउज़र आवाज़ अपनी सेवा पर भेज सकता है।'
                  : 'Tap the mic to dictate. Your browser may send audio to its speech service.'
                : hi
                  ? 'इस ब्राउज़र में आवाज़ की सुविधा नहीं है। सवाल लिखें।'
                  : 'Voice input unavailable in this browser. Type your question instead.'}
            </p>
            <div role="status" className="voice-feedback">
              {listening ? (hi ? 'सुन रहे हैं…' : 'Listening…') : voice.message}
            </div>
            <div className="examples">
              {(hi
                ? [
                    'सबसे ज्यादा रन किसने बनाए?',
                    'पिछली तीन गेंदें',
                    'कितनी बाउंड्री लगीं?',
                    'विकेट किसने लिए?',
                    'रन रेट',
                  ]
                : suggestions
              ).map((text) => (
                <button
                  key={text}
                  disabled={busy}
                  onClick={() => {
                    voice.reset()
                    change(text)
                    input.current?.focus()
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
            {problem && <p role="alert">{problem}</p>}
          </>
        )}
      </div>
      {result && last && (
        <div className="reply" aria-live="polite">
          <small>
            {result.cycle !== cycle || archived ? (hi ? 'पिछला मैच · ' : 'Previous match · ') : ''}
            {hi
              ? `मैच ${result.cycle} · पारी ${result.innings} · गेंद #${result.lastSeq} तक`
              : `Match ${result.cycle} · Innings ${result.innings} · Through #${result.lastSeq}`}
          </small>
          <h3>{last.question}</h3>
          <p lang={last.lang}>{result.answer}</p>
          <button
            className="listen-answer"
            disabled={listening || busy}
            onClick={() => (voice.speaking ? voice.stop() : voice.play(result.answer, last.lang))}
          >
            {voice.speaking ? <Square /> : <Volume2 />}
            {voice.speaking ? (hi ? 'रोकें' : 'Stop audio') : hi ? 'जवाब सुनें' : 'Listen to answer'}
          </button>
          {result.sources.map(([start, end]) => (
            <Evidence
              hi={hi}
              key={start + '-' + end}
              start={start}
              end={end}
              cycle={result.cycle}
              id={id}
            />
          ))}
        </div>
      )}
      <div className="recaps">
        <h2>
          <BookOpen size={20} /> {hi ? 'पारी की झलकियाँ' : 'Innings highlights'}
        </h2>
        {error && (
          <p>
            {hi
              ? 'झलकियाँ अभी उपलब्ध नहीं हैं। फिर कोशिश कर रहे हैं।'
              : 'Highlights unavailable. Retrying shortly.'}
          </p>
        )}
        {!error && !list.length && (
          <p>
            {completed
              ? hi
                ? 'पारी का सारांश बन रहा है…'
                : 'Preparing the innings recap…'
              : hi
                ? 'पारी खत्म होने पर तीन झलकियाँ यहाँ दिखेंगी।'
                : 'Three highlights will appear when the innings ends.'}
          </p>
        )}
        {list.map((r) => (
          <div key={r.innings}>
            <h3>
              {hi
                ? (r.innings === 1 ? 'भारत' : 'ऑस्ट्रेलिया') + ' · पारी ' + r.innings + ' (अंग्रेज़ी में)'
                : (r.innings === 1 ? 'India' : 'Australia') + ' · Innings ' + r.innings}
            </h3>
            {r.highlights.map((h, i) => (
              <div className="moment" key={i}>
                <span>0{i + 1}</span>
                <div>
                  {h.text}
                  {h.sources.map(([start, end]) => (
                    <Evidence
                      hi={hi}
                      key={start + '-' + end}
                      start={start}
                      end={end}
                      cycle={cycle}
                      id={id}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
