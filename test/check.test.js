import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonicalListingUrl, checkRecord } from '../scripts/lib.mjs'

test('canonical listing URLs', () => {
  const cases = [
    ['http://WWW.Example.com/jobs/42/?utm_source=bsky&utm_medium=x#apply', 'https://example.com/jobs/42'],
    ['https://boards.greenhouse.io/acme/jobs/123?gh_src=abc&gh_jid=123', 'https://boards.greenhouse.io/acme/jobs/123?gh_jid=123'],
    ['https://www.indeed.com/viewjob?jk=abc123&from=serp&vjs=3', 'https://indeed.com/viewjob?from=serp&jk=abc123&vjs=3'],
    ['https://www.linkedin.com/jobs/view/987/?trk=public&refId=x&trackingId=y', 'https://linkedin.com/jobs/view/987'],
    ['https://jobs.example.com:443/Openings/ABC', 'https://jobs.example.com/Openings/ABC'],
    ['https://example.com/', 'https://example.com/']
  ]
  for (const [input, want] of cases) assert.equal(canonicalListingUrl(input), want, input)
  for (const [, want] of cases) assert.equal(canonicalListingUrl(want), want, 'idempotent')
})

const base = { url: 'https://jobs.example.com/openings/4471', title: 'Analyst', createdAt: '2026-12-03T15:00:00.000Z' }
const seekers = {
  'did:plc:wantsleads00000000000000': { status: 'open', welcome: ['leads'] },
  'did:plc:paused000000000000000000': { status: 'paused', welcome: ['leads'] },
  'did:plc:referralsonly00000000000': { status: 'open', welcome: ['referrals'] }
}
const seekingOf = async (did) => seekers[did] ?? null

test('a clean lead passes', async () => {
  assert.deepEqual(await checkRecord('lead', base, { seekingOf }), { errors: [], warnings: [] })
})

test('applications are refused for public repos even when valid', async () => {
  const { errors } = await checkRecord('application', { listing: base.url, stage: 'applied', createdAt: base.createdAt }, { seekingOf })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /private/)
})

test('for names only people who asked for leads', async () => {
  const ok = await checkRecord('lead', { ...base, for: ['did:plc:wantsleads00000000000000'] }, { seekingOf })
  assert.deepEqual(ok.errors, [])
  for (const did of ['did:plc:paused000000000000000000', 'did:plc:referralsonly00000000000', 'did:plc:nobody0000000000000000000']) {
    const { errors } = await checkRecord('lead', { ...base, for: [did] }, { seekingOf })
    assert.equal(errors.length, 1, did)
  }
})

test('pay in dollars instead of cents is caught', async () => {
  const { warnings } = await checkRecord('lead', { ...base, baseSalary: { currency: 'USD', minAmount: 17, maxAmount: 19, unit: 'HOUR' } }, { seekingOf })
  assert.match(warnings.join(), /cents/)
  const fine = await checkRecord('lead', { ...base, baseSalary: { currency: 'USD', minAmount: 1700, maxAmount: 1900, unit: 'HOUR' } }, { seekingOf })
  assert.deepEqual(fine.warnings, [])
})

test('an inverted pay range is an error', async () => {
  const { errors } = await checkRecord('lead', { ...base, baseSalary: { currency: 'USD', minAmount: 9, maxAmount: 1, unit: 'YEAR' } }, { seekingOf })
  assert.match(errors.join(), /greater/)
})

test('a non-canonical URL gets the canonical form back', async () => {
  const { warnings } = await checkRecord('report', { listing: base.url + '?utm_source=x', claim: 'listing.open', value: 'yes', observedAt: base.createdAt, createdAt: base.createdAt }, { seekingOf })
  assert.match(warnings.join(), /https:\/\/jobs\.example\.com\/openings\/4471$/)
})
