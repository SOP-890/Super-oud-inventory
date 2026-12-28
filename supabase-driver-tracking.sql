-- Driver-only carton tracking access.
-- Run AFTER supabase-carton-tracking.sql in Supabase SQL Editor.
-- Then run the PRIVATE PIN setup statement shown in the assistant instructions.
create extension if not exists pgcrypto;

create table if not exists public.inventory_driver_settings (
  setting_key text primary key check (setting_key='driver_pin'),
  pin_hash text not null,
  updated_at timestamptz not null default now()
);
alter table public.inventory_driver_settings enable row level security;
revoke all on public.inventory_driver_settings from public, anon, authenticated;

create table if not exists public.inventory_driver_attempts (
  client_key text primary key,
  failed_count integer not null default 0,
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.inventory_driver_attempts enable row level security;
revoke all on public.inventory_driver_attempts from public, anon, authenticated;

-- IP is supplied by the Supabase API gateway. Do not trust a browser-provided IP field.
create or replace function public.inventory_driver_client_key()
returns text language plpgsql stable security definer set search_path=public
as $$
declare h jsonb; ip text;
begin
  begin
    h := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
    ip := coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for',''), ',', 1));
  exception when others then ip := null;
  end;
  if ip is null or trim(ip)='' then return 'gateway-unknown'; end if;
  return encode(digest(ip, 'sha256'),'hex');
end;
$$;

create or replace function public.set_inventory_driver_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.inventory_admins where user_id=auth.uid()) then
    raise exception 'Only approved inventory admins can set the Driver PIN';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'PIN must contain 4 to 8 digits';
  end if;
  insert into public.inventory_driver_settings(setting_key,pin_hash)
  values('driver_pin', crypt(p_pin, gen_salt('bf', 12)))
  on conflict(setting_key) do update set pin_hash=excluded.pin_hash,updated_at=now();
  delete from public.inventory_driver_attempts;
  return jsonb_build_object('success',true,'message','Driver PIN saved securely.');
end;
$$;


-- Verify the Driver PIN before opening the scanner. This uses the same
-- rate-limit table as carton lookup and clears failed attempts on success.
create or replace function public.driver_verify_inventory_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_key text; v_attempt public.inventory_driver_attempts%rowtype; v_hash text; v_next integer;
begin
  v_key := public.inventory_driver_client_key();
  select * into v_attempt from public.inventory_driver_attempts where client_key=v_key;
  if found and v_attempt.blocked_until is not null and v_attempt.blocked_until>now() then
    return jsonb_build_object('error','Too many incorrect PIN attempts. Try again later.');
  end if;
  select pin_hash into v_hash from public.inventory_driver_settings where setting_key='driver_pin';
  if v_hash is null then return jsonb_build_object('error','Driver access is not configured. Contact the warehouse admin.'); end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' or crypt(p_pin,v_hash)<>v_hash then
    v_next := case when v_attempt.client_key is not null and v_attempt.updated_at >= now()-interval '15 minutes' then v_attempt.failed_count+1 else 1 end;
    insert into public.inventory_driver_attempts(client_key,failed_count,blocked_until,updated_at)
    values(v_key,1,null,now())
    on conflict(client_key) do update set
      failed_count=v_next,
      blocked_until=case when v_next>=5 then now()+interval '15 minutes' else null end,
      updated_at=now();
    return jsonb_build_object('error',case when v_next>=5 then 'Too many incorrect PIN attempts. Try again in 15 minutes.' else 'Incorrect Driver PIN.' end);
  end if;
  delete from public.inventory_driver_attempts where client_key=v_key;
  return jsonb_build_object('success',true);
end;
$$;

revoke all on function public.driver_verify_inventory_pin(text) from public;
grant execute on function public.driver_verify_inventory_pin(text) to anon,authenticated;

create or replace function public.driver_get_inventory_carton(p_carton_code text,p_pin text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_key text; v_attempt public.inventory_driver_attempts%rowtype; v_hash text; v_carton public.inventory_transfer_cartons%rowtype;
begin
  v_key := public.inventory_driver_client_key();
  select * into v_attempt from public.inventory_driver_attempts where client_key=v_key;
  if found and v_attempt.blocked_until is not null and v_attempt.blocked_until>now() then
    return jsonb_build_object('error','Too many incorrect PIN attempts. Try again later.');
  end if;
  select pin_hash into v_hash from public.inventory_driver_settings where setting_key='driver_pin';
  if v_hash is null then return jsonb_build_object('error','Driver access is not configured. Contact the warehouse admin.'); end if;
  if p_pin is null or crypt(p_pin,v_hash)<>v_hash then
    insert into public.inventory_driver_attempts(client_key,failed_count,blocked_until,updated_at)
    values(v_key,1,null,now())
    on conflict(client_key) do update set
      failed_count=case when public.inventory_driver_attempts.updated_at < now()-interval '15 minutes' then 1 else public.inventory_driver_attempts.failed_count+1 end,
      blocked_until=case when (case when public.inventory_driver_attempts.updated_at < now()-interval '15 minutes' then 1 else public.inventory_driver_attempts.failed_count+1 end)>=5 then now()+interval '15 minutes' else null end,
      updated_at=now();
    return jsonb_build_object('error','Incorrect Driver PIN.');
  end if;
  delete from public.inventory_driver_attempts where client_key=v_key;
  select * into v_carton from public.inventory_transfer_cartons where carton_code=upper(trim(p_carton_code));
  if not found then raise exception 'Carton barcode not found.'; end if;
  return jsonb_build_object('carton_code',v_carton.carton_code,'receipt_no',v_carton.receipt_no,
    'carton_number',v_carton.carton_number,'total_cartons',v_carton.total_cartons,
    'from_branch',v_carton.from_branch,'to_branch',v_carton.to_branch,'status',v_carton.status,
    'note',v_carton.note,'updated_at',v_carton.updated_at);
end;
$$;

create or replace function public.driver_update_inventory_carton_status(p_carton_code text,p_pin text,p_status text,p_note text default null)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_key text; v_attempt public.inventory_driver_attempts%rowtype; v_hash text; v_carton public.inventory_transfer_cartons%rowtype;
begin
  v_key := public.inventory_driver_client_key();
  select * into v_attempt from public.inventory_driver_attempts where client_key=v_key;
  if found and v_attempt.blocked_until is not null and v_attempt.blocked_until>now() then
    raise exception 'Too many incorrect PIN attempts. Try again later.';
  end if;
  select pin_hash into v_hash from public.inventory_driver_settings where setting_key='driver_pin';
  if v_hash is null then raise exception 'Driver access is not configured. Contact the warehouse admin.'; end if;
  if p_pin is null or crypt(p_pin,v_hash)<>v_hash then
    insert into public.inventory_driver_attempts(client_key,failed_count,blocked_until,updated_at)
    values(v_key,1,null,now())
    on conflict(client_key) do update set
      failed_count=case when public.inventory_driver_attempts.updated_at < now()-interval '15 minutes' then 1 else public.inventory_driver_attempts.failed_count+1 end,
      blocked_until=case when (case when public.inventory_driver_attempts.updated_at < now()-interval '15 minutes' then 1 else public.inventory_driver_attempts.failed_count+1 end)>=5 then now()+interval '15 minutes' else null end,
      updated_at=now();
    raise exception 'Incorrect Driver PIN.';
  end if;
  delete from public.inventory_driver_attempts where client_key=v_key;
  if p_status not in ('DISPATCHED','IN_TRANSIT','RECEIVED') then raise exception 'Driver can only set PICKED UP, IN TRANSIT or DELIVERED.'; end if;
  select * into v_carton from public.inventory_transfer_cartons where carton_code=upper(trim(p_carton_code)) for update;
  if not found then raise exception 'Carton barcode not found.'; end if;
  if not ((v_carton.status='PREPARING' and p_status='DISPATCHED') or
          (v_carton.status='DISPATCHED' and p_status='IN_TRANSIT') or
          (v_carton.status='IN_TRANSIT' and p_status='RECEIVED')) then
    raise exception 'Invalid step. Current status: %. Driver must update the next step only.',v_carton.status;
  end if;
  update public.inventory_transfer_cartons set status=p_status,note=nullif(trim(coalesce(p_note,'')),''),updated_at=now()
    where carton_code=v_carton.carton_code returning * into v_carton;
  insert into public.inventory_transfer_carton_events(carton_code,status,note,scanned_by)
    values(v_carton.carton_code,p_status,nullif(trim(coalesce(p_note,'')),''),null);
  return jsonb_build_object('carton_code',v_carton.carton_code,'receipt_no',v_carton.receipt_no,
    'carton_number',v_carton.carton_number,'total_cartons',v_carton.total_cartons,
    'from_branch',v_carton.from_branch,'to_branch',v_carton.to_branch,'status',v_carton.status,'updated_at',v_carton.updated_at);
end;
$$;

revoke all on function public.inventory_driver_client_key() from public,anon,authenticated;
revoke all on function public.set_inventory_driver_pin(text) from public,anon;
grant execute on function public.set_inventory_driver_pin(text) to authenticated;
revoke all on function public.driver_get_inventory_carton(text,text) from public;
grant execute on function public.driver_get_inventory_carton(text,text) to anon,authenticated;
revoke all on function public.driver_update_inventory_carton_status(text,text,text,text) from public;
grant execute on function public.driver_update_inventory_carton_status(text,text,text,text) to anon,authenticated;
