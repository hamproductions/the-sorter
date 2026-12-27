import { browserPlatform, indexedDbStore } from './browser'
import { createSync, type Collection, type Json } from './index'
import { openAtOnce, readAll } from './pages'

const SERVER = 'https://personal.ham-san.net'
const LEFT = 'personal-connect'
const RETRIED = 'personal-retried'
const RETRY_AFTER = 60_000
type Left = { app: string; state: string; verifier: string; back: string }

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)))

type DirectApp = {
  app: string
  /** The registered address of the public page. The one-time code only ever goes there. */
  publicUrl: string
  collections: Record<string, Collection>
  onApplied?: (collection: string, ids: string[]) => void
  server?: string
}

/**
 * Sync for an app on its own public address. A visitor notices nothing: without a connection no request is made and no database is opened.
 * The owner's start page opens the app with `?sync`. The first time the app gets its own token for this browser and comes back, without a question.
 * A connection that did not come through is tried again by itself, at once and at later openings, and never leads to a sign-in page.
 */
export function createDirect({ app, publicUrl, collections, onApplied, server = SERVER }: DirectApp) {
  const flag = `personal-sync:${app}`
  const store = indexedDbStore(flag)
  let token: string | undefined

  const isMarked = (mark: 'on' | 'wanted') => {
    try { return localStorage.getItem(flag) === mark } catch { return false }
  }
  const mark = (value?: 'on' | 'wanted') => {
    try { if (value) localStorage.setItem(flag, value); else localStorage.removeItem(flag) } catch { /* Without storage there is nothing to sync either. */ }
  }
  const isConnected = () => isMarked('on')

  const sync = createSync({
    collections,
    onApplied,
    platform: browserPlatform(app, () => token, server),
    backup: () => readAll(app, collections)
      .then((saved) => indexedDbStore(`personal-before:${app}`).write([{ table: 'meta', key: saved.savedAt, value: saved as unknown as Json }]))
      .catch(() => undefined)
  })

  async function connect(leave: (address: string) => void = (address) => window.location.assign(address), quiet = false) {
    mark('wanted')
    const left: Left = { app, state: random(), verifier: random(), back: window.location.pathname + window.location.search + window.location.hash }
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(left.verifier))))
    sessionStorage.setItem(LEFT, JSON.stringify(left))
    leave(`${server}/auth/app?${new URLSearchParams({ app, redirect_uri: publicUrl, code_challenge: challenge, state: left.state, ...(quiet ? { quiet: '1' } : {}) })}`)
  }

  /** Once at a time, and only when the account can be reached, so that nobody ends on an error page. */
  async function mayRetry() {
    if (Date.now() - Number(sessionStorage.getItem(RETRIED) ?? 0) < RETRY_AFTER) return false
    sessionStorage.setItem(RETRIED, String(Date.now()))
    return fetch(`${server}/auth/token`, { method: 'POST', body: '{}', credentials: 'omit', signal: AbortSignal.timeout(3_000) }).then(() => true, () => false)
  }

  /** Answers with the page the owner had left from, when that is another one than this. */
  async function finish(answer: URLSearchParams) {
    const left = JSON.parse(sessionStorage.getItem(LEFT) ?? 'null') as Left | null
    sessionStorage.removeItem(LEFT)
    const isMine = left?.app === app && left.state === answer.get('state')
    const isElsewhere = isMine && new URL(left.back, window.location.href).pathname !== window.location.pathname
    window.history.replaceState(null, '', isMine && !isElsewhere ? left.back : window.location.pathname)
    if (!isMine) return undefined
    const back = isElsewhere ? left.back : undefined
    if (answer.has('error')) {
      mark()
      return back
    }
    const response = await fetch(`${server}/auth/token`, {
      method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ code: answer.get('code'), code_verifier: left.verifier })
    })
    if (!response.ok) return back
    token = ((await response.json()) as { token: string }).token
    await store.write([{ table: 'meta', key: 'token', value: token }])
    mark('on')
    return back
  }

  const replace = (address: string) => window.location.replace(address)

  return {
    sync,
    isConnected,
    connect,
    /** Runs before the app reads its data. Answers true when the browser is leaving to connect, so the app need not start. */
    async open(start: () => unknown = () => sync.start()) {
      const address = new URL(window.location.href)
      const answer = new URLSearchParams(address.hash.slice(1))
      if (answer.has('state') && (answer.has('code') || answer.has('error'))) {
        const back = await finish(answer).catch(() => undefined)
        if (back) {
          replace(back)
          return true
        }
      } else if (address.searchParams.has('sync')) {
        address.searchParams.delete('sync')
        window.history.replaceState(null, '', address.pathname + address.search + address.hash)
        if (!isConnected()) return connect(replace).then(() => true, () => false)
      }
      if (isMarked('wanted') && await mayRetry().catch(() => false)) return connect(replace, true).then(() => true, () => false)
      if (!isConnected()) return false
      token ??= await store.get<string>('meta', 'token').catch(() => undefined)
      if (!token) {
        mark('wanted')
        return false
      }
      sync.subscribe(() => { if (sync.getStatus().phase === 'signed-out') mark() })
      await openAtOnce(sync, start)
      return false
    }
  }
}

export type Direct = ReturnType<typeof createDirect>
