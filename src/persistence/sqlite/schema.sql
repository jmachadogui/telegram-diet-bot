PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS telegram_messages (
  id TEXT PRIMARY KEY,
  telegram_update_id TEXT UNIQUE,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_text TEXT NOT NULL,
  message_kind TEXT NOT NULL CHECK (message_kind IN ('meal', 'clarification', 'confirmation', 'error')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telegram_messages_chat_created_at
  ON telegram_messages (chat_id, created_at);

CREATE TABLE IF NOT EXISTS meal_logs (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  source_message_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('clarification_pending', 'completed', 'failed')),
  raw_input_text TEXT NOT NULL,
  parsed_json TEXT NOT NULL,
  total_calories INTEGER,
  breakdown_json TEXT,
  error_code TEXT,
  error_detail TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (source_message_id) REFERENCES telegram_messages (id)
);

CREATE INDEX IF NOT EXISTS idx_meal_logs_chat_created_at
  ON meal_logs (chat_id, created_at);

CREATE TABLE IF NOT EXISTS clarification_sessions (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  meal_log_id TEXT NOT NULL,
  question_text TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'answered', 'expired')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (meal_log_id) REFERENCES meal_logs (id)
);

CREATE INDEX IF NOT EXISTS idx_clarification_sessions_chat_status
  ON clarification_sessions (chat_id, status);
