alter table if exists usage_event
  add column if not exists route_attempts text;

create table if not exists generation_feedback (
  id text primary key,
  generation_id text not null references usage_event(id) on delete cascade,
  user_id text not null references "user"(id) on delete cascade,
  api_key_id text references api_key(id) on delete set null,
  category text not null,
  comment text,
  created_at timestamp not null default now()
);

create index if not exists generation_feedback_generation_created_idx
  on generation_feedback(generation_id, created_at);

create index if not exists generation_feedback_user_created_idx
  on generation_feedback(user_id, created_at);
