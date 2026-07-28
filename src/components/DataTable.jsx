import { Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, useMemo } from 'react'
import { useLanguage } from '../contexts/LanguageContext'

export default function DataTable({ columns, data, searchPlaceholder, onRowClick }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const perPage = 10
  const { t, isRTL } = useLanguage()

  const placeholder = searchPlaceholder || t('common.search')

  const filtered = useMemo(() => {
    if (!search) return data
    return data.filter(row =>
      columns.some(col =>
        String(row[col.key] || '').toLowerCase().includes(search.toLowerCase())
      )
    )
  }, [search, data, columns])

  const totalPages = Math.ceil(filtered.length / perPage)
  const paginated = filtered.slice((page - 1) * perPage, page * perPage)

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col">
      <div className="p-3 sm:p-4 border-b">
        <div className="flex items-center bg-gray-100 rounded-lg px-3 py-2 max-w-sm">
          <Search className="h-4 w-4 text-gray-400 shrink-0" />
          <input
            type="text"
            placeholder={placeholder}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            className="bg-transparent outline-none text-sm w-full mx-2"
          />
        </div>
      </div>

      <div className="overflow-x-auto -mx-px">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              {columns.map((col) => (
                <th key={col.key} className="text-start text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 sm:px-6 py-3 whitespace-nowrap">
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="text-center py-10 sm:py-12 text-gray-400">
                  {t('common.noData')}
                </td>
              </tr>
            ) : (
              paginated.map((row, i) => (
                <tr
                  key={row.id || i}
                  className={`hover:bg-gray-50 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
                  onClick={() => onRowClick?.(row)}
                >
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 sm:px-6 py-3 sm:py-4 text-sm text-gray-700 whitespace-nowrap">
                      {col.render ? col.render(row[col.key], row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-t">
          <p className="text-xs sm:text-sm text-gray-500">
            {(page - 1) * perPage + 1} - {Math.min(page * perPage, filtered.length)} / {filtered.length}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30"
            >
              {isRTL ? <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" /> : <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />}
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30"
            >
              {isRTL ? <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" /> : <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
