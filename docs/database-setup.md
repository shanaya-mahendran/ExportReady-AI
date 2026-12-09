# Database setup

## Safety rules

1. Use a **separate development Supabase project**. Never run these scripts against a project marked PRODUCTION, and never against the `dev-fest` project.
2. Before you run anything, check the host:

   ```bash
   node -e "const t=require('fs').readFileSync('.env.local','utf8');console.log(new URL(t.match(/NEXT_PUBLIC_SUPABASE_URL\s*=\s*(\S+)/)[1]).host)"
   ```

   The host must be the development project you created for this work.
3. Never paste a key into a report, a chat or a commit.

## Steps

1. **Schema.** Open the Supabase SQL Editor for the development project. Paste all of `supabase/schema.sql` and run it. It is safe to run more than once: tables use `if not exists`, policies are dropped before they are created, and the bucket is upserted.
2. **Test users.** Run `npm run db:seed-auth`. It creates the two test users through the Auth admin API. Do not insert into `auth.users` with SQL: GoTrue then fails with "Database error finding users".
3. **Seed.** Run `supabase/seed.sql`. It creates:
   - one organisation, `ExportReady Demo Organisation`
   - one test owner profile, `demo-owner@exportready.local`
   - three empty shipments, `SYN-001` to `SYN-003`
4. **Isolation fixture.** Run `supabase/seed-rls.sql`. It adds a second organisation and a viewer, `other-org-viewer@exportready.local`, for the isolation tests.
5. **Check.** Run `npm run db:check -- --yes`. It prints the host and a pass or fail table:
   - every expected table exists
   - an anonymous read of every organisation table returns no rows (row-level security is on)
   - the `documents` bucket exists and is private
6. **Sign in.** `npm run dev`, open http://127.0.0.1:3000, sign in as the test owner.

Both test users have the password `exportready-demo-only`. Use it in the development project only.

## Running the SQL from the terminal

If you have the database connection string:

```bash
SUPABASE_DB_URL="postgresql://..." npx tsx scripts/apply-sql.ts supabase/schema.sql --yes
```

The script prints the database host and the line of any error. It never prints the connection string.

## What the schema contains

| Table | Purpose |
| --- | --- |
| `organisations`, `profiles` | Tenancy and roles (`owner`, `documentation`, `viewer`) |
| `shipments` | Status, profile JSON, export window start |
| `shipment_parties` | Exporter, buyer, consignee, carrier, notifier |
| `documents` | Versions, `replaces_id`, superseded flag, processing state |
| `claims` | The Shipment Truth Ledger |
| `check_runs`, `checks` | Every run, so two runs can be compared |
| `issues` | Rule code, compared values, owner, due date, override reason |
| `email_drafts` | Draft, pending approval, approved |
| `checklist_items` | Required documents, presence, last reviewed |
| `buyer_aliases` | Approved name variants |
| `handoff_links` | Signed, time-limited CHA links |
| `deletion_requests` | Delete-my-data record |
| `security_events` | Instruction-like text found in a document |
| `audit_events` | Append-only audit trail |
| `ai_cache` | Optional response cache, service role only |

## Row-level security

Every table with organisation data has RLS enabled and a policy that compares `organisation_id` with `public.current_organisation_ids()`. That function is `security definer` so a policy on `profiles` does not recurse.

Only an owner can insert, update or delete a profile. This stops a documentation user from promoting themselves to owner.

The service role bypasses RLS, so the server routes also check the role in code (`src/lib/auth/permissions.ts`). RLS is the second line of defence, not the only one.

## If a script fails

Stop before the seed. Record the full error and the line number, and do not work around it by relaxing a policy or disabling RLS.
