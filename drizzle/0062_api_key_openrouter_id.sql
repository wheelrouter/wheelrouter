BEGIN;

LOCK TABLE public."api_key" IN ACCESS EXCLUSIVE MODE;

CREATE SEQUENCE IF NOT EXISTS public."api_key_openrouter_id_seq" AS integer;

ALTER TABLE public."api_key"
  ADD COLUMN IF NOT EXISTS "openrouter_id" integer;

ALTER SEQUENCE public."api_key_openrouter_id_seq"
  OWNED BY public."api_key"."openrouter_id";

ALTER TABLE public."api_key"
  ALTER COLUMN "openrouter_id"
  SET DEFAULT nextval('public.api_key_openrouter_id_seq'::regclass);

SELECT setval(
  'public.api_key_openrouter_id_seq'::regclass,
  COALESCE((SELECT MAX("openrouter_id") FROM public."api_key"), 1),
  EXISTS (
    SELECT 1 FROM public."api_key" WHERE "openrouter_id" IS NOT NULL
  )
);

UPDATE public."api_key"
SET "openrouter_id" = nextval('public.api_key_openrouter_id_seq'::regclass)
WHERE "openrouter_id" IS NULL;

SELECT setval(
  'public.api_key_openrouter_id_seq'::regclass,
  COALESCE((SELECT MAX("openrouter_id") FROM public."api_key"), 1),
  EXISTS (SELECT 1 FROM public."api_key")
);

ALTER TABLE public."api_key"
  ALTER COLUMN "openrouter_id" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "api_key_openrouter_id_unique"
  ON public."api_key" USING btree ("openrouter_id");

COMMIT;
