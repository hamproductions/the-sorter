import type { Json, RuleFor } from './types'

type Fields = Record<string, Json>
type Prefer = 'mine' | 'theirs'
type Merged = { value: Json; dropped: boolean }

export function stableJson(value: Json): string {
  if (Array.isArray(value)) return `[${value.map((entry) => stableJson(entry ?? null)).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => (value as Fields)[key] !== undefined).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson((value as Fields)[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export function byteLength(text: string) {
  let bytes = text.length
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    if (code > 0x7f) bytes += code > 0x7ff && (code < 0xd800 || code > 0xdfff) ? 2 : 1
  }
  return bytes
}

export function hashOf(value: Json): string {
  const text = stableJson(value)
  let high = 0xdeadbeef
  let low = 0x41c6ce57
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    high = Math.imul(high ^ code, 2654435761)
    low = Math.imul(low ^ code, 1597334677)
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909)
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909)
  return `${text.length.toString(36)}-${(high >>> 0).toString(36)}-${(low >>> 0).toString(36)}`
}

const same = (left: Json, right: Json) => left === right || (left !== undefined && right !== undefined && stableJson(left) === stableJson(right))
const at = (fields: Fields | undefined, key: string) => (fields && Object.hasOwn(fields, key) ? fields[key] : undefined)
const isFields = (value: Json): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value)

function identify(entries: Json[]) {
  for (const key of ['id', 'key']) {
    const ids = entries.map((entry) => (isFields(entry) ? entry[key] : undefined))
    if (ids.every((id) => typeof id === 'string' || typeof id === 'number')) return ids.map(String)
  }
  return undefined
}

function mergeKeyed(order: string[], base: Fields | undefined, mine: Fields, theirs: Fields, prefer: Prefer, rule: RuleFor | undefined, path: string[]) {
  const entries: Array<[string, Json]> = []
  let dropped = false
  for (const key of order) {
    const before = at(base, key)
    const left = at(mine, key)
    const right = at(theirs, key)
    if (left === undefined || right === undefined) {
      const kept = left ?? right
      if (before !== undefined && same(before, kept)) continue
      entries.push([key, kept])
      continue
    }
    const merged = merge(before, left, right, prefer, rule, [...path, key])
    dropped ||= merged.dropped
    entries.push([key, merged.value])
  }
  return { entries, dropped }
}

const unique = (values: string[]) => [...new Set(values)]
const byId = (ids: string[], entries: Json[]): Fields => Object.fromEntries(ids.map((id, index) => [id, entries[index]]))

function mergeSet(base: Json, mine: Json[], theirs: Json[]) {
  const before = new Map((Array.isArray(base) ? base : []).map((entry) => [stableJson(entry), entry]))
  const left = new Map(mine.map((entry) => [stableJson(entry), entry]))
  const right = new Map(theirs.map((entry) => [stableJson(entry), entry]))
  return [...new Map([...left, ...right])].filter(([key]) => !before.has(key) || (left.has(key) && right.has(key))).map(([, entry]) => entry)
}

/** Three-way merge: `base` is what both sides started from, undefined when unknown. `dropped` says that a value of mine was given up. */
export function merge(base: Json, mine: Json, theirs: Json, prefer: Prefer, rule?: RuleFor, path: string[] = []): Merged {
  if (same(mine, theirs)) return { value: mine, dropped: false }
  if (base !== undefined && same(base, mine)) return { value: theirs, dropped: false }
  if (base !== undefined && same(base, theirs)) return { value: mine, dropped: false }

  const chosen = rule?.(path)
  if (typeof chosen === 'function') {
    const value = chosen(base, mine, theirs)
    return { value, dropped: !same(value, mine) }
  }
  if (chosen === 'set' && Array.isArray(mine) && Array.isArray(theirs)) return { value: mergeSet(base, mine, theirs), dropped: false }
  if (typeof mine === 'number' && typeof theirs === 'number') {
    if (chosen === 'max') return { value: Math.max(mine, theirs), dropped: false }
    if (chosen === 'min') return { value: Math.min(mine, theirs), dropped: false }
    if (chosen === 'sum' && typeof base === 'number') return { value: mine + theirs - base, dropped: false }
  }

  const [first, second] = prefer === 'mine' ? [mine, theirs] : [theirs, mine]
  if (isFields(mine) && isFields(theirs)) {
    const { entries, dropped } = mergeKeyed(unique([...Object.keys(first as Fields), ...Object.keys(second as Fields)]), isFields(base) ? base : undefined, mine, theirs, prefer, rule, path)
    return { value: Object.fromEntries(entries), dropped }
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const mineIds = identify(mine)
    const theirIds = identify(theirs)
    const baseIds = Array.isArray(base) ? identify(base) : undefined
    if (mineIds && theirIds && new Set(mineIds).size === mineIds.length && new Set(theirIds).size === theirIds.length) {
      const order = unique(prefer === 'mine' ? [...mineIds, ...theirIds] : [...theirIds, ...mineIds])
      const { entries, dropped } = mergeKeyed(order, baseIds && byId(baseIds, base as Json[]), byId(mineIds, mine), byId(theirIds, theirs), prefer, rule, path)
      return { value: entries.map(([, entry]) => entry), dropped }
    }
  }
  return { value: first, dropped: prefer === 'theirs' }
}
