# RentManager - Property & Room Rental Management System

A complete, modern web-based Property and Room Rental Management System built for landlords and property owners to manage their rental business efficiently.

## Live Demo

**https://rentmanager-liart.vercel.app**

## Features

- **Multi-Property Management** — Buildings, apartments, and rooms with full CRUD operations
- **Tenant Management** — Tenant profiles, balances, and activity timelines
- **Smart Contracts** — Create, track, terminate rental contracts with automated payment schedules
- **Payment Tracking** — Record payments, track pending/overdue/paid statuses with receipt generation
- **Utility Billing** — Electricity, water, gas, internet, parking, and custom utilities with 3 ways to split a bill (equal, percentage, custom amounts)
- **Deposit Management** — Track security deposits held/refunded per tenant
- **Invoice Generation** — Professional invoices with PDF export
- **Financial Dashboard** — 16 stat cards, monthly income charts, building occupancy, payment distribution
- **Global Search** — Instant search across tenants, rooms, and buildings
- **Reports & Export** — CSV, Excel, and PDF export for all reports
- **Arabic/English i18n** — Full bilingual support with RTL layout
- **Dark Mode** — Light and dark theme support
- **Audit Logs** — Track all system changes
- **Notifications** — Overdue rent, new and terminated contracts
- **Responsive Design** — Works on desktop, tablet, and mobile
- **Simple and Advanced Versions** — The app asks how many units you rent out and suggests one: the simple version has two main pages and large text, the advanced one has everything. Same data, change it in Settings
- **Works Without Internet** — Data is kept on the device; changes made offline upload by themselves later, each counted once
- **Account Types** — Property owner, agent or property manager, each with a private account
- **Multi-Tenant SaaS Architecture** — Data isolation between landlords, one Super Admin who sees how every account is doing

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite 8, Tailwind CSS v4 |
| Backend | Supabase (PostgreSQL, Auth, Row Level Security) |
| Deployment | Vercel (Free Tier) |
| Libraries | Recharts, Lucide Icons, React Hot Toast, jsPDF, write-excel-file |

## Database Schema

15 tables, all protected by Row Level Security:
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
- `sync_operations` — Changes already received from devices, so a resend is not counted twice

## Getting Started

### Prerequisites
- Node.js 22.12+
- A [Supabase](https://supabase.com) account (free tier)
- A [Vercel](https://vercel.com) account (free tier)

### Installation

```bash
git clone https://github.com/YOUR_USERNAME/rentmanager.git
cd rentmanager
npm install
```

### Environment Setup

Copy `.env.example` to `.env` and fill it in. Use the anon key only, never the `service_role` key:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Database Setup

**New project.** Run these files from `supabase/` in the Supabase SQL Editor, in this order:

1. `schema.sql`
2. `business_logic.sql`
3. `integration_migration.sql`
4. `pro_upgrade.sql`
5. `multi_tenant_migration.sql`
6. `v2_upgrade.sql`
7. `offline_sync.sql`

**Upgrading a project that already has data.** Back up the database, then run `v2_upgrade.sql` (skip it if the project is already on version 2) and `offline_sync.sql`, **before** deploying the app. The app calls functions that these files create. Both are safe to run more than once, and version 2.0 of the app keeps working after `offline_sync.sql`.

**Super admin.** Sign up in the app, then run this once with your own email:

```sql
UPDATE users SET role = 'super_admin' WHERE email = 'you@example.com';
```

> Never disable Row Level Security. The anon key is public, so RLS is the only thing that keeps one landlord's data away from another.

### How offline work is stored

- The pages read a copy of the account's data in the browser (IndexedDB), refreshed from the server while there is internet.
- Every change is first written to a queue on the device, then sent to the database function `apply_operation`. The function stores the change's id together with its effect, so sending the same change again does nothing.
- `src/lib/ledger.js` repeats the database rules on the device, so totals are right before the upload. A rule changed in SQL has to be changed there too.
- If the server refuses a change (for example, another device already received the same payment), it is not counted, and the cloud icon in the header lists it with the reason.
- First sign-in on a device needs internet. Signing out removes the copy, except changes that have not been uploaded.

### The two versions

`src/lib/workspace.js` holds the sizes, the suggestion and the pages of the simple version. The choice is stored in the sign-in account's metadata (`workspace: { mode, size }`), so it needs no database change and follows the user to other devices. In the simple version the first room makes its building and apartment by itself (`src/lib/simple.js`).

### Development

```bash
npm run dev
```

### Checks

```bash
npm run lint
npm test
npm run build
bash supabase/tests/run.sh   # needs PostgreSQL; set PGHOST, PGPORT and PGUSER
```

The same checks run on every pull request (`.github/workflows/ci.yml`).

### Android app

`android/` wraps the same `src/` code with [Capacitor](https://capacitorjs.com). The app carries its own copy of the pages, so after changing the site, build and share a new APK. It needs Android 8 or later. To build it you need JDK 21 and the Android SDK (Android Studio installs both).

1. Put `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_SITE_URL` in `.env.android.local`.
2. Put the signing details in `android/keystore.properties`: `storeFile` (relative to `android/`), `storePassword`, `keyAlias` and `keyPassword`. Never commit it or the keystore. Android only installs an update signed with the same keystore, so keep a backup.
3. Raise `version` in `package.json`; a phone refuses an older version.
4. Build:

```bash
npm run android
cd android && ./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk
```

### iPhone app

`ios/` wraps the same `src/` code for iOS 15 or later. Building it needs a Mac with Xcode 26; the `ios` job in `.github/workflows/ci.yml` shows the commands.

1. Put the same three values in `.env.ios.local`.
2. Run `npm run ios`, then build `ios/App/App.xcodeproj` in Xcode with your Apple account selected under Signing.

iOS only runs signed apps. A free Apple account signs for 7 days at a time, a paid developer account for a year.

### Deployment

```bash
npx vercel --prod
```

## Project Structure

```
src/
├── components/     Shared UI (forms, tables, modals, printing)
├── contexts/       Sign-in and language
├── hooks/          Data loading
├── lib/            Money, dates, exports, business actions, with tests
├── pages/          One file per screen
└── translations/   en.json, ar.json and phrases.ar.json
android/            Android app (Capacitor)
supabase/           SQL migrations, with tests in supabase/tests/
docs/               Deployment guide and user manual
```

## Author

**Abdulrahman Sheikh** — Software Engineering Student, UTM Malaysia

## License

MIT
