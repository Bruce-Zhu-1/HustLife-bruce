-- ============================================================================
-- HustLife (华中大·校脉) — Supabase PostgreSQL 生产建表脚本
-- 使用方式：注册 Supabase 后进入 SQL Editor，粘贴本脚本一键执行即可完成全库初始化
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  student_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  college TEXT NOT NULL,
  major TEXT NOT NULL,
  dorm_area TEXT NOT NULL DEFAULT '韵苑',
  avatar_color TEXT NOT NULL DEFAULT '#004C97',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_dashboard_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  cards_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'system',
  read BOOLEAN NOT NULL DEFAULT FALSE,
  link TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS map_nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  aliases_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  category TEXT NOT NULL,
  zone TEXT NOT NULL,
  x DOUBLE PRECISION NOT NULL,
  y DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL,
  open_hours TEXT NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS map_edges (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  distance_meters DOUBLE PRECISION NOT NULL,
  sheltered BOOLEAN NOT NULL DEFAULT TRUE,
  steep_slope BOOLEAN NOT NULL DEFAULT FALSE,
  road_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  college TEXT NOT NULL,
  credits DOUBLE PRECISION NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS course_sections (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher TEXT NOT NULL,
  day_of_week INTEGER NOT NULL,
  start_slot INTEGER NOT NULL,
  end_slot INTEGER NOT NULL,
  week_mask INTEGER NOT NULL,
  weeks_text TEXT NOT NULL,
  building_id TEXT NOT NULL REFERENCES map_nodes(id),
  building_name TEXT NOT NULL,
  room_code TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 120,
  enrolled_count INTEGER NOT NULL DEFAULT 80,
  color TEXT NOT NULL DEFAULT '#004C97'
);

CREATE TABLE IF NOT EXISTS user_enrollments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section_id TEXT NOT NULL REFERENCES course_sections(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, section_id)
);

CREATE TABLE IF NOT EXISTS course_reviews (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_display TEXT NOT NULL,
  rating DOUBLE PRECISION NOT NULL,
  workload DOUBLE PRECISION NOT NULL,
  grading DOUBLE PRECISION NOT NULL,
  semester TEXT NOT NULL,
  comment TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academic_deadlines (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  course_code TEXT,
  category TEXT NOT NULL DEFAULT 'assignment',
  due_at TEXT NOT NULL,
  location TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grade_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_code TEXT NOT NULL,
  course_name TEXT NOT NULL,
  credits DOUBLE PRECISION NOT NULL,
  score DOUBLE PRECISION NOT NULL,
  semester TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  building_id TEXT NOT NULL REFERENCES map_nodes(id),
  building_name TEXT NOT NULL,
  floor TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  equipment_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  room_type TEXT NOT NULL DEFAULT 'seminar'
);

CREATE TABLE IF NOT EXISTS room_bookings (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES study_rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_date TEXT NOT NULL,
  start_slot INTEGER NOT NULL,
  end_slot INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  attendees_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  check_in_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL,
  building_id TEXT NOT NULL REFERENCES map_nodes(id),
  crowd_level INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT '营业中',
  open_hours TEXT NOT NULL,
  signature_dishes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.6
);

CREATE TABLE IF NOT EXISTS canteen_menus (
  id TEXT PRIMARY KEY,
  canteen_id TEXT NOT NULL REFERENCES canteens(id) ON DELETE CASCADE,
  stall_name TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  meal_period TEXT NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  likes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS campus_cards (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  card_no TEXT UNIQUE NOT NULL,
  balance DOUBLE PRECISION NOT NULL DEFAULT 186.5,
  status TEXT NOT NULL DEFAULT '正常'
);

CREATE TABLE IF NOT EXISTS card_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant TEXT NOT NULL,
  category TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  balance_after DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dorm_utilities (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  dorm_building TEXT NOT NULL,
  room_no TEXT NOT NULL,
  electricity_kwh DOUBLE PRECISION NOT NULL,
  water_ton DOUBLE PRECISION NOT NULL,
  balance_yuan DOUBLE PRECISION NOT NULL,
  daily_avg_kwh DOUBLE PRECISION NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shuttle_routes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stops_json JSONB NOT NULL,
  first_bus TEXT NOT NULL,
  last_bus TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL,
  fare TEXT NOT NULL DEFAULT '1元 / 校园卡',
  active_status TEXT NOT NULL DEFAULT '正常运行'
);

CREATE TABLE IF NOT EXISTS empty_classrooms (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES map_nodes(id),
  building_name TEXT NOT NULL,
  room_code TEXT NOT NULL,
  seats INTEGER NOT NULL,
  has_ac BOOLEAN NOT NULL DEFAULT TRUE,
  has_outlets BOOLEAN NOT NULL DEFAULT TRUE,
  free_slots_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS laundry_machines (
  id TEXT PRIMARY KEY,
  dorm_area TEXT NOT NULL,
  building TEXT NOT NULL,
  machine_no TEXT NOT NULL,
  status TEXT NOT NULL,
  remaining_minutes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS treehole_posts (
  id BIGSERIAL PRIMARY KEY,
  anon_hash TEXT NOT NULL,
  author_display TEXT NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT TRUE,
  tag TEXT NOT NULL,
  content TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treehole_comments (
  id TEXT PRIMARY KEY,
  post_id BIGINT NOT NULL REFERENCES treehole_posts(id) ON DELETE CASCADE,
  anon_hash TEXT NOT NULL,
  alias TEXT NOT NULL,
  reply_to_comment_id TEXT,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treehole_likes (
  post_id BIGINT NOT NULL REFERENCES treehole_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS treehole_reports (
  id TEXT PRIMARY KEY,
  post_id BIGINT NOT NULL REFERENCES treehole_posts(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS peer_eval_sessions (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_name TEXT NOT NULL,
  team_name TEXT NOT NULL,
  members_json JSONB NOT NULL,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS peer_eval_submissions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES peer_eval_sessions(id) ON DELETE CASCADE,
  evaluator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ratings_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, evaluator_id)
);

CREATE TABLE IF NOT EXISTS market_items (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_name TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  original_price DOUBLE PRECISION,
  category TEXT NOT NULL,
  campus_zone TEXT NOT NULL,
  condition TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AVAILABLE',
  views INTEGER NOT NULL DEFAULT 12,
  buyer_id TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lost_found_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  contact_hint TEXT NOT NULL,
  item_category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS errand_tasks (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_name TEXT NOT NULL,
  runner_id TEXT REFERENCES users(id),
  runner_name TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  pickup_location TEXT NOT NULL,
  dropoff_location TEXT NOT NULL,
  reward DOUBLE PRECISION NOT NULL,
  deadline_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  context_type TEXT NOT NULL DEFAULT 'market',
  context_id TEXT,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  english_name TEXT,
  category TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  lead_user_id TEXT NOT NULL REFERENCES users(id),
  departments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  member_count INTEGER NOT NULL DEFAULT 60,
  recruiting BOOLEAN NOT NULL DEFAULT TRUE,
  badge_color TEXT NOT NULL DEFAULT '#004C97'
);

CREATE TABLE IF NOT EXISTS club_applications (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  applicant_name TEXT NOT NULL,
  applicant_major TEXT NOT NULL,
  department TEXT NOT NULL,
  intro TEXT NOT NULL,
  portfolio_url TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED',
  reviewer_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_events (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  club_name TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  registered_count INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL,
  check_in_secret TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES campus_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  ticket_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_room_date ON room_bookings(room_id, booking_date, status);
CREATE INDEX IF NOT EXISTS idx_treehole_tag ON treehole_posts(tag, status);
CREATE INDEX IF NOT EXISTS idx_chat_pair ON chat_messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read, created_at);
