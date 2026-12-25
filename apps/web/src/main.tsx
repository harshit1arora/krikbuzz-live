import './pwa'
import MatchCentre from './match/MatchCentre'
import { lazy, Suspense, useState, useEffect, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Sun,
  Moon,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  UserRound,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  Star,
  Trophy,
  Zap,
  Orbit,
  Shirt,
  Swords,
  ChevronLeft,
  Check,
} from 'lucide-react'
import { applyTheme, savedTheme, themeNames } from '@krikbuzz/ui'
import { avatars, type AuthResponse } from '@krikbuzz/shared'
import { login, logout, refresh, authorized, HttpError } from './session'
import { Dashboard } from './Dashboard'
import Stadium from './Stadium'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import './account.css'
import { Home } from './Home'
import './finish.css'
import './polish.css'
import './arena.css'
import { Navigation, Guide, guideRoute, Footer } from './Navigation'
const Console = lazy(() => import('./Console'))
applyTheme(savedTheme())
const marks = { ball: Orbit, bat: Swords, cup: Trophy, cap: Shirt, star: Star, bolt: Zap }
const avatarLabels = {
  ball: 'Orbit',
  bat: 'Crossed swords',
  cup: 'Trophy',
  cap: 'Jersey',
  star: 'Star',
  bolt: 'Lightning',
}
const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('krikbuzz-account')
function App() {
  const [theme, setTheme] = useState(savedTheme)
  const [session, setSession] = useState<AuthResponse | null>()
  const [signup, mode] = useState(false),
    [visible, show] = useState(false),
    [busy, working] = useState(false)
  const [error, fail] = useState(''),
    [notice, say] = useState(''),
    [offline, setOffline] = useState(false)
  const [route, page] = useState(location.hash)
  const home = !route || ['#home', '#faq', '#features'].includes(route)
  useEffect(() => {
    if (home) {
      const id = route === '#faq' ? 'questions' : route === '#features' ? 'features' : ''
      if (id) {
        const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
        return () => cancelAnimationFrame(frame)
      }
    }
  }, [route, home])
  const operations = route === '#admin'
  const status = route === '#status'
  const accountPage = route === '#account'
  useEffect(() => {
    if (home) document.title = 'Krikbuzz Live · Cricket, ball by ball'
    else if (operations) document.title = 'Krikbuzz Live · Operations'
    else if (status || accountPage)
      document.title = status ? 'Krikbuzz Live · System status' : 'Krikbuzz Live · Fan account'
  }, [status, accountPage, operations, home])
  const [avatar, pick] = useState<(typeof avatars)[number]>('ball')
  const next = theme === 'night' ? 'day' : 'night'
  const ThemeIcon = theme === 'night' ? Sun : Moon,
    Mark = marks[avatar]
  const user = session?.user
  function display(data: AuthResponse | null) {
    setSession(data)
    pick(data?.user.avatar || 'ball')
    show(false)
    setOffline(false)
  }
  function clear() {
    fail('')
    say('')
  }
  async function restore() {
    try {
      display(await refresh())
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) display(null)
      else setOffline(true)
    }
  }
  useEffect(() => {
    void restore()
    const navigate = () => {
      page(location.hash)
      window.scrollTo(0, 0)
    }
    function regain() {
      void restore()
    }
    window.addEventListener('online', regain)
    window.addEventListener('hashchange', navigate)
    if (channel)
      channel.onmessage = () => {
        clear()
        void restore()
      }
    return () => {
      window.removeEventListener('online', regain)
      window.removeEventListener('hashchange', navigate)
    }
  }, [])
  async function run(action: () => Promise<void>) {
    if (busy) return
    working(true)
    clear()
    try {
      await action()
    } catch (e) {
      if (e instanceof HttpError && e.status === 401 && session) display(null)
      fail(
        e instanceof HttpError
          ? e.message
          : 'Could not reach Krikbuzz. Check your connection and try again.',
      )
    } finally {
      working(false)
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void run(async () => {
      if (session) {
        const saved = await authorized(session, 'auth/me', { name: data.name, avatar })
        display(saved.session)
        say('Profile saved.')
        channel?.postMessage('updated')
      } else {
        display(await login(signup, data))
        channel?.postMessage('signed in')
        const back = sessionStorage.getItem('kb:play')
        if (back === 'ask:demo' || back === 'ask:practice') {
          sessionStorage.removeItem('kb:play')
          sessionStorage.setItem('kb:ask-return', back.slice(4))
          location.hash = back === 'ask:practice' ? 'practice' : 'match'
        } else if (back === 'chat:demo' || back === 'chat:practice') {
          sessionStorage.removeItem('kb:play')
          sessionStorage.setItem('kb:chat-return', back.slice(5))
          location.hash = back === 'chat:practice' ? 'practice' : 'match'
        } else if (back === 'practice' || back === 'demo') {
          sessionStorage.removeItem('kb:play')
          location.hash = back === 'practice' ? 'practice' : 'match'
        }
        mode(false)
      }
    })
  }
  function signOut() {
    void run(async () => {
      await logout()
      display(null)
      say('You’ve signed out.')
      channel?.postMessage('signed out')
    })
  }
  const nameField = (
    <label>
      Display name
      <div className="field">
        <UserRound />
        <input
          name="name"
          autoComplete="nickname"
          maxLength={32}
          required
          defaultValue={user?.name}
          placeholder="Your name"
        />
      </div>
    </label>
  )
  return (
    <>
      <button
        className="skip"
        onClick={() => {
          const main = document.querySelector('main')
          if (main) {
            main.tabIndex = -1
            main.focus()
            main.scrollIntoView()
          }
        }}
      >
        Skip to content
      </button>
      <header
        className="sitehead"
        onClick={(event) => {
          const link = (event.target as Element).closest('a')
          if (link?.hash === location.hash && !event.ctrlKey && !event.metaKey) {
            window.dispatchEvent(new Event('kb:reselect'))
            window.scrollTo(0, 0)
          }
        }}
      >
        <div className="topline">
          <a href="#home" className="logo">
            <img src="/mark.svg" width="38" height="38" alt="" />
            <strong>
              Krikbuzz <em>Live</em>
            </strong>
          </a>
          <Navigation route={route} />
          <button
            className="switch"
            aria-label={'Switch to ' + themeNames[next]}
            onClick={() => {
              applyTheme(next)
              setTheme(next)
            }}
          >
            <ThemeIcon size={18} />
            <span>{themeNames[next]}</span>
          </button>
          <a className="accountlink" href={accountPage ? '#match' : '#account'}>
            {accountPage ? <ChevronLeft size={18} /> : <UserRound size={17} />}
            {accountPage ? 'Match' : user ? 'Profile' : 'Sign in'}
          </a>
        </div>
      </header>
      {home ? (
        <Home day={theme === 'day'} />
      ) : guideRoute(route) ? (
        <Guide route={route} />
      ) : operations ? (
        <Suspense fallback={<main>Loading operations…</main>}>
          <Console key={user?.id ?? 'guest'} session={session} setSession={setSession} />
        </Suspense>
      ) : !status && !accountPage ? (
        <MatchCentre
          session={session}
          setSession={setSession}
          key={route}
          day={theme === 'day'}
          id={route === '#practice' ? 'practice' : 'demo'}
        />
      ) : status ? (
        <Dashboard />
      ) : (
        <main className="account">
          <div className="pavilion">
            <div className="flagline">
              <span /> {themeNames[theme]}
            </div>
            {user ? (
              <>
                <div className="identity">
                  <Mark size={42} />
                </div>
                <h2>{user.name}</h2>
                <p>{user.email}</p>
                <b className="role">
                  <ShieldCheck />
                  {user.role === 'admin' ? 'Administrator' : 'Fan account'}
                </b>
              </>
            ) : (
              <>
                <h2>
                  Cricket lives
                  <br />
                  here<span>.</span>
                </h2>
                <p>One profile for your predictions, rankings and match conversations.</p>
              </>
            )}
            <Stadium day={theme === 'day'} />
          </div>
          <div className="panel">
            {offline ? (
              <>
                <h1>Connection interrupted</h1>
                <p>We couldn’t check your session.</p>
                <button onClick={() => void restore()}>Try again</button>
              </>
            ) : session === undefined ? (
              <p role="status">Checking your session…</p>
            ) : (
              <>
                <div className="eyebrow">{user ? 'ACCOUNT SETTINGS' : 'FAN ACCESS'}</div>
                <h1>{user ? 'Your profile' : signup ? 'Create account' : 'Sign in'}</h1>
                <p>
                  {user
                    ? 'Choose how other fans will see you.'
                    : signup
                      ? 'Set up your Krikbuzz Live profile.'
                      : 'Welcome back to Krikbuzz Live.'}
                </p>
                <form
                  onSubmit={submit}
                  key={user ? user.id + user.name : signup ? 'signup' : 'login'}
                >
                  {(user || signup) && nameField}
                  {user ? (
                    <fieldset>
                      <legend>Avatar</legend>
                      <div className="avatars">
                        {avatars.map((key) => {
                          const Icon = marks[key]
                          return (
                            <button
                              type="button"
                              key={key}
                              title={avatarLabels[key]}
                              aria-label={avatarLabels[key]}
                              aria-pressed={key === avatar}
                              onClick={() => pick(key)}
                            >
                              <Icon />
                            </button>
                          )
                        })}
                      </div>
                    </fieldset>
                  ) : (
                    <>
                      <label>
                        Email address
                        <div className="field">
                          <Mail />
                          <input
                            type="email"
                            required
                            name="email"
                            maxLength={254}
                            autoComplete="username"
                            placeholder="you@example.com"
                          />
                        </div>
                      </label>
                      <label htmlFor="password">Password</label>
                      <div className="field">
                        <LockKeyhole />
                        <input
                          id="password"
                          type={visible ? 'text' : 'password'}
                          name="password"
                          minLength={signup ? 8 : 1}
                          maxLength={128}
                          required
                          autoComplete={signup ? 'new-password' : 'current-password'}
                          placeholder={signup ? '8–128 characters' : 'Enter your password'}
                        />
                        <button
                          aria-label={visible ? 'Hide password' : 'Show password'}
                          aria-pressed={visible}
                          type="button"
                          onClick={() => show(!visible)}
                        >
                          {visible ? <EyeOff /> : <Eye />}
                        </button>
                      </div>
                    </>
                  )}
                  {error && <p role="alert">{error}</p>}
                  {notice && <p role="status">{notice}</p>}
                  <button className="primary" type="submit" disabled={busy}>
                    {busy
                      ? 'Please wait…'
                      : user
                        ? 'Save changes'
                        : signup
                          ? 'Create account'
                          : 'Sign in'}
                    {user ? <Check /> : <ArrowRight />}
                  </button>
                </form>
                {user ? (
                  <div className="actions">
                    <button disabled={busy} onClick={signOut}>
                      <LogOut />
                      Sign out
                    </button>
                    {user.role === 'admin' && (
                      <a className="opslink" href="#admin">
                        <ShieldCheck size={17} />
                        Admin console
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="toggle">
                    {signup ? 'Already registered?' : 'New to Krikbuzz?'}{' '}
                    <button
                      disabled={busy}
                      onClick={() => {
                        mode(!signup)
                        clear()
                        show(false)
                      }}
                    >
                      {signup ? 'Sign in' : 'Create account'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      )}
      <Footer />
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
