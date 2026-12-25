import { useState, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Sparkles,
  MessagesSquare,
  ChartNoAxesColumn,
} from 'lucide-react'
import Stadium from './Stadium'
import type { StreamState } from './realtime'
const faq = [
  [
    'Is this a real match?',
    'It’s a live simulation. India and Australia play five overs each, then a new match begins automatically. All deliveries and player performances are fictional.',
  ],
  [
    'Can I follow along without signing in?',
    'Yes. Watch the score, read chat and explore the scorecard and analytics as a guest. Sign in to predict, post a message or ask a question.',
  ],
  [
    'How do I earn points?',
    'Pick the next over’s runs before the first delivery. An exact range earns 10 points and an adjacent one earns 3. Overs 2–5 are eligible. Open Leaderboard in the match centre to see your rank.',
  ],
  [
    'What happens if I lose my connection?',
    'Krikbuzz remembers the last delivery while the page is open and requests missed balls when you reconnect. Check for the Live indicator before making a prediction.',
  ],
  [
    'Where do answers come from?',
    'Ask uses recorded match data. Try “Who is the top scorer?” or “How many runs did India score in over 1?” You can inspect the deliveries behind an answer.',
  ],
]
const samples = [
  [1, 0, 4, 1, 2, 0],
  [0, 6, 2, 1, 4, 1],
  [1, 0, 0, 2, 1, 0],
]
function Prediction() {
  const [choice, set] = useState(-1),
    [round, next] = useState(0)
  const runs = samples[round]!,
    total = runs.reduce((a, b) => a + b, 0)
  const award = [10, 3, 0][Math.abs(choice - (total < 6 ? 0 : total < 11 ? 1 : 2))]
  return (
    <div className="predict-demo reveal">
      <div>
        <small>Over predictions</small>
        <h2>
          Call it before they <i>bowl.</i>
        </h2>
        <p>
          How many runs will the next six balls bring? Try a practice pick, then take on the match
          leaderboard.
        </p>
        <a href="#play">
          How scoring works <ArrowUpRight size={18} />
        </a>
      </div>
      <div className="pick-box">
        <div className="pick-title">
          Practice over <span>Just for fun</span>
        </div>
        <div className="six">
          {runs.map((r, i) => (
            <b key={i} className={choice >= 0 ? 'turned n' + r : ''}>
              {choice < 0 ? '·' : r}
            </b>
          ))}
        </div>
        <div className="ranges">
          {['0–5', '6–10', '11+'].map((x, i) => (
            <button
              key={x}
              disabled={choice >= 0}
              aria-pressed={i === choice}
              onClick={() => set(i)}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="outcome" aria-live="polite">
          {choice < 0 ? (
            'Choose a run range to reveal the over.'
          ) : (
            <>
              <span>
                {total} runs · {award} points
              </span>
              <button
                onClick={() => {
                  next((round + 1) % samples.length)
                  set(-1)
                }}
              >
                Try again ↗
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
export function Tour({ stream, day }: { stream: StreamState; day: boolean }) {
  const [feature, select] = useState(0)
  const s = stream.last?.score
  const team = s?.innings === 2 ? 'Australia' : 'India'
  useEffect(() => {
    const nodes = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('entered')
            observer.unobserve(entry.target)
          }
        }),
      { threshold: 0.08 },
    )
    nodes.forEach((n) => observer.observe(n))
    return () => observer.disconnect()
  }, [])
  return (
    <div className="tour">
      <div className="showroom reveal" id="features">
        <h2>
          Inside the <i>match.</i>
        </h2>
        <div className="selector" role="group" aria-label="Explore match features">
          {['Live score', 'Ask', 'Chat', 'Analytics'].map((name, i) => (
            <button key={name} aria-pressed={feature === i} onClick={() => select(i)}>
              {name}
            </button>
          ))}
        </div>
        <div className="scene" key={feature}>
          {feature === 0 ? (
            <>
              <Stadium day={day} />
              <div className="preview-score">
                <small>{stream.status} · Simulation</small>
                <h3>{team}</h3>
                <b>{s ? s.runs + '/' + s.wickets : '–'}</b>
                <p>
                  {s ? s.overs + ' overs · India vs Australia' : 'Waiting for the first delivery'}
                </p>
                <a href="#scorecard">
                  View scorecard <ArrowRight size={17} />
                </a>
              </div>
            </>
          ) : feature === 3 ? (
            <>
              <div>
                <ChartNoAxesColumn />
                <h3>Spot the swing.</h3>
                <p>
                  Compare both innings, over by over. Find the boundaries that changed the chase.
                </p>
                <a href="#analytics">
                  Open analytics <ArrowRight size={17} />
                </a>
              </div>
              <div className="bar-demo" aria-label="Example over totals">
                {[8, 5, 14, 9, 16].map((n, i) => (
                  <div key={i}>
                    <b>{n}</b>
                    <span>Ov {i + 1}</span>
                  </div>
                ))}
                <small>Sample innings</small>
              </div>
            </>
          ) : (
            <>
              <div>
                {feature === 1 ? <Sparkles /> : <MessagesSquare />}
                <h3>{feature === 1 ? 'Ask the match.' : 'Find your crowd.'}</h3>
                <p>
                  {feature === 1
                    ? 'Get answers from the deliveries recorded in this match.'
                    : 'Read the room after a wicket or celebrate a six with other fans.'}
                </p>
                <a href={feature === 1 ? '#ask' : '#chat'}>
                  {feature === 1 ? 'Ask Krikbuzz' : 'Join chat'} <ArrowRight size={17} />
                </a>
              </div>
              <div className="exchange">
                <small>{feature === 1 ? 'Live example' : 'Sample conversation'}</small>
                <p>
                  {feature === 1
                    ? 'Who’s batting right now?'
                    : 'That last ball changed everything!'}
                </p>
                <p>
                  {feature === 1
                    ? s
                      ? s.complete
                        ? 'The match has ended.'
                        : team +
                          ' are ' +
                          s.runs +
                          '/' +
                          s.wickets +
                          ' after ' +
                          s.overs +
                          ' overs.'
                      : 'Waiting for the next update.'
                    : 'Still backing a six to finish it.'}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
      <Prediction />
      <div className="answers reveal" id="questions">
        <h2>
          Quick <i>answers.</i>
        </h2>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={20} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
      <div className="closing reveal">
        <h2>
          Catch the next <i>ball.</i>
        </h2>
        <div className="calls">
          <a href="#match">
            Enter match centre <ArrowRight size={18} />
          </a>
        </div>
      </div>
    </div>
  )
}
