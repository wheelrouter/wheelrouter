alter table if exists public."usage_event"
  alter column "latency_ms" drop default,
  alter column "latency_ms" drop not null;
