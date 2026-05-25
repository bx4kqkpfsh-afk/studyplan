create table if not exists public.skills (
  id text primary key,
  name text not null,
  description text default '',
  total_minutes integer not null default 0,
  is_public boolean not null default false,
  owner_id uuid references auth.users(id) on delete cascade,
  owner_name text,
  source_skill_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id text primary key,
  skill_id text not null references public.skills(id) on delete cascade,
  title text not null,
  duration_minutes integer not null default 45,
  order_index integer not null default 0,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resources (
  id text primary key,
  skill_id text not null references public.skills(id) on delete cascade,
  task_id text references public.tasks(id) on delete set null,
  type text not null check (type in ('video', 'web', 'pdf', 'word', 'file')),
  title text not null,
  url text,
  storage_path text,
  file_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.study_sessions (
  id text primary key,
  skill_id text not null references public.skills(id) on delete cascade,
  task_id text not null references public.tasks(id) on delete cascade,
  started_at timestamptz not null default now(),
  planned_minutes integer not null default 0,
  ended_at timestamptz,
  completed boolean not null default false
);

alter table public.skills enable row level security;
alter table public.tasks enable row level security;
alter table public.resources enable row level security;
alter table public.study_sessions enable row level security;

create policy "skills readable by owner or public"
  on public.skills for select
  using (is_public = true or auth.uid() = owner_id);

create policy "skills writable by owner"
  on public.skills for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "tasks readable through visible skill"
  on public.tasks for select
  using (
    exists (
      select 1 from public.skills
      where skills.id = tasks.skill_id
      and (skills.is_public = true or skills.owner_id = auth.uid())
    )
  );

create policy "tasks writable through owned skill"
  on public.tasks for all
  using (
    exists (
      select 1 from public.skills
      where skills.id = tasks.skill_id
      and skills.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.skills
      where skills.id = tasks.skill_id
      and skills.owner_id = auth.uid()
    )
  );

create policy "resources readable through visible skill"
  on public.resources for select
  using (
    exists (
      select 1 from public.skills
      where skills.id = resources.skill_id
      and (skills.is_public = true or skills.owner_id = auth.uid())
    )
  );

create policy "resources writable through owned skill"
  on public.resources for all
  using (
    exists (
      select 1 from public.skills
      where skills.id = resources.skill_id
      and skills.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.skills
      where skills.id = resources.skill_id
      and skills.owner_id = auth.uid()
    )
  );

create policy "sessions readable by owner"
  on public.study_sessions for select
  using (
    exists (
      select 1 from public.skills
      where skills.id = study_sessions.skill_id
      and skills.owner_id = auth.uid()
    )
  );

create policy "sessions writable by owner"
  on public.study_sessions for all
  using (
    exists (
      select 1 from public.skills
      where skills.id = study_sessions.skill_id
      and skills.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.skills
      where skills.id = study_sessions.skill_id
      and skills.owner_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public)
values ('study-resources', 'study-resources', true)
on conflict (id) do nothing;

create policy "resource files readable"
  on storage.objects for select
  using (bucket_id = 'study-resources');

create policy "users manage own resource files"
  on storage.objects for all
  using (
    bucket_id = 'study-resources'
    and auth.uid()::text = split_part(name, '/', 1)
  )
  with check (
    bucket_id = 'study-resources'
    and auth.uid()::text = split_part(name, '/', 1)
  );
