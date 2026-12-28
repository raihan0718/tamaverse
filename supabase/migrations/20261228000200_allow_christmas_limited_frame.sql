-- Allow the Celestial Glacier Limited frame in premium inventory.
-- This is additive and preserves every previously supported frame ID.

alter table public.premium_inventory
  drop constraint if exists premium_frames_valid;

alter table public.premium_inventory
  add constraint premium_frames_valid
  check (
    owned_frames <@ array[
      'common',
      'uncommon',
      'rare',
      'legendary',
      'celestial',
      'royal-sovereign',
      'christmas-limited'
    ]::text[]
  );
