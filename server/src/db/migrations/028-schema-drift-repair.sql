-- ============================================================
-- Repair schema drift: columns the app queries that were only
-- ever added to schema.sql / schema-supabase.sql (which are not
-- re-applied to an existing database) and never to a migration.
--
-- Every statement is additive and idempotent.
-- ============================================================

-- Student groups + status history (referenced by the students list)
CREATE TABLE IF NOT EXISTS cohorts (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  start_date DATE,
  end_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('upcoming', 'active', 'completed')),
  display_order INT NOT NULL DEFAULT 0,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_statuses (
  id SERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (student_id, status_name)
);

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS student_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS cohort_id INT,
  ADD COLUMN IF NOT EXISTS comments TEXT,
  ADD COLUMN IF NOT EXISTS profile_image_url TEXT;

-- Attendance: per-class sessions + marking metadata
ALTER TABLE attendance_sessions
  ADD COLUMN IF NOT EXISTS class_number INT,
  ADD COLUMN IF NOT EXISTS class_mode VARCHAR(10),
  ADD COLUMN IF NOT EXISTS zoom_meeting_number TEXT,
  ADD COLUMN IF NOT EXISTS zoom_passcode TEXT,
  ADD COLUMN IF NOT EXISTS is_live BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS meet_link TEXT,
  ADD COLUMN IF NOT EXISTS secondary_lecturer_id INT,
  ADD COLUMN IF NOT EXISTS lecturer_notes TEXT,
  ADD COLUMN IF NOT EXISTS secondary_lecturer_name VARCHAR(255);

ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS marked_by VARCHAR(30),
  ADD COLUMN IF NOT EXISTS marked_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_students_cohort_id ON students(cohort_id);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_class_number ON attendance_sessions(course_id, class_number);
