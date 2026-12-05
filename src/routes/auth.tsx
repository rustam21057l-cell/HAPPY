import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { signInSchema, signUpSchema } from "@/lib/validation";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — HAPPY" },
      { name: "description", content: "Sign in or create your HAPPY account." },
      { property: "og:title", content: "Sign in — HAPPY" },
      { property: "og:description", content: "Sign in or create your HAPPY account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === "in") {
      const parsed = signInSchema.safeParse({ email, password });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form");
      setBusy(true);
      const { error: err } = await supabase.auth.signInWithPassword(parsed.data);
      setBusy(false);
      if (err) return setError(err.message);
      toast("Welcome back");
      void navigate({ to: "/" });
      return;
    }
    const parsed = signUpSchema.safeParse({ email, password, username, ageConfirmed });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form");
    setBusy(true);
    const { error: err } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { username: parsed.data.username },
      },
    });
    setBusy(false);
    if (err) return setError(err.message);
    setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-6 bg-background px-6 py-10">
      <div>
        <h1 className="font-display text-4xl font-extrabold text-primary">HAPPY</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === "in" ? "Sign in to like, follow and post." : "Create your account. You must be 13 or older."}
        </p>
      </div>
      {sent ? (
        <p role="status" className="rounded-2xl bg-card p-4 text-sm">
          Check your email and open the confirmation link to finish signing up.
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === "up" && (
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {mode === "up" && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} />
              I am 13 or older
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy} className="h-11 rounded-full font-semibold">
            {mode === "in" ? "Sign in" : "Create account"}
          </Button>
        </form>
      )}
      <button
        type="button"
        className="text-sm text-muted-foreground underline underline-offset-4"
        onClick={() => {
          setMode(mode === "in" ? "up" : "in");
          setError(null);
          setSent(false);
        }}
      >
        {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
      <Link to="/" className="text-sm text-muted-foreground">
        Back to HAPPY
      </Link>
    </main>
  );
}