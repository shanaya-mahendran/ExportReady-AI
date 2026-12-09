import "./load-env";

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();

  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: service,
      authorization: `Bearer ${service}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      email: "demo-owner@exportready.local",
      password: "exportready-demo-only",
      email_confirm: true,
      user_metadata: { display_name: "Demo Owner" },
    }),
  });

  const text = await response.text();
  console.log("status:", response.status);
  console.log("body:", text.slice(0, 400));
  process.exit(0);
}

void main();
