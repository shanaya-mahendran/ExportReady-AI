// Deletes the old organisation-admin demo account.
//   npx tsx scripts/remove-admin-demo.ts
import "./load-env";
import { createClient } from "@supabase/supabase-js";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) throw new Error("Supabase server environment variables are not configured");

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (listed.error) throw new Error(listed.error.message);

  const target = listed.data.users.find((user) => user.email === "demo-admin@exportready.local");
  if (!target) {
    console.log("demo-admin@exportready.local is already gone");
    return;
  }

  const { error } = await admin.auth.admin.deleteUser(target.id);
  if (error) throw new Error(error.message);
  console.log("Deleted demo-admin@exportready.local");
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
