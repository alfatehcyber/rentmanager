import phrases from '../translations/phrases.ar.json'

let language = 'en'

export const getLanguage = () => language
export function setLanguage(next) { language = next }

// Translates an English phrase; the phrase is the key, so English needs no lookup.
// tx('{count} months', { count: 3 }). Call it while rendering, never at module level.
export function tx(phrase, vars) {
  if (typeof phrase !== 'string') return phrase
  const text = (language === 'ar' && phrases[phrase]) || phrase
  return vars ? text.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match) : text
}
