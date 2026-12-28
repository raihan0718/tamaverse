-- Add Celestial Glacier Limited as a permanent giveaway-only frame reward.
-- Existing giveaway records and previously supported rewards remain unchanged.

alter table public.tamaverse_giveaway_rewards
  drop constraint if exists tamaverse_giveaway_reward_payload_valid;
alter table public.tamaverse_giveaway_rewards
  add constraint tamaverse_giveaway_reward_payload_valid check (
    (reward_type = 'diamonds' and diamonds = quantity and diamonds between 1 and 100000 and item_key is null)
    or
    (reward_type = 'item' and diamonds is null and item_key in (
      'food','energy','snack','training','rename_card','rename_pet_card',
      'frame_legendary','frame_celestial','frame_christmas_limited'
    ))
  );

create or replace function public.tamaverse_create_multi_reward_giveaway(
  p_title text,
  p_rewards jsonb,
  p_quota integer,
  p_expires_at timestamptz
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_code text;
  v_row public.tamaverse_giveaways%rowtype;
  v_reward jsonb;
  v_position integer := 0;
  v_type text;
  v_key text;
  v_quantity integer;
  v_result jsonb := '[]'::jsonb;
begin
  if v_owner is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.tamaverse_is_giveaway_admin(v_owner) then raise exception 'OWNER_ONLY'; end if;
  if length(trim(coalesce(p_title,''))) < 3 or length(p_title) > 80
     or p_quota is null or p_quota < 1 or p_quota > 1000000
     or p_expires_at is null or p_expires_at <= now()
     or p_rewards is null
     or jsonb_typeof(p_rewards) is distinct from 'array'
     or (jsonb_typeof(p_rewards) = 'array' and
         (jsonb_array_length(p_rewards) < 1 or jsonb_array_length(p_rewards) > 50)) then
    raise exception 'INVALID_GIVEAWAY_SETTINGS';
  end if;

  for v_reward in select value from jsonb_array_elements(p_rewards)
  loop
    v_type := v_reward->>'reward_type';
    v_key := v_reward->>'item_key';
    v_quantity := (v_reward->>'quantity')::integer;
    if v_quantity is null or v_quantity < 1 or v_quantity > 100000 then
      raise exception 'INVALID_GIVEAWAY_REWARD';
    end if;
    if v_type = 'diamonds' then
      if v_key is not null or v_quantity > 100000 then
        raise exception 'INVALID_GIVEAWAY_REWARD';
      end if;
    elsif v_type = 'item' then
      if v_key is null
         or v_key not in ('food','energy','snack','training','rename_card','rename_pet_card',
                          'frame_legendary','frame_celestial','frame_christmas_limited')
         or (v_key in ('frame_legendary','frame_celestial','frame_christmas_limited') and v_quantity <> 1) then
        raise exception 'INVALID_GIVEAWAY_REWARD';
      end if;
    else
      raise exception 'INVALID_GIVEAWAY_REWARD_TYPE';
    end if;
    v_position := v_position + 1;
  end loop;

  v_code := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.tamaverse_giveaways
    (code,title,reward_type,diamonds,item_key,item_quantity,quota,expires_at,created_by)
  values (v_code,trim(p_title),'item',null,'food',1,p_quota,p_expires_at,v_owner)
  returning * into v_row;

  v_position := 0;
  for v_reward in select value from jsonb_array_elements(p_rewards)
  loop
    v_type := v_reward->>'reward_type';
    v_key := v_reward->>'item_key';
    v_quantity := (v_reward->>'quantity')::integer;
    insert into public.tamaverse_giveaway_rewards
      (giveaway_id,position,reward_type,diamonds,item_key,quantity)
    values (
      v_row.id,v_position,v_type,
      case when v_type='diamonds' then v_quantity else null end,
      case when v_type='item' then v_key else null end,
      v_quantity
    );
    v_position := v_position + 1;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'reward_type',r.reward_type,'diamonds',r.diamonds,
    'item_key',r.item_key,'quantity',r.quantity
  ) order by r.position),'[]'::jsonb)
  into v_result from public.tamaverse_giveaway_rewards r where r.giveaway_id=v_row.id;

  return jsonb_build_object(
    'success',true,'id',v_row.id,'code',v_row.code,'title',v_row.title,
    'rewards',v_result,'quota',v_row.quota,'claimed_count',v_row.claimed_count,
    'expires_at',v_row.expires_at,'is_active',v_row.is_active
  );
end;
$$;
create or replace function public.tamaverse_claim_giveaway(p_code text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_giveaway public.tamaverse_giveaways%rowtype;
  v_reward record;
  v_claim_id bigint;
  v_balance bigint;
  v_inventory_count integer;
  v_received jsonb := '[]'::jsonb;
begin
  if v_owner is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_code is null or length(trim(p_code)) <> 64 then raise exception 'INVALID_GIVEAWAY_LINK'; end if;

  select * into v_giveaway from public.tamaverse_giveaways
  where code=lower(trim(p_code)) for update;
  if not found then raise exception 'GIVEAWAY_NOT_FOUND'; end if;
  if not v_giveaway.is_active then raise exception 'GIVEAWAY_INACTIVE'; end if;
  if v_giveaway.expires_at<=now() then raise exception 'GIVEAWAY_EXPIRED'; end if;
  if v_giveaway.claimed_count>=v_giveaway.quota then raise exception 'GIVEAWAY_SOLD_OUT'; end if;
  if exists(select 1 from public.tamaverse_giveaway_claims
    where giveaway_id=v_giveaway.id and owner_id=v_owner) then
    raise exception 'GIVEAWAY_ALREADY_CLAIMED';
  end if;

  if not exists(select 1 from public.tamaverse_giveaway_rewards where giveaway_id=v_giveaway.id) then
    raise exception 'GIVEAWAY_HAS_NO_REWARDS';
  end if;

  insert into public.inventory(owner_id) values(v_owner) on conflict(owner_id) do nothing;
  insert into public.premium_inventory(owner_id) values(v_owner) on conflict(owner_id) do nothing;

  insert into public.tamaverse_giveaway_claims
    (giveaway_id,owner_id,reward_type,reward_key,reward_quantity)
  values(v_giveaway.id,v_owner,'bundle','multi_reward_bundle',1)
  returning id into v_claim_id;

  for v_reward in
    select * from public.tamaverse_giveaway_rewards
    where giveaway_id=v_giveaway.id order by position
  loop
    if v_reward.reward_type='diamonds' then
      update public.inventory set diamonds=diamonds+v_reward.quantity,updated_at=now()
      where owner_id=v_owner returning diamonds into v_balance;
      insert into public.tamaverse_giveaway_claim_rewards
        (claim_id,reward_type,reward_key,reward_quantity)
      values(v_claim_id,'diamonds','diamonds',v_reward.quantity);
      v_received := v_received || jsonb_build_array(jsonb_build_object(
        'reward_type','diamonds','diamonds',v_reward.quantity,'quantity',v_reward.quantity
      ));
    elsif v_reward.item_key in ('food','energy','snack','training') then
      if v_reward.item_key='food' then
        update public.inventory set food=food+v_reward.quantity,updated_at=now()
          where owner_id=v_owner returning food into v_inventory_count;
      elsif v_reward.item_key='energy' then
        update public.inventory set energy=energy+v_reward.quantity,updated_at=now()
          where owner_id=v_owner returning energy into v_inventory_count;
      elsif v_reward.item_key='snack' then
        update public.inventory set snack=snack+v_reward.quantity,updated_at=now()
          where owner_id=v_owner returning snack into v_inventory_count;
      else
        update public.inventory set training=training+v_reward.quantity,updated_at=now()
          where owner_id=v_owner returning training into v_inventory_count;
      end if;
      insert into public.tamaverse_giveaway_claim_rewards
        (claim_id,reward_type,reward_key,reward_quantity)
      values(v_claim_id,'item',v_reward.item_key,v_reward.quantity);
      v_received := v_received || jsonb_build_array(jsonb_build_object(
        'reward_type','item','item_key',v_reward.item_key,'quantity',v_reward.quantity
      ));
    else
      if v_reward.item_key='rename_card' then
        update public.premium_inventory set rename_card_count=rename_card_count+v_reward.quantity,updated_at=now()
          where owner_id=v_owner;
      elsif v_reward.item_key='rename_pet_card' then
        update public.premium_inventory set rename_pet_card_count=rename_pet_card_count+v_reward.quantity,updated_at=now()
          where owner_id=v_owner;
      elsif v_reward.item_key in ('frame_legendary','frame_celestial','frame_christmas_limited') then
        update public.premium_inventory
        set owned_frames=array(select distinct unnest(owned_frames || array[
          case when v_reward.item_key='frame_legendary' then 'legendary'
          when v_reward.item_key='frame_celestial' then 'celestial'
          else 'christmas-limited' end
        ]::text[])),updated_at=now()
        where owner_id=v_owner;
      else
        raise exception 'INVALID_GIVEAWAY_REWARD';
      end if;
      insert into public.tamaverse_giveaway_claim_rewards
        (claim_id,reward_type,reward_key,reward_quantity)
      values(v_claim_id,'item',v_reward.item_key,v_reward.quantity);
      v_received := v_received || jsonb_build_array(jsonb_build_object(
        'reward_type','item','item_key',v_reward.item_key,'quantity',v_reward.quantity
      ));
    end if;
  end loop;

  update public.tamaverse_giveaways set claimed_count=claimed_count+1,updated_at=now()
    where id=v_giveaway.id;

  return jsonb_build_object(
    'success',true,'title',v_giveaway.title,'rewards',v_received,
    'claimed_count',v_giveaway.claimed_count+1,'quota',v_giveaway.quota
  );
end;
$$;
revoke all on function public.tamaverse_create_multi_reward_giveaway(text,jsonb,integer,timestamptz) from public,anon;
grant execute on function public.tamaverse_create_multi_reward_giveaway(text,jsonb,integer,timestamptz) to authenticated;
revoke all on function public.tamaverse_claim_giveaway(text) from public,anon;
grant execute on function public.tamaverse_claim_giveaway(text) to authenticated;
