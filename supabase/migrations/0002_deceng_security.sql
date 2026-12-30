-- Every row belongs to one person, and only that person can see or change it. Guests have no access at all.

alter table deceng.profiles enable row level security;
alter table deceng.saved_signatures enable row level security;
alter table deceng.watermark_presets enable row level security;
alter table deceng.processing_logs enable row level security;

create policy own_select on deceng.profiles for select to authenticated using (id = (select auth.uid()));
-- The address has to be the one in the token, so nobody can file a profile under the address of somebody else.
create policy own_insert on deceng.profiles for insert to authenticated
  with check (id = (select auth.uid()) and email is not distinct from ((select auth.jwt()) ->> 'email'));
create policy own_update on deceng.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy own_select on deceng.saved_signatures for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on deceng.saved_signatures for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on deceng.saved_signatures for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_remove on deceng.saved_signatures for delete to authenticated using (user_id = (select auth.uid()));

create policy own_select on deceng.watermark_presets for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on deceng.watermark_presets for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on deceng.watermark_presets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_remove on deceng.watermark_presets for delete to authenticated using (user_id = (select auth.uid()));

-- A log is a record: it can be added, read and removed, not rewritten.
create policy own_select on deceng.processing_logs for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on deceng.processing_logs for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_remove on deceng.processing_logs for delete to authenticated using (user_id = (select auth.uid()));

grant usage on schema deceng to authenticated;
grant select, insert (id, email, full_name), update (full_name) on deceng.profiles to authenticated;
grant select, insert (label, data_url), update (label), delete on deceng.saved_signatures to authenticated;
grant select, insert (label, watermark_text, opacity, color_hex), update (label, watermark_text, opacity, color_hex), delete
  on deceng.watermark_presets to authenticated;
grant select, insert (tool_name, file_count, original_bytes, output_bytes), delete on deceng.processing_logs to authenticated;
