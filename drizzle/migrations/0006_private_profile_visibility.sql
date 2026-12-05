-- Private profiles are visible only to their owner and accepted followers.
-- Blocking is mutual for visibility and follow requests.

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
    WHERE (b.blocker_id = _owner AND b.blocked_id = (SELECT auth.uid()))
       OR (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = _owner)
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
        WHERE (b.blocker_id = _owner AND b.blocked_id = (SELECT auth.uid()))
           OR (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = _owner)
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

DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Profiles are viewable by allowed viewers" ON public.profiles;
CREATE POLICY "Profiles are viewable by allowed viewers"
  ON public.profiles FOR SELECT TO anon, authenticated
  USING (private.can_view_profile(id));
