import { createPortal } from 'react-dom'
import { useRef, useEffect, useState } from 'react'
import { Download, BookmarkCheck, X } from 'lucide-react'
import { offerInstall } from './pwa'
import './install.css'
export function Install() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [installed, set] = useState(
    () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone,
  )
  useEffect(() => {
    const done = () => set(true)
    window.addEventListener('appinstalled', done)
    return () => window.removeEventListener('appinstalled', done)
  }, [])
  const apple =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return (
    <>
      <button
        className="install-action"
        onClick={async () => {
          if (installed || !(await offerInstall())) dialog.current?.showModal()
        }}
      >
        {installed ? <BookmarkCheck size={16} /> : <Download size={16} />}{' '}
        {installed ? 'Offline access' : 'Install app'}
      </button>
      {createPortal(
        <dialog className="install-sheet" ref={dialog} aria-label="Install Krikbuzz">
          <button
            className="close-install"
            onClick={() => dialog.current?.close()}
            aria-label="Close installation guide"
          >
            <X size={20} />
          </button>
          <img src="/mark.svg" width="58" height="58" alt="" />
          <h2>{installed ? 'Offline scorecards' : 'Install Krikbuzz'}</h2>
          {!installed && (
            <p>
              {apple
                ? 'Open in Safari, tap Share, choose Add to Home Screen and tap Add.'
                : 'In Chrome or Edge, open the browser menu and choose Install Krikbuzz Live or Add to Home screen. If neither option appears, try opening this page in a regular browser tab.'}
            </p>
          )}
          <p>
            Open a match online first. This device saves the scorecard and up to 200 recent
            deliveries per match. Scores catch up when you reconnect.
          </p>
          <a href="#scorecard" onClick={() => dialog.current?.close()}>
            Open scorecard →
          </a>
        </dialog>,
        document.body,
      )}
    </>
  )
}
