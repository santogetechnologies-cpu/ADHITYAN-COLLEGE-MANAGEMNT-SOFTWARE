-- Ensure the GOVERNMENT admission route does not require an entrance test
-- while leaving all other admission routes unchanged.
UPDATE public.admission_routes
SET requires_entrance = false
WHERE code = 'GOVERNMENT'
  AND requires_entrance IS DISTINCT FROM false;
