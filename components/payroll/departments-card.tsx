"use client";
import { useEffect, useState } from "react";
import { Network, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, ClientApiError } from "@/lib/api/client";

/**
 * Departments, tended from the Payroll console (A152). A managed list for the
 * same reason designations are one: free-typed, "Marketing" and "marketing"
 * became two departments. Removing one does not touch anybody's record - the
 * name simply stops being offered when someone is edited.
 */
export function DepartmentsCard() {
  const [items, setItems] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ departments: string[] }>("/api/company/departments").then((r) => setItems(r.departments)).catch(() => {});
  }, []);

  const save = async (next: string[], okMsg: string) => {
    setSaving(true);
    try {
      const res = await api<{ departments: string[] }>("/api/company/departments", { method: "PUT", json: { departments: next } });
      setItems(res.departments);
      toast.success(okMsg);
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not save");
    } finally { setSaving(false); }
  };
  const add = (value: string) => {
    const v = value.trim();
    if (!v) return;
    if (items.some((d) => d.toLowerCase() === v.toLowerCase())) { toast.error(`"${v}" is already in the list`); return; }
    setDraft("");
    void save([...items, v], `Added "${v}"`);
  };
  const remove = (value: string) => void save(items.filter((d) => d !== value), `Removed "${value}"`);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Network className="size-5 text-primary" />Departments</CardTitle>
        <CardDescription>
          The departments people are placed in - picked from this list when you add or edit an employee,
          so the same department cannot be spelled three ways.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(draft); }}>
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a department, e.g. Marketing" maxLength={80} aria-label="New department" />
          <Button type="submit" loading={saving} disabled={!draft.trim()}><Plus />Add</Button>
        </form>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No departments yet. Add the first one above.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {items.map((d) => (
              <li key={d} className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft py-1 pl-3 pr-1.5 text-sm font-medium text-primary">
                {d}
                <button type="button" onClick={() => remove(d)} disabled={saving} className="rounded-full p-0.5 hover:bg-primary/15" aria-label={`Remove ${d}`}><X className="size-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
