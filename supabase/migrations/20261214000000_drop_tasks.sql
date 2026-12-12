-- The web goes straight from one box to an app: there are no task conversations any more.
-- Apps made from a task keep everything else; only the link to the task goes.
alter table public.apps drop column "taskId";
drop table public.tasks;
-- Idea lists went with them: the app's idea is now chosen inside the build. Past use stays in usage.
delete from public.limits where kind = 'ideas';
