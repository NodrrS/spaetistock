-- Advisor „unindexed foreign key“: Einladungen werden beim Löschen eines Mitglieds über
-- created_by gefunden.
create index invites_created_by on public.invites (created_by);
