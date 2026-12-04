-- CreateEnum
CREATE TYPE "role" AS ENUM ('customer', 'admin');

-- CreateEnum
CREATE TYPE "locale" AS ENUM ('id', 'en');

-- CreateTable
CREATE TABLE "profiles" (
    "id" UUID NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "role" "role" NOT NULL DEFAULT 'customer',
    "locale" "locale" NOT NULL DEFAULT 'id',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- Supabase-specific SQL (hand-written; Prisma can't express it) ----------------------------------

-- Only Supabase has the auth schema. Prisma's shadow database doesn't, so give it a stand-in
-- auth.users with the columns used below; on Supabase this block does nothing.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id UUID PRIMARY KEY, raw_user_meta_data JSONB);
  END IF;
END $$;

-- profiles.id follows auth.users through triggers rather than a foreign key: Prisma refuses
-- foreign keys into schemas it doesn't manage.

-- Create the profile when someone signs up. The client sends name and locale as sign-up metadata.
CREATE FUNCTION public.handle_new_user() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  INSERT INTO public.profiles (id, name, locale)
  VALUES (
    NEW.id,
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    CASE WHEN NEW.raw_user_meta_data ->> 'locale' = 'en' THEN 'en' ELSE 'id' END::public.locale
  );
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Remove the profile when the auth user is deleted.
CREATE FUNCTION public.handle_deleted_user() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  DELETE FROM public.profiles WHERE id = OLD.id;
  RETURN OLD;
END;
$fn$;

CREATE TRIGGER on_auth_user_deleted
  AFTER DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_deleted_user();

-- RLS on with no policies: Supabase's Data API can't read the table; the API connects as its owner.
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;
