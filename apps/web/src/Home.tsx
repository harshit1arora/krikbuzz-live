import { useEffect, useState } from 'react'
import { ArrowUpRight, ArrowRight, AudioLines } from 'lucide-react'
import { watchMatch, type StreamState } from './realtime'
import { Tour } from './Tour'
export function Home({ day }: { day: boolean }) {
  const [stream, setStream] = useState<StreamState>({ status: 'Connecting', last: null })
  useEffect(() => watchMatch('demo', setStream), [])
  const s = stream.last?.score
  return (
    <main className="home">
      <div className="opener">
        <div className="pitch-copy">
          <h1>
            Every ball.
            <br />
            Every <i>roar.</i>
          </h1>
          <p>Follow India vs Australia ball by ball, call the next over and join the match chat.</p>
          <div className="calls">
            <a href="#match">
              Match centre <ArrowRight size={18} />
            </a>
            <a href="#features">
              Explore <ArrowUpRight size={17} />
            </a>
          </div>
          <small>Live simulation · No sign-in needed to follow along.</small>
        </div>
        <img
          className="willow"
          src="/willow.svg"
          alt="A willow bat in mid-swing beside a hand-stitched red cricket ball"
          width="620"
          height="540"
        />
      </div>
      <a className="ribbon" href="#match">
        <b>
          <AudioLines size={19} />
          {stream.status}
        </b>
        <span>
          India <i>vs</i> Australia
        </span>
        {s && (
          <>
            <strong>
              {s.innings === 2 ? 'AUS' : 'IND'} {s.runs}/{s.wickets}
            </strong>
            <span>{s.overs} ov</span>
          </>
        )}
        <ArrowUpRight size={20} />
      </a>
      <Tour stream={stream} day={day} />
    </main>
  )
}
