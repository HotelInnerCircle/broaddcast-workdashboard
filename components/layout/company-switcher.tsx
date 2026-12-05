"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, Check, ChevronsUpDown, LayoutGrid } from "lucide-react";
import { toast } from "sonner";
import { api, ClientApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";

interface MyCompany { id: string; name: string; logoUrl: string | null; role: string | null; home: boolean; active: boolean }

/**
 * Switching company for the few people who exist in more than one (A-group):
 * the HR who covers three sister companies, the head HR who covers them all,
 * the group owner. Renders nothing for everybody else, which is most people.
 *
 * A switch is a whole-app change of tenant - different people, different
 * approvals, possibly a different role - so it ends with a full navigation to
 * "/", not a client-side refresh: every cache, socket and layout belongs to the
 * company being left.
 */
export function CompanySwitcher({ collapsed }: { collapsed: boolean }) {
  const [companies, setCompanies] = useState<MyCompany[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<MyCompany[]>("/api/me/companies").then(setCompanies).catch(() => setCompanies([]));
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (companies.length < 2) return null;
  const current = companies.find((c) => c.active) ?? companies[0];
  const visiting = !current.home;

  const pick = async (c: MyCompany) => {
    if (c.active || busy) return;
    setBusy(true);
    try {
      await api("/api/me/companies", { method: "POST", json: { companyId: c.home ? null : c.id } });
      // The next page load resolves the session against the new company.
      window.location.assign("/");
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not switch company");
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className={cn("relative", collapsed ? "px-2 pb-1" : "px-3 pb-1")}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Company: ${current.name}. Switch company`}
        className={cn(
          "flex w-full items-center rounded-xl text-left transition-colors",
          visiting ? "bg-warning/15 text-warning hover:bg-warning/25" : "bg-white/6 text-sidebar-foreground hover:bg-white/10",
          collapsed ? "flex-col gap-1 px-1 py-2" : "gap-2.5 px-2.5 py-2",
        )}
      >
        <Building2 className="size-[18px] shrink-0" strokeWidth={1.9} />
        {collapsed ? (
          <span className="max-w-full truncate text-[9.5px] font-semibold leading-none">{visiting ? "Visiting" : "Switch"}</span>
        ) : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-tight">{current.name}</span>
              <span className="block text-[10.5px] leading-tight opacity-70">{visiting ? `Visiting as ${roleLabel(current.role)}` : "Your company"}</span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
          </>
        )}
      </button>

      {open && (
        <div className="absolute left-2 right-2 z-50 mt-1.5 overflow-hidden rounded-2xl bg-card text-foreground shadow-float ring-1 ring-border" role="listbox" aria-label="Your companies">
          {companies.map((c) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={c.active}
              disabled={busy}
              onClick={() => void pick(c)}
              className={cn("flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-muted", c.active && "bg-muted/60")}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="block text-[11px] text-muted-foreground">{c.home ? "Your company" : roleLabel(c.role)}</span>
              </span>
              {c.active && <Check className="size-4 shrink-0 text-primary" />}
            </button>
          ))}
          <Link
            href="/group"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2.5 border-t border-border px-3 py-2.5 text-sm font-medium text-primary hover:bg-muted"
          >
            <LayoutGrid className="size-4 shrink-0" />
            All companies at once
          </Link>
        </div>
      )}
    </div>
  );
}

function roleLabel(role: string | null): string {
  return role === "COMPANY_ADMIN" ? "Admin" : role === "HR" ? "HR" : (role ?? "");
}

/**
 * The same switch on a phone, where the sidebar does not exist: a card on the
 * profile page, because that is the group HR's menu screen. Renders nothing
 * for the single-company majority, exactly like the sidebar one.
 */
export function MobileCompanySwitcher() {
  const [companies, setCompanies] = useState<MyCompany[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<MyCompany[]>("/api/me/companies").then(setCompanies).catch(() => setCompanies([]));
  }, []);

  if (companies.length < 2) return null;

  const pick = async (c: MyCompany) => {
    if (c.active || busy) return;
    setBusy(true);
    try {
      await api("/api/me/companies", { method: "POST", json: { companyId: c.home ? null : c.id } });
      window.location.assign("/");
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not switch company");
      setBusy(false);
    }
  };

  return (
    <section>
      <h2 className="mb-1.5 px-1 text-[11px] font-bold tracking-wide text-muted-foreground">COMPANY</h2>
      <div className="overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-border/50">
        {companies.map((c) => (
          <button
            key={c.id}
            type="button"
            disabled={busy}
            onClick={() => void pick(c)}
            className={cn("flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left last:border-0", c.active && "bg-muted/50")}
          >
            <Building2 className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.9} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{c.name}</span>
              <span className="block text-[11.5px] text-muted-foreground">{c.home ? "Your company" : `You act here as ${roleLabel(c.role)}`}</span>
            </span>
            {c.active && <Check className="size-4 shrink-0 text-primary" />}
          </button>
        ))}
        <Link href="/group" className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-[14px] font-semibold text-primary">
          <LayoutGrid className="size-[18px] shrink-0" strokeWidth={1.9} />
          All companies at once
        </Link>
      </div>
    </section>
  );
}
