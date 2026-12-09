"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell, { roleLabel } from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { formatDate } from "../../src/lib/ui/overview";

interface Member {
  id: string;
  user_id: string;
  role: string;
  display_name: string | null;
  created_at: string;
}

interface TeamPayload {
  role: string;
  members: Member[];
  organisation: { id: string; name: string; created_at: string } | null;
}

export default function TeamPage() {
  const router = useRouter();
  const [data, setData] = useState<TeamPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<TeamPayload>("/api/team"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the team.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function changeRole(memberId: string, role: string) {
    setBusy(memberId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/api/team", {
        method: "PATCH",
        body: JSON.stringify({ profile_id: memberId, role }),
      });
      setNotice("Role changed. The change is in the audit trail.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change the role.");
    } finally {
      setBusy(null);
    }
  }

  const canManage = data?.role === "owner";

  return (
    <Shell role={data?.role} active="team">
      <main className="mx-auto max-w-5xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Team & permissions</h1>
          <p className="mt-1 text-sm text-ink-body">
            {data?.organisation?.name ?? "Your organisation"} · roles are enforced on the server.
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
            Loading the team…
          </p>
        )}

        {data !== null && (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-surface-muted text-xs font-bold text-ink-subtle">
                  <tr>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3">Change role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.members.map((member) => (
                    <tr key={member.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{member.display_name ?? "Unnamed member"}</p>
                        <p className="font-mono text-xs text-ink-subtle">{member.user_id.slice(0, 8)}…</p>
                      </td>
                      <td className="px-4 py-3 text-ink-body">{roleLabel(member.role)}</td>
                      <td className="px-4 py-3 text-ink-body">{formatDate(member.created_at)}</td>
                      <td className="px-4 py-3">
                        <select
                          value={member.role}
                          disabled={!canManage || busy === member.id}
                          onChange={(event) => void changeRole(member.id, event.target.value)}
                          aria-label={`Role for ${member.display_name ?? "member"}`}
                          className="h-9 rounded-md border border-line bg-surface px-2 text-sm disabled:opacity-50"
                        >
                          <option value="documentation">Documentation officer</option>
                          <option value="owner">Exporter manager</option>
                          <option value="viewer">Viewer — read only</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">What each role can do</h2>
              <ul className="mt-3 space-y-2 text-sm text-ink-body">
                <li>
                  <strong className="text-ink">Documentation officer</strong>: create a shipment, upload, confirm
                  values, assign and resolve issues, draft an email, request approval.
                </li>
                <li>
                  <strong className="text-ink">Exporter manager</strong>: everything above, plus approve, override a
                  Critical issue, approve an email draft, approve an alias and delete data.
                </li>
                <li>
                  <strong className="text-ink">Viewer</strong>: read only. Can open a hand-off pack.
                </li>
              </ul>
              {!canManage && (
                <p className="mt-3 text-xs text-ink-subtle">Only an exporter manager can change a role.</p>
              )}
            </div>

            <p className="mt-4 text-xs text-ink-subtle">
              A sign-up form is not built. An administrator adds a member to this organisation.
            </p>
          </>
        )}
      </main>
    </Shell>
  );
}
