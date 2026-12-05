"use client";
import { useCallback, useEffect, useState } from "react";
import { Building2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ClientApiError } from "@/lib/api/client";

interface Group { id: string; name: string; companies: { id: string; name: string }[] }
interface Membership { id: string; userId: string; name: string; email: string | null; homeCompany: string | null; role: string }

/**
 * The group a company belongs to, and who crosses into it (A-group).
 *
 * This is where the owner's real staffing is wired up: put the four companies
 * into one group, then grant the HR who covers three of them a role in each,
 * and the head HR a role in all. People granted here appear in this company's
 * approval queues under their own name, and switch companies from the sidebar.
 */
export function GroupAccess({ companyId, initialGroupId }: { companyId: string; initialGroupId: string | null }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState<string | null>(initialGroupId);
  const [members, setMembers] = useState<Membership[]>([]);
  const [newGroup, setNewGroup] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"HR" | "COMPANY_ADMIN">("HR");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [g, m] = await Promise.all([
        api<Group[]>("/api/super-admin/groups"),
        api<Membership[]>(`/api/super-admin/companies/${companyId}/memberships`),
      ]);
      setGroups(g);
      setMembers(m);
    } catch { /* cards render empty; actions below surface their own errors */ }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const fail = (e: unknown, fallback: string) => toast.error(e instanceof ClientApiError ? e.message : fallback);

  const setGroup = async (next: string | null) => {
    setBusy(true);
    try {
      await api(`/api/super-admin/companies/${companyId}/group`, { method: "PUT", json: { groupId: next } });
      setGroupId(next);
      toast.success(next ? "Company added to the group" : "Company removed from its group");
      await load();
    } catch (e) { fail(e, "Could not change the group"); } finally { setBusy(false); }
  };

  const createGroup = async () => {
    if (newGroup.trim().length < 2) return;
    setBusy(true);
    try {
      const g = await api<Group>("/api/super-admin/groups", { method: "POST", json: { name: newGroup.trim() } });
      setGroups((prev) => [...prev, g]);
      setNewGroup("");
      await setGroup(g.id);
    } catch (e) { fail(e, "Could not create the group"); setBusy(false); }
  };

  const grant = async () => {
    setBusy(true);
    try {
      await api(`/api/super-admin/companies/${companyId}/memberships`, { method: "POST", json: { email: email.trim(), role } });
      toast.success("Access granted");
      setEmail("");
      await load();
    } catch (e) { fail(e, "Could not grant access"); } finally { setBusy(false); }
  };

  const revoke = async (m: Membership) => {
    setBusy(true);
    try {
      await api(`/api/super-admin/companies/${companyId}/memberships/${m.id}`, { method: "DELETE" });
      setMembers((prev) => prev.filter((x) => x.id !== m.id));
      toast.success(`${m.name} no longer has access here`);
    } catch (e) { fail(e, "Could not revoke access"); } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Building2 className="size-4" />Group & cross-company access</CardTitle>
        <CardDescription>
          Sister companies share people: someone from another company in the same group can be given an HR or admin role here, with one login and a company switcher.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        <Field label="Group" htmlFor="ga-group">
          <div className="flex gap-2">
            <NativeSelect id="ga-group" className="flex-1" value={groupId ?? ""} disabled={busy} onChange={(e) => void setGroup(e.target.value || null)}>
              <option value="">No group (standalone)</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.companies.length})</option>)}
            </NativeSelect>
          </div>
        </Field>
        <div className="flex gap-2">
          <Input placeholder="New group name, e.g. Broaddcast" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
          <Button variant="outline" disabled={busy || newGroup.trim().length < 2} onClick={() => void createGroup()}><Plus className="size-4" />Create</Button>
        </div>

        {groupId ? (
          <>
            <div className="border-t border-border pt-4">
              <p className="mb-2 text-sm font-semibold">People from sister companies</p>
              {members.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody from a sister company has access here yet.</p>
              ) : (
                <ul className="space-y-2">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{m.name} <span className="font-normal text-muted-foreground">as {m.role === "COMPANY_ADMIN" ? "Admin" : "HR"}</span></p>
                        <p className="truncate text-xs text-muted-foreground">{m.email}{m.homeCompany ? ` - works at ${m.homeCompany}` : ""}</p>
                      </div>
                      <button type="button" aria-label={`Remove ${m.name}'s access`} disabled={busy} onClick={() => void revoke(m)} className="rounded-full p-1.5 text-muted-foreground hover:bg-danger-soft hover:text-danger">
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Input className="min-w-40 flex-1" type="email" placeholder="their sign-in email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <NativeSelect className="w-28" value={role} onChange={(e) => setRole(e.target.value as "HR" | "COMPANY_ADMIN")}>
                <option value="HR">HR</option>
                <option value="COMPANY_ADMIN">Admin</option>
              </NativeSelect>
              <Button disabled={busy || !email.includes("@")} onClick={() => void grant()}>Grant</Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Put this company into a group to share HR or admin people with its sister companies.</p>
        )}
      </CardContent>
    </Card>
  );
}
