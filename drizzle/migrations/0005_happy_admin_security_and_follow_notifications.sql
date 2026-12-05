-- Harden profile permissions, protect the admin flag, and notify both sides of follow requests.
-- Also normalize auth.uid() calls in RLS policies to avoid per-row re-evaluation.

CREATE OR REPLACE FUNCTION private.is_happy_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((
    SELECT p.is_admin
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
  ), false);
$$;
REVOKE ALL ON FUNCTION private.is_happy_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_happy_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_happy_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, private
AS $$
  SELECT private.is_happy_admin();
$$;
REVOKE ALL ON FUNCTION public.is_happy_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_happy_admin() TO authenticated;

DROP POLICY IF EXISTS "Admins review upload requests" ON public.video_upload_requests;
CREATE POLICY "Admins review upload requests"
  ON public.video_upload_requests FOR UPDATE TO authenticated
  USING (private.is_happy_admin())
  WITH CHECK (private.is_happy_admin());

DROP POLICY IF EXISTS "Users see own upload requests or admins see all" ON public.video_upload_requests;
CREATE POLICY "Users see own upload requests or admins see all"
  ON public.video_upload_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.is_happy_admin());

-- Do not expose the admin bit or allow users to promote themselves.
REVOKE SELECT ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, username, display_name, bio, avatar_hue, is_private, created_at)
  ON public.profiles TO anon, authenticated;
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (username, display_name, bio, avatar_hue, is_private)
  ON public.profiles TO authenticated;

-- Private-account follow requests notify the owner; approval notifies the follower.
CREATE OR REPLACE FUNCTION public.on_follow_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, actor_id, type)
    VALUES (
      NEW.following_id,
      NEW.follower_id,
      CASE WHEN NEW.status = 'pending' THEN 'follow_request' ELSE 'follow' END
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    INSERT INTO public.notifications (user_id, actor_id, type)
    VALUES (NEW.follower_id, NEW.following_id, 'follow');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS follows_notify ON public.follows;
CREATE TRIGGER follows_notify
  AFTER INSERT OR UPDATE OF status ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.on_follow_created();

DO $$
DECLARE
  pol record;
  q text;
  wc text;
  stmt text;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        (qual ILIKE '%auth.uid()%' AND qual NOT ILIKE '%select auth.uid()%')
        OR
        (with_check ILIKE '%auth.uid()%' AND with_check NOT ILIKE '%select auth.uid()%')
      )
  LOOP
    q := CASE WHEN pol.qual IS NULL THEN NULL
      ELSE replace(pol.qual, 'auth.uid()', '( SELECT auth.uid() )') END;
    wc := CASE WHEN pol.with_check IS NULL THEN NULL
      ELSE replace(pol.with_check, 'auth.uid()', '( SELECT auth.uid() )') END;
    stmt := format('ALTER POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    IF q IS NOT NULL THEN stmt := stmt || format(' USING (%s)', q); END IF;
    IF wc IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', wc); END IF;
    EXECUTE stmt;
  END LOOP;
END $$;

-- Trigger functions are not public RPC endpoints.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_block_created() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_comment_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_follow_created() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_like_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_follow_status() FROM PUBLIC, anon, authenticated;
