import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Lexicons, parseLexiconDoc } from '@atproto/lexicon'
import { ensureValidNsid } from '@atproto/syntax'
import { lexiconDocs, validate, NS } from '../scripts/lib.mjs'

// Lexicons.add() checks neither NSID syntax nor much of the document's shape,
// so each is checked on its own here.
test('every lexicon is a well-formed document with a valid NSID in our namespace', () => {
  const lex = new Lexicons()
  for (const doc of lexiconDocs()) {
    parseLexiconDoc(doc)
    ensureValidNsid(doc.id)
    lex.add(doc)
    assert.ok(doc.id.startsWith(NS + '.') || doc.id.startsWith('community.lexicon.'), doc.id)
  }
})

test('the checks really check: bad NSIDs and malformed documents are refused', () => {
  assert.throws(() => ensureValidNsid(`${NS}.bad-name`))
  assert.throws(() => parseLexiconDoc({ lexicon: 1, id: `${NS}.x`, defs: { main: { type: 'record', key: 'tid', record: { type: 'nonsense' } } } }))
})

// The examples in AGENTS.md are what agents copy. If one drifts from its
// schema, this fails.
test('every example in AGENTS.md validates against its lexicon', () => {
  const md = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8')
  const re = /<!-- example: ([\w.-]+) -->\n```json\n([\s\S]*?)\n```/g
  const found = [...md.matchAll(re)]
  assert.equal(found.length, 4, 'expected one example per record type')
  for (const [, nsid, body] of found) validate(nsid, JSON.parse(body))
})

const lead = { url: 'https://jobs.example.com/openings/4471', title: 'Analyst', createdAt: '2026-12-03T15:00:00.000Z' }

test('a minimal lead validates', () => validate('lead', lead))

test('records that break the schema are refused', () => {
  assert.throws(() => validate('lead', { title: 'no url', createdAt: lead.createdAt }))
  assert.throws(() => validate('lead', { ...lead, baseSalary: { currency: 'USD', unit: 'HOUR', minAmount: 17.5 } }), 'floats are not allowed')
  assert.throws(() => validate('lead', { ...lead, for: ['not-a-did'] }))
  assert.throws(() => validate('report', { listing: lead.url, claim: 'listing.open', value: 'maybe', observedAt: lead.createdAt, createdAt: lead.createdAt }))
  assert.throws(() => validate('seeking', { createdAt: lead.createdAt }), 'status is required')
})

test('open sets stay open: a new claim or stage is not a schema error', () => {
  validate('report', { listing: lead.url, claim: 'interview.fair', value: 'yes', observedAt: lead.createdAt, createdAt: lead.createdAt })
  validate('application', { listing: lead.url, stage: 'on-hold', createdAt: lead.createdAt })
})
