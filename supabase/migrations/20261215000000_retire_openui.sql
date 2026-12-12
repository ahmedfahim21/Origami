-- The retired extraction cache contained copies of source material.
drop table if exists public.extractions;

-- The legacy renderer required a root App assignment. Leave drafts, React
-- programs, and unrecognised formats intact, along with accounts and usage.
delete from public.apps
where program ~ '^[[:space:]]*root[[:space:]]*=[[:space:]]*App[[:space:]]*\([[:space:]]*"'
  and program !~ 'export[[:space:]]+default';
