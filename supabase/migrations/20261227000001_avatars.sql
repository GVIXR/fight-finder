-- Profile photos: public bucket, each user writes only inside a folder named after their auth id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 204800, '{image/jpeg}');

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.profiles where auth_id = auth.uid() and is_admin) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create policy "avatars: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Deleting needs select as well.
create policy "avatars: list own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
create policy "avatars: delete own or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
