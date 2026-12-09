"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { formatDateTime, type OverviewPayload } from "../../src/lib/ui/overview";

interface Alias {
  id: string;
  canonical_name: string;
  alias: string;
  approved_by: string | null;
  approved_at: string;
}

export default function BuyersPage() {
  const router = useRouter();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [aliases, setAliases] = useState<Alias[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [overview, aliasPayload] = await Promise.all([
        apiFetch<OverviewPayload>("/api/overview"),
        apiFetch<{ aliases: Alias[] }>("/api/aliases"),
      ]);
      setData(overview);
      setAliases(aliasPayload.aliases);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load buyers.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function approveAlias(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/api/aliases", {
        method: "POST",
        body: JSON.stringify({
          canonical_name: String(body.get("canonical_name") ?? ""),
          alias: String(body.get("alias") ?? ""),
        }),
      });
      setNotice("Alias approved. The name check accepts it from now on.");
      form.reset();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not approve the alias.");
    } finally {
      setBusy(false);
    }
  }

  const buyers = (data?.parties ?? []).filter((party) => party.party_type === "buyer");
  const uniqueBuyers = Array.from(new Set(buyers.map((party) => party.legal_name).filter(Boolean))) as string[];
  const canApprove = data?.role === "owner";

  return (
    <Shell role={data?.role} active="buyers">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Buyers</h1>
          <p className="mt-1 text-sm text-ink-body">
            Buyer names from your shipments, and the name variants an approver has accepted.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mb-4 rounded-md border border-success bg-success-bg px-4 py-3 text-sm text-success">
            {notice}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading buyers…
          </p>
        )}

        {data !== null && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-line bg-surface">
              <div className="border-b border-line px-5 py-3">
                <h2 className="text-sm font-bold text-ink">Buyer names in your shipments</h2>
              </div>
              {uniqueBuyers.length === 0 ? (
                <p className="px-5 py-8 text-sm text-ink-body">
                  No buyer name yet. Add one when you create a shipment.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {uniqueBuyers.map((name) => (
                    <li key={name} className="px-5 py-3 text-sm text-ink">
                      {name}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface">
              <div className="border-b border-line px-5 py-3">
                <h2 className="text-sm font-bold text-ink">Approved aliases</h2>
              </div>
              {aliases === null ? (
                <p className="px-5 py-6 text-sm text-ink-subtle">Loading aliases…</p>
              ) : aliases.length === 0 ? (
                <p className="px-5 py-8 text-sm text-ink-body">
                  No alias yet. A name variant is a Warning until an approver accepts it.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {aliases.map((alias) => (
                    <li key={alias.id} className="px-5 py-3">
                      <p className="text-sm font-semibold text-ink">{alias.alias}</p>
                      <p className="text-xs text-ink-subtle">
                        Accepted for {alias.canonical_name} · {formatDateTime(alias.approved_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-surface p-5 lg:col-span-2">
              <h2 className="text-sm font-bold text-ink">Approve a name variant</h2>
              <p className="mt-1 text-xs text-ink-subtle">
                {canApprove
                  ? "Only an approver can accept a variant. The action is audited."
                  : "Your role cannot approve a variant. Ask an exporter manager."}
              </p>
              <form onSubmit={approveAlias} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="text-sm font-semibold text-ink-body">
                  Buyer name
                  <input
                    name="canonical_name"
                    required
                    list="buyer-names"
                    className="mt-1 block h-10 w-64 rounded-md border border-line bg-surface px-3 text-sm font-normal text-ink"
                  />
                </label>
                <datalist id="buyer-names">
                  {uniqueBuyers.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <label className="text-sm font-semibold text-ink-body">
                  Name variant
                  <input
                    name="alias"
                    required
                    placeholder="ROTTERDAM TEA B.V."
                    className="mt-1 block h-10 w-64 rounded-md border border-line bg-surface px-3 text-sm font-normal text-ink"
                  />
                </label>
                <button
                  disabled={!canApprove || busy}
                  className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-surface disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Approve alias"}
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </Shell>
  );
}
