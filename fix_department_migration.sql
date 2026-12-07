-- =============================================================
-- FIX: Add department_id support to apply_clearance RPC
-- Run this in Supabase SQL Editor after the main migration
-- =============================================================

-- Update apply_clearance to accept and store department_id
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
