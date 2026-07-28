export default function StatCard({ icon: Icon, label, value, color = 'blue', trend }) {
  const colors = {
    blue: 'bg-blue-100 text-blue-600',
    green: 'bg-green-100 text-green-600',
    yellow: 'bg-yellow-100 text-yellow-600',
    red: 'bg-red-100 text-red-600',
    purple: 'bg-purple-100 text-purple-600',
    indigo: 'bg-indigo-100 text-indigo-600',
  }

  return (
    <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 truncate">{label}</p>
          <p className="text-base sm:text-xl font-bold text-gray-800">{value}</p>
          {trend && <p className="text-[10px] sm:text-xs text-green-500 mt-0.5">{trend}</p>}
        </div>
        <div className={`p-2 sm:p-2.5 rounded-xl ${colors[color]} shrink-0`}>
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
        </div>
      </div>
    </div>
  )
}
