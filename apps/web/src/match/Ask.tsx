import { useEffect, useRef, useState } from 'react'
import { Sparkles, ArrowUp, BookOpen } from 'lucide-react'
import { answer, inningsSummary, type Answer } from '@krikbuzz/shared'
import { authorized, api, HttpError } from '../session'
import { type Ball, pageSchema, summary, total } from './model'
import type { AuthProps } from './Game'
import './ask.css'

type Props = AuthProps & {
  cycle: number
  archived: boolean
  id: string
  events: EventTarget
  balls: Ball[]
}
function Evidence({
  start,
  end,
  cycle,
  id,
}: {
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
      <summary>{start === end ? 'Delivery #' + start : 'Deliveries #' + start + '–' + end}</summary>
      <div>
        {loading}
        {rows.map((b) => (
          <p key={b.seq}>
            <b>
              #{b.seq} · {total(b.score)}
            </b>{' '}
            {b.bowler} to {b.batter} · {summary(b)}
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
  const base = 'matches/' + id + '/'
  const key = 'kb:ask:' + id
  const [question, edit] = useState(() => sessionStorage.getItem(key) ?? '')
  const [last, show] = useState<{ question: string; value: Answer }>()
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
    if (busy || archived) return
    if (!session) {
      sessionStorage.setItem('kb:play', 'ask:' + id)
      location.hash = 'account'
      return
    }
    if (!question.trim()) return
    wait(true)
    report('')
    try {
      const response = await authorized(session, base + 'ask', { question }, 'POST')
      if (!alive.current) return
      if (response.session.token !== session.token) setSession(response.session)
      show({ question, value: answer.parse(response.result) })
      change('')
    } catch (e) {
      if (!alive.current) return
      if (e instanceof HttpError && e.status === 401) setSession(null)
      report(e instanceof HttpError ? e.message : 'Could not reach the match. Please retry.')
    } finally {
      wait(false)
    }
  }
  const result = last?.value
  const list = records.filter((x) => x.cycle === cycle)
  return (
    <div className="sheet askbox">
      <div className="asktop">
        <h2>
          <Sparkles size={23} /> Ask Krikbuzz
        </h2>
        <p>
          {archived
            ? 'Viewing the previous result. Return to live to ask a question.'
            : 'Ask about this match. Check the deliveries behind each answer.'}
        </p>
        {!archived && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              <input
                ref={input}
                aria-label="Ask about this match"
                placeholder="How many runs in over 1?"
                maxLength={280}
                readOnly={busy}
                value={question}
                onChange={(e) => change(e.target.value)}
              />
              <button disabled={busy || session === undefined || (!!session && !question.trim())}>
                {busy ? 'Checking…' : session ? 'Ask' : 'Sign in'}
                <ArrowUp size={17} />
              </button>
            </form>
            <div className="examples">
              {suggestions.map((text) => (
                <button
                  key={text}
                  disabled={busy}
                  onClick={() => {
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
            {result.cycle !== cycle || archived ? 'Previous match · ' : ''}Match {result.cycle} ·
            Innings {result.innings} · Through #{result.lastSeq}
          </small>
          <h3>{last.question}</h3>
          <p>{result.answer}</p>
          {result.sources.map(([start, end]) => (
            <Evidence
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
          <BookOpen size={20} /> Innings highlights
        </h2>
        {error && <p>Highlights unavailable. Retrying shortly.</p>}
        {!error && !list.length && (
          <p>
            {completed
              ? 'Preparing the innings recap…'
              : 'Three highlights will appear when the innings ends.'}
          </p>
        )}
        {list.map((r) => (
          <div key={r.innings}>
            <h3>
              {r.innings === 1 ? 'India' : 'Australia'} · Innings {r.innings}
            </h3>
            {r.highlights.map((h, i) => (
              <div className="moment" key={i}>
                <span>0{i + 1}</span>
                <div>
                  {h.text}
                  {h.sources.map(([start, end]) => (
                    <Evidence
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
