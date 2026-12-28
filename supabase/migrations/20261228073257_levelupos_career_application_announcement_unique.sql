create unique index levelupos_application_announcement_unique on public.levelupos_career_applications(user_id,lower(btrim(agency)),lower(btrim(announcement))) where btrim(announcement)<>'';
