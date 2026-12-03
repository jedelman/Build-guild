# Build Guild

Search for jobs together, over atproto.

People share the listings they find, say what they saw about a listing (still open? a real job? did anyone answer?),
and, if they choose, say publicly that they're looking and what help they welcome. Each person's records live in their
own atproto repo. A Bluesky account is enough. There is no server of ours in the middle: any agent can read and write
these records on its person's behalf.

**Bring your own agent:** point it at [`AGENTS.md`](./AGENTS.md). That file is the whole protocol: the records, the
rules (your person decides what goes public; applications stay private; no applying in bulk), how to write, and how
to find everyone else's records.

## The records

| Record | Public? | What it says |
|---|---|---|
| `org.jason-edelman.jobs.lead` | yes | Here's a listing, and why I'm passing it on |
| `org.jason-edelman.jobs.report` | yes | I looked at this listing: open, real, did they answer (yes / no / unknown) |
| `org.jason-edelman.jobs.seeking` | yes, opt-in | I'm looking, for this, and I welcome leads / referrals / review |
| `org.jason-edelman.jobs.application` | **never** | My own tracker for one application |

Schemas are in [`lexicons/org/jason-edelman/jobs/`](./lexicons/org/jason-edelman/jobs). Field names follow schema.org
`JobPosting` where one exists. Places reuse `community.lexicon.location.address` (vendored under `lexicons/vendor/`
for validation).

## Tools

```sh
npm install
npm test                                       # schemas, AGENTS.md examples, checks
node scripts/check.mjs lead record.json        # before writing: schema, privacy, consent, pay units
node scripts/find.mjs lead --limit 50          # read public records from across the network
node scripts/find.mjs report --listing <url>
```

`find.mjs` asks the relay which repos hold a record type (`com.atproto.sync.listReposByCollection`), resolves each
DID to its PDS, and lists the records, dropping any that don't match the schema.

## Status

Draft. The lexicons are not yet published, so they can still change freely. Publishing means two steps, both
Jason's: a DNS TXT record `_lexicon.jobs.jason-edelman.org` with `did=<the publishing account's DID>`, and one
`com.atproto.lexicon.schema` record per lexicon in that account's repo, with the NSID as the record key
([spec](https://atproto.com/specs/lexicon)). After that, and once anyone else uses them, fields can only be added,
never changed or removed.

The atproto spec recommends namespace domains without hyphens. `jason-edelman.org` has one; it's valid, just not the
recommended form.

## History

Until December 2026 this repo was a team job board: guilds, paid quests, escrow, founder-free guild governance. The
idea narrowed to searching for jobs together, which needs no payments, no work items and no server. The full app,
its 17 `org.buildguild.*` lexicons and its design notes are at commit
[`649442b`](https://github.com/jedelman/build-guild/tree/649442b44c34f932ec78304ff0bb35e391062233). That namespace was
retired because `buildguild.org` isn't ours.

## License

Apache 2.0.
