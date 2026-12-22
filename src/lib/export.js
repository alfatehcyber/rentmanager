import { getLanguage } from './i18n'
import { isNative, shareFile } from './native'

function download(blob, filename) {
  if (isNative) return shareFile(blob, filename)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

// Invisible direction marks are for the screen only.
const clean = value => (typeof value === 'string' ? value.replace(/[\u2066-\u2069]/g, '').replace(/\u00a0/g, ' ') : value)

function csvCell(value) {
  let text = clean(value ?? '')
  if (typeof text === 'object') text = JSON.stringify(text)
  // A leading =, +, - or @ in user text would run as a formula in Excel.
  if (typeof text === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${String(text).replace(/"/g, '""')}"`
}

export function toCSV(rows) {
  const columns = Object.keys(rows[0])
  return [columns, ...rows.map(r => columns.map(c => r[c]))].map(line => line.map(csvCell).join(',')).join('\r\n')
}

export async function exportCSV(rows, filename) {
  // The BOM makes Excel read Arabic correctly.
  await download(new Blob(['\ufeff', toCSV(rows)], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`)
}

export async function exportExcel(rows, filename, sheet = 'Report') {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const columns = Object.keys(rows[0])
  const cell = value => {
    const v = clean(value)
    if (v === null || v === undefined) return null
    if (typeof v === 'number') return { value: v, type: Number }
    return { value: typeof v === 'object' ? JSON.stringify(v) : String(v), type: String }
  }
  const data = [
    columns.map(c => ({ value: c, fontWeight: 'bold' })),
    ...rows.map(r => columns.map(c => cell(r[c])))
  ]
  const widths = columns.map(c => ({ width: Math.min(40, Math.max(12, ...rows.map(r => String(r[c] ?? '').length + 2))) }))
  const result = await writeExcelFile(data, { columns: widths, sheet, rightToLeft: getLanguage() === 'ar' })
  await download(result instanceof Blob ? result : await result.toBlob(), `${filename}.xlsx`)
}

let fontPromise
function loadArabicFont() {
  fontPromise ??= import('@expo-google-fonts/amiri/400Regular/Amiri_400Regular.ttf?url')
    .then(m => fetch(m.default))
    .then(r => r.arrayBuffer())
    .then(buffer => {
      const bytes = new Uint8Array(buffer)
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(binary)
    })
    .catch(err => { fontPromise = undefined; throw err })
  return fontPromise
}

async function createDocument(orientation) {
  const [{ jsPDF }, { autoTable }, { default: bidiFactory }, font] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('bidi-js'), loadArabicFont()
  ])
  const doc = new jsPDF({ orientation })
  // The built-in PDF fonts have no Arabic letters, so names printed as garbage.
  doc.addFileToVFS('Amiri.ttf', font)
  doc.addFont('Amiri.ttf', 'Amiri', 'normal')
  doc.setFont('Amiri')
  // jsPDF joins the Arabic letters correctly but then misplaces numbers inside Arabic lines
  // ("28 2027 سبتمبر"). This runs after the joining, puts each line in display order and
  // tells jsPDF to leave the order alone.
  const bidi = bidiFactory()
  const direction = getLanguage() === 'ar' ? 'rtl' : 'ltr'
  const reorder = line => (Array.isArray(line)
    ? [reorder(line[0]), ...line.slice(1)]
    : bidi.getReorderedString(line, bidi.getEmbeddingLevels(line, direction)))
  doc.internal.events.subscribe('preProcessText', payload => {
    payload.text = Array.isArray(payload.text) ? payload.text.map(reorder) : reorder(payload.text)
    Object.assign(payload.options, { isInputVisual: true, isOutputVisual: true })
  })
  return { doc, autoTable }
}

export async function exportPDF({ title, subtitle, columns, rows, filename }) {
  const { doc, autoTable } = await createDocument(columns.length > 6 ? 'landscape' : 'portrait')
  const rtl = getLanguage() === 'ar'
  const x = rtl ? doc.internal.pageSize.getWidth() - 14 : 14
  const align = rtl ? 'right' : 'left'
  const order = list => (rtl ? [...list].reverse() : list)
  doc.setFontSize(18)
  doc.text(clean(title), x, 20, { align })
  doc.setFontSize(10)
  doc.text(clean(subtitle), x, 28, { align })
  autoTable(doc, {
    startY: 34,
    head: [order(columns.map(c => c.label))],
    body: rows.map(r => order(columns.map(c => String(clean(c.value(r)) ?? '')))),
    styles: { font: 'Amiri', fontStyle: 'normal', fontSize: 9, cellPadding: 2, halign: align },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
    alternateRowStyles: { fillColor: [249, 250, 251] }
  })
  await download(doc.output('blob'), `${filename}.pdf`)
}
