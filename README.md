# RentManager - Property & Room Rental Management System

A complete, modern web-based Property and Room Rental Management System built for landlords and property owners to manage their rental business efficiently.

## Live Demo

**https://rentmanager-liart.vercel.app**

## Features

- **Multi-Property Management** — Buildings, apartments, and rooms with full CRUD operations
- **Tenant Management** — Tenant profiles, documents, and activity timelines
- **Smart Contracts** — Create, track, terminate rental contracts with automated payment schedules
- **Payment Tracking** — Record payments, track pending/overdue/paid statuses with receipt generation
- **Utility Billing** — Electricity, water, gas, internet, parking, and custom utilities with 3 distribution methods (equal, percentage, area-based)
- **Deposit Management** — Track security deposits held/refunded per tenant
- **Invoice Generation** — Professional invoices with PDF export
- **Financial Dashboard** — 16 stat cards, monthly income charts, building occupancy, payment distribution
- **Global Search** — Instant search across tenants, rooms, and buildings
- **Reports & Export** — CSV, Excel, and PDF export for all reports
- **Arabic/English i18n** — Full bilingual support with RTL layout
- **Dark Mode** — Light and dark theme support
- **Audit Logs** — Track all system changes
- **Notifications** — Real-time notification system
- **Responsive Design** — Works on desktop, tablet, and mobile
- **Role-Based Access Control** — Super Admin, Landlord, Manager, Staff, User roles
- **Multi-Tenant SaaS Architecture** — Data isolation between landlords, Super Admin visibility across all accounts

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, Tailwind CSS v4 |
| Backend | Supabase (PostgreSQL, Auth, Storage, Realtime) |
| Deployment | Vercel (Free Tier) |
| Libraries | Recharts, Lucide Icons, React Hot Toast, jsPDF, xlsx, file-saver |

## Database Schema

12 tables with full RLS support:
- `users` — User accounts and roles
- `buildings` — Property buildings
- `apartments` — Apartments within buildings
- `rooms` — Individual rentable rooms
- `tenants` — Tenant profiles and information
- `contracts` — Rental agreements
- `payments` — Payment records and schedules
- `deposits` — Security deposit tracking
- `utility_bills` — Monthly utility billing
- `utility_distributions` — Per-room utility cost allocation
- `invoices` — Generated invoices
- `notifications` — System notifications
- `audit_logs` — Activity audit trail
- `tenant_activities` — Tenant activity timeline

## Getting Started

### Prerequisites
- Node.js 18+
- A [Supabase](https://supabase.com) account (free tier)
- A [Vercel](https://vercel.com) account (free tier)

### Installation

```bash
git clone https://github.com/YOUR_USERNAME/rentmanager.git
cd rentmanager
npm install
```

### Environment Setup

Create a `.env` file in the root directory:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Database Setup

1. Create a new Supabase project
2. Run the SQL migrations in order from `supabase/` folder:
   - `schema.sql` — Core tables
   - `business_logic.sql` — Views and triggers
   - `integration_migration.sql` — Audit logs and expanded statuses
   - `pro_upgrade.sql` — Billing, deposits, invoices
   - `disable_rls.sql` — Row Level Security configuration

### Development

```bash
npm run dev
```

### Deployment

```bash
npx vercel --prod
```

## Project Structure

```
rental-management/
├── public/
├── src/
│   ├── components/     # Reusable UI components
│   │   ├── Layout.jsx
│   │   ├── Header.jsx
│   │   ├── Sidebar.jsx
│   │   ├── DataTable.jsx
│   │   ├── Modal.jsx
│   │   ├── StatCard.jsx
│   │   ├── NotificationsPanel.jsx
│   │   └── ProtectedRoute.jsx
│   ├── contexts/       # React Context providers
│   │   ├── AuthContext.jsx
│   │   └── LanguageContext.jsx
│   ├── hooks/
│   │   └── useSupabase.js    # Generic CRUD hook
│   ├── lib/
│   │   ├── supabase.js       # Supabase client
│   │   ├── currency.js       # RM currency formatting
│   │   └── workflow.js       # Business logic workflows
│   ├── pages/          # Application pages
│   │   ├── Dashboard.jsx
│   │   ├── Buildings.jsx
│   │   ├── Apartments.jsx
│   │   ├── Rooms.jsx
│   │   ├── Tenants.jsx
│   │   ├── Contracts.jsx
│   │   ├── Payments.jsx
│   │   ├── Utilities.jsx
│   │   ├── Reports.jsx
│   │   ├── Search.jsx
│   │   ├── Settings.jsx
│   │   ├── Login.jsx
│   │   └── AdminDashboard.jsx
│   ├── translations/   # i18n files
│   │   ├── en.json
│   │   └── ar.json
│   ├── App.jsx
│   └── main.jsx
├── supabase/           # SQL migrations
└── vercel.json
```

## Author

**Abdulrahman Sheikh** — Software Engineering Student, UTM Malaysia

## License

MIT
