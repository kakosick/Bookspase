-- Выполни весь этот SQL в Supabase -> SQL Editor -> New query -> Run.
-- Перед этим включи Anonymous Sign-ins: Authentication -> Sign In / Providers -> Anonymous.

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  author text,
  pages integer,
  current_page integer not null default 0,
  status text not null default 'want' check (status in ('want','reading','read')),
  spine_color text not null default '#7d3545',
  cover_url text,
  isbn text,
  created_at timestamptz not null default now()
);

alter table public.books enable row level security;

drop policy if exists "Users can view their own books" on public.books;
create policy "Users can view their own books"
on public.books for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own books" on public.books;
create policy "Users can insert their own books"
on public.books for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own books" on public.books;
create policy "Users can update their own books"
on public.books for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own books" on public.books;
create policy "Users can delete their own books"
on public.books for delete to authenticated
using (auth.uid() = user_id);

-- Создай Storage bucket с именем book-covers и включи Public bucket.
insert into storage.buckets (id, name, public)
values ('book-covers', 'book-covers', true)
on conflict (id) do update set public = true;

drop policy if exists "Users can upload their own covers" on storage.objects;
create policy "Users can upload their own covers"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'book-covers'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can update their own covers" on storage.objects;
create policy "Users can update their own covers"
on storage.objects for update to authenticated
using (
  bucket_id = 'book-covers'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'book-covers'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can delete their own covers" on storage.objects;
create policy "Users can delete their own covers"
on storage.objects for delete to authenticated
using (
  bucket_id = 'book-covers'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Публичное чтение обложек, так как bucket публичный.
drop policy if exists "Anyone can view book covers" on storage.objects;
create policy "Anyone can view book covers"
on storage.objects for select to public
using (bucket_id = 'book-covers');
