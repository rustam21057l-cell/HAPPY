-- Keep the existing on_auth_user_created profile trigger.
-- Put the privileged aggregate query in a non-exposed schema and expose only an invoker wrapper.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.get_happy_video_storage_usage()
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  RETURN COALESCE((
    SELECT SUM(NULLIF(o.metadata->>'size', '')::bigint)
    FROM storage.objects o
    WHERE o.bucket_id = 'videos'
  ), 0)::bigint;
END;
$$;
REVOKE ALL ON FUNCTION private.get_happy_video_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_happy_video_storage_usage() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_happy_video_storage_usage()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, private
AS $$
  SELECT private.get_happy_video_storage_usage();
$$;
REVOKE ALL ON FUNCTION public.get_happy_video_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_happy_video_storage_usage() TO authenticated;
