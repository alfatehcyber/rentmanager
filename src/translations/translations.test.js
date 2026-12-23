import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import ar from './ar.json'
import en from './en.json'
import phrases from './phrases.ar.json'
import { PAYMENT_TYPES, ROOM_TYPES, UTILITY_TYPES, DISTRIBUTION_METHODS } from '../lib/labels'
import { ACCOUNT_TYPES, ROLE_LABELS } from '../lib/roles'

const root = new URL('../', import.meta.url)
const source = readdirSync(root, { recursive: true })
  .filter(f => /\.jsx?$/.test(f) && !f.includes('.test.'))
  .map(f => readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8')).join('\n')
const sql = ['v2_upgrade', 'offline_sync'].map(f => readFileSync(new URL(`../../supabase/${f}.sql`, import.meta.url), 'utf8')).join('\n')

const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) =>
  (typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`]))

// Group 1 marks a compared value (status === 'paid'), which is not shown to anyone.
const STRING = /([=!]== )?(?:'((?:[^'\\\n]|\\.)+)'|"([^"\n]+)")/g

// The first argument of every tx() call: a string, or a choice between strings.
function txPhrases() {
  const found = new Set()
  for (const { index } of source.matchAll(/\btx\(/g)) {
    let depth = 1, quote = '', end = index + 3
    for (; end < source.length; end++) {
      const c = source[end]
      if (quote) { if (c === quote && source[end - 1] !== '\\') quote = '' } else if (c === "'" || c === '"') quote = c
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
      if (!quote && (depth === 0 || (depth === 1 && c === ','))) break
    }
    for (const m of source.slice(index + 3, end).matchAll(STRING)) {
      const phrase = m[2] ?? m[3]
      if (!m[1] && /[a-z]/i.test(phrase)) found.add(phrase)
    }
  }
  return found
}

describe('Arabic translation', () => {
  it('has the same keys as English', () => {
    expect(flatten(ar).sort()).toEqual(flatten(en).sort())
  })

  it('defines every t() key', () => {
    const keys = [...source.matchAll(/\bt\('([\w.]+)'\)/g)].map(m => m[1])
    expect(keys.filter(k => !flatten(en).includes(k))).toEqual([])
  })

  it('covers every phrase shown to the user', () => {
    const errors = [...source.matchAll(/^ {2}\[\/.+\/i?, '(.+)'\]/gm)].map(m => m[1])
    const thrown = [...source.matchAll(/(?:new Error|fail)\('(.+?)'\)/g)].map(m => m[1]).filter(m => !m.includes('must be used within'))
    const raised = [...sql.matchAll(/RAISE EXCEPTION '([^'%]+)'/g)].map(m => m[1])
    // Label tables: key: ['Label', ...] and ['key', 'Label', ...]
    const tables = [...source.matchAll(/(?:\w+: \[|\['\w+', )'([A-Z][^']*)'/g)].map(m => m[1])
    const notifications = ['New Contract Created', 'Contract Terminated', 'Contract Expired', 'Contract Expiring Soon']
    const labels = [PAYMENT_TYPES, ROOM_TYPES, UTILITY_TYPES, DISTRIBUTION_METHODS, ROLE_LABELS, ACCOUNT_TYPES].flatMap(Object.values)
    const all = new Set([...txPhrases(), ...errors, ...thrown, ...raised, ...tables, ...notifications, ...labels])
    expect([...all].filter(p => !phrases[p]).sort()).toEqual([])
  })

  it('keeps the placeholders', () => {
    const names = text => (text.match(/\{\w+\}/g) || []).sort()
    expect(Object.entries(phrases).filter(([k, v]) => String(names(k)) !== String(names(v)))).toEqual([])
  })
})
