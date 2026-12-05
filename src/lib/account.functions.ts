import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Permanently deletes the caller's own account, videos and files. The user id comes only from the verified session. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: files } = await supabaseAdmin.storage.from("videos").list(userId, { limit: 1000 });
    if (files && files.length > 0) {
      await supabaseAdmin.storage.from("videos").remove(files.map((f) => `${userId}/${f.name}`));
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      console.error("Account deletion failed", error.message);
      return { ok: false as const, error: "We couldn't delete your account. Please try again." };
    }
    return { ok: true as const };
  });