import { useEffect, useRef, useState } from 'react'
export type Language = 'en' | 'hi'
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  abort(): void
  onresult: (event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
}
type Constructor = new () => Recognition
const browser = window as Window & {
  SpeechRecognition?: Constructor
  webkitSpeechRecognition?: Constructor
}
const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
const synth = window.speechSynthesis
const locale = (l: Language) => (l === 'hi' ? 'hi-IN' : 'en-IN')
export function spoken(text: string, lang: Language) {
  if (lang === 'hi') return text
  return text
    .replace(/(\d+)\/(\d+)/g, '$1 for $2')
    .replace(
      /(\d+)\.(\d) overs/g,
      (_, o, b) => o + ' overs and ' + b + (b === '1' ? ' ball' : ' balls'),
    )
    .replace(/#\d+ /g, '')
}
export function useVoice(change: (s: string) => void, archived: boolean) {
  const [lang, select] = useState<Language>(() =>
    localStorage.getItem('kb:voice:lang') === 'hi' ? 'hi' : 'en',
  )
  const hi = lang === 'hi'
  const [automatic, setAuto] = useState(() => localStorage.getItem('kb:voice:auto') === 'yes')
  const [listening, listen] = useState(false)
  const [partial, preview] = useState('')
  const [speaking, speak] = useState(false)
  const [message, say] = useState('')
  const active = useRef<Recognition | null>(null)
  const audio = useRef<SpeechSynthesisUtterance | null>(null)
  const [dictated, dictate] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  function stop() {
    window.clearTimeout(timer.current)
    const r = active.current
    active.current = null
    r?.abort()
    listen(false)
    preview('')
    if (audio.current) {
      audio.current = null
      synth.cancel()
    }
    speak(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    if (archived) stop()
    synth?.getVoices()
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [archived])
  function toggle() {
    if (listening) {
      stop()
      return
    }
    if (!Recognizer) return
    stop()
    say('')
    const missed = hi
      ? 'आवाज़ नहीं मिली। फिर बोलें या लिखें।'
      : 'No speech detected. Try again or type your question.'
    const failed = hi
      ? 'आवाज़ पहचानी नहीं गई। कनेक्शन जाँचें या लिखें।'
      : 'Voice recognition failed. Check your connection or type your question.'
    try {
      const r = new Recognizer()
      active.current = r
      r.lang = locale(lang)
      r.continuous = false
      r.interimResults = true
      r.onresult = (e) => {
        if (active.current !== r) return
        const results = Array.from(e.results)
        const text = results
          .map((x) => x[0].transcript)
          .join(' ')
          .trim()
        if (!results.length || !results.every((x) => x.isFinal)) {
          preview(text)
          return
        }
        stop()
        if (!text) {
          say(missed)
          return
        }
        if (text.length > 280) {
          say(hi ? 'कृपया छोटा सवाल पूछें।' : 'Please ask a shorter question.')
          return
        }
        change(text)
        dictate(localStorage.getItem('kb:voice:auto') === null)
        say(hi ? 'सवाल जाँचें और भेजें।' : 'Review your question, then send it.')
      }
      r.onend = () => {
        if (active.current === r) {
          stop()
          say(missed)
        }
      }
      r.onerror = (e) => {
        if (active.current !== r) return
        stop()
        say(
          ['not-allowed', 'service-not-allowed'].includes(e.error)
            ? hi
              ? 'माइक्रोफ़ोन की अनुमति दें या सवाल लिखें।'
              : 'Allow microphone access in site settings or type your question.'
            : e.error === 'no-speech'
              ? missed
              : e.error === 'audio-capture'
                ? hi
                  ? 'माइक्रोफ़ोन नहीं मिला।'
                  : 'No microphone found.'
                : failed,
        )
      }
      listen(true)
      r.start()
      timer.current = window.setTimeout(() => {
        if (active.current === r) {
          stop()
          say(missed)
        }
      }, 20000)
    } catch {
      stop()
      say(failed)
    }
  }
  function play(text: string, language: Language) {
    stop()
    say('')
    if (document.hidden) return
    const unavailable =
      language === 'hi'
        ? 'हिंदी आवाज़ उपलब्ध नहीं है। डिवाइस में हिंदी आवाज़ जोड़ें।'
        : 'Playback unavailable. Check your device voices or tap Listen to retry.'
    if (!synth || !window.SpeechSynthesisUtterance) {
      say(unavailable)
      return
    }
    try {
      const utterance = new SpeechSynthesisUtterance(spoken(text, language))
      const voices = synth.getVoices()
      const match =
        voices.find((v) => v.lang.replace('_', '-') === locale(language)) ??
        voices.find((v) => v.lang.split(/[-_]/)[0] === language)
      if (!match && voices.length) {
        say(unavailable)
        return
      }
      if (match) utterance.voice = match
      utterance.lang = locale(language)
      audio.current = utterance
      utterance.onend = () => {
        if (audio.current === utterance) {
          audio.current = null
          speak(false)
        }
      }
      utterance.onerror = () => {
        if (audio.current === utterance) {
          audio.current = null
          speak(false)
          say(unavailable)
        }
      }
      speak(true)
      synth.speak(utterance)
    } catch {
      stop()
      say(unavailable)
    }
  }
  return {
    lang,
    hi,
    automatic,
    dictated,
    listening,
    speaking,
    message,
    partial,
    available: !!Recognizer,
    stop,
    toggle,
    play,
    switchLanguage: (value: Language) => {
      stop()
      say('')
      select(value)
      localStorage.setItem('kb:voice:lang', value)
    },
    auto: (value: boolean) => {
      dictate(false)
      setAuto(value)
      if (!value) stop()
      localStorage.setItem('kb:voice:auto', value ? 'yes' : 'no')
    },
    reset: () => {
      dictate(false)
      say('')
      stop()
    },
  }
}
