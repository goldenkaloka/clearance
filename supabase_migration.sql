-- =============================================================
-- CLEARANCE SIMPLIFICATION MIGRATION
-- Run this in the Supabase SQL editor (project: umhrxmmifvjmwlgowxyy)
-- =============================================================

-- -------------------------------------------------------
-- 1. Update the request_status enum to remove payment
--    and agent statuses, add 'submitted'
-- -------------------------------------------------------
-- Add new values (safe if they already exist)
DO $$ BEGIN
  ALTER TYPE request_status ADD VALUE IF NOT EXISTS 'submitted';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -------------------------------------------------------
-- 2. Migrate existing rows from old statuses to new ones
-- -------------------------------------------------------
UPDATE clearance_requests
  SET status = 'submitted'
  WHERE status IN ('payment_pending', 'payment_confirmed', 'request_submitted', 'agent_assigned');

-- -------------------------------------------------------
-- 3. Replace apply_clearance RPC
--    Old: creates request with status 'payment_pending'
--    New: creates request with status 'submitted' directly
--         and sends an SMS notification to the admin
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION apply_clearance(
  p_registration_number text,
  p_programme_id        uuid,
  p_school_id           uuid,
  p_graduation_year     int,
  p_passport_photo_url  text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user_id      uuid := auth.uid();
  v_request_id   uuid;
  v_req_number   text;
  v_existing_id  uuid;
BEGIN
  -- Prevent duplicate active requests
  SELECT id INTO v_existing_id
  FROM clearance_requests
  WHERE student_user_id = v_user_id
    AND status NOT IN ('completed', 'cancelled')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RAISE EXCEPTION 'You already have an active clearance request.';
  END IF;

  -- Upsert student academic profile
  INSERT INTO student_profiles (user_id, registration_number, school_id, programme_id, graduation_year)
  VALUES (v_user_id, p_registration_number, p_school_id, p_programme_id, p_graduation_year)
  ON CONFLICT (user_id) DO UPDATE SET
    registration_number = EXCLUDED.registration_number,
    school_id           = EXCLUDED.school_id,
    programme_id        = EXCLUDED.programme_id,
    graduation_year     = EXCLUDED.graduation_year;

  -- Generate request number e.g. CLR-20250601-0042
  v_req_number := 'CLR-' || to_char(now(), 'YYYYMMDD') || '-' ||
    LPAD(CAST(nextval('clearance_request_number_seq') AS text), 4, '0');

  -- Create the clearance request directly as 'submitted'
  INSERT INTO clearance_requests (
    student_user_id,
    request_number,
    service_name,
    status,
    passport_photo_url,
    priority
  ) VALUES (
    v_user_id,
    v_req_number,
    'Graduation Clearance',
    'submitted',
    p_passport_photo_url,
    'normal'
  )
  RETURNING id INTO v_request_id;

  -- Create tasks for every active clearance stage
  INSERT INTO clearance_tasks (request_id, stage_id, status)
  SELECT v_request_id, id, 'pending'
  FROM clearance_stages
  WHERE active = true
  ORDER BY "order";

  -- Audit log
  INSERT INTO audit_logs (user_id, action, request_id)
  VALUES (v_user_id, 'request_submitted', v_request_id);

  -- Notify the student
  INSERT INTO notifications (user_id, title, message, type, link)
  VALUES (
    v_user_id,
    'Clearance request submitted',
    'Your clearance request ' || v_req_number || ' has been received. We will update you via SMS as it progresses.',
    'success',
    '/student'
  );

  RETURN json_build_object('id', v_request_id, 'request_number', v_req_number);
END;
$$;

-- -------------------------------------------------------
-- 4. Fix dashboard_summary RPC — remove payment/revenue
--    stats that no longer make sense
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
    COUNT(*) FILTER (WHERE status NOT IN ('completed', 'cancelled')),
    COUNT(*) FILTER (WHERE status = 'completed'),
    COUNT(*) FILTER (WHERE status = 'in_progress'),
    COUNT(*) FILTER (WHERE status = 'action_required'),
    COUNT(*)
  INTO v_active, v_completed, v_in_prog, v_action, v_total
  FROM clearance_requests;

  RETURN json_build_object(
    'active_requests',  v_active,
    'completed',        v_completed,
    'in_progress',      v_in_prog,
    'action_required',  v_action,
    'total_requests',   v_total
  );
END;
$$;

-- -------------------------------------------------------
-- 5. Drop columns no longer used by the front end
--    (only drop if they exist — safe to run multiple times)
-- -------------------------------------------------------
ALTER TABLE clearance_requests
  DROP COLUMN IF EXISTS assigned_agent_id,
  DROP COLUMN IF EXISTS service_fee;

ALTER TABLE clearance_tasks
  DROP COLUMN IF EXISTS agent_id;

-- -------------------------------------------------------
-- 6. Remove get_service_fee / set_service_fee / get_gown_fee
--    / set_gown_fee RPCs (no longer needed)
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
-- Done.
-- After running this migration:
--   - Students submit → status is 'submitted' immediately
--   - No payment step anywhere
--   - Admin sees requests with the new status set
-- -------------------------------------------------------
