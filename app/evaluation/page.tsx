"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";

interface EvaluationPayload {
  role: string;
  available: boolean;
  text: string;
  hint?: string;
}

export default function EvaluationPage() {
  const router = useRouter();
  const [data, setData] = useState<EvaluationPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<EvaluationPayload>("/api/evaluation"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the evaluation.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <Shell role={data?.role} active="evaluation">
      <main className="mx-auto max-w-4xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Evaluation</h1>
          <p className="mt-1 text-sm text-ink-body">
            The last recorded run on synthetic packs. This is a researcher view, not a readiness result.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading the evaluation…
          </p>
        )}

        {data !== null && !data.available && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-base font-semibold text-ink">No evaluation output yet</h2>
            <p className="mt-1 text-sm text-ink-body">{data.hint ?? "Run the evaluation first."}</p>
          </div>
        )}

        {data !== null && data.available && (
          <>
            <div className="rounded-md border border-warning bg-warning-bg px-4 py-3 text-sm text-warning">
              Synthetic packs only. The set is small and the error rate is artificial. Do not read these numbers as
              accuracy on real documents.
            </div>
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-surface p-5 font-mono text-xs text-ink-body">
              {data.text}
            </pre>
          </>
        )}
      </main>
    </Shell>
  );
}
