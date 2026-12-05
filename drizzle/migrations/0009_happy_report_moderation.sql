ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE public.reports
  DROP CONSTRAINT IF EXISTS reports_review_note_length_check;
ALTER TABLE public.reports
  ADD CONSTRAINT reports_review_note_length_check CHECK (char_length(review_note) <= 500);

DROP POLICY IF EXISTS "Admins view reports" ON public.reports;
CREATE POLICY "Admins view reports"
  ON public.reports FOR SELECT TO authenticated
  USING (private.is_happy_admin());

DROP POLICY IF EXISTS "Admins review reports" ON public.reports;
CREATE POLICY "Admins review reports"
  ON public.reports FOR UPDATE TO authenticated
  USING (private.is_happy_admin())
  WITH CHECK (private.is_happy_admin());
