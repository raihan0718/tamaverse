-- Expose the signed-in account's prior claim state to the giveaway preview.
create or replace function public.tamaverse_get_giveaway(p_code text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row public.tamaverse_giveaways%rowtype;
  v_rewards jsonb;
  v_already_claimed boolean;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_code is null or length(trim(p_code)) <> 64 then raise exception 'INVALID_GIVEAWAY_LINK'; end if;
  select * into v_row from public.tamaverse_giveaways where code=lower(trim(p_code));
  if not found then raise exception 'GIVEAWAY_NOT_FOUND'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'reward_type',r.reward_type,'diamonds',r.diamonds,
    'item_key',r.item_key,'quantity',r.quantity
  ) order by r.position),'[]'::jsonb)
  into v_rewards from public.tamaverse_giveaway_rewards r where r.giveaway_id=v_row.id;
  select exists(
    select 1 from public.tamaverse_giveaway_claims c
    where c.giveaway_id=v_row.id and c.owner_id=auth.uid()
  ) into v_already_claimed;
  return jsonb_build_object(
    'success',true,'id',v_row.id,'title',v_row.title,'rewards',v_rewards,
    'quota',v_row.quota,'claimed_count',v_row.claimed_count,'expires_at',v_row.expires_at,
    'is_active',v_row.is_active,'expired',v_row.expires_at<=now(),
    'sold_out',v_row.claimed_count>=v_row.quota,'already_claimed',v_already_claimed
  );
end;
$$;
