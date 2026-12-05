ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.video_upload_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (char_length(file_name) <= 255),
  mime_type text NOT NULL CHECK (char_length(mime_type) <= 120),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note text NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 500),
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS video_upload_requests_user_created_idx
  ON public.video_upload_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS video_upload_requests_status_created_idx
  ON public.video_upload_requests (status, created_at ASC);

GRANT SELECT, INSERT ON public.video_upload_requests TO authenticated;
GRANT UPDATE (status, review_note, reviewer_id, reviewed_at) ON public.video_upload_requests TO authenticated;
GRANT ALL ON public.video_upload_requests TO service_role;
ALTER TABLE public.video_upload_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users create own upload requests"
  ON public.video_upload_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

CREATE POLICY "Users see own upload requests or admins see all"
  ON public.video_upload_requests FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin)
  );

CREATE POLICY "Admins review upload requests"
  ON public.video_upload_requests FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin));

CREATE OR REPLACE FUNCTION public.get_happy_video_storage_usage()
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage
AS $$
  SELECT COALESCE(SUM(NULLIF(o.metadata->>'size', '')::bigint), 0)::bigint
  FROM storage.objects o
  WHERE o.bucket_id = 'videos'
$$;
REVOKE ALL ON FUNCTION public.get_happy_video_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_happy_video_storage_usage() TO authenticated;
