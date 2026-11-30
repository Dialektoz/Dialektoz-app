-- Leaderboard: students only, and no email prefix as a display name.
--
-- Before this, get_leaderboard / get_my_leaderboard_rank listed EVERY profile that had
-- leaderboard_opt_in (the default is true), so superadmin, admin and teacher accounts
-- showed up next to the students, even with 0 XP. They now only include the student
-- roles ('free', 'premium', 'student_premium'). A profile without a role counts as a
-- student (the column default is 'free').
--
-- Display name: display_name, then full_name, then a neutral 'Estudiante'. The old
-- fallback showed the part of the email before the '@' to every other student.
--
-- Same signatures, so `create or replace` is enough. Idempotent: safe to run twice.

create or replace function public.get_leaderboard(
  limit_count int default 10,
  p_period text default 'all'   -- 'all' | 'week' | 'month'
)
returns table(user_id uuid, name text, xp bigint)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.id,
    coalesce(
      nullif(trim(p.display_name), ''),
      nullif(trim(p.full_name), ''),
      'Estudiante'
    ) as name,
    coalesce(sum(a.xp_earned), 0)::bigint as xp
  from public.profiles p
  left join public.user_activity a
    on a.user_id = p.id
   and (
        p_period = 'all'
     or (p_period = 'week'  and a.activity_date >= current_date - interval '7 days')
     or (p_period = 'month' and a.activity_date >= current_date - interval '30 days')
   )
  where coalesce(p.leaderboard_opt_in, true)
    and coalesce(p.role::text, 'free') in ('free', 'premium', 'student_premium')
  group by p.id, p.display_name, p.full_name
  order by xp desc, name asc
  limit greatest(limit_count, 1);
$$;

revoke all on function public.get_leaderboard(int, text) from public, anon;
grant execute on function public.get_leaderboard(int, text) to authenticated;

-- The caller's exact rank for a period. Returns no row when they opted out or are not a
-- student (staff are not on the leaderboard, so they have no rank either).
create or replace function public.get_my_leaderboard_rank(p_period text default 'all')
returns table(rank bigint, xp bigint, total bigint)
language sql
security definer
set search_path = public
stable
as $$
  with scores as (
    select
      p.id,
      coalesce(sum(a.xp_earned), 0)::bigint as xp
    from public.profiles p
    left join public.user_activity a
      on a.user_id = p.id
     and (
          p_period = 'all'
       or (p_period = 'week'  and a.activity_date >= current_date - interval '7 days')
       or (p_period = 'month' and a.activity_date >= current_date - interval '30 days')
     )
    where coalesce(p.leaderboard_opt_in, true)
      and coalesce(p.role::text, 'free') in ('free', 'premium', 'student_premium')
    group by p.id
  ),
  ranked as (
    select id, xp, rank() over (order by xp desc) as rank, count(*) over () as total
    from scores
  )
  select r.rank, r.xp, r.total
  from ranked r
  where r.id = auth.uid();
$$;

revoke all on function public.get_my_leaderboard_rank(text) from public, anon;
grant execute on function public.get_my_leaderboard_rank(text) to authenticated;

-- ── Verification (run after applying) ────────────────────────────────────────
-- select * from public.get_leaderboard(50, 'all');
-- Expected: only student accounts (no superadmin/admin/teacher), and no email prefixes as names.
