# Deploy to Vercel

The app is a standard Next.js 16 project. No custom server is needed.

## 1. Push the repository

Vercel builds from a Git repository. This folder has no `.git` yet:

```bash
git init
git add .
git commit -m "ExportReady AI"
```

Then push to GitHub, GitLab or Bitbucket.

## 2. Import the project

1. Open vercel.com and select **Add New → Project**.
2. Choose the repository.
3. Framework preset: **Next.js**. Build command `npm run build`. Output: default.
4. Root directory: the folder that holds `package.json`.

## 3. Set the environment variables

Add these in **Settings → Environment Variables** for Production, Preview and Development. Use the names only; the values come from your own Supabase project.

| Name | Scope | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | All | Development project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | All | Public key |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | All | Optional, same project |
| `SUPABASE_SERVICE_ROLE_KEY` | All | Server only. Never prefix with `NEXT_PUBLIC_` |
| `SUPABASE_DB_URL` | All | Only needed for the setup scripts |
| `GEMINI_API_KEY` | All | Optional. Leave empty to stay on Path B |
| `GEMINI_MODEL_ID` | All | Optional. Must be a real model ID |

`.env.example` lists the same names.

## 4. Prepare the database

Run these once against the development project, from your machine:

```bash
npx tsx scripts/apply-sql.ts supabase/schema.sql --yes
npx tsx scripts/seed-auth.ts
npx tsx scripts/apply-sql.ts supabase/seed.sql --yes
npx tsx scripts/apply-sql.ts supabase/role-admin.sql --yes
npx tsx scripts/apply-sql.ts supabase/role-researcher.sql --yes
npx tsx scripts/apply-sql.ts supabase/checklist-backfill.sql --yes
npx tsx scripts/apply-sql.ts supabase/indexes.sql --yes
```

Then create the demo logins and the demo shipment against the deployed URL:

```bash
E2E_BASE_URL=https://your-app.vercel.app npx tsx scripts/seed-demo.ts
```

## 5. Check the deployment

1. Open `/login`. The three brand panels and the four demo logins must show.
2. Sign in as Organization Admin.
3. Open `/dashboard`, then `/shipments`.
4. Open the demo shipment and run the checks.

## Limits on Vercel

- **Upload size.** A Vercel function accepts about 4.5 MB per request. The app allows 15 MB locally. Large scans fail on Vercel. Keep demo files small, or move uploads to a signed direct-to-storage upload.
- **OCR.** Path B uses `tesseract.js`, which downloads language data at run time. It may fail in a serverless function. PDFs with a text layer work. Test one scanned file before you rely on it.
- **Cold starts.** The first request after idle is slower.
- **Files.** The evaluation page reads `eval/out/results.md`. It is included in the build trace. A new run needs a new deployment.
