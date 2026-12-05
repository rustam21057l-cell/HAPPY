-- Merge report SELECT policies to avoid duplicate permissive policy evaluation.
DROP POLICY IF EXISTS "Users and admins view reports" ON public.reports;
DROP POLICY IF EXISTS "Admins view reports" ON public.reports;
DROP POLICY IF EXISTS "Users see own reports" ON public.reports;
CREATE POLICY "Users and admins view reports"
  ON public.reports FOR SELECT TO authenticated
  USING (reporter_id = (SELECT auth.uid()) OR private.is_happy_admin());
