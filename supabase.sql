create table if not exists saves (user_id uuid primary key references auth.users on delete cascade, data jsonb not null default '{}', updated_at timestamptz default now());
alter table saves enable row level security;
create policy "own save select" on saves for select using (auth.uid() = user_id);
create policy "own save insert" on saves for insert with check (auth.uid() = user_id);
create policy "own save update" on saves for update using (auth.uid() = user_id);
