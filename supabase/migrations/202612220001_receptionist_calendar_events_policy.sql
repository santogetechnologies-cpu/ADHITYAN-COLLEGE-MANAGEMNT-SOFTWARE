DROP POLICY IF EXISTS "Receptionists can insert notices" ON public.calendar_events;

CREATE POLICY "Receptionists can insert notices"
ON public.calendar_events
FOR INSERT
TO authenticated
WITH CHECK (
  public.get_current_user_role() = 'receptionist'::text
);
