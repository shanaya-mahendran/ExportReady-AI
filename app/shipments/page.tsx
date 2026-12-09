"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus } from "@phosphor-icons/react";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { formatDate, statusLabel } from "../../src/lib/ui/overview";

interface Shipment {
  id: string;
  shipment_reference: string | null;
  status: string;
  created_at: string;
  profile: Record<string, unknown> | null;
}

interface Party {
  shipment_id: string;
  party_type: string;
  legal_name: string | null;
}

export default function Home() {
  const router = useRouter();
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const [parties, setParties] = useState<Party[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<{ shipments: Shipment[]; parties: Party[]; role: string }>("/api/shipments");
      setShipments(payload.shipments);
      setParties(payload.parties ?? []);
      setRole(payload.role);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setShipments([]);
      setError(caught instanceof Error ? caught.message : "Could not load shipments.");
    }
  }, [router]);

  useEffect(() => {
    // Initial load. State is set only after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // Deep link from the dashboard "New shipment" button.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === "#new") setOpen(true);
  }, []);

  async function createShipment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setFormError(null);
    const form = new FormData(event.currentTarget);
    const body = {
      shipment_reference: String(form.get("shipment_reference") ?? ""),
      buyer_name: String(form.get("buyer_name") ?? "") || undefined,
      exporter_name: String(form.get("exporter_name") ?? "") || undefined,
      product_description: String(form.get("product_description") ?? "") || undefined,
      quantity: form.get("quantity") ? Number(form.get("quantity")) : undefined,
      currency: String(form.get("currency") ?? "") || undefined,
      destination: String(form.get("destination") ?? "") || undefined,
      incoterm: String(form.get("incoterm") ?? "") || undefined,
      transport_mode: String(form.get("transport_mode") ?? "") || undefined,
    };
    try {
      await apiFetch("/api/shipments", { method: "POST", body: JSON.stringify(body) });
      setOpen(false);
      await load();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not create the shipment.");
    } finally {
      setCreating(false);
    }
  }

  const statuses = useMemo(() => {
    if (!shipments) return ["all"];
    return ["all", ...Array.from(new Set(shipments.map((shipment) => shipment.status)))];
  }, [shipments]);

  const visible = (shipments ?? [])
    .filter((shipment) => (statusFilter === "all" ? true : shipment.status === statusFilter))
    .filter((shipment) =>
      query.trim()
        ? (shipment.shipment_reference ?? "").toLowerCase().includes(query.trim().toLowerCase())
        : true,
    );

  return (
    <Shell role={role} active="shipments">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-primary">Workspace</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Shipments</h1>
            <p className="mt-1 text-sm text-ink-body">
              One workspace per shipment. Documents in, issues out, a person decides.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-surface hover:bg-primary-hover"
          >
            <Plus size={18} weight="bold" /> Create shipment
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-4 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                void load();
              }}
              className="font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        {shipments !== null && shipments.length > 0 && (
          <div className="mb-4 flex flex-wrap items-end gap-4 rounded-lg border border-line bg-surface px-4 py-3">
            <label className="text-sm font-semibold text-ink-body">
              Search
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Shipment reference"
                className="mt-1 block h-10 w-56 rounded-md border border-line bg-surface px-3 text-sm font-normal text-ink"
              />
            </label>
            <label className="text-sm font-semibold text-ink-body">
              Status
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="mt-1 block h-10 w-56 rounded-md border border-line bg-surface px-3 text-sm font-normal text-ink"
              >
                {statuses.map((value) => (
                  <option key={value} value={value}>
                    {value === "all" ? "All statuses" : statusLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <p className="ml-auto text-xs text-ink-subtle">
              {visible.length} of {shipments.length}
            </p>
          </div>
        )}

        {shipments === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading shipments…
          </p>
        )}

        {shipments !== null && shipments.length === 0 && !error && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-lg font-semibold text-ink">No shipments yet</h2>
            <p className="mt-2 text-sm text-ink-body">
              Create a shipment, then upload the purchase order, invoice, packing list and transport document.
            </p>
          </div>
        )}

        {shipments !== null && shipments.length > 0 && visible.length === 0 && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-lg font-semibold text-ink">No shipment matches this filter</h2>
            <p className="mt-2 text-sm text-ink-body">Clear the search or choose another status.</p>
          </div>
        )}

        {visible.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="grid grid-cols-[1fr_1fr_1fr_180px_40px] border-b border-line bg-surface-muted px-5 py-3 text-xs font-bold text-ink-subtle">
              <span>Reference</span>
              <span>Buyer</span>
              <span>Product</span>
              <span>Status</span>
              <span className="text-right">Open</span>
            </div>
            {visible.map((shipment) => (
              <Link
                key={shipment.id}
                href={`/shipments/${shipment.id}`}
                className="group grid grid-cols-[1fr_1fr_1fr_180px_40px] items-center border-b border-line px-5 py-4 last:border-0 hover:bg-surface-muted"
              >
                <div>
                  <p className="font-semibold text-ink">{shipment.shipment_reference ?? "Untitled shipment"}</p>
                  <p className="mt-1 text-xs text-ink-subtle">Created {formatDate(shipment.created_at)}</p>
                </div>
                <p className="truncate text-sm text-ink-body">
                  {parties.find((party) => party.shipment_id === shipment.id && party.party_type === "buyer")?.legal_name ?? "—"}
                </p>
                <p className="truncate text-sm text-ink-body">
                  {String(shipment.profile?.product_description ?? "—")}
                </p>
                <span className="w-fit rounded-full bg-info-bg px-2.5 py-1 text-xs font-semibold text-info">
                  {statusLabel(shipment.status)}
                </span>
                <span className="justify-self-end text-ink-subtle group-hover:text-primary">
                  <ArrowRight size={18} />
                </span>
              </Link>
            ))}
          </div>
        )}
      </main>

      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-shipment-title"
        >
          <form onSubmit={createShipment} className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-lg bg-surface shadow-xl">
            <div className="border-b border-line px-6 py-4">
              <h2 id="new-shipment-title" className="text-lg font-bold text-ink">
                Create shipment
              </h2>
              <p className="mt-1 text-xs text-ink-subtle">
                The checklist is created with the shipment. You can add documents next.
              </p>
            </div>
            <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
              {[
                ["shipment_reference", "Shipment reference", "SYN-004", true],
                ["exporter_name", "Exporter", "Ceylon Tea Exporters (Pvt) Ltd", false],
                ["buyer_name", "Buyer", "Rotterdam Tea BV", false],
                ["product_description", "Product", "Ceylon black tea", false],
                ["destination", "Destination", "Rotterdam, Netherlands", false],
                ["incoterm", "Incoterm", "FOB", false],
              ].map(([name, label, placeholder, required]) => (
                <label key={String(name)} className="text-sm font-semibold text-ink-body">
                  {label}
                  <input
                    name={String(name)}
                    placeholder={String(placeholder)}
                    required={Boolean(required)}
                    className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 font-normal text-ink"
                  />
                </label>
              ))}
              <label className="text-sm font-semibold text-ink-body">
                Quantity
                <input
                  name="quantity"
                  type="number"
                  min="0"
                  step="any"
                  className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 font-normal text-ink"
                />
              </label>
              <label className="text-sm font-semibold text-ink-body">
                Currency
                <select
                  name="currency"
                  defaultValue="USD"
                  className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 font-normal text-ink"
                >
                  <option>USD</option>
                  <option>EUR</option>
                  <option>GBP</option>
                </select>
              </label>
              <label className="text-sm font-semibold text-ink-body">
                Transport mode
                <select
                  name="transport_mode"
                  defaultValue="Sea freight"
                  className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 font-normal text-ink"
                >
                  <option>Sea freight</option>
                  <option>Air freight</option>
                </select>
              </label>
            </div>
            {formError && (
              <p role="alert" className="mx-6 mb-4 rounded-md border border-critical bg-critical-bg px-3 py-2 text-sm text-critical">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-3 border-t border-line px-6 py-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-10 rounded-md border border-line px-4 text-sm font-semibold text-ink-body"
              >
                Cancel
              </button>
              <button
                disabled={creating}
                className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-surface disabled:opacity-60"
              >
                {creating ? "Creating…" : "Create shipment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Shell>
  );
}
