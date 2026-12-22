const CURRENCY_SYMBOL = 'RM'

// The no-break space and direction marks keep "RM 500.00" in order inside Arabic text.
const wrap = text => `\u2066${CURRENCY_SYMBOL}\u00a0${text}\u2069`

export function formatCurrency(value) {
  return wrap((Number(value) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
}

export function formatCurrencyShort(value) {
  return wrap((Number(value) || 0).toLocaleString('en-MY'))
}

export function generateReceiptNumber(id) {
  return 'RCV-' + (id || '').slice(0, 8).toUpperCase()
}
