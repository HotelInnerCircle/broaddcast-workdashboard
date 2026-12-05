"use client";

import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ClientApiError } from "@/lib/api/client";

/**
 * Require 2FA from the powerful accounts (A-2fa). The admin and HR can read
 * everybody's salaries and change everybody's records, so their password being
 * phished is a company-wide breach, not a personal one - which makes the second
 * lock the company's call, not each person's.
 */
export function Require2faSettings({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  const toggle = async (value: boolean) => {
    setOn(value);
    setBusy(true);
    try {
      await api("/api/admin/company", { method: "PATCH", json: { require2fa: value } });
      toast.success(value ? "Admins and HR must now set up two-factor authentication" : "Two-factor authentication is now optional");
    } catch (e) {
      setOn(!value); // put the switch back if it did not take
      toast.error(e instanceof ClientApiError ? e.message : "Could not save");
    } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldAlert className="size-4" />Require two-factor authentication</CardTitle>
        <CardDescription>
          Admin and HR accounts can see salaries and change records, so they are the accounts worth stealing.
          With this on, each of them must enrol an authenticator app before they can do anything else.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-4" disabled={busy} checked={on} onChange={(e) => void toggle(e.target.checked)} />
          <span className="text-[13.5px]">
            <span className="font-semibold">Admins and HR must use an authenticator app</span>
            <span className="block text-muted-foreground">Everyone else can still turn it on for themselves under Settings → Profile.</span>
          </span>
        </label>
        <p className="rounded-xl bg-muted/50 px-4 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
          Anyone it applies to who has not set it up yet - including you - will see only the setup screen
          on their next page load, until their authenticator app is enrolled. Nobody is signed out.
        </p>
      </CardContent>
    </Card>
  );
}
