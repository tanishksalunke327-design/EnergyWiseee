# EnergyWise — AI-Powered Smart Energy Optimization & Management Platform

**Save Energy. Reduce Cost. Build a Smarter Future.**

EnergyWise is a production-ready full-stack SaaS platform built for campuses, offices, and industrial facilities to monitor sub-meter electricity consumption, detect wastage, forecast demand, simulate tariff savings in Indian Rupees (₹), and run data-grounded AI energy audits.

---

## Architecture & Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, jsPDF
- **Backend**: Express + TypeScript (`server.ts`), Helmet security headers, CORS restrictions, Rate Limiting, Zod request validation
- **Database**: PostgreSQL (Cloud SQL + Drizzle ORM in `src/db/schema.ts`, plus Supabase-ready PostgreSQL & RLS migration in `supabase/migrations/0001_energywise_schema.sql`)
- **Authentication & RBAC**:
  - `scrypt` password hashing with per-user salts + strong password policy
  - Signed `HttpOnly; Secure; SameSite=None; Partitioned` session cookies + CSRF origin/header verification + Bearer token support
  - Google Sign-In via Firebase Auth (`firebase` + `firebase-admin`)
  - Backend-enforced Role-Based Access Control (`admin`, `department_head`, `staff`) and organization/department data isolation
- **AI Energy Analyzer**: Server-side `@google/genai` (`gemini-4-hydrogen`) with strict JSON schema validation, 14s timeout, and a deterministic Rule-Based Energy Engine fallback

---

## Local Development & Scripts

1. Copy `.env.example` to `.env` and populate required environment variables:
   - `GEMINI_API_KEY`: Server-side Google Gemini API key
   - `SESSION_SECRET`: 32+ character random secret for signing session tokens
   - `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL connection credentials
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run unit tests (calculations, forecasting, alerts, CSV validation, auth security):
   ```bash
   npm test
   ```
4. Type-check and build:
   ```bash
   npm run lint
   npm run build
   ```
5. Start development / production server on port 3000:
   ```bash
   npm run dev
   ```

## Deployment (Vercel & Cloud Run / Node)

### Deploying to Vercel
1. Ensure your Vercel **Project Name** uses only lowercase letters, digits, `.`, `_`, or `-` (for example `energywise` — no spaces).
2. `vercel.json` and `api/index.ts` automatically build the Vite frontend (`dist/`) and serve `/api/*` via Express serverless functions.
3. Configure environment variables in Vercel Project Settings:
   - `DATABASE_URL` (Supabase / PostgreSQL connection string) or Cloud SQL `SQL_*` credentials
   - `SESSION_SECRET` (32+ random characters)
   - `GEMINI_API_KEY` (optional, for Gemini AI energy audits; falls back to the Rule-Based Engine when omitted)

### Deploying to Cloud Run / Docker / Node
1. Run `npm run build` to bundle the frontend into `dist/`.
2. Start the production server on port `3000` (or `$PORT`) via `NODE_ENV=production npm start`.

---

## Demo Mode for Judges

Click **Explore Demo Dashboard** on the landing page (or visit `/?autostart=1`) to launch an isolated 90-day simulated dataset covering 5 departments, 10 sample users, alerts, wastage reports, statistical forecasts, and AI analysis—with an instant **Admin / Dept Head / Staff** role preview switcher. Demo mutations stay strictly in client memory and never touch production PostgreSQL records.
