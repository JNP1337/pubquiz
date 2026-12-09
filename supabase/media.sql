-- Privater Speicher für Quiz-Medien. Einmal im Supabase-Dashboard unter "SQL Editor" ausführen.
-- Lesen, Hochladen und Löschen darf nur ein angemeldeter Nutzer (der Quizmaster).
-- Teams und Beamer bekommen während des Quiz nur zeitlich begrenzte, signierte Links.

insert into storage.buckets (id, name, public, file_size_limit)
values ('quiz-media', 'quiz-media', false, 52428800)
on conflict (id) do update set public = false;

create policy "quiz-media lesen" on storage.objects for select to authenticated using (bucket_id = 'quiz-media');
create policy "quiz-media hochladen" on storage.objects for insert to authenticated with check (bucket_id = 'quiz-media');
create policy "quiz-media ersetzen" on storage.objects for update to authenticated using (bucket_id = 'quiz-media');
create policy "quiz-media löschen" on storage.objects for delete to authenticated using (bucket_id = 'quiz-media');
