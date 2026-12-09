"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BellIcon,
  BuildingsIcon,
  ChartLineUpIcon,
  CheckSquareIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  FilesIcon,
  ListIcon,
  SignOutIcon,
  SquaresFourIcon,
  UsersThreeIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { getBrowserClient, signOut } from "../../src/lib/db/client";
import { isOpenIssue, type OverviewPayload } from "../../src/lib/ui/overview";

export type ShellSection =
  | "dashboard"
  | "shipments"
  | "issues"
  | "checklists"
  | "buyers"
  | "reports"
  | "team"
  | "audit"
  | "settings"
  | "evaluation"
  | "notifications";

interface Me {
  userId: string;
  email: string | null;
  role: string;
  displayName: string | null;
  organisation: { id: string; name: string } | null;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Exporter Manager",
  documentation: "Documentation Officer",
  viewer: "Viewer",
  researcher: "Researcher",
};

export function roleLabel(role: string | null | undefined): string {
  if (!role) return "Signing in…";
  return ROLE_LABELS[role] ?? role;
}

type NavItem = { key: ShellSection; href: string; label: string; Icon: typeof FilesIcon };

const WORKSPACE: NavItem[] = [
  { key: "dashboard", href: "/dashboard", label: "Dashboard", Icon: SquaresFourIcon },
  { key: "shipments", href: "/shipments", label: "Shipments", Icon: FilesIcon },
  { key: "issues", href: "/issues", label: "Exception queue", Icon: WarningCircleIcon },
  { key: "checklists", href: "/checklists", label: "Checklists", Icon: CheckSquareIcon },
  { key: "buyers", href: "/buyers", label: "Buyers", Icon: BuildingsIcon },
  { key: "reports", href: "/reports", label: "Reports", Icon: FileTextIcon },
];

const ADMIN: NavItem[] = [
  { key: "team", href: "/team", label: "Team & permissions", Icon: UsersThreeIcon },
  { key: "audit", href: "/audit", label: "Audit trail", Icon: ClockCounterClockwiseIcon },
  { key: "settings", href: "/settings", label: "Settings", Icon: BuildingsIcon },
  { key: "evaluation", href: "/evaluation", label: "Evaluation", Icon: ChartLineUpIcon },
];

/** Which administration items a role may see. */
function adminFor(role: string | null): NavItem[] {
  if (role === "owner") return ADMIN;
  if (role === "documentation" || role === "viewer") return ADMIN.filter((item) => item.key === "audit");
  if (role === "researcher") return ADMIN.filter((item) => item.key === "audit" || item.key === "evaluation");
  return [];
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/shipments") return pathname === "/shipments" || pathname.startsWith("/shipments/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function Shell({
  role: roleProp,
  active,
  children,
}: {
  role?: string | null;
  active: ShellSection;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [criticalCount, setCriticalCount] = useState(0);
  const [drawer, setDrawer] = useState(false);

  const load = useCallback(async () => {
    const client = getBrowserClient();
    const { data } = await client.auth.getSession();
    let session = data.session;
    if (!session) {
      // The access token may have expired. Try the refresh token once.
      const refreshed = await client.auth.refreshSession();
      session = refreshed.data.session;
    }
    if (!session) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    try {
      const [mePayload, overview] = await Promise.all([
        apiFetch<Me>("/api/me"),
        apiFetch<OverviewPayload>("/api/overview"),
      ]);
      setMe(mePayload);
      setCriticalCount(
        overview.issues.filter((issue) => isOpenIssue(issue) && issue.severity === "critical").length,
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (caught instanceof ApiError && caught.status === 403) {
        router.replace("/access-denied");
        return;
      }
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrawer(false);
  }, [pathname]);

  const role = me?.role ?? roleProp ?? null;
  const admin = adminFor(role);

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  function navLink(item: NavItem, onNavigate?: () => void) {
    const current = isActive(pathname, item.href);
    const showBadge = item.key === "issues" && criticalCount > 0;
    return (
      <Link
        key={item.key}
        href={item.href}
        onClick={onNavigate}
        aria-current={current ? "page" : undefined}
        className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold ${
          current ? "bg-info-bg text-primary" : "text-ink-body hover:bg-surface-muted"
        }`}
      >
        <item.Icon size={18} />
        <span className="flex-1">{item.label}</span>
        {showBadge && (
          <span
            aria-label={`${criticalCount} open Critical issues`}
            className="rounded-full bg-critical-bg px-2 py-0.5 text-xs font-bold text-critical"
          >
            {criticalCount}
          </span>
        )}
      </Link>
    );
  }

  const sidebarBody = (onNavigate?: () => void) => (
    <>
      <Link href="/dashboard" className="flex items-center border-b border-line px-4 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.webp" alt="ExportReady AI" className="h-8 w-auto" />
      </Link>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-3">
        <p className="px-3 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wide text-ink-subtle">Workspace</p>
        <div className="flex flex-col gap-1">
          {WORKSPACE.map((item) => navLink(item, onNavigate))}
        </div>

        {admin.length > 0 && (
          <>
            <p className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wide text-ink-subtle">
              Administration
            </p>
            <div className="flex flex-col gap-1">{admin.map((item) => navLink(item, onNavigate))}</div>
          </>
        )}
      </nav>

      <div className="border-t border-line px-4 py-3">
        <p className="truncate text-sm font-semibold text-ink">{me?.displayName ?? "Signed in"}</p>
        <p className="text-xs text-ink-subtle">{roleLabel(role)}</p>
        <p className="mt-0.5 truncate text-xs text-ink-subtle">{me?.organisation?.name ?? "No organisation"}</p>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-ink-body hover:bg-surface-muted"
        >
          <SignOutIcon size={16} /> Sign out
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-surface-muted">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:hidden">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          aria-label="Open navigation"
          aria-expanded={drawer}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-body"
        >
          <ListIcon size={18} />
        </button>
        <Link href="/dashboard" className="flex items-center text-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.webp" alt="ExportReady AI" className="h-7 w-auto" />
        </Link>
        <Link
          href="/notifications"
          aria-label="Notifications"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-body"
        >
          <BellIcon size={18} />
        </Link>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 bg-ink/40"
          />
          <div className="relative flex h-full w-72 max-w-[85%] flex-col bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setDrawer(false)}
              aria-label="Close navigation"
              className="absolute right-2 top-3 inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-subtle"
            >
              <XIcon size={18} />
            </button>
            {sidebarBody(() => setDrawer(false))}
          </div>
        </div>
      )}

      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-surface md:flex">
          {sidebarBody()}
        </aside>

        <div className="min-w-0 flex-1">{children}</div>
      </div>

      <footer className="border-t border-line bg-surface px-5 py-3 text-center text-xs text-ink-subtle">
        Internal document-readiness check. Not customs approval.
      </footer>
    </div>
  );
}
