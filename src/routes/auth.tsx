import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Вход — HAPPY" },
      { name: "description", content: "Войдите в HAPPY через Google." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const signInWithGoogle = async () => {
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (authError) {
      setError(authError.message);
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-6 bg-background px-6 py-10">
      <div>
        <h1 className="font-display text-4xl font-extrabold text-primary">HAPPY ☀️</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Вход в HAPPY доступен через Google. Один аккаунт, все твои видео и сообщения.
        </p>
      </div>
      <Button onClick={() => void signInWithGoogle()} disabled={busy} className="h-12 rounded-full font-semibold">
        {busy ? "Подключаем Google..." : "Продолжить с Google"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs leading-5 text-muted-foreground">
        Продолжая, ты подтверждаешь, что тебе исполнилось 13 лет и принимаешь правила HAPPY.
      </p>
      <Link to="/" className="text-sm text-muted-foreground">Назад в HAPPY</Link>
    </main>
  );
}
