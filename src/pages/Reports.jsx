import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../contexts/LanguageContext'
import { formatCurrency } from '../lib/currency'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import {
  TrendingUp, Users, DoorOpen, FileText, Droplets, AlertCircle, Shield,
  Download, Printer, Building2, Home, Calendar,
  FileSpreadsheet, FileImage, CheckCircle, XCircle
} from 'lucide-react'

const TABS = [
  { id: 'income', label: 'Monthly Income', icon: TrendingUp },
  { id: 'occupancy', label: 'Occupancy', icon: DoorOpen },
  { id: 'tenants', label: 'Tenants', icon: Users },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'utilities', label: 'Utilities', icon: Droplets },
  { id: 'outstanding', label: 'Outstanding Balances', icon: AlertCircle },
  { id: 'deposits', label: 'Deposits', icon: Shield },
]

export default function Reports() {
  const { t } = useLanguage()
  const [activeTab, setActiveTab] = useState('income')
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })
  const [buildingFilter, setBuildingFilter] = useState('')
  const [apartmentFilter, setApartmentFilter] = useState('')
  const [exporting, setExporting] = useState(null)

  const [payments, setPayments] = useState([])
  const [rooms, setRooms] = useState([])
  const [tenants, setTenants] = useState([])
  const [contracts, setContracts] = useState([])
  const [utilityBills, setUtilityBills] = useState([])
  const [utilityDistributions, setUtilityDistributions] = useState([])
  const [buildings, setBuildings] = useState([])
  const [apartments, setApartments] = useState([])

  useEffect(() => { fetchAllData() }, [month])

  async function fetchAllData() {
    setLoading(true)
    const startDate = `${month}-01`
    const endDate = `${month}-31`

    const [
      paymentsRes, roomsRes, tenantsRes, contractsRes,
      billsRes, distRes, buildingsRes, apartmentsRes
    ] = await Promise.all([
      supabase.from('payments').select('*').gte('payment_month', startDate).lte('payment_month', endDate),
      supabase.from('rooms').select('*'),
      supabase.from('tenants').select('*'),
      supabase.from('contracts').select('*'),
      supabase.from('utility_bills').select('*').gte('billing_month', startDate).lte('billing_month', endDate),
      supabase.from('utility_distributions').select('*'),
      supabase.from('buildings').select('*'),
      supabase.from('apartments').select('*'),
    ])

    setPayments(paymentsRes.data || [])
    setRooms(roomsRes.data || [])
    setTenants(tenantsRes.data || [])
    setContracts(contractsRes.data || [])
    setUtilityBills(billsRes.data || [])
    setUtilityDistributions(distRes.data || [])
    setBuildings(buildingsRes.data || [])
    setApartments(apartmentsRes.data || [])
    setLoading(false)
  }

  const tenantMap = useMemo(() => {
    const map = {}
    tenants.forEach(te => { map[te.id] = te.full_name || te.name || 'Unknown' })
    return map
  }, [tenants])

  const roomMap = useMemo(() => {
    const map = {}
    rooms.forEach(r => { map[r.id] = r.room_number })
    return map
  }, [rooms])

  const buildingMap = useMemo(() => {
    const map = {}
    buildings.forEach(b => { map[b.id] = b.name })
    return map
  }, [buildings])

  const apartmentMap = useMemo(() => {
    const map = {}
    apartments.forEach(a => { map[a.id] = a.apartment_number })
    return map
  }, [apartments])

  const apartmentBuildingMap = useMemo(() => {
    const map = {}
    apartments.forEach(a => { map[a.id] = a.building_id })
    return map
  }, [apartments])

  const roomApartmentMap = useMemo(() => {
    const map = {}
    rooms.forEach(r => { map[r.id] = r.apartment_id })
    return map
  }, [rooms])

  const filteredApartments = useMemo(() => {
    if (buildingFilter) return apartments.filter(a => a.building_id === buildingFilter)
    return apartments
  }, [apartments, buildingFilter])

  const filteredPayments = useMemo(() => {
    let list = payments
    if (apartmentFilter) {
      const aptRoomIds = new Set(rooms.filter(r => r.apartment_id === apartmentFilter).map(r => r.id))
      list = list.filter(p => aptRoomIds.has(p.room_id))
    } else if (buildingFilter) {
      const buildingAptIds = new Set(apartments.filter(a => a.building_id === buildingFilter).map(a => a.id))
      const buildingRoomIds = new Set(rooms.filter(r => buildingAptIds.has(r.apartment_id)).map(r => r.id))
      list = list.filter(p => buildingRoomIds.has(p.room_id))
    }
    return list
  }, [payments, rooms, apartments, buildingFilter, apartmentFilter])

  const filteredRooms = useMemo(() => {
    let list = rooms
    if (apartmentFilter) {
      list = list.filter(r => r.apartment_id === apartmentFilter)
    } else if (buildingFilter) {
      const buildingAptIds = new Set(apartments.filter(a => a.building_id === buildingFilter).map(a => a.id))
      list = list.filter(r => buildingAptIds.has(r.apartment_id))
    }
    return list
  }, [rooms, apartments, buildingFilter, apartmentFilter])

  const filteredContracts = useMemo(() => {
    let list = contracts
    if (apartmentFilter) {
      const aptRoomIds = new Set(rooms.filter(r => r.apartment_id === apartmentFilter).map(r => r.id))
      list = list.filter(c => aptRoomIds.has(c.room_id))
    } else if (buildingFilter) {
      const buildingAptIds = new Set(apartments.filter(a => a.building_id === buildingFilter).map(a => a.id))
      const buildingRoomIds = new Set(rooms.filter(r => buildingAptIds.has(r.apartment_id)).map(r => r.id))
      list = list.filter(c => buildingRoomIds.has(c.room_id))
    }
    return list
  }, [contracts, rooms, apartments, buildingFilter, apartmentFilter])

  const filteredBills = useMemo(() => {
    let list = utilityBills
    if (apartmentFilter) {
      list = list.filter(b => b.apartment_id === apartmentFilter)
    } else if (buildingFilter) {
      const buildingAptIds = new Set(apartments.filter(a => a.building_id === buildingFilter).map(a => a.id))
      list = list.filter(b => buildingAptIds.has(b.apartment_id))
    }
    return list
  }, [utilityBills, apartments, buildingFilter, apartmentFilter])

  const totalIncome = useMemo(() =>
    filteredPayments.filter(p => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0)
  , [filteredPayments])

  const pendingPayments = useMemo(() =>
    filteredPayments.filter(p => p.status === 'pending')
  , [filteredPayments])

  const latePayments = useMemo(() =>
    filteredPayments.filter(p => p.status === 'late')
  , [filteredPayments])

  const occupiedCount = useMemo(() =>
    filteredRooms.filter(r => r.status === 'occupied').length
  , [filteredRooms])

  const availableCount = useMemo(() =>
    filteredRooms.filter(r => r.status === 'available').length
  , [filteredRooms])

  const occupancyRate = useMemo(() =>
    filteredRooms.length ? Math.round((occupiedCount / filteredRooms.length) * 100) : 0
  , [filteredRooms, occupiedCount])

  const totalUtilityCost = useMemo(() =>
    filteredBills.reduce((s, b) => s + Number(b.total_amount), 0)
  , [filteredBills])

  const unpaidUtilityTotal = useMemo(() =>
    filteredBills.filter(b => !b.is_paid).reduce((s, b) => s + Number(b.total_amount), 0)
  , [filteredBills])

  const outstandingTotal = useMemo(() => {
    const outstandingPayments = [...pendingPayments, ...latePayments]
    return outstandingPayments.reduce((s, p) => s + Number(p.amount), 0)
  }, [pendingPayments, latePayments])

  const totalDepositsHeld = useMemo(() =>
    filteredContracts
      .filter(c => c.status === 'active' && c.deposit_amount > 0)
      .reduce((s, c) => s + Number(c.deposit_amount), 0)
  , [filteredContracts])

  const totalDepositsRefunded = useMemo(() =>
    filteredContracts
      .filter(c => c.status === 'terminated' && c.deposit_amount > 0)
      .reduce((s, c) => s + Number(c.deposit_amount), 0)
  , [filteredContracts])

  const totalDepositsForfeited = useMemo(() =>
    filteredContracts
      .filter(c => c.status === 'expired' && c.deposit_amount > 0)
      .reduce((s, c) => s + Number(c.deposit_amount), 0)
  , [filteredContracts])

  const occupancyByBuilding = useMemo(() => {
    const map = {}
    filteredRooms.forEach(r => {
      const aptId = r.apartment_id
      const bId = apartmentBuildingMap[aptId]
      if (!bId) return
      if (!map[bId]) map[bId] = { total: 0, occupied: 0, available: 0 }
      map[bId].total++
      if (r.status === 'occupied') map[bId].occupied++
      if (r.status === 'available') map[bId].available++
    })
    return map
  }, [filteredRooms, apartmentBuildingMap])

  const utilityByApartment = useMemo(() => {
    const map = {}
    filteredBills.forEach(b => {
      const aptId = b.apartment_id
      if (!map[aptId]) map[aptId] = { total: 0, paid: 0, unpaid: 0, bills: [] }
      map[aptId].total += Number(b.total_amount)
      if (b.is_paid) map[aptId].paid += Number(b.total_amount)
      else map[aptId].unpaid += Number(b.total_amount)
      map[aptId].bills.push(b)
    })
    return map
  }, [filteredBills])

  function exportCSV(rows, filename, headers) {
    if (!rows.length) { toast.error('No data to export'); return }
    const cols = headers || Object.keys(rows[0]).filter(k => !['id', 'created_at', 'updated_at', 'deleted_at'].includes(k))
    const csv = [
      cols.join(','),
      ...rows.map(r => cols.map(h => `"${(r[h] ?? '').toString().replace(/"/g, '""')}"`).join(','))
    ].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    saveAs(blob, `${filename}.csv`)
    toast.success('CSV exported successfully')
  }

  function exportExcel(rows, filename, sheetName) {
    if (!rows.length) { toast.error('No data to export'); return }
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Report')
    const colWidths = Object.keys(rows[0]).map(k => ({ wch: Math.max(k.length, 12) }))
    ws['!cols'] = colWidths
    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    saveAs(blob, `${filename}.xlsx`)
    toast.success('Excel exported successfully')
  }

  function exportPDF(title, headers, rows, filename) {
    if (!rows.length) { toast.error('No data to export'); return }
    const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' })
    doc.setFontSize(16)
    doc.text(title, 14, 20)
    doc.setFontSize(10)
    doc.text(`Period: ${month} | Generated: ${new Date().toLocaleDateString()}`, 14, 28)
    doc.autoTable({
      startY: 34,
      head: [headers.map(h => h.label)],
      body: rows.map(r => headers.map(h => h.value(r))),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      margin: { top: 34 },
    })
    doc.save(`${filename}.pdf`)
    toast.success('PDF exported successfully')
  }

  function printReport() {
    window.print()
    toast.success('Print dialog opened')
  }

  function handleBuildingFilterChange(value) {
    setBuildingFilter(value)
    setApartmentFilter('')
  }

  const selectClass = "px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{t('reports.title')}</h1>
          <p className="text-gray-500 text-sm">{t('reports.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <button onClick={printReport} className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">
            <Printer className="h-4 w-4" /> Print
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-gray-400" />
          <select value={buildingFilter} onChange={(e) => handleBuildingFilterChange(e.target.value)} className={selectClass}>
            <option value="">All Buildings</option>
            {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <Home className="h-4 w-4 text-gray-400" />
          <select value={apartmentFilter} onChange={(e) => setApartmentFilter(e.target.value)} className={selectClass}>
            <option value="">All Apartments</option>
            {filteredApartments.map(a => <option key={a.id} value={a.id}>#{a.apartment_number}</option>)}
          </select>
        </div>
      </div>

      <div className="flex gap-1 border-b overflow-x-auto">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <tab.icon className="h-4 w-4" /> {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">

          {activeTab === 'income' && (
            <IncomeReport
              payments={filteredPayments} totalIncome={totalIncome}
              pendingPayments={pendingPayments} latePayments={latePayments}
              tenantMap={tenantMap} roomMap={roomMap} month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'occupancy' && (
            <OccupancyReport
              rooms={filteredRooms} occupiedCount={occupiedCount}
              availableCount={availableCount} occupancyRate={occupancyRate}
              occupancyByBuilding={occupancyByBuilding} buildingMap={buildingMap}
              roomApartmentMap={roomApartmentMap} apartmentBuildingMap={apartmentBuildingMap}
              apartmentMap={apartmentMap}
              month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'tenants' && (
            <TenantsReport
              tenants={tenants} contracts={contracts} rooms={rooms}
              apartmentMap={apartmentMap} roomApartmentMap={roomApartmentMap}
              apartmentBuildingMap={apartmentBuildingMap} buildingMap={buildingMap}
              month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'contracts' && (
            <ContractsReport
              contracts={filteredContracts} tenantMap={tenantMap}
              roomMap={roomMap} month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'utilities' && (
            <UtilitiesReport
              bills={filteredBills} distributions={utilityDistributions}
              apartmentMap={apartmentMap} roomMap={roomMap}
              apartmentBuildingMap={apartmentBuildingMap}
              utilityByApartment={utilityByApartment} totalUtilityCost={totalUtilityCost}
              unpaidUtilityTotal={unpaidUtilityTotal} buildingMap={buildingMap}
              month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'outstanding' && (
            <OutstandingReport
              pendingPayments={pendingPayments} latePayments={latePayments}
              outstandingTotal={outstandingTotal} tenantMap={tenantMap}
              roomMap={roomMap} month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

          {activeTab === 'deposits' && (
            <DepositsReport
              contracts={filteredContracts} tenantMap={tenantMap}
              roomMap={roomMap} totalDepositsHeld={totalDepositsHeld}
              totalDepositsRefunded={totalDepositsRefunded}
              totalDepositsForfeited={totalDepositsForfeited}
              month={month}
              onExportCSV={exportCSV} onExportExcel={exportExcel} onExportPDF={exportPDF}
            />
          )}

        </div>
      )}
    </div>
  )
}

function ExportButtons({ onCSV, onExcel, onPDF, disabled }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={onCSV} disabled={disabled}
        className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed">
        <Download className="h-4 w-4" /> CSV
      </button>
      <button onClick={onExcel} disabled={disabled}
        className="flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed">
        <FileSpreadsheet className="h-4 w-4" /> Excel
      </button>
      <button onClick={onPDF} disabled={disabled}
        className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed">
        <FileImage className="h-4 w-4" /> PDF
      </button>
    </div>
  )
}

function StatCardClean({ label, value, bgClass, textClass, valueClass }) {
  return (
    <div className={`rounded-lg p-4 ${bgClass}`}>
      <p className={`text-sm ${textClass}`}>{label}</p>
      <p className={`text-2xl font-bold ${valueClass}`}>{value}</p>
    </div>
  )
}

function IncomeReport({ payments, totalIncome, pendingPayments, latePayments, tenantMap, roomMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const rows = payments.map(p => ({
    Tenant: tenantMap[p.tenant_id] || '-',
    Room: roomMap[p.room_id] || '-',
    Amount: Number(p.amount),
    'Payment Date': p.payment_date ? new Date(p.payment_date).toLocaleDateString() : '-',
    Status: p.status,
    Month: p.payment_month ? new Date(p.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-',
    Notes: p.notes || '',
  }))

  const pdfHeaders = [
    { label: 'Tenant', value: r => r.Tenant },
    { label: 'Room', value: r => r.Room },
    { label: 'Amount', value: r => formatCurrency(r.Amount) },
    { label: 'Date', value: r => r['Payment Date'] },
    { label: 'Status', value: r => r.Status },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCardClean label="Total Income" value={formatCurrency(totalIncome)}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Pending Payments" value={pendingPayments.length}
          bgClass="bg-yellow-50" textClass="text-yellow-600" valueClass="text-yellow-700" />
        <StatCardClean label="Late Payments" value={latePayments.length}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `income-report-${month}`)}
          onExcel={() => onExportExcel(rows, `income-report-${month}`, 'Income')}
          onPDF={() => onExportPDF('Monthly Income Report', pdfHeaders, rows, `income-report-${month}`)}
          disabled={!rows.length}
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Tenant</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Amount</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Payment Date</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {payments.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No payments found for this period</td></tr>
            ) : payments.map(p => (
              <tr key={p.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">{tenantMap[p.tenant_id] || '-'}</td>
                <td className="px-4 py-3">{roomMap[p.room_id] || '-'}</td>
                <td className="px-4 py-3 font-medium">{formatCurrency(p.amount)}</td>
                <td className="px-4 py-3">{p.payment_date ? new Date(p.payment_date).toLocaleDateString() : '-'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                    p.status === 'paid' ? 'bg-green-100 text-green-700'
                    : p.status === 'pending' ? 'bg-yellow-100 text-yellow-700'
                    : p.status === 'late' ? 'bg-red-100 text-red-700'
                    : 'bg-gray-100 text-gray-700'
                  }`}>{p.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function OccupancyReport({ rooms, occupiedCount, availableCount, occupancyRate, occupancyByBuilding, buildingMap, roomApartmentMap, apartmentBuildingMap, apartmentMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const buildingRows = Object.entries(occupancyByBuilding).map(([bId, data]) => ({
    Building: buildingMap[bId] || '-',
    'Total Rooms': data.total,
    Occupied: data.occupied,
    Available: data.available,
    'Occupancy Rate': data.total ? `${Math.round((data.occupied / data.total) * 100)}%` : '0%',
  }))

  const roomRows = rooms.map(r => {
    const aptId = roomApartmentMap[r.id]
    const bId = apartmentBuildingMap[aptId]
    return {
      'Room Number': r.room_number,
      Apartment: apartmentMap[aptId] || '-',
      Building: buildingMap[bId] || '-',
      'Room Type': r.room_type || '-',
      'Monthly Rent': Number(r.monthly_rent),
      Status: r.status,
    }
  })

  const roomPdfHeaders = [
    { label: 'Room', value: r => r['Room Number'] },
    { label: 'Apartment', value: r => r.Apartment },
    { label: 'Building', value: r => r.Building },
    { label: 'Type', value: r => r['Room Type'] },
    { label: 'Rent', value: r => formatCurrency(r['Monthly Rent']) },
    { label: 'Status', value: r => r.Status },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCardClean label="Total Rooms" value={rooms.length}
          bgClass="bg-blue-50" textClass="text-blue-600" valueClass="text-blue-700" />
        <StatCardClean label="Occupied" value={occupiedCount}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Available" value={availableCount}
          bgClass="bg-yellow-50" textClass="text-yellow-600" valueClass="text-yellow-700" />
        <StatCardClean label="Occupancy Rate" value={`${occupancyRate}%`}
          bgClass="bg-purple-50" textClass="text-purple-600" valueClass="text-purple-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(roomRows, `occupancy-report-${month}`)}
          onExcel={() => onExportExcel(roomRows, `occupancy-report-${month}`, 'Occupancy')}
          onPDF={() => onExportPDF('Occupancy Report', roomPdfHeaders, roomRows, `occupancy-report-${month}`)}
          disabled={!roomRows.length}
        />
      </div>

      {Object.keys(occupancyByBuilding).length > 0 && (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b">
            <h3 className="text-sm font-semibold text-gray-700">Per-Building Breakdown</h3>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-white">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Building</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Total</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Occupied</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Available</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {buildingRows.map((row, i) => (
                <tr key={i} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{row.Building}</td>
                  <td className="px-4 py-3 text-right">{row['Total Rooms']}</td>
                  <td className="px-4 py-3 text-right text-green-600 font-medium">{row.Occupied}</td>
                  <td className="px-4 py-3 text-right text-yellow-600 font-medium">{row.Available}</td>
                  <td className="px-4 py-3 text-right font-medium">{row['Occupancy Rate']}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Apartment</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Building</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Type</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Monthly Rent</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rooms.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No rooms found</td></tr>
            ) : rooms.map(r => {
              const aptId = r.apartment_id
              const bId = apartmentBuildingMap[aptId]
              return (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{r.room_number}</td>
                  <td className="px-4 py-3">#{apartmentMap[aptId] || '-'}</td>
                  <td className="px-4 py-3">{buildingMap[bId] || '-'}</td>
                  <td className="px-4 py-3 capitalize">{r.room_type || '-'}</td>
                  <td className="px-4 py-3">{formatCurrency(r.monthly_rent)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                      r.status === 'available' ? 'bg-green-100 text-green-700'
                      : r.status === 'occupied' ? 'bg-red-100 text-red-700'
                      : 'bg-gray-100 text-gray-700'
                    }`}>{r.status}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TenantsReport({ tenants, contracts, rooms, apartmentMap, roomApartmentMap, apartmentBuildingMap, buildingMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const activeContractsByTenant = useMemo(() => {
    const map = {}
    contracts.filter(c => c.status === 'active').forEach(c => {
      const room = rooms.find(r => r.id === c.room_id)
      const aptId = room?.apartment_id
      const bId = apartmentBuildingMap[aptId]
      map[c.tenant_id] = {
        room: room?.room_number || '-',
        apartment: apartmentMap[aptId] || '-',
        building: buildingMap[bId] || '-',
        rent: c.monthly_rent,
      }
    })
    return map
  }, [contracts, rooms, apartmentMap, apartmentBuildingMap, buildingMap])

  const rows = tenants.map(te => {
    const info = activeContractsByTenant[te.id] || {}
    return {
      Name: te.full_name || te.name || '-',
      Phone: te.phone || '-',
      Email: te.email || '-',
      Nationality: te.nationality || '-',
      'ID/Passport': te.id_passport || te.id_number || '-',
      'Active Room': info.room || '-',
      'Monthly Rent': info.rent ? formatCurrency(info.rent) : '-',
    }
  })

  const pdfHeaders = [
    { label: 'Name', value: r => r.Name },
    { label: 'Phone', value: r => r.Phone },
    { label: 'Email', value: r => r.Email },
    { label: 'Nationality', value: r => r.Nationality },
    { label: 'Active Room', value: r => r['Active Room'] },
    { label: 'Rent', value: r => r['Monthly Rent'] },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCardClean label="Total Tenants" value={tenants.length}
          bgClass="bg-blue-50" textClass="text-blue-600" valueClass="text-blue-700" />
        <StatCardClean label="With Active Contract" value={Object.keys(activeContractsByTenant).length}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Without Contract" value={tenants.length - Object.keys(activeContractsByTenant).length}
          bgClass="bg-yellow-50" textClass="text-yellow-600" valueClass="text-yellow-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `tenants-report-${month}`)}
          onExcel={() => onExportExcel(rows, `tenants-report-${month}`, 'Tenants')}
          onPDF={() => onExportPDF('Tenants Report', pdfHeaders, rows, `tenants-report-${month}`)}
          disabled={!rows.length}
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Name</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Phone</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Email</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Nationality</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Active Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Monthly Rent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {tenants.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No tenants found</td></tr>
            ) : tenants.map(te => {
              const info = activeContractsByTenant[te.id] || {}
              return (
                <tr key={te.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{te.full_name || te.name || '-'}</td>
                  <td className="px-4 py-3">{te.phone || '-'}</td>
                  <td className="px-4 py-3">{te.email || '-'}</td>
                  <td className="px-4 py-3">{te.nationality || '-'}</td>
                  <td className="px-4 py-3">{info.room || <span className="text-gray-400">-</span>}</td>
                  <td className="px-4 py-3">{info.rent ? formatCurrency(info.rent) : <span className="text-gray-400">-</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ContractsReport({ contracts, tenantMap, roomMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const activeCount = contracts.filter(c => c.status === 'active').length
  const expiredCount = contracts.filter(c => c.status === 'expired').length
  const terminatedCount = contracts.filter(c => c.status === 'terminated').length

  const rows = contracts.map(c => ({
    Tenant: tenantMap[c.tenant_id] || '-',
    Room: roomMap[c.room_id] || '-',
    'Start Date': c.start_date ? new Date(c.start_date).toLocaleDateString() : '-',
    'End Date': c.end_date ? new Date(c.end_date).toLocaleDateString() : '-',
    'Monthly Rent': Number(c.monthly_rent),
    'Deposit': Number(c.deposit_amount || 0),
    Status: c.status,
  }))

  const pdfHeaders = [
    { label: 'Tenant', value: r => r.Tenant },
    { label: 'Room', value: r => r.Room },
    { label: 'Start', value: r => r['Start Date'] },
    { label: 'End', value: r => r['End Date'] },
    { label: 'Rent', value: r => formatCurrency(r['Monthly Rent']) },
    { label: 'Deposit', value: r => formatCurrency(r.Deposit) },
    { label: 'Status', value: r => r.Status },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCardClean label="Total Contracts" value={contracts.length}
          bgClass="bg-blue-50" textClass="text-blue-600" valueClass="text-blue-700" />
        <StatCardClean label="Active" value={activeCount}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Expired" value={expiredCount}
          bgClass="bg-gray-50" textClass="text-gray-600" valueClass="text-gray-700" />
        <StatCardClean label="Terminated" value={terminatedCount}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `contracts-report-${month}`)}
          onExcel={() => onExportExcel(rows, `contracts-report-${month}`, 'Contracts')}
          onPDF={() => onExportPDF('Contracts Report', pdfHeaders, rows, `contracts-report-${month}`)}
          disabled={!rows.length}
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Tenant</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Start Date</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">End Date</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Monthly Rent</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Deposit</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {contracts.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No contracts found</td></tr>
            ) : contracts.map(c => (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">{tenantMap[c.tenant_id] || '-'}</td>
                <td className="px-4 py-3">{roomMap[c.room_id] || '-'}</td>
                <td className="px-4 py-3">{c.start_date ? new Date(c.start_date).toLocaleDateString() : '-'}</td>
                <td className="px-4 py-3">{c.end_date ? new Date(c.end_date).toLocaleDateString() : '-'}</td>
                <td className="px-4 py-3 font-medium">{formatCurrency(c.monthly_rent)}</td>
                <td className="px-4 py-3">{formatCurrency(c.deposit_amount || 0)}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                    c.status === 'active' ? 'bg-green-100 text-green-700'
                    : c.status === 'expired' ? 'bg-gray-100 text-gray-700'
                    : c.status === 'terminated' ? 'bg-red-100 text-red-700'
                    : 'bg-yellow-100 text-yellow-700'
                  }`}>{c.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function UtilitiesReport({ bills, distributions, apartmentMap, roomMap, apartmentBuildingMap, utilityByApartment, totalUtilityCost, unpaidUtilityTotal, buildingMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const rows = bills.map(b => {
    const bId = apartmentBuildingMap[b.apartment_id]
    const aptBuilding = buildingMap[bId] || '-'
    return {
      Apartment: apartmentMap[b.apartment_id] || '-',
      Building: aptBuilding,
      Type: b.utility_type === 'custom' ? (b.custom_name || 'Custom') : b.utility_type,
      'Billing Month': b.billing_month ? new Date(b.billing_month).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : '-',
      'Total Amount': Number(b.total_amount),
      Distribution: b.distribution_method || 'equal',
      Paid: b.is_paid ? 'Yes' : 'No',
      Notes: b.notes || '',
    }
  })

  const aptBreakdownRows = Object.entries(utilityByApartment).map(([aptId, data]) => ({
    Apartment: apartmentMap[aptId] || '-',
    'Total Cost': data.total,
    Paid: data.paid,
    Unpaid: data.unpaid,
    'Bill Count': data.bills.length,
  }))

  const pdfHeaders = [
    { label: 'Apartment', value: r => r.Apartment },
    { label: 'Type', value: r => r.Type },
    { label: 'Month', value: r => r['Billing Month'] },
    { label: 'Amount', value: r => formatCurrency(r['Total Amount']) },
    { label: 'Distribution', value: r => r.Distribution },
    { label: 'Paid', value: r => r.Paid },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCardClean label="Total Utility Cost" value={formatCurrency(totalUtilityCost)}
          bgClass="bg-blue-50" textClass="text-blue-600" valueClass="text-blue-700" />
        <StatCardClean label="Bills Paid" value={bills.filter(b => b.is_paid).length}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Unpaid Amount" value={formatCurrency(unpaidUtilityTotal)}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `utilities-report-${month}`)}
          onExcel={() => onExportExcel(rows, `utilities-report-${month}`, 'Utilities')}
          onPDF={() => onExportPDF('Utilities Report', pdfHeaders, rows, `utilities-report-${month}`)}
          disabled={!rows.length}
        />
      </div>

      {Object.keys(utilityByApartment).length > 0 && (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b">
            <h3 className="text-sm font-semibold text-gray-700">Cost Per Apartment</h3>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-white">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Apartment</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Total Cost</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Paid</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Unpaid</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {aptBreakdownRows.map((row, i) => (
                <tr key={i} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">#{row.Apartment}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatCurrency(row['Total Cost'])}</td>
                  <td className="px-4 py-3 text-right text-green-600">{formatCurrency(row.Paid)}</td>
                  <td className="px-4 py-3 text-right text-red-600">{formatCurrency(row.Unpaid)}</td>
                  <td className="px-4 py-3 text-right">{row['Bill Count']}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 border-t">
              <tr>
                <td className="px-4 py-2.5 font-semibold text-sm">Total</td>
                <td className="px-4 py-2.5 text-right font-semibold text-sm">{formatCurrency(aptBreakdownRows.reduce((s, r) => s + r['Total Cost'], 0))}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-sm text-green-600">{formatCurrency(aptBreakdownRows.reduce((s, r) => s + r.Paid, 0))}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-sm text-red-600">{formatCurrency(aptBreakdownRows.reduce((s, r) => s + r.Unpaid, 0))}</td>
                <td className="px-4 py-2.5 text-right text-sm text-gray-500">{aptBreakdownRows.reduce((s, r) => s + r['Bill Count'], 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Apartment</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Type</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Billing Month</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Total Amount</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Distribution</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {bills.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No utility bills found for this period</td></tr>
            ) : bills.map(b => (
              <tr key={b.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">#{apartmentMap[b.apartment_id] || '-'}</td>
                <td className="px-4 py-3 capitalize">{b.utility_type === 'custom' ? (b.custom_name || 'Custom') : b.utility_type}</td>
                <td className="px-4 py-3">{b.billing_month ? new Date(b.billing_month).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : '-'}</td>
                <td className="px-4 py-3 font-medium">{formatCurrency(b.total_amount)}</td>
                <td className="px-4 py-3 capitalize text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full inline-block">{b.distribution_method || 'equal'}</td>
                <td className="px-4 py-3">
                  {b.is_paid
                    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><CheckCircle className="h-3 w-3" /> Paid</span>
                    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700"><XCircle className="h-3 w-3" /> Unpaid</span>
                  }
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function OutstandingReport({ pendingPayments, latePayments, outstandingTotal, tenantMap, roomMap, month, onExportCSV, onExportExcel, onExportPDF }) {
  const allOutstanding = [...latePayments, ...pendingPayments]

  const tenantSummary = useMemo(() => {
    const map = {}
    allOutstanding.forEach(p => {
      if (!map[p.tenant_id]) map[p.tenant_id] = { total: 0, count: 0, late: 0, pending: 0 }
      map[p.tenant_id].total += Number(p.amount)
      map[p.tenant_id].count++
      if (p.status === 'late') map[p.tenant_id].late++
      else map[p.tenant_id].pending++
    })
    return Object.entries(map).sort((a, b) => b[1].total - a[1].total)
  }, [allOutstanding])

  const rows = allOutstanding.map(p => ({
    Tenant: tenantMap[p.tenant_id] || '-',
    Room: roomMap[p.room_id] || '-',
    Amount: Number(p.amount),
    'Payment Month': p.payment_month ? new Date(p.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-',
    Status: p.status,
    Days: p.status === 'late' ? 'Overdue' : 'Pending',
  }))

  const summaryRows = tenantSummary.map(([tenantId, data]) => ({
    Tenant: tenantMap[tenantId] || '-',
    'Total Owed': data.total,
    'Pending Payments': data.pending,
    'Late Payments': data.late,
    'Total Bills': data.count,
  }))

  const pdfHeaders = [
    { label: 'Tenant', value: r => r.Tenant },
    { label: 'Room', value: r => r.Room },
    { label: 'Amount', value: r => formatCurrency(r.Amount) },
    { label: 'Month', value: r => r['Payment Month'] },
    { label: 'Status', value: r => r.Status },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCardClean label="Total Outstanding" value={formatCurrency(outstandingTotal)}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
        <StatCardClean label="Pending Payments" value={pendingPayments.length}
          bgClass="bg-yellow-50" textClass="text-yellow-600" valueClass="text-yellow-700" />
        <StatCardClean label="Overdue Payments" value={latePayments.length}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `outstanding-balances-${month}`)}
          onExcel={() => onExportExcel(rows, `outstanding-balances-${month}`, 'Outstanding')}
          onPDF={() => onExportPDF('Outstanding Balances Report', pdfHeaders, rows, `outstanding-balances-${month}`)}
          disabled={!rows.length}
        />
      </div>

      {tenantSummary.length > 0 && (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b">
            <h3 className="text-sm font-semibold text-gray-700">Summary By Tenant</h3>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-white">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Tenant</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Total Owed</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Pending</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Late</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {summaryRows.map((row, i) => (
                <tr key={i} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{row.Tenant}</td>
                  <td className="px-4 py-3 text-right font-semibold text-red-600">{formatCurrency(row['Total Owed'])}</td>
                  <td className="px-4 py-3 text-right text-yellow-600">{row['Pending Payments']}</td>
                  <td className="px-4 py-3 text-right text-red-600">{row['Late Payments']}</td>
                  <td className="px-4 py-3 text-right">{row['Total Bills']}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Tenant</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Amount</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Payment Month</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {allOutstanding.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No outstanding balances - all clear!</td></tr>
            ) : allOutstanding.map(p => (
              <tr key={p.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">{tenantMap[p.tenant_id] || '-'}</td>
                <td className="px-4 py-3">{roomMap[p.room_id] || '-'}</td>
                <td className="px-4 py-3 font-medium text-red-600">{formatCurrency(p.amount)}</td>
                <td className="px-4 py-3">{p.payment_month ? new Date(p.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    p.status === 'late' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                  }`}>
                    {p.status === 'late' ? 'Overdue' : 'Pending'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function DepositsReport({ contracts, tenantMap, roomMap, totalDepositsHeld, totalDepositsRefunded, totalDepositsForfeited, month, onExportCSV, onExportExcel, onExportPDF }) {
  const heldContracts = contracts.filter(c => c.status === 'active' && c.deposit_amount > 0)
  const refundedContracts = contracts.filter(c => c.status === 'terminated' && c.deposit_amount > 0)
  const forfeitedContracts = contracts.filter(c => c.status === 'expired' && c.deposit_amount > 0)

  const allDeposits = contracts.filter(c => c.deposit_amount > 0)
  const totalAll = allDeposits.reduce((s, c) => s + Number(c.deposit_amount), 0)

  const rows = contracts.filter(c => c.deposit_amount > 0).map(c => ({
    Tenant: tenantMap[c.tenant_id] || '-',
    Room: roomMap[c.room_id] || '-',
    'Deposit Amount': Number(c.deposit_amount),
    'Monthly Rent': Number(c.monthly_rent),
    'Start Date': c.start_date ? new Date(c.start_date).toLocaleDateString() : '-',
    'End Date': c.end_date ? new Date(c.end_date).toLocaleDateString() : '-',
    Status: c.status === 'active' ? 'Held' : c.status === 'terminated' ? 'Refunded' : 'Forfeited',
    'Contract Status': c.status,
  }))

  const pdfHeaders = [
    { label: 'Tenant', value: r => r.Tenant },
    { label: 'Room', value: r => r.Room },
    { label: 'Deposit', value: r => formatCurrency(r['Deposit Amount']) },
    { label: 'Rent', value: r => formatCurrency(r['Monthly Rent']) },
    { label: 'Status', value: r => r.Status },
    { label: 'Start', value: r => r['Start Date'] },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCardClean label="Total Deposits" value={formatCurrency(totalAll)}
          bgClass="bg-blue-50" textClass="text-blue-600" valueClass="text-blue-700" />
        <StatCardClean label="Held" value={formatCurrency(totalDepositsHeld)}
          bgClass="bg-green-50" textClass="text-green-600" valueClass="text-green-700" />
        <StatCardClean label="Refunded" value={formatCurrency(totalDepositsRefunded)}
          bgClass="bg-yellow-50" textClass="text-yellow-600" valueClass="text-yellow-700" />
        <StatCardClean label="Forfeited" value={formatCurrency(totalDepositsForfeited)}
          bgClass="bg-red-50" textClass="text-red-600" valueClass="text-red-700" />
      </div>
      <div className="flex justify-end">
        <ExportButtons
          onCSV={() => onExportCSV(rows, `deposits-report-${month}`)}
          onExcel={() => onExportExcel(rows, `deposits-report-${month}`, 'Deposits')}
          onPDF={() => onExportPDF('Deposits Report', pdfHeaders, rows, `deposits-report-${month}`)}
          disabled={!rows.length}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: 'Held Deposits', count: heldContracts.length, total: totalDepositsHeld, color: 'green', icon: Shield },
          { label: 'Refunded Deposits', count: refundedContracts.length, total: totalDepositsRefunded, color: 'yellow', icon: CheckCircle },
          { label: 'Forfeited Deposits', count: forfeitedContracts.length, total: totalDepositsForfeited, color: 'red', icon: XCircle },
        ].map(section => (
          <div key={section.label} className={`border rounded-lg overflow-hidden ${
            section.color === 'green' ? 'border-green-200' : section.color === 'yellow' ? 'border-yellow-200' : 'border-red-200'
          }`}>
            <div className={`px-4 py-3 border-b flex items-center gap-2 ${
              section.color === 'green' ? 'bg-green-50' : section.color === 'yellow' ? 'bg-yellow-50' : 'bg-red-50'
            }`}>
              <section.icon className={`h-4 w-4 ${
                section.color === 'green' ? 'text-green-600' : section.color === 'yellow' ? 'text-yellow-600' : 'text-red-600'
              }`} />
              <span className={`text-sm font-semibold ${
                section.color === 'green' ? 'text-green-700' : section.color === 'yellow' ? 'text-yellow-700' : 'text-red-700'
              }`}>{section.label}</span>
              <span className={`ml-auto text-xs font-medium ${
                section.color === 'green' ? 'text-green-600' : section.color === 'yellow' ? 'text-yellow-600' : 'text-red-600'
              }`}>{section.count} deposits</span>
            </div>
            {section.color === 'green' && heldContracts.length > 0 && (
              <div className="divide-y divide-gray-100">
                {heldContracts.map(c => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{tenantMap[c.tenant_id] || '-'}</span>
                    <span className="text-gray-500">Room {roomMap[c.room_id] || '-'}</span>
                    <span className="font-semibold text-green-600">{formatCurrency(c.deposit_amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {section.color === 'yellow' && refundedContracts.length > 0 && (
              <div className="divide-y divide-gray-100">
                {refundedContracts.map(c => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{tenantMap[c.tenant_id] || '-'}</span>
                    <span className="text-gray-500">Room {roomMap[c.room_id] || '-'}</span>
                    <span className="font-semibold text-yellow-600">{formatCurrency(c.deposit_amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {section.color === 'red' && forfeitedContracts.length > 0 && (
              <div className="divide-y divide-gray-100">
                {forfeitedContracts.map(c => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{tenantMap[c.tenant_id] || '-'}</span>
                    <span className="text-gray-500">Room {roomMap[c.room_id] || '-'}</span>
                    <span className="font-semibold text-red-600">{formatCurrency(c.deposit_amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {section.count === 0 && (
              <div className="px-4 py-4 text-center text-gray-400 text-sm">No deposits</div>
            )}
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-start px-4 py-3 font-medium text-gray-600">Tenant</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Room</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Deposit Amount</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Monthly Rent</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Start Date</th>
              <th className="text-start px-4 py-3 font-medium text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No deposits found</td></tr>
            ) : rows.map((row, i) => (
              <tr key={i} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">{row.Tenant}</td>
                <td className="px-4 py-3">{row.Room}</td>
                <td className="px-4 py-3 font-medium">{formatCurrency(row['Deposit Amount'])}</td>
                <td className="px-4 py-3">{formatCurrency(row['Monthly Rent'])}</td>
                <td className="px-4 py-3">{row['Start Date']}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    row.Status === 'Held' ? 'bg-green-100 text-green-700'
                    : row.Status === 'Refunded' ? 'bg-yellow-100 text-yellow-700'
                    : 'bg-red-100 text-red-700'
                  }`}>{row.Status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
