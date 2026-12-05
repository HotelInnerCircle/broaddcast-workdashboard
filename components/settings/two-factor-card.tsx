"use client";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/ui/label";
import { api, ClientApiError } from "@/lib/api/client";

/**
 * Turning 2FA on is a three-beat conversation - password, secret, proof - and
 * the card walks it one beat at a time. The secret is shown once, here, and
 * never again: it is a credential, and the server will not read it back.
 */
export function TwoFactorCard({ initialEnabled, onEnabled }: { initialEnabled: boolean; onEnabled?: () => void }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauth: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown, fallback: string) => toast.error(e instanceof ClientApiError ? e.message : fallback);

  const start = async () => {
    setBusy(true);
    try {
      const res = await api<{ secret: string; otpauth: string }>("/api/me/totp", { method: "POST", json: { password } });
      setSetup(res);
      setPassword("");
    } catch (e) { fail(e, "Could not start the setup"); } finally { setBusy(false); }
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await api("/api/me/totp", { method: "PATCH", json: { code } });
      toast.success("Two-factor authentication is on");
      setEnabled(true);
      setSetup(null);
      setCode("");
      onEnabled?.();
    } catch (e) { fail(e, "Could not verify the code"); } finally { setBusy(false); }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await api("/api/me/totp", { method: "DELETE", json: { password } });
      toast.success("Two-factor authentication is off");
      setEnabled(false);
      setPassword("");
    } catch (e) { fail(e, "Could not turn it off"); } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />Two-factor authentication</CardTitle>
        <CardDescription>
          {enabled
            ? "On. Signing in asks for a code from your authenticator app as well as your password."
            : "Add a second lock: signing in will also need a 6-digit code from an authenticator app (Google Authenticator, Authy, 1Password...)."}
        </CardDescription>
      </CardHeader>

      {enabled ? (
        <>
          <CardContent>
            <Field label="Your password" htmlFor="tf-off-pw" hint="Confirm it is you before turning the second lock off.">
              <PasswordInput id="tf-off-pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button variant="outline" loading={busy} disabled={!password} onClick={() => void turnOff()}>Turn off</Button>
          </CardFooter>
        </>
      ) : setup ? (
        <>
          <CardContent className="space-y-4">
            <div className="rounded-2xl bg-muted/50 p-4 ring-1 ring-border">
              <p className="text-sm font-medium">1. Add this key to your authenticator app</p>
              <p className="mt-2 break-all rounded-xl bg-background px-3 py-2 font-mono text-sm tracking-wider ring-1 ring-border">{setup.secret}</p>
              <a href={setup.otpauth} className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">
                Or open it in an app on this device
              </a>
            </div>
            <Field label="2. Enter the code the app shows" htmlFor="tf-code" hint="This proves the app really has the key before the lock engages.">
              <Input id="tf-code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
          </CardContent>
          <CardFooter className="justify-between">
            <Button variant="ghost" disabled={busy} onClick={() => { setSetup(null); setCode(""); }}>Cancel</Button>
            <Button loading={busy} disabled={!/^\s*\d{6}\s*$/.test(code)} onClick={() => void confirm()}>Verify and turn on</Button>
          </CardFooter>
        </>
      ) : (
        <>
          <CardContent>
            <Field label="Your password" htmlFor="tf-on-pw" hint="Confirm it is you, then you will get a key to scan into the app.">
              <PasswordInput id="tf-on-pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button loading={busy} disabled={!password} onClick={() => void start()}>Set up</Button>
          </CardFooter>
        </>
      )}
    </Card>
  );
}
