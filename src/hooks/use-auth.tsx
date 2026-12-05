import type { User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import { fetchProfileById } from "@/lib/api";
import type { Creator } from "@/lib/types";

type AuthValue = {
  user: User | null;
  /** False until the saved session has been read in the browser. */
  ready: boolean;
  profile: Creator | null;
};

const AuthContext = createContext<AuthValue>({ user: null, ready: false, profile: null });

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The single auth listener for the app.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUser((prev) => (prev?.id === session?.user.id ? prev : (session?.user ?? null)));
      setReady(true);
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      setUser((prev) => (prev?.id === s.session?.user.id ? prev : (s.session?.user ?? null)));
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  const userId = user?.id;
  const profileQuery = useQuery({
    queryKey: ["profile", "id", userId],
    queryFn: () => fetchProfileById(userId as string),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  const value = useMemo<AuthValue>(
    () => ({ user, ready, profile: user ? (profileQuery.data ?? null) : null }),
    [user, ready, profileQuery.data],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}