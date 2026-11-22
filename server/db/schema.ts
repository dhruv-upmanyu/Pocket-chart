/**
 * Database schema as ordered migrations.
 * Never edit a migration that has been deployed: add a new one at the end.
 */
export const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'initial schema',
    sql: `
CREATE TABLE users (
  id            text PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('Administrator', 'Doctor')),
  status        text NOT NULL CHECK (status IN ('pending', 'active', 'disabled')),
  password_hash text,
  department    text NOT NULL DEFAULT '',
  specialty     text NOT NULL DEFAULT '',
  qualification text NOT NULL DEFAULT '',
  experience    integer,
  is_demo       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

-- Only hashes of session and reset tokens are stored
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  id         text NOT NULL UNIQUE,
  user_id    text NOT NULL REFERENCES users ON DELETE CASCADE,
  device     text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE password_tokens (
  token_hash text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE SEQUENCE patient_number START 10047;

CREATE TABLE patients (
  id                text PRIMARY KEY,
  name              text NOT NULL,
  dob               text NOT NULL,
  gender            text NOT NULL,
  blood_type        text NOT NULL,
  department        text NOT NULL DEFAULT '',
  status            text NOT NULL CHECK (status IN ('Active', 'Review Needed', 'Archived')),
  doctor_id         text REFERENCES users ON DELETE SET NULL,
  phone             text NOT NULL DEFAULT '',
  email             text NOT NULL DEFAULT '',
  emergency_contact text NOT NULL DEFAULT '',
  is_demo           boolean NOT NULL DEFAULT false,
  version           integer NOT NULL DEFAULT 1,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX patients_doctor ON patients (doctor_id);

CREATE TABLE charts (
  id            text PRIMARY KEY,
  patient_id    text NOT NULL REFERENCES patients ON DELETE CASCADE,
  author_id     text REFERENCES users ON DELETE SET NULL,
  author_name   text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  version       integer NOT NULL DEFAULT 1,
  data          jsonb NOT NULL,
  ai_confidence jsonb NOT NULL DEFAULT '{}',
  cleared       jsonb NOT NULL DEFAULT '[]',
  consultation  jsonb,
  transcript    text NOT NULL DEFAULT ''
);
CREATE INDEX charts_patient ON charts (patient_id);

-- A chart is never overwritten without keeping what it said before
CREATE TABLE chart_revisions (
  chart_id      text NOT NULL REFERENCES charts ON DELETE CASCADE,
  version       integer NOT NULL,
  data          jsonb NOT NULL,
  ai_confidence jsonb NOT NULL,
  replaced_at   timestamptz NOT NULL DEFAULT now(),
  replaced_by   text NOT NULL,
  PRIMARY KEY (chart_id, version)
);

CREATE TABLE files (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  mime       text NOT NULL,
  size       integer NOT NULL,
  bytes      bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id          text PRIMARY KEY,
  patient_id  text NOT NULL REFERENCES patients ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('lab', 'imaging')),
  meta        jsonb NOT NULL,
  file_id     text UNIQUE REFERENCES files,
  uploaded_by text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 1
);
CREATE INDEX documents_patient ON documents (patient_id);

CREATE FUNCTION remove_document_file() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM files WHERE id = OLD.file_id;
  RETURN NULL;
END $$;
CREATE TRIGGER documents_remove_file AFTER DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION remove_document_file();

CREATE TABLE appointments (
  id         text PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients ON DELETE CASCADE,
  doctor_id  text REFERENCES users ON DELETE SET NULL,
  starts_at  timestamptz NOT NULL,
  minutes    integer NOT NULL CHECK (minutes BETWEEN 5 AND 480),
  type       text NOT NULL,
  mode       text NOT NULL CHECK (mode IN ('Video', 'In person')),
  status     text NOT NULL CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
  notes      text NOT NULL DEFAULT '',
  version    integer NOT NULL DEFAULT 1
);
CREATE INDEX appointments_doctor_time ON appointments (doctor_id, starts_at);
CREATE INDEX appointments_patient ON appointments (patient_id);

CREATE TABLE drafts (
  user_id    text NOT NULL REFERENCES users ON DELETE CASCADE,
  patient_id text NOT NULL REFERENCES patients ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('chart', 'record')),
  data       jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, patient_id, kind)
);

CREATE TABLE consult_rooms (
  id         text PRIMARY KEY,
  secret     text NOT NULL,
  patient_id text NOT NULL REFERENCES patients ON DELETE CASCADE,
  doctor_id  text NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at   timestamptz
);
CREATE INDEX consult_rooms_owner ON consult_rooms (doctor_id, patient_id);

CREATE TABLE notifications (
  id         text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users ON DELETE CASCADE,
  type       text NOT NULL,
  message    text NOT NULL,
  patient_id text REFERENCES patients ON DELETE CASCADE,
  is_read    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);

-- No foreign keys: the log outlives the people and patients it mentions
CREATE TABLE activities (
  id          text PRIMARY KEY,
  type        text NOT NULL,
  description text NOT NULL,
  user_id     text NOT NULL DEFAULT '',
  user_name   text NOT NULL,
  patient_id  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_time ON activities (created_at DESC);
CREATE INDEX activities_patient ON activities (patient_id, created_at DESC);
CREATE INDEX activities_user ON activities (user_id, created_at DESC);

CREATE FUNCTION activities_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'the activity log is append-only';
END $$;
CREATE TRIGGER activities_no_change BEFORE UPDATE OR DELETE ON activities
  FOR EACH ROW EXECUTE FUNCTION activities_append_only();
`
  }
];
