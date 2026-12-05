"use client";
import { useState } from "react";
import { KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ClientApiError } from "@/lib/api/client";

/**
 * HR hands somebody a password (A149): the person who forgot theirs at the
 * gate, has no email on their phone, or never finished the invite. The field
 * is plain text on purpose - HR is about to read it out loud or write it on a
 * slip, and a masked box would only make them type it somewhere visible anyway.
 */
export function SetPasswordCard({ userId, userName }: { userId: string; userName: string }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // Letters + digits, no lookalikes (0/O, 1/l/I), so it survives being read aloud.
  const generate = () => {
    const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    setPassword(Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(""));
  };

  const save = async () => {
    setBusy(true);
    try {
      const res = await api<{ activated: boolean }>(`/api/employees/${userId}/password`, { method: "PUT", json: { password } });
      toast.success(res.activated
        ? `Password set and account activated. Share it with ${userName} securely.`
        : `Password set. Share it with ${userName} securely - they have been signed out everywhere.`);
      setPassword("");
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not set the password");
    } finally { setBusy(false); }
  };

  const valid = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" />Set a new password</CardTitle>
        <CardDescription>
          For when they are locked out or never finished the invite. They are signed out everywhere,
          emailed about the change, and you hand them the new password yourself.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Field label="New password" htmlFor="sp-pw" hint="At least 8 characters, with a letter and a number.">
          <div className="flex gap-2">
            <Input id="sp-pw" autoComplete="off" spellCheck={false} className="font-mono" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="button" variant="outline" onClick={generate} title="Generate a password"><RefreshCw />Generate</Button>
          </div>
        </Field>
      </CardContent>
      <CardFooter className="justify-end">
        <Button loading={busy} disabled={!valid} onClick={() => void save()}>Set password</Button>
      </CardFooter>
    </Card>
  );
}
