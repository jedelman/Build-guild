#!/usr/bin/env node
// Check a record before writing it.
//
//   node scripts/check.mjs lead record.json
//   echo '{...}' | node scripts/check.mjs report -
//
// Exits 0 if it can be written, 1 if not. Checks the schema, refuses private
// kinds, canonicalizes listing URLs, catches pay written in dollars instead of
// cents, and confirms everyone named in `for` asked for leads.

import { readFileSync } from 'node:fs'
import { checkRecord } from './lib.mjs'

const [kind, file] = process.argv.slice(2)
if (!kind || !file) {
  console.error('usage: check.mjs <lead|report|seeking|application> <file|->')
  process.exit(2)
}

const record = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'))
const { errors, warnings } = await checkRecord(kind, record)
for (const w of warnings) console.log(`warning: ${w}`)
for (const e of errors) console.log(`error: ${e}`)
if (!errors.length) console.log(warnings.length ? 'ok, with warnings' : 'ok')
process.exit(errors.length ? 1 : 0)
