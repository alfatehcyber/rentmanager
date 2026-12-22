import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Building2, Home, DoorOpen, Users, DollarSign, AlertTriangle,
  Zap, TrendingUp, Clock, FileCheck, BarChart3, Bell
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts'
import { supabase, fetchAll, unwrap } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import StatCard from '../components/StatCard'
import Spinner from '../components/Spinner'
import { formatCurrency } from '../lib/currency'
import { currentMonth, daysUntil, formatDateTime, formatMonthShort, shiftMonth } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { isDue, sumBy, totalDue, totalReceived } from '../lib/payments'

async function loadDashboard(userId) {
  const live = (table, columns) => fetchAll(() =>
    supabase.from(table).select(columns).eq('user_id', userId).is('deleted_at', null).order('id'))

  const [buildings, apartments, rooms, tenants, payments, bills, contracts, activity] = await Promise.all([
    live('buildings', 'id, name'),
    live('apartments', 'id, building_id'),
    live('rooms', 'id, status, apartment_id'),
    live('tenants', 'id'),
    live('payments', 'id, amount, amount_paid, payment_month, payment_date, status, payment_type'),
    live('utility_bills', 'id, total_amount, is_paid'),
    live('contracts', 'id, end_date, status'),
    supabase.from('notifications').select('id, title, message, type, created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(5).then(unwrap)
  ])
  return { buildings, apartments, rooms, tenants, payments, bills, contracts, activity }
}

function summarize({ buildings, apartments, rooms, tenants, payments, bills, contracts }) {
  const month = currentMonth()
  const inMonth = (p, m) => p.payment_month.slice(0, 7) === m
  // By the day the money came in, like the Payments page, not by the month it was owed for.
  const receivedIn = m => totalReceived(payments.filter(p => p.payment_date?.slice(0, 7) === m))
  const occupied = rooms.filter(r => r.status === 'occupied').length
  const active = contracts.filter(c => c.status === 'active')
  const due = payments.filter(p => isDue(p))
  const buildingOf = Object.fromEntries(apartments.map(a => [a.id, a.building_id]))

  return {
    buildings: buildings.length, apartments: apartments.length, rooms: rooms.length, tenants: tenants.length,
    occupied, available: rooms.filter(r => r.status === 'available').length,
    occupancyRate: rooms.length ? Math.round((occupied / rooms.length) * 100) : 0,
    activeContracts: active.length,
    expiringContracts: active.filter(c => { const d = daysUntil(c.end_date); return d >= 0 && d <= 30 }).length,
    monthlyIncome: receivedIn(month),
    expectedThisMonth: sumBy(payments.filter(p => inMonth(p, month) && !['cancelled', 'refunded'].includes(p.status)), p => Number(p.amount)),
    collected: totalReceived(payments),
    outstanding: totalDue(payments),
    pendingCount: due.filter(p => p.status !== 'late').length,
    overdueCount: due.filter(p => p.status === 'late').length,
    unpaidUtilities: sumBy(bills.filter(b => !b.is_paid), b => Number(b.total_amount)),
    income: [-5, -4, -3, -2, -1, 0].map(offset => {
      const m = shiftMonth(month, offset)
      return { month: m, income: receivedIn(m) }
    }),
    paidCount: payments.filter(p => p.status === 'paid').length,
    occupancy: buildings.map(b => {
      const own = rooms.filter(r => buildingOf[r.apartment_id] === b.id)
      return {
        name: b.name,
        occupied: own.filter(r => r.status === 'occupied').length,
        available: own.filter(r => r.status === 'available').length
      }
    }).filter(b => b.occupied + b.available > 0)
  }
}

const activityColors = {
  info: 'bg-blue-500', warning: 'bg-yellow-500', danger: 'bg-red-500', success: 'bg-green-500'
}

function Panel({ title, children }) {
  return (
    <section className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col min-w-0">
      <h2 className="text-base font-semibold text-gray-800 mb-3">{title}</h2>
      {children}
    </section>
  )
}

const axis = { fontSize: 12, tick: { fill: 'var(--color-gray-500)' }, stroke: 'var(--color-gray-300)' }
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--color-gray-200)', borderRadius: 8, color: 'var(--color-gray-800)' }

export default function Dashboard() {
  const { user } = useAuth()
  const { t, isRTL } = useLanguage()
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    loadDashboard(user.id).then(
      result => { if (active) setData(result) },
      err => { if (active) { setFailed(true); toast.error(errorMessage(err)) } }
    )
    return () => { active = false }
  }, [user.id])

  if (failed) return <p className="text-center text-gray-500 py-16">{tx('Could not load the dashboard. Reload the page to try again.')}</p>
  if (!data) return <Spinner />

  const s = summarize(data)
  const paymentData = [
    { name: tx('Paid'), value: s.paidCount, color: '#16a34a' },
    { name: tx('Due'), value: s.pendingCount, color: '#eab308' },
    { name: tx('Overdue'), value: s.overdueCount, color: '#ef4444' }
  ]
  const hasPayments = paymentData.some(d => d.value > 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('dashboard.title')}</h1>
        <p className="text-gray-500 text-xs sm:text-sm">{t('dashboard.subtitle')}</p>
      </div>

      {s.buildings === 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-blue-800">{tx('Start by adding a building, then its apartments and rooms.')}</p>
          <Link to="/buildings" className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium text-center">{t('buildings.addBuilding')}</Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3 lg:gap-4">
        <StatCard icon={DollarSign} label={t('dashboard.monthlyIncome')} value={formatCurrency(s.monthlyIncome)} color="green" />
        <StatCard icon={TrendingUp} label={tx('Expected this month')} value={formatCurrency(s.expectedThisMonth)} color="blue" />
        <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(s.outstanding)} color={s.outstanding > 0 ? 'red' : 'green'} />
        <StatCard icon={DollarSign} label={tx('Collected in total')} value={formatCurrency(s.collected)} color="green" />
        <StatCard icon={AlertTriangle} label={t('dashboard.overduePayments')} value={s.overdueCount} color="red" />
        <StatCard icon={Clock} label={tx('Payments due now')} value={s.pendingCount} color="yellow" />
        <StatCard icon={Zap} label={t('dashboard.unpaidUtilities')} value={formatCurrency(s.unpaidUtilities)} color="yellow" />
        <StatCard icon={Clock} label={t('dashboard.expiringContracts')} value={s.expiringContracts} color="orange" />
        <StatCard icon={BarChart3} label={t('dashboard.occupancyRate')} value={`${s.occupancyRate}%`} color="indigo" />
        <StatCard icon={DoorOpen} label={t('dashboard.occupiedRooms')} value={s.occupied} color="green" />
        <StatCard icon={DoorOpen} label={t('dashboard.availableRooms')} value={s.available} color="yellow" />
        <StatCard icon={DoorOpen} label={t('dashboard.totalRooms')} value={s.rooms} color="purple" />
        <StatCard icon={Building2} label={t('dashboard.totalBuildings')} value={s.buildings} color="blue" />
        <StatCard icon={Home} label={t('dashboard.totalApartments')} value={s.apartments} color="indigo" />
        <StatCard icon={Users} label={t('dashboard.totalTenants')} value={s.tenants} color="blue" />
        <StatCard icon={FileCheck} label={t('dashboard.activeContracts')} value={s.activeContracts} color="green" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title={t('dashboard.monthlyIncomeChart')}>
          <div dir="ltr">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={s.income.map(m => ({ ...m, name: formatMonthShort(`${m.month}-01`) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-gray-200)" vertical={false} />
                <XAxis dataKey="name" reversed={isRTL} {...axis} />
                <YAxis orientation={isRTL ? 'right' : 'left'} {...axis} />
                <Tooltip formatter={value => [formatCurrency(value), t('dashboard.income')]} contentStyle={tooltipStyle} cursor={{ fill: 'var(--color-gray-100)' }} />
                <Bar dataKey="income" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title={t('dashboard.paymentStatus')}>
          {hasPayments ? (
            <div dir="ltr">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={paymentData} innerRadius={55} outerRadius={90} dataKey="value" stroke="var(--surface)">
                    {paymentData.map(entry => <Cell key={entry.color} fill={entry.color} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-gray-800)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-gray-500 text-center m-auto">{t('common.noData')}</p>}
          <div className="flex justify-center gap-4 sm:gap-6 mt-2 flex-wrap">
            {paymentData.map(d => (
              <div key={d.color} className="flex items-center gap-2 text-sm text-gray-700">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color }} />
                {d.name}: {d.value}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={t('dashboard.occupancyByBuilding')}>
          {s.occupancy.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-10">{t('common.noData')}</p>
          ) : (
            <ul className="space-y-4">
              {s.occupancy.map((b, i) => {
                const rate = Math.round((b.occupied / (b.occupied + b.available)) * 100)
                return (
                  <li key={i}>
                    <div className="flex justify-between gap-3 text-sm mb-1.5">
                      <span className="font-medium text-gray-800 truncate">{b.name}</span>
                      <span className="text-gray-500 shrink-0">{tx('{occupied} occupied, {available} available', b)}</span>
                    </div>
                    <div className="h-2.5 bg-gray-200 rounded-full overflow-hidden">
                      <div className="h-full bg-green-600 rounded-full" style={{ width: `${rate}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Bell className="h-4 w-4 text-gray-500" /> {t('dashboard.recentActivity')}</span>}>
          {data.activity.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-10">{t('dashboard.noNotifications')}</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.activity.map(n => (
                <li key={n.id} className="flex items-start gap-3 py-3">
                  <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${activityColors[n.type] || activityColors.info}`} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800">{tx(n.title)}</p>
                    <p className="text-sm text-gray-600 break-words">{n.message}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(n.created_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}
