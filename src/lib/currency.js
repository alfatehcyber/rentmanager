const CURRENCY_SYMBOL = 'RM'
const CURRENCY_CODE = 'MYR'

function formatCurrency(value) {
  const num = Number(value) || 0
  return `${CURRENCY_SYMBOL} ${num.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatCurrencyShort(value) {
  const num = Number(value) || 0
  return `${CURRENCY_SYMBOL} ${num.toLocaleString('en-MY')}`
}

function parseCurrency(str) {
  if (typeof str === 'number') return str
  return parseFloat(String(str).replace(/[RM,\s]/g, '')) || 0
}

function generateReceiptNumber(id) {
  return 'RCV-' + (id || '').slice(0, 8).toUpperCase()
}

function generateInvoiceNumber(month) {
  const now = new Date()
  const m = month || `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  return `INV-${m}-${String(Math.floor(Math.random() * 9000) + 1000)}`
}

export { CURRENCY_SYMBOL, CURRENCY_CODE, formatCurrency, formatCurrencyShort, parseCurrency, generateReceiptNumber, generateInvoiceNumber }
