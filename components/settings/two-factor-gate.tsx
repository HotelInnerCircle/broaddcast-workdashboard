"use client";

import { ShieldAlert } from "lucide-react";
import { TwoFactorCard } from "./two-factor-card";

/**
 * The wall an admin or HR without 2FA meets when their company requires it
 * (A-2fa). It replaces the whole dashboard rather than redirecting, so there is
 * no route to bookmark around it and no redirect loop to fall into - every page
 * is this page until the authenticator app is enrolled. Once the code verifies,
 * a full reload lets the server see totpEnabled and open the doors.
 */
export function TwoFactorGate() {
  return (
    <div className="mx-auto w-full max-w-lg space-y-5 py-6">
      <div className="rounded-2xl bg-warning-soft px-5 py-4 ring-1 ring-warning/30">
        <p className="flex items-center gap-2 font-display text-[17px]"><ShieldAlert className="size-5" />Set up two-factor authentication to continue</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          Your company requires admin and HR accounts to use an authenticator app, because these
          accounts can see salaries and change records. Set it up once below - it takes about a
          minute - and the dashboard opens.
        </p>
      </div>
      <TwoFactorCard initialEnabled={false} onEnabled={() => window.location.reload()} />
    </div>
  );
}
