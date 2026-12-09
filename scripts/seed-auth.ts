/**
 * Creates the two test users through the Supabase Auth admin API, so the
 * auth rows are written by GoTrue itself. Run before supabase/seed.sql.
 *
 *   npx tsx scripts/seed-auth.ts
 *
 * Test project only. The password is for this project only.
 */

import "./load-env";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = "exportready-demo-only";

const USERS = [
  { email: "demo-owner@exportready.local", displayName: "Demo Owner" },
  { email: "other-org-viewer@exportready.local", displayName: "Other Org Viewer" },
];

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  console.log(`Supabase host: ${new URL(url).host}`);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  for (const user of USERS) {
    const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (listed.error) throw new Error(listed.error.message);
    const existing = listed.data.users.find((item) => item.email === user.email);

    if (existing) {
      const removed = await admin.auth.admin.deleteUser(existing.id);
      if (removed.error) throw new Error(`Could not remove ${user.email}: ${removed.error.message}`);
      console.log(`Removed the old auth row for ${user.email}`);
    }

    const created = await admin.auth.admin.createUser({
      email: user.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: user.displayName },
    });

    // Some admin API versions return the user in a shape supabase-js does not
    // map, so confirm by listing again instead of trusting the response body.
    const after = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (after.error) throw new Error(after.error.message);
    const ready = after.data.users.find((item) => item.email === user.email);
    if (!ready) {
      const detail = created.error ? created.error.message : "no error, but the user is missing";
      throw new Error(`Could not create ${user.email}: ${detail}`);
    }
    console.log(`Created ${user.email} (${ready.id})`);
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
