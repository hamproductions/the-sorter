import { browserPlatform } from './browser'
import { createSync, type Collection, type Json, type Status, type Sync } from './index'

type Records = Record<string, Array<[string, Json]>>
type Saved = { format: 'personal-records'; app: string; savedAt: string; records: Records }
const NOTE_STYLE = `
.ps-note{position:fixed;z-index:2147483647;left:50%;translate:-50% 0;bottom:calc(16px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:14px;box-sizing:border-box;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:10px;background:#101114;color:#fff;box-shadow:0 0 0 1px #ffffff40;font:500 15px/1.4 system-ui,sans-serif}
.ps-note button{font:inherit;font-weight:700;min-height:44px;padding:0 12px;border:0;border-radius:8px;background:#fff;color:#101114;cursor:pointer}.ps-note button:focus-visible{outline:3px solid #fff;outline-offset:2px}`
const FIRST_MOMENT = 1_500

const count = (value: number) => value.toLocaleString('en-US')

const WORDS = {
  en: {
    unsent: (n: string) => `, ${n} not sent yet`, sending: 'Sending', receiving: 'Receiving', progress: (done: string, total: string) => ` ${done} of ${total}`,
    checking: 'Comparing with your account', offline: 'Not connected', signedOut: 'Signed out', failed: 'The last sync did not finish', never: 'Not synced yet',
    now: 'just now', minutes: (n: number) => `${n} min ago`, synced: (when: string) => `Synced ${when}`, locale: 'en-GB'
  },
  ja: {
    unsent: (n: string) => `、未送信 ${n}件`, sending: '送信中', receiving: '受信中', progress: (done: string, total: string) => ` ${done} / ${total}`,
    checking: 'アカウントと照合中', offline: '接続なし', signedOut: 'サインアウト済み', failed: '前回の同期が完了していません', never: '未同期',
    now: 'たった今', minutes: (n: number) => `${n}分前`, synced: (when: string) => `同期済み（${when}）`, locale: 'ja-JP'
  }
}

/** One short sentence about the sync, for any app that has no wording of its own. */
export function describeSync({ phase, done, total, waiting, lastSynced, message }: Status, now = Date.now(), language: string = 'en') {
  const words = WORDS[language.startsWith('ja') ? 'ja' : 'en']
  const unsent = waiting ? words.unsent(count(waiting)) : ''
  if (phase === 'sending' || phase === 'receiving') return `${words[phase]}${total ? words.progress(count(done), count(total)) : ''}`
  if (phase === 'checking') return words.checking
  if (phase === 'offline') return `${words.offline}${unsent}`
  if (phase === 'signed-out') return `${words.signedOut}${unsent}`
  if (phase === 'full' || phase === 'failed') return message ?? words.failed
  if (lastSynced === undefined) return words.never
  const minutes = Math.floor((now - lastSynced) / 60_000)
  const when = minutes < 1 ? words.now : minutes < 60 ? words.minutes(minutes) : new Date(lastSynced).toLocaleString(words.locale, { dateStyle: 'medium', timeStyle: 'short' })
  return `${words.synced(when)}${unsent}`
}

export async function readAll(app: string, collections: Record<string, Collection>): Promise<Saved> {
  const records: Records = {}
  for (const [name, collection] of Object.entries(collections)) {
    if (collection.entries) records[name] = await collection.entries()
    else {
      records[name] = []
      for (const id of await collection.ids()) records[name].push([id, await collection.read(id)])
    }
  }
  return { format: 'personal-records', app, savedAt: new Date().toISOString(), records }
}

/** `syncNow` also ends when there is no connection. */
export function isSent(sync: Sync) {
  const { phase, waiting, refused } = sync.getStatus()
  return phase === 'idle' && waiting === 0 && refused === 0
}

/** One small line over the running app. It leaves by itself, or stays while it offers something. */
export function showNote(text: string, action?: { label: string; run: () => void }) {
  document.querySelector('.ps-note')?.remove()
  const note = document.createElement('div')
  note.className = 'ps-note'
  note.setAttribute('role', 'status')
  const style = document.createElement('style')
  style.textContent = NOTE_STYLE
  note.append(style, text)
  if (action) {
    const button = document.createElement('button')
    button.textContent = action.label
    button.addEventListener('click', action.run)
    note.append(button)
  }
  document.body.append(note)
  setTimeout(() => note.remove(), action ? 30_000 : 6_000)
}

/**
 * Opens the app without any page in front of it. A new device gets a moment for its first download, so that a quick one is simply there.
 * A slow one goes on behind the running app: what the app only reads at its start is shown by loading the page again, if nobody has touched it yet.
 */
export async function openAtOnce(sync: Sync, start: () => unknown = () => sync.start()) {
  let isHere = true
  await sync.open(async () => {
    const waiting = new AbortController()
    const enough = setTimeout(() => waiting.abort(), FIRST_MOMENT)
    isHere = await Promise.race([
      sync.firstSync(waiting.signal),
      new Promise<false>((resolve) => waiting.signal.addEventListener('abort', () => resolve(false)))
    ])
    clearTimeout(enough)
  })
  start()
  if (isHere) return
  let isTouched = false
  const touched = () => { isTouched = true }
  for (const kind of ['pointerdown', 'keydown']) window.addEventListener(kind, touched, { once: true, capture: true })
  const stop = sync.subscribe(() => {
    const { phase, staged } = sync.getStatus()
    if (phase !== 'idle') return
    stop()
    if (!staged) return
    const [text, label] = document.documentElement.lang.startsWith('ja') ? ['学習記録を受け取りました', '表示する'] : ['Your progress is here', 'Show it']
    if (isTouched) showNote(text, { label, run: () => window.location.reload() })
    else window.location.reload()
  })
}

/** For the copy of an app on the owner's own server, where the browser is signed in by cookie. */
export function createAccount({ app, collections, onApplied }: { app: string; collections: Record<string, Collection>; onApplied?: (collection: string, ids: string[]) => void }) {
  const sync = createSync({ collections, onApplied, platform: browserPlatform(app) })
  return {
    sync,
    async open(start?: () => unknown) {
      await openAtOnce(sync, start)
      return false
    }
  }
}
