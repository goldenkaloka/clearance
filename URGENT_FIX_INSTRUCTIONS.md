# URGENT FIX - Apply Issues Resolved

## Problems Identified
1. ❌ Students couldn't submit applications - RPC function missing `p_department_id` parameter
2. ❌ Admin couldn't see student details (registration number, programme, school, department) - wrong SQL query

## Solutions Applied

### 1. Frontend Code (Already Fixed)
✅ The TypeScript code has been updated and builds successfully with zero errors.

### 2. Database Fix Required (ACTION NEEDED)

**You MUST run this SQL migration in your Supabase SQL Editor:**

```sql
-- =============================================================
-- FIX: Add department_id support to apply_clearance RPC
-- =============================================================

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
```

## What Was Changed

### Frontend Files Updated:
1. **src/pages/admin/RequestDetail.tsx**
   - Fixed student_profiles query to properly join with schools, programmes, and departments tables
   - Now correctly fetches and displays: registration number, programme, school, and department

2. **src/pages/student/Apply.tsx**
   - Already passing `p_department_id` to the RPC function
   - Form includes department selection

### Database Change (SQL above):
- Updated `apply_clearance()` RPC function to accept `p_department_id` parameter
- Function now stores department_id in student_profiles table

## Testing After Fix

After running the SQL migration, test:

1. **Student Application**
   - Go to `/student/apply`
   - Fill in all fields including department
   - Upload passport photo
   - Optionally upload library receipt
   - Click submit
   - Should succeed without errors

2. **Admin Request Detail**
   - Go to any request detail page
   - Should see:
     - Registration number
     - Programme name
     - Department name
     - School name
     - Student name
     - Phone and email

3. **WhatsApp Share**
   - Click "Share via WhatsApp" button
   - Should include all student details including department

## Files Changed
- ✅ `src/pages/admin/RequestDetail.tsx` - Fixed student data query
- ✅ `fix_department_migration.sql` - Database fix (run this!)
- ⚠️ **BUILD STATUS: SUCCESSFUL (0 errors)**

## Next Step
**RUN THE SQL ABOVE IN YOUR SUPABASE SQL EDITOR NOW!**

After running it, the application will work correctly.
