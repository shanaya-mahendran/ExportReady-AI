/**
 * Ensures the three demo users exist in the demo organisation.
 *
 *   npx tsx scripts/seed-users.ts
 *
 * Users are created through the Supabase Auth admin API, so GoTrue writes the
 * auth rows itself. The password is for the development project only.
 * It prints no secret.
 */

import "./load-env";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const DEMO_PASSWORD = "exportready-demo-only";

export const DEMO_USERS = [
  {
    email: "demo-officer@exportready.local",
    displayName: "Nimal Perera",
    role: "documentation",
    label: "Documentation Officer",
  },
  {
    email: "demo-manager@exportready.local",
    displayName: "Dilani Fernando",
    role: "owner",
    label: "Exporter Manager",
  },
  {
    email: "demo-researcher@exportready.local",
    displayName: "Researcher",
    role: "researcher",
    label: "Researcher",
  },
] as const;

export interface DemoUserResult {
  email: string;
  role: string;
  label: string;
  created: boolean;
}

function adminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) throw new Error("Supabase server environment variables are not configured");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function findOrganisation(admin: SupabaseClient): Promise<string> {
  const { data, error } = await admin
    .from("organisations")
    .select("id,name")
    .order("created_at")
    .limit(1);
  if (error) throw new Error(error.message);
  const organisation = data?.[0];
  if (!organisation) throw new Error("No organisation exists. Run supabase/seed.sql first.");
  return organisation.id as string;
}

export async function ensureDemoUsers(): Promise<DemoUserResult[]> {
  const admin = adminClient();
  const organisationId = await findOrganisation(admin);
  const results: DemoUserResult[] = [];

  for (const user of DEMO_USERS) {
    const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (listed.error) throw new Error(listed.error.message);
    let existing = listed.data.users.find((item) => item.email === user.email);

    if (!existing) {
      const created = await admin.auth.admin.createUser({
        email: user.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { display_name: user.displayName },
      });
      if (created.error) throw new Error(`Could not create ${user.email}: ${created.error.message}`);
      const after = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (after.error) throw new Error(after.error.message);
      existing = after.data.users.find((item) => item.email === user.email);
      if (!existing) throw new Error(`Could not create ${user.email}: the user is missing after creation`);
    }

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        organisation_id: organisationId,
        user_id: existing.id,
        role: user.role,
        display_name: user.displayName,
      },
      { onConflict: "user_id" },
    );
    if (profileError) throw new Error(`Could not write the profile for ${user.email}: ${profileError.message}`);

    results.push({
      email: user.email,
      role: user.role,
      label: user.label,
      created: !listed.data.users.some((item) => item.email === user.email),
    });
  }

  return results;
}

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  console.log(`Supabase host: ${new URL(url).host}`);
  const results = await ensureDemoUsers();
  for (const result of results) {
    console.log(`${result.created ? "Created" : "Updated"} ${result.email} — ${result.label}`);
  }
}

if (process.argv[1]?.includes("seed-users")) {
  void main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
