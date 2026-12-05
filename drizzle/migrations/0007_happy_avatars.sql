-- Small public avatar images with per-user upload/delete permissions.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_path text;
GRANT SELECT (avatar_path) ON public.profiles TO anon, authenticated;
GRANT UPDATE (avatar_path) ON public.profiles TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "HAPPY avatar images are public" ON storage.objects;
CREATE POLICY "HAPPY avatar images are public"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users upload own HAPPY avatar" ON storage.objects;
CREATE POLICY "Users upload own HAPPY avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "Users update own HAPPY avatar" ON storage.objects;
CREATE POLICY "Users update own HAPPY avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "Users delete own HAPPY avatar" ON storage.objects;
CREATE POLICY "Users delete own HAPPY avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
