export type Json = unknown

export type Rule = 'set' | 'max' | 'min' | 'sum' | ((base: Json, mine: Json, theirs: Json) => Json)
export type RuleFor = (path: string[]) => Rule | undefined

export type Decision = { write: Json } | { remove: true } | undefined

/**
 * One kind of record the app keeps. `replace` must read, decide and write without another write getting in between.
 * It answers 'not yet' when the record belongs to another one that has not arrived.
 */
export interface Collection {
  ids(): Promise<string[]>
  read(id: string): Promise<Json | undefined>
  replace(id: string, decide: (current: Json | undefined) => Decision): Promise<void | 'not yet'>
  /** All records at once, when that is faster than reading them one by one. */
  entries?(): Promise<Array<[string, Json]>>
  /** false when the app holds this data in memory: a newer copy is then written only by `open`, before the app reads it. */
  live?: boolean
  /** false for large records that rarely change on two devices: no second copy is kept for merging. */
  keepBase?: boolean
  /** The collection whose record with the same id this one belongs to. While that record stays, a deletion made elsewhere does not take this one away. */
  partOf?: string
  /** Milliseconds to wait before the same record is sent again while the app is in use. For large records that change with every answer. */
  every?: number
  /**
   * For storage that does not report its changes: it is compared at every sync. A record that is gone counts as deleted
   * only while `check` still finds the mark set after the last comparison. Without the mark the storage was cleared.
   */
  unreported?: { check(): boolean; mark(): void }
  rule?: (id: string) => RuleFor | undefined
  title?: (id: string, content: Json) => string | undefined
}

export type Table = 'known' | 'staged' | 'queue' | 'meta'
/** `when` makes a queue write conditional: it happens only while the stored entry still has that mark, or null while there is no entry. */
export type Write = { table: Table; key: string; value: Json | undefined; when?: string | null }

export interface SyncStore {
  get<T>(table: Table, key: string): Promise<T | undefined>
  /** Entries whose key starts with `prefix`, in key order. */
  list<T>(table: Table, prefix?: string): Promise<Array<[string, T]>>
  /** All or nothing, conditions included. `undefined` removes the entry. */
  write(changes: Write[]): Promise<void>
}

export interface Platform {
  store: SyncStore
  /** Rejects when the server cannot be reached. */
  send(action: 'push' | 'pull' | 'fetch', body: Json): Promise<{ status: number; body: Json }>
  now(): number
  newId(): string
  later(milliseconds: number, task: () => void): () => void
  /** Calls back when the app comes to the front, goes to the back or gets its connection back. */
  onWake(task: () => void): () => void
  /** Runs the task unless another window of this app is already syncing. */
  alone(task: () => Promise<void>): Promise<boolean>
  /** Runs the task, saying whether this is the only open window of the app, and then counts this window as open. */
  openWindow(task: (isOnly: boolean) => Promise<void>): Promise<void>
}

export type Phase = 'idle' | 'checking' | 'sending' | 'receiving' | 'offline' | 'signed-out' | 'full' | 'failed'

export type Status = {
  phase: Phase
  done: number
  total: number
  waiting: number
  staged: number
  refused: number
  lastSynced?: number
  message?: string
}

export type SyncOptions = {
  /** Sent in this order, so put a record before the ones that belong to it. */
  collections: Record<string, Collection>
  platform: Platform
  /** Saves a copy of what is on this device. Runs once, before the first sync, when there is something to save. */
  backup?: () => Promise<void>
  onApplied?: (collection: string, ids: string[]) => void
}
