-- Every level gets its certification exam.
--
-- The `exams` rows were only seeded once (migration 20260723212231) for the levels that
-- existed then, and nothing created them afterwards, so a level created later (A1.1,
-- A1.2, a custom one...) had no exam and could not be certified ("Este nivel aún no tiene
-- examen"). Now:
--   1) a trigger creates the exam row whenever a level is inserted;
--   2) a backfill creates it for the levels that still lack one.
-- Same defaults as the original seed (the table defaults: 10 questions, 70% to pass,
-- 20 min, 3 attempts, published). Existing exams are never modified.
-- Idempotent: safe to run twice.

create or replace function public.create_exam_for_new_level()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.exams (level_id, title, description)
  values (
    NEW.id,
    'Examen de certificación ' || NEW.code,
    'Demuestra tu dominio del nivel ' || NEW.code || ' — ' || NEW.title || '.'
  )
  on conflict (level_id) do nothing;
  return NEW;
end;
$$;

drop trigger if exists trg_create_exam_for_new_level on public.levels;
create trigger trg_create_exam_for_new_level
  after insert on public.levels
  for each row execute function public.create_exam_for_new_level();

-- Trigger function, not an RPC endpoint.
revoke execute on function public.create_exam_for_new_level() from public, anon, authenticated;

-- Backfill: levels without an exam.
insert into public.exams (level_id, title, description)
select
  l.id,
  'Examen de certificación ' || l.code,
  'Demuestra tu dominio del nivel ' || l.code || ' — ' || l.title || '.'
from public.levels l
where not exists (select 1 from public.exams e where e.level_id = l.id)
on conflict (level_id) do nothing;

-- ── Verification (run after applying) ────────────────────────────────────────
-- select l.code, e.id is not null as tiene_examen from public.levels l
--   left join public.exams e on e.level_id = l.id order by l.order_index;
-- Expected: tiene_examen = true on every row.
-- select tgname from pg_trigger where tgrelid = 'public.levels'::regclass and not tgisinternal;
-- Expected to include: trg_create_exam_for_new_level.
