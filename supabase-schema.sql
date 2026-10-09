-- ========================================================
-- LightSpec DXF Constructor - Supabase Verilənlər Bazası Skripti
-- Bu skripti Supabase Dashboard -> SQL Editor bölməsinə yapışdırıb "Run" edin.
-- ========================================================

-- 1. İstifadəçi Profilləri Cədvəli
create table if not exists public.user_profiles (
  id text primary key,
  email text unique not null,
  first_name text,
  last_name text,
  full_name text,
  phone text,
  role text default 'user',
  access_confirmed boolean default true,
  created_date timestamptz default now(),
  updated_date timestamptz default now()
);

-- 2. Çertyojlar / Şablonlar (Datasheets) Cədvəli
create table if not exists public.datasheets (
  id text primary key,
  model text,
  name text,
  luminaire_type text,
  profile_type text,
  construction_type text,
  side_lengths jsonb,
  angles jsonb,
  width_mm numeric,
  height_mm numeric,
  length_mm numeric,
  ring_radius_mm numeric,
  equilateral boolean,
  light_direction text,
  faces integer,
  rounded_corners boolean,
  corner_radius_mm numeric,
  filled boolean,
  view_angle text,
  custom_contour jsonb,
  ellipse_rx_mm numeric,
  ellipse_ry_mm numeric,
  image_url text,
  data jsonb,
  created_date timestamptz default now(),
  updated_date timestamptz default now(),
  created_by_id text
);

-- 3. Avtosave Maketlər (Layouts) Cədvəli
create table if not exists public.layouts (
  id text primary key,
  name text,
  figures jsonb,
  work_plane jsonb,
  created_date timestamptz default now(),
  updated_date timestamptz default now()
);

-- 4. İstifadəçi İcazələri Cədvəli
create table if not exists public.permissions (
  id text primary key,
  user_id text,
  user_email text,
  can_view boolean default true,
  can_edit boolean default true,
  can_export boolean default true,
  can_delete boolean default true,
  created_date timestamptz default now(),
  updated_date timestamptz default now()
);

-- 5. Qara Siyahı (Blacklist) Cədvəli
create table if not exists public.blacklist (
  id text primary key,
  email text unique not null,
  attempts integer default 1,
  reason text,
  created_date timestamptz default now(),
  updated_date timestamptz default now()
);

-- 6. Email Alıcıları Cədvəli
create table if not exists public.email_recipients (
  id text primary key,
  email text not null,
  created_date timestamptz default now()
);

-- ========================================================
-- RLS (Row Level Security) Siyasətlərinin Təyini
-- ========================================================

alter table public.user_profiles enable row level security;
alter table public.datasheets enable row level security;
alter table public.layouts enable row level security;
alter table public.permissions enable row level security;
alter table public.blacklist enable row level security;
alter table public.email_recipients enable row level security;

-- user_profiles üçün icazələr
create policy "Allow all operations on user_profiles"
  on public.user_profiles for all using (true) with check (true);

-- datasheets üçün icazələr
create policy "Allow all operations on datasheets"
  on public.datasheets for all using (true) with check (true);

-- layouts üçün icazələr
create policy "Allow all operations on layouts"
  on public.layouts for all using (true) with check (true);

-- permissions üçün icazələr
create policy "Allow all operations on permissions"
  on public.permissions for all using (true) with check (true);

-- blacklist üçün icazələr
create policy "Allow all operations on blacklist"
  on public.blacklist for all using (true) with check (true);

-- email_recipients üçün icazələr
create policy "Allow all operations on email_recipients"
  on public.email_recipients for all using (true) with check (true);

-- ========================================================
-- İlkin Defolt Admin İstifadəçisini Əlavə Et
-- ========================================================
insert into public.user_profiles (id, email, first_name, last_name, full_name, phone, role, access_confirmed)
values (
  'user_admin_001',
  'admin@ecolife.az',
  'Admin',
  'Ecolife',
  'Admin Ecolife',
  '+994 50 000 00 00',
  'admin',
  true
)
on conflict (id) do nothing;

-- ========================================================
-- Şəkil və Sənədlər üçün Storage Bucket
-- ========================================================
insert into storage.buckets (id, name, public)
values ('dxf-files', 'dxf-files', true)
on conflict (id) do update set public = true;

create policy "Public Access to dxf-files"
  on storage.objects for all using (bucket_id = 'dxf-files') with check (bucket_id = 'dxf-files');
