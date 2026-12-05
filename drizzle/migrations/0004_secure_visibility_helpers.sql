-- Move visibility helpers out of the exposed public API schema.
-- RLS policies can still call them, but clients cannot invoke them through /rpc.

CREATE OR REPLACE FUNCTION private.is_blocked_by(_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.blocks b
    WHERE b.blocker_id = _owner
      AND b.blocked_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.can_view_profile(_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    _owner = (SELECT auth.uid())
    OR (
      NOT EXISTS (
        SELECT 1
        FROM public.blocks b
        WHERE b.blocker_id = _owner
          AND b.blocked_id = (SELECT auth.uid())
      )
      AND (
        NOT COALESCE(
          (SELECT p.is_private FROM public.profiles p WHERE p.id = _owner),
          true
        )
        OR EXISTS (
          SELECT 1
          FROM public.follows f
          WHERE f.follower_id = (SELECT auth.uid())
            AND f.following_id = _owner
            AND f.status = 'accepted'
        )
      )
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION private.is_blocked_by(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_view_profile(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_blocked_by(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.can_view_profile(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "Videos visible to allowed viewers" ON public.videos;
CREATE POLICY "Videos visible to allowed viewers"
  ON public.videos FOR SELECT TO anon, authenticated
  USING (private.can_view_profile(user_id));

DROP POLICY IF EXISTS "Users follow as themselves" ON public.follows;
CREATE POLICY "Users follow as themselves"
  ON public.follows FOR INSERT TO authenticated
  WITH CHECK (
    follower_id = (SELECT auth.uid())
    AND NOT private.is_blocked_by(following_id)
  );

DROP FUNCTION IF EXISTS public.can_view_profile(uuid);
DROP FUNCTION IF EXISTS public.is_blocked_by(uuid);
