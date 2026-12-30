-- Deceng PDF: account data only. No table has a column that could hold a document, and the checks below keep it that way.
-- Everything sits in its own schema, so the app can share a Supabase project with others.

create schema if not exists deceng;

create table deceng.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text check (char_length(email) <= 320),
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now()
);

create table deceng.saved_signatures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references deceng.profiles (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  -- A drawing of the signature: PNG with transparency, at most 500 KB as text.
  data_url text not null check (data_url like 'data:image/png;base64,%' and octet_length(data_url) <= 512000),
  created_at timestamptz not null default now()
);
create index saved_signatures_user_idx on deceng.saved_signatures (user_id, created_at desc);

create table deceng.watermark_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references deceng.profiles (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  watermark_text text not null check (char_length(btrim(watermark_text)) between 1 and 160),
  opacity double precision not null default 0.25 check (opacity > 0 and opacity <= 1),
  color_hex text not null default '#F43F5E' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);
create index watermark_presets_user_idx on deceng.watermark_presets (user_id, created_at desc);

-- What a tool did, in numbers. There is no column for a file name, on purpose.
create table deceng.processing_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references deceng.profiles (id) on delete cascade,
  tool_name text not null check (tool_name in (
    'SCAN_TO_PDF', 'IMAGES_TO_PDF', 'EXCEL_TO_PDF', 'PDF_TO_IMAGES', 'COMPRESS_PDF',
    'ORGANIZE_PDF', 'SIGN_WATERMARK_PDF', 'CLEAN_METADATA', 'PROTECT_PDF'
  )),
  file_count integer not null default 1 check (file_count between 1 and 10000),
  original_bytes bigint not null check (original_bytes >= 0),
  output_bytes bigint not null check (output_bytes >= 0),
  created_at timestamptz not null default now()
);
create index processing_logs_user_idx on deceng.processing_logs (user_id, created_at desc);

-- Locked from the first moment. The policies that open the tables to their owners follow in the next migration.
alter table deceng.profiles enable row level security;
alter table deceng.saved_signatures enable row level security;
alter table deceng.watermark_presets enable row level security;
alter table deceng.processing_logs enable row level security;
