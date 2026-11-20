-- Featured video: let the media bucket hold MP4 and WebM files.
-- Additive and safe to re-run: it keeps every type already allowed and only
-- raises the per-file limit (videos are served exactly as uploaded, so they
-- are larger than images). The app still caps images at 5 MB and PDFs at 25 MB.
-- Supabase also has a project-wide upload limit (Storage settings); it must be
-- at least as large as the biggest video you plan to upload.
update storage.buckets
-- No limit (null) stays no limit; a limit below 200 MB is raised, never lowered.
set file_size_limit = case when file_size_limit is null then null else greatest(file_size_limit, 209715200) end,
    -- An empty list means "every type"; leave it as it is rather than narrow it.
    allowed_mime_types = case
      when allowed_mime_types is null or cardinality(allowed_mime_types) = 0 then allowed_mime_types
      else (
        select array_agg(distinct t order by t)
        from unnest(allowed_mime_types || array['video/mp4', 'video/webm']) as t
      )
    end
where id = 'media';
