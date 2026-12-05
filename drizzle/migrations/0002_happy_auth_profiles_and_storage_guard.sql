-- Create a profile for every new Supabase Auth user and harden storage usage checks.
CREATE OR REPLACE FUNCTION public.handle_new_happy_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  generated_username text;
  generated_name text;
BEGIN
  generated_username := 'happy_' || left(replace(NEW.id::text, '-', ''), 12);
  generated_name := COALESCE(
    NULLIF(left(NEW.raw_user_meta_data->>'full_name', 40), ''),
    NULLIF(left(NEW.raw_user_meta_data->>'name', 40), ''),
    'HAPPY user'
  );
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (NEW.id, generated_username, generated_name)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_happy_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created_happy_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_happy_profile
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_happy_user();

CREATE OR REPLACE FUNCTION public.get_happy_video_storage_usage()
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
REVOKE ALL ON FUNCTION public.get_happy_video_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_happy_video_storage_usage() TO authenticated;
