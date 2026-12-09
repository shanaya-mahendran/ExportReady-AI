import "./load-env";

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();

  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, "content-type": "application/json" },
    body: JSON.stringify({ email: "demo-owner@exportready.local", password: "exportready-demo-only" }),
  });

  const body = await response.json();
  console.log("status:", response.status);
  console.log("has access token:", Boolean(body.access_token));
  if (!body.access_token) console.log("detail:", JSON.stringify(body).slice(0, 300));
  process.exit(0);
}

void main();
