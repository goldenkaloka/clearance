-- =============================================================
-- CLEARANCE SIMPLIFICATION MIGRATION
-- Run this in the Supabase SQL editor (project: umhrxmmifvjmwlgowxyy)
-- Run once — safe to re-run (uses IF NOT EXISTS / OR REPLACE)
-- =============================================================

-- -------------------------------------------------------
-- 1. Add new request_status values
-- -------------------------------------------------------
DO $$ BEGIN
  ALTER TYPE request_status ADD VALUE IF NOT EXISTS 'submitted';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -------------------------------------------------------
-- 2. Add library_receipt_url column
-- -------------------------------------------------------
ALTER TABLE clearance_requests
  ADD COLUMN IF NOT EXISTS library_receipt_url text;

-- -------------------------------------------------------
-- 3. Migrate old status values → submitted
-- -------------------------------------------------------
UPDATE clearance_requests
  SET status = 'submitted'
  WHERE status IN (
    'payment_pending','payment_confirmed',
    'request_submitted','agent_assigned'
  );

-- -------------------------------------------------------
-- 4. Drop old unused columns
-- -------------------------------------------------------
ALTER TABLE clearance_requests
  DROP COLUMN IF EXISTS assigned_agent_id,
  DROP COLUMN IF EXISTS service_fee;

ALTER TABLE clearance_tasks
  DROP COLUMN IF EXISTS agent_id;

-- -------------------------------------------------------
-- 5. Replace apply_clearance RPC
--    - status = 'submitted' directly (no payment step)
--    - accepts library_receipt_url AND department_id
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION apply_clearance(
  p_registration_number  text,
  p_programme_id         uuid,
  p_school_id            uuid,
  p_department_id        uuid DEFAULT NULL,
  p_graduation_year      int,
  p_passport_photo_url   text,
  p_library_receipt_url  text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user_id     uuid := auth.uid();
  v_request_id  uuid;
  v_req_number  text;
  v_existing_id uuid;
BEGIN
  -- Block duplicate active requests
  SELECT id INTO v_existing_id
  FROM clearance_requests
  WHERE student_user_id = v_user_id
    AND status NOT IN ('completed', 'cancelled')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RAISE EXCEPTION 'You already have an active clearance request.';
  END IF;

  -- Upsert student academic profile WITH department_id
  INSERT INTO student_profiles (
    user_id, registration_number, school_id, department_id, programme_id, graduation_year
  )
  VALUES (
    v_user_id, p_registration_number, p_school_id, p_department_id, p_programme_id, p_graduation_year
  )
  ON CONFLICT (user_id) DO UPDATE SET
    registration_number = EXCLUDED.registration_number,
    school_id           = EXCLUDED.school_id,
    department_id       = EXCLUDED.department_id,
    programme_id        = EXCLUDED.programme_id,
    graduation_year     = EXCLUDED.graduation_year;

  -- Generate request number e.g. CLR-20250601-0042
  v_req_number := 'CLR-' || to_char(now(), 'YYYYMMDD') || '-' ||
    LPAD(CAST(nextval('clearance_request_number_seq') AS text), 4, '0');

  -- Create request as 'submitted'
  INSERT INTO clearance_requests (
    student_user_id,
    request_number,
    service_name,
    status,
    passport_photo_url,
    library_receipt_url,
    priority
  ) VALUES (
    v_user_id,
    v_req_number,
    'Graduation Clearance',
    'submitted',
    p_passport_photo_url,
    p_library_receipt_url,
    'normal'
  )
  RETURNING id INTO v_request_id;

  -- Create tasks for every active stage
  INSERT INTO clearance_tasks (request_id, stage_id, status)
  SELECT v_request_id, id, 'pending'
  FROM clearance_stages
  WHERE active = true
  ORDER BY "order";

  -- Audit log
  INSERT INTO audit_logs (user_id, action, request_id)
  VALUES (v_user_id, 'request_submitted', v_request_id);

  -- Notify student
  INSERT INTO notifications (user_id, title, message, type, link)
  VALUES (
    v_user_id,
    'Clearance request submitted',
    'Your clearance request ' || v_req_number ||
      ' has been received. We will update you via SMS as it progresses.',
    'success',
    '/student'
  );

  RETURN json_build_object(
    'id',             v_request_id,
    'request_number', v_req_number
  );
END;
$$;

-- -------------------------------------------------------
-- 6. Replace dashboard_summary — no payment/revenue stats
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION dashboard_summary()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_active    int;
  v_completed int;
  v_in_prog   int;
  v_action    int;
  v_total     int;
BEGIN
  SELECT
    COUNT(*) FILTER (WHERE status NOT IN ('completed','cancelled')),
    COUNT(*) FILTER (WHERE status = 'completed'),
    COUNT(*) FILTER (WHERE status = 'in_progress'),
    COUNT(*) FILTER (WHERE status = 'action_required'),
    COUNT(*)
  INTO v_active, v_completed, v_in_prog, v_action, v_total
  FROM clearance_requests;

  RETURN json_build_object(
    'active_requests', v_active,
    'completed',       v_completed,
    'in_progress',     v_in_prog,
    'action_required', v_action,
    'total_requests',  v_total
  );
END;
$$;

-- -------------------------------------------------------
-- 7. Drop functions no longer used
-- -------------------------------------------------------
DROP FUNCTION IF EXISTS get_service_fee();
DROP FUNCTION IF EXISTS set_service_fee(numeric);
DROP FUNCTION IF EXISTS get_gown_fee();
DROP FUNCTION IF EXISTS set_gown_fee(numeric);
DROP FUNCTION IF EXISTS assign_agent(uuid, uuid);
DROP FUNCTION IF EXISTS assign_gown_agent(uuid, uuid);
DROP FUNCTION IF EXISTS mark_gown_ready(uuid);
DROP FUNCTION IF EXISTS mark_gown_collected(uuid);
DROP FUNCTION IF EXISTS order_gown(text, date, text, text);

-- -------------------------------------------------------
-- 8. Storage bucket policy — ensure student-documents
--    allows authenticated uploads (run if not set)
-- -------------------------------------------------------
-- Check in Dashboard > Storage > student-documents > Policies
-- Authenticated users should be able to INSERT into their own folder.
-- Example RLS policy (run only if bucket exists):
/*
CREATE POLICY "Students upload own documents"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'student-documents' AND
  (storage.foldername(name))[1] = auth.uid()::text
);
*/

-- -------------------------------------------------------
-- 9. Let a student attach or replace the library receipt
--    from their dashboard at any time (receipt is optional
--    at submission, so this is how late uploads are saved).
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION attach_library_receipt(
  p_request_id  uuid,
  p_receipt_url text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF p_receipt_url IS NULL OR length(trim(p_receipt_url)) = 0 THEN
    RAISE EXCEPTION 'Receipt URL is required.';
  END IF;

  UPDATE clearance_requests
     SET library_receipt_url = p_receipt_url,
         updated_at          = now()
   WHERE id = p_request_id
     AND student_user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found.';
  END IF;

  INSERT INTO audit_logs (user_id, action, request_id)
  VALUES (v_user_id, 'library_receipt_uploaded', p_request_id);

  INSERT INTO notifications (user_id, title, message, type, link)
  VALUES (
    v_user_id,
    'Library receipt received',
    'Your library clearance receipt has been attached to your request.',
    'success',
    '/student'
  );
END;
$$;

-- =============================================================
-- DONE. After running:
--   1. Students submit with passport (library receipt is optional)
--   2. Students can upload/replace the receipt from the dashboard
--   3. Admin sees receipt link in request detail
--   4. WhatsApp share includes receipt link + sends file
--   5. No payment step anywhere in the flow
-- =============================================================
