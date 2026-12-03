// Shared helpers for reading and checking job-search records over atproto.
// No server of our own: records live in each person's repo, the relay says
// which repos hold them, and each repo's PDS serves them.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Lexicons } from '@atproto/lexicon'

export const NS = 'org.jason-edelman.jobs'
export const PUBLIC_KINDS = ['lead', 'report', 'seeking']
export const PRIVATE_KINDS = ['application']

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

export function lexiconDocs (dir = join(ROOT, 'lexicons')) {
  const docs = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) docs.push(...lexiconDocs(p))
    else if (name.endsWith('.json')) docs.push(JSON.parse(readFileSync(p, 'utf8')))
  }
  return docs
}

let cached
export function lexicons () {
  if (!cached) {
    cached = new Lexicons()
    for (const doc of lexiconDocs()) cached.add(doc)
  }
  return cached
}

export const nsid = (kind) => kind.includes('.') ? kind : `${NS}.${kind}`

// Throws if the record doesn't match its lexicon.
export function validate (kind, record) {
  lexicons().assertValidRecord(nsid(kind), { $type: nsid(kind), ...record })
}

// Tracking parameters to drop. Everything else stays, because many boards put
// the job's id in the query (Indeed's jk, Greenhouse's gh_jid).
const TRACKERS = new Set([
  'gclid', 'fbclid', 'msclkid', 'mc_cid', 'mc_eid', 'gh_src', 'lever-source',
  'lever-origin', 'trk', 'trackingid', 'refid'
])

// One listing, one string: so reports about it can be found from any lead.
export function canonicalListingUrl (input) {
  const u = new URL(input)
  u.hash = ''
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '')
  if ((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) u.port = ''
  if (u.protocol === 'http:') u.protocol = 'https:'
  const kept = [...u.searchParams].filter(([k]) => {
    const key = k.toLowerCase()
    return !key.startsWith('utm_') && !TRACKERS.has(key)
  })
  kept.sort(([a], [b]) => a.localeCompare(b))
  u.search = new URLSearchParams(kept).toString()
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '')
  return u.toString()
}

// ---- network ---------------------------------------------------------------

const RELAY = process.env.JOBS_RELAY || 'https://bsky.network'
const PLC = process.env.JOBS_PLC || 'https://plc.directory'
const APPVIEW = process.env.JOBS_APPVIEW || 'https://public.api.bsky.app'

async function getJson (url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`${res.status} from ${url}`)
  return res.json()
}

export async function resolveHandle (handleOrDid) {
  if (handleOrDid.startsWith('did:')) return handleOrDid
  const h = handleOrDid.replace(/^@/, '')
  const { did } = await getJson(`${APPVIEW}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(h)}`)
  return did
}

export async function resolvePds (did) {
  let doc
  if (did.startsWith('did:plc:')) doc = await getJson(`${PLC}/${did}`)
  else if (did.startsWith('did:web:')) doc = await getJson(`https://${did.slice(8)}/.well-known/did.json`)
  else throw new Error(`unsupported DID method: ${did}`)
  const svc = (doc.service || []).find((s) => s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`)
  if (!svc) throw new Error(`no PDS in DID document for ${did}`)
  return svc.serviceEndpoint.replace(/\/$/, '')
}

// Every repo the relay knows of that holds at least one record of this type.
export async function * reposWith (collection, { limit = Infinity } = {}) {
  let cursor
  let n = 0
  do {
    const q = new URLSearchParams({ collection, limit: '500' })
    if (cursor) q.set('cursor', cursor)
    const page = await getJson(`${RELAY}/xrpc/com.atproto.sync.listReposByCollection?${q}`)
    for (const r of page.repos || []) {
      yield r.did
      if (++n >= limit) return
    }
    cursor = page.cursor
  } while (cursor)
}

export async function * recordsIn (did, collection, { pds } = {}) {
  pds = pds || await resolvePds(did)
  let cursor
  do {
    const q = new URLSearchParams({ repo: did, collection, limit: '100' })
    if (cursor) q.set('cursor', cursor)
    const page = await getJson(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`)
    for (const r of page.records || []) yield r
    cursor = page.records?.length ? page.cursor : undefined
  } while (cursor)
}

export async function getSeeking (did) {
  try {
    const pds = await resolvePds(did)
    const q = new URLSearchParams({ repo: did, collection: nsid('seeking'), rkey: 'self' })
    const { value } = await getJson(`${pds}/xrpc/com.atproto.repo.getRecord?${q}`)
    return value
  } catch {
    return null
  }
}

// ---- checks before writing ---------------------------------------------------

// Returns { errors, warnings }. errors mean: don't write this.
// `seekingOf` is injectable so tests don't touch the network.
export async function checkRecord (kind, record, { seekingOf = getSeeking } = {}) {
  const errors = []
  const warnings = []
  if (PRIVATE_KINDS.includes(kind)) {
    errors.push(`${kind} records are private: keep them in a personal space or on the person's machine, never in a public repo`)
  }
  try { validate(kind, record) } catch (e) { errors.push(`schema: ${e.message}`) }

  const url = record.url || record.listing
  if (url) {
    try {
      const c = canonicalListingUrl(url)
      if (c !== url) warnings.push(`listing URL is not canonical; use ${c}`)
    } catch { /* schema already reports a bad uri */ }
  }

  const s = record.baseSalary
  if (s && s.unit === 'HOUR' && ((s.minAmount ?? Infinity) < 500 || (s.maxAmount ?? Infinity) < 500)) {
    warnings.push('hourly pay under 500 minor units ($5.00): amounts are in cents, so $17.50 is 1750')
  }
  if (s && s.minAmount != null && s.maxAmount != null && s.minAmount > s.maxAmount) {
    errors.push('baseSalary.minAmount is greater than maxAmount')
  }

  for (const did of record.for || []) {
    const seeking = await seekingOf(did)
    const ok = seeking && seeking.status === 'open' && (seeking.welcome || []).includes('leads')
    if (!ok) errors.push(`${did} has no open seeking record that welcomes leads; don't name them in for`)
  }
  return { errors, warnings }
}
