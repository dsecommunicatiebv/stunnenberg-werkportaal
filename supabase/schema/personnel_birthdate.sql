-- Explicitly requested personal-card field; existing rows default to no birth date.
alter table public.hr_profiles add column birth_date date;
