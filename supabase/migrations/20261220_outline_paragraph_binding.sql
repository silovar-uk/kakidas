-- Add persisted outline/paragraph relationships without modifying existing rows.
-- NULL: legacy heading matching; empty string: explicitly unlinked; UUID text: linked outline row.
alter table public.entries add column if not exists outline_row_id text;
notify pgrst, 'reload schema';
