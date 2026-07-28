import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../contexts/LanguageContext'
import StatCard from '../components/StatCard'
import toast from 'react-hot-toast'
import {
  Building2, Home, DoorOpen, Users, DollarSign, AlertTriangle,
  Zap, TrendingUp, Clock, FileCheck, BarChart3, Bell
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts'
import { formatCurrency } from '../lib/currency'

export default function Dashboard() {
  const { t } = useLanguage()
  const [stats, setStats] = useState({
    buildings: 0, apartments: 0, rooms: 0, occupied: 0, available: 0,
    tenants: 0, monthlyIncome: 0, expectedRevenue: 0, pendingPayments: 0,
    unpaidUtilities: 0, overduePayments: 0, activeContracts: 0,
    expiringContracts: 0, occupancyRate: 0, collectedRevenue: 0, outstandingRevenue: 0
  })
  const [monthlyData, setMonthlyData] = useState([])
  const [paymentData, setPaymentData] = useState([])
  const [buildingOccupancy, setBuildingOccupancy] = useState([])
  const [recentActivity, setRecentActivity] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { fetchStats() }, [])

  async function fetchStats() {
    try {
      const [
        buildings, apartments, rooms, tenants,
        payments, utilities, contracts, notifications
      ] = await Promise.all([
        supabase.from('buildings').select('id, name', { count: 'exact', head: false }),
        supabase.from('apartments').select('id', { count: 'exact', head: true }),
        supabase.from('rooms').select('status, apartment_id'),
        supabase.from('tenants').select('id', { count: 'exact', head: true }),
        supabase.from('payments').select('amount, payment_month, status'),
        supabase.from('utilities').select('total_cost, is_paid'),
        supabase.from('contracts').select('id, end_date, status'),
        supabase.from('notifications').select('id, message, type, created_at').order('created_at', { ascending: false }).limit(5)
      ])

      const roomList = rooms.data || []
      const occupied = roomList.filter(r => r.status === 'occupied').length
      const available = roomList.filter(r => r.status === 'available').length
      const totalRooms = roomList.length
      const occupancyRate = totalRooms > 0 ? Math.round((occupied / totalRooms) * 100) : 0

      const paymentList = payments.data || []
      const now = new Date()
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

      const monthlyPayments = paymentList.filter(p => {
        const pm = p.payment_month?.substring(0, 7)
        return pm === currentMonth && p.status === 'paid'
      })
      const monthlyIncome = monthlyPayments.reduce((sum, p) => sum + Number(p.amount), 0)

      const totalPaid = paymentList.filter(p => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0)
      const totalPending = paymentList.filter(p => p.status === 'pending').reduce((sum, p) => sum + Number(p.amount), 0)
      const totalLate = paymentList.filter(p => p.status === 'late').reduce((sum, p) => sum + Number(p.amount), 0)
      const collectedRevenue = totalPaid
      const outstandingRevenue = totalPending + totalLate
      const expectedRevenue = collectedRevenue + outstandingRevenue

      const pendingCount = paymentList.filter(p => p.status === 'pending').length
      const overdueCount = paymentList.filter(p => p.status === 'late').length

      const contractList = contracts.data || []
      const activeContracts = contractList.filter(c => c.status === 'active').length
      const thirtyDaysFromNow = new Date()
      thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30)
      const expiringContracts = contractList.filter(c => {
        if (c.status !== 'active') return false
        const end = new Date(c.end_date)
        return end <= thirtyDaysFromNow && end >= now
      }).length

      const utilityList = utilities.data || []
      const unpaidUtilities = utilityList.filter(u => !u.is_paid).reduce((sum, u) => sum + Number(u.total_cost), 0)

      setStats({
        buildings: buildings.count || 0, apartments: apartments.count || 0,
        rooms: totalRooms, occupied, available, tenants: tenants.count || 0,
        monthlyIncome, expectedRevenue, pendingPayments: pendingCount,
        unpaidUtilities, overduePayments: overdueCount, activeContracts,
        expiringContracts, occupancyRate, collectedRevenue, outstandingRevenue
      })

      const months = []
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        const label = d.toLocaleString('default', { month: 'short' })
        const income = paymentList
          .filter(p => p.payment_month?.substring(0, 7) === key && p.status === 'paid')
          .reduce((sum, p) => sum + Number(p.amount), 0)
        months.push({ name: label, income })
      }
      setMonthlyData(months)

      const paid = paymentList.filter(p => p.status === 'paid').length
      const pending = paymentList.filter(p => p.status === 'pending').length
      const late = paymentList.filter(p => p.status === 'late').length
      setPaymentData([
        { name: t('dashboard.paid'), value: paid, color: '#22c55e' },
        { name: t('dashboard.pending'), value: pending, color: '#eab308' },
        { name: t('dashboard.late'), value: late, color: '#ef4444' }
      ])

      const apartmentIds = [...new Set(roomList.map(r => r.apartment_id).filter(Boolean))]
      let apartmentToBuilding = {}
      if (apartmentIds.length > 0) {
        const aptsRes = await supabase.from('apartments').select('id, building_id').in('id', apartmentIds)
        for (const apt of aptsRes.data || []) {
          apartmentToBuilding[apt.id] = apt.building_id
        }
      }

      const buildingList = buildings.data || []
      const buildingMap = {}
      for (const b of buildingList) {
        buildingMap[b.id] = b.name
      }

      const buildingStats = {}
      for (const b of buildingList) {
        buildingStats[b.id] = { name: b.name, total: 0, occupied: 0, available: 0 }
      }
      for (const room of roomList) {
        const bid = apartmentToBuilding[room.apartment_id]
        if (!bid || !buildingStats[bid]) continue
        buildingStats[bid].total++
        if (room.status === 'occupied') buildingStats[bid].occupied++
        if (room.status === 'available') buildingStats[bid].available++
      }
      const occData = Object.values(buildingStats).map(b => ({
        name: b.name,
        occupied: b.occupied,
        available: b.available,
        total: b.total
      }))
      setBuildingOccupancy(occData)

      setRecentActivity((notifications.data || []).map(n => ({
        id: n.id,
        message: n.message,
        type: n.type,
        time: n.created_at
      })))
    } catch (err) {
      toast.error(err.message || 'Failed to load dashboard data')
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  const typeColors = {
    info: 'bg-blue-100 text-blue-600',
    warning: 'bg-yellow-100 text-yellow-600',
    error: 'bg-red-100 text-red-600',
    success: 'bg-green-100 text-green-600'
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('dashboard.title')}</h1>
        <p className="text-gray-500 text-xs sm:text-sm">{t('dashboard.subtitle')}</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3 lg:gap-4">
        <StatCard icon={Building2} label={t('dashboard.totalBuildings')} value={stats.buildings} color="blue" />
        <StatCard icon={Home} label={t('dashboard.totalApartments')} value={stats.apartments} color="indigo" />
        <StatCard icon={DoorOpen} label={t('dashboard.totalRooms')} value={stats.rooms} color="purple" />
        <StatCard icon={DoorOpen} label={t('dashboard.occupiedRooms')} value={stats.occupied} color="green" />
        <StatCard icon={DoorOpen} label={t('dashboard.availableRooms')} value={stats.available} color="yellow" />
        <StatCard icon={BarChart3} label={t('dashboard.occupancyRate')} value={`${stats.occupancyRate}%`} color="indigo" />
        <StatCard icon={Users} label={t('dashboard.totalTenants')} value={stats.tenants} color="blue" />
        <StatCard icon={FileCheck} label={t('dashboard.activeContracts')} value={stats.activeContracts} color="green" />
        <StatCard icon={Clock} label={t('dashboard.expiringContracts')} value={stats.expiringContracts} color="orange" />
        <StatCard icon={DollarSign} label={t('dashboard.monthlyIncome')} value={formatCurrency(stats.monthlyIncome)} color="green" />
        <StatCard icon={TrendingUp} label={t('dashboard.expectedRevenue')} value={formatCurrency(stats.expectedRevenue)} color="blue" />
        <StatCard icon={DollarSign} label={t('dashboard.collectedRevenue')} value={formatCurrency(stats.collectedRevenue)} color="green" />
        <StatCard icon={AlertTriangle} label={t('dashboard.outstandingRevenue')} value={formatCurrency(stats.outstandingRevenue)} color="yellow" />
        <StatCard icon={AlertTriangle} label={t('dashboard.overduePayments')} value={stats.overduePayments} color="red" />
        <StatCard icon={AlertTriangle} label={t('dashboard.pendingPayments')} value={stats.pendingPayments} color="yellow" />
        <StatCard icon={Zap} label={t('dashboard.unpaidUtilities')} value={formatCurrency(stats.unpaidUtilities)} color="yellow" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col">
          <h3 className="text-base font-semibold text-gray-800 mb-3">{t('dashboard.monthlyIncomeChart')}</h3>
          <div className="flex-1 min-h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip formatter={(value) => [formatCurrency(value), t('dashboard.income')]} />
                <Bar dataKey="income" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col">
          <h3 className="text-base font-semibold text-gray-800 mb-3">{t('dashboard.paymentStatus')}</h3>
          <div className="flex-1 min-h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={paymentData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                  {paymentData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-4 sm:gap-6 mt-2 flex-wrap">
            {paymentData.map((d) => (
              <div key={d.name} className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color }} />
                {d.name}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col">
          <h3 className="text-base font-semibold text-gray-800 mb-3">{t('dashboard.monthlyIncomeChart')} — {t('nav.buildings')}</h3>
          <div className="flex-1 min-h-[250px]">
            {buildingOccupancy.length === 0 ? (
              <p className="text-sm text-gray-400 text-center mt-10">{t('common.noData')}</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buildingOccupancy} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis type="number" fontSize={12} />
                  <YAxis dataKey="name" type="category" fontSize={12} width={100} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="occupied" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="available" stackId="a" fill="#eab308" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col">
          <h3 className="text-base font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <Bell className="h-4 w-4 text-gray-500" /> Recent Activity
          </h3>
          <div className="flex-1 min-h-[250px] overflow-auto">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-gray-400 text-center mt-10">{t('common.noData')}</p>
            ) : (
              <ul className="space-y-3">
                {recentActivity.map((act) => (
                  <li key={act.id} className="flex items-start gap-3 p-3 rounded-lg bg-gray-50">
                    <div className={`mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${typeColors[act.type] || typeColors.info}`}>
                      {act.type}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-gray-700 leading-snug break-words">{act.message}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {act.time ? new Date(act.time).toLocaleString() : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
