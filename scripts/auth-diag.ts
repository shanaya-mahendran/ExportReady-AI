import "./load-env";

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();

  const targets: Array<[string, string, string]> = [
    ["health", "/auth/v1/health", anon],
    ["settings", "/auth/v1/settings", anon],
    ["admin users", "/auth/v1/admin/users?page=1&per_page=1", service],
  ];

  for (const [name, path, key] of targets) {
    try {
      const response = await fetch(`${url}${path}`, {
        headers: { apikey: key, authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(15000),
      });
      const text = await response.text();
      console.log(name, response.status, text.slice(0, 300));
    } catch (error) {
      console.log(name, "ERR", error instanceof Error ? error.message : String(error));
    }
  }

  process.exit(0);
}

void main();
