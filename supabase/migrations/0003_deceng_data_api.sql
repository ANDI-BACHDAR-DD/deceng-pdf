-- The Data API of Supabase serves the public schema. These views are the door to the tables above. They run with the rights of
-- whoever asks (security_invoker), so the policies and column grants of the tables decide, and no project setting has to change.

create view public.deceng_profiles with (security_invoker = true) as
  select id, email, full_name, created_at from deceng.profiles;
create view public.deceng_signatures with (security_invoker = true) as
  select id, user_id, label, data_url, created_at from deceng.saved_signatures;
create view public.deceng_watermarks with (security_invoker = true) as
  select id, user_id, label, watermark_text, opacity, color_hex, created_at from deceng.watermark_presets;
create view public.deceng_logs with (security_invoker = true) as
  select id, user_id, tool_name, file_count, original_bytes, output_bytes, created_at from deceng.processing_logs;

-- Lifetime totals for the account page. A result that grew counts as nothing saved, not as a loss.
create view public.deceng_totals with (security_invoker = true) as
  select
    (select count(*) from deceng.saved_signatures) as signatures,
    (select count(*) from deceng.watermark_presets) as watermarks,
    coalesce(sum(file_count), 0)::bigint as files,
    coalesce(sum(greatest(original_bytes - output_bytes, 0)) filter (where tool_name = 'COMPRESS_PDF'), 0)::bigint as saved_bytes
  from deceng.processing_logs;

revoke all on public.deceng_profiles, public.deceng_signatures, public.deceng_watermarks, public.deceng_logs, public.deceng_totals
  from public, anon, authenticated;

grant select, insert (id, email, full_name), update (full_name) on public.deceng_profiles to authenticated;
grant select, insert (label, data_url), update (label), delete on public.deceng_signatures to authenticated;
grant select, insert (label, watermark_text, opacity, color_hex), update (label, watermark_text, opacity, color_hex), delete
  on public.deceng_watermarks to authenticated;
grant select, insert (tool_name, file_count, original_bytes, output_bytes), delete on public.deceng_logs to authenticated;
grant select on public.deceng_totals to authenticated;
