import { Install } from './Install'
import { useState, useEffect, useRef } from 'react'
import { ArrowUp, ArrowRight, Menu, X, ChevronDown, Activity } from 'lucide-react'

const groups = [
  [
    'Match day',
    ['Live match', 'match'],
    ['Scorecard', 'scorecard'],
    ['Analytics', 'analytics'],
    ['Practice', 'practice'],
  ],
  [
    'Community',
    ['Fan chat', 'chat'],
    ['Ask the match', 'ask'],
    ['My account', 'account'],
    ['Community rules', 'community'],
  ],
  [
    'Help',
    ['How to play', 'play'],
    ['FAQs', 'faq'],
    ['Accessibility', 'accessibility'],
    ['System status', 'status'],
    ['Install app', 'install'],
  ],
  ['Krikbuzz', ['About us', 'about'], ['Privacy', 'privacy'], ['Terms of use', 'terms']],
] as const
const pages: Record<string, [string, string, string][]> = {
  play: [
    [
      'How to play',
      'Follow a five-over match between India and Australia. You can watch the simulation without an account.',
      'Choose Match centre to see the latest ball. The scorecard shows individual contributions and Analytics compares the innings.',
    ],
    [
      'Call the next over',
      'Sign in and choose 0–5, 6–10 or 11+ runs for the upcoming over. Confirm before its first delivery, including a wide or no-ball.',
      'Overs 2–5 are eligible. Extras count. An exact pick earns 10 points, a neighbouring range earns 3 and the opposite end earns zero.',
    ],
    [
      'Find your rank',
      'Open Leaderboard beside the prediction controls to see the top 20 and your own position.',
      'Tied scores share a rank. Points reset for the next simulation.',
    ],
  ],
  about: [
    [
      'About Krikbuzz',
      'Krikbuzz Live is an independent cricket simulator for fans who want to follow the game, predict the next over and talk through every twist.',
      'India and Australia play a repeating five-over fixture. All scores, events and player performances here are simulated. This service has no affiliation with a team or governing body.',
    ],
  ],
  community: [
    [
      'Community rules',
      'Cheer your side and challenge a prediction. Keep criticism about the game and respect the person on the other screen.',
      'Avoid threats, slurs, personal information, spam and promotional links. Messages are visible to other fans.',
    ],
    [
      'Posting limits',
      'You can make five attempts per ten seconds in each room. Blocked messages count towards the limit.',
      'Filters can hold or block posts. Moderators can review flagged messages or remove posts from the room.',
    ],
  ],
  privacy: [
    [
      'Privacy',
      'Browsing the match does not require registration. Creating an account stores an email, display name, password hash and profile settings.',
      'Predictions, chat messages and account sessions are stored on the server. Display names, chat and rankings are visible to other fans.',
    ],
    [
      'On this device',
      'Your browser can save public scorecards and the last 200 deliveries per match for offline reading. Clear site data to remove them. A session cookie keeps you signed in. Your browser remembers your theme and may keep drafts and return links for the current tab.',
      'Sign out on shared devices. Use test details for this demo and keep sensitive information out of questions and chat.',
    ],
  ],
  terms: [
    [
      'Terms of use',
      'Krikbuzz Live is a demonstration. Scores and predictions are for entertainment and do not represent a real fixture. Points have no monetary value.',
      'Use an account you control, follow the community rules and avoid interfering with the service. Matches reset and demo data may change.',
    ],
  ],
  accessibility: [
    [
      'Accessibility',
      'Use Tab to move between controls. The first keyboard shortcut skips navigation. Use the arrow keys to switch match tabs and Escape to close menus.',
      'Choose a light or dark palette from the header. Turning on reduced motion in your device settings disables decorative transitions. The match centre announces score changes.',
    ],
  ],
}
export function Guide({ route }: { route: string }) {
  const copy = pages[route.slice(1)]!
  useEffect(() => {
    document.title = copy[0]![0] + ' · Krikbuzz Live'
  }, [copy])
  return (
    <main className="reader">
      <a href="#home">← Home</a>
      {copy.map(([heading, a, b], i) => (
        <article key={heading}>
          {i ? <h2>{heading}</h2> : <h1>{heading}</h1>}
          <p>{a}</p>
          <p>{b}</p>
        </article>
      ))}
      <a href="#match">
        Open match centre <ArrowRight size={17} />
      </a>
    </main>
  )
}
export const guideRoute = (route: string) => Object.hasOwn(pages, route.slice(1))
export function Navigation({ route }: { route: string }) {
  const [open, toggle] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    toggle(false)
  }, [route])
  useEffect(() => {
    if (!open) return
    function away(e: Event) {
      if (!wrap.current?.contains(e.target as Node)) toggle(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        toggle(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="destinations" ref={wrap}>
      <a className="centrelink" href="#match">
        Match centre
      </a>
      <a className="centrelink" href="#analytics">
        Analytics
      </a>
      <button
        ref={trigger}
        className="open-links"
        aria-label={open ? 'Close navigation' : 'Explore Krikbuzz'}
        aria-expanded={open}
        aria-controls="browse"
        onClick={() => toggle(!open)}
      >
        <span>
          Explore <ChevronDown size={15} />
        </span>
        {open ? <X /> : <Menu />}
      </button>
      <nav aria-label="Explore" hidden={!open} id="browse" onClick={() => toggle(false)}>
        {groups.slice(0, 3).map(([name, ...items]) => (
          <div key={name}>
            <b>{name}</b>
            {items.map(([label, path]) =>
              path === 'install' ? (
                <Install key={path} />
              ) : (
                <a key={path} href={'#' + path}>
                  {label}
                </a>
              ),
            )}
          </div>
        ))}
      </nav>
    </div>
  )
}
export function Footer() {
  return (
    <footer className="end">
      <div className="foot-inner">
        <div className="foot-grid">
          <div>
            <a className="logo" href="#home">
              <img src="/mark.svg" width="35" height="35" alt="" />
              <strong>
                Krikbuzz <em>Live</em>
              </strong>
            </a>
            <p>
              Five overs a side.
              <br />A new match every time.
            </p>
            <a href="#status">
              <Activity size={16} /> System status
            </a>
          </div>
          {groups.map(([name, ...links]) => (
            <nav key={name} aria-label={name}>
              <h2>{name}</h2>
              {links.map(([label, path]) =>
                path === 'install' ? (
                  <Install key={path} />
                ) : (
                  <a href={'#' + path} key={path}>
                    {label}
                  </a>
                ),
              )}
            </nav>
          ))}
        </div>
        <div className="fine">
          <span>© {new Date().getFullYear()} Krikbuzz Live</span>
          <span>Simulated cricket · No real-money play</span>
          <button
            onClick={() => {
              window.scrollTo(0, 0)
              document.querySelector<HTMLElement>('.sitehead .logo')?.focus()
            }}
          >
            Back to top <ArrowUp size={15} />
          </button>
        </div>
      </div>
    </footer>
  )
}
