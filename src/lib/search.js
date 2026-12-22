// Quotes a value for a PostgREST or() filter; commas and brackets would otherwise break it.
// % and _ are escaped so they match literally.
export function ilikePattern(text) {
  const literal = text.trim().replace(/[\\%_]/g, '\\$&')
  return `"%${literal.replace(/["\\]/g, '\\$&')}%"`
}

export function orIlike(columns, text) {
  const pattern = ilikePattern(text)
  return columns.map(c => `${c}.ilike.${pattern}`).join(',')
}
