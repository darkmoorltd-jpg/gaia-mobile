do $migration$
declare
  v_definition text;
  v_old text := $old$
  v_phone := nullif(trim(coalesce(to_jsonb(new)->>'phone_e164','')), '');
  if v_phone is null then
    v_phone := regexp_replace(coalesce(to_jsonb(new)->>'phone',''), '[^0-9]', '', 'g');
    if length(v_phone) = 11 and left(v_phone,1) = '0' then
      v_phone := '+234' || substr(v_phone,2);
    elsif length(v_phone) = 13 and left(v_phone,3) = '234' then
      v_phone := '+' || v_phone;
    elsif length(v_phone) = 10 then
      v_phone := '+234' || v_phone;
    elsif v_phone <> '' then
      v_phone := '+' || v_phone;
    end if;
  end if;
$old$;
  v_new text := replace($new$
  if tg_op = 'UPDATE'
     and new.phone is distinct from old.phone
     and new.phone_e164 is not distinct from old.phone_e164 then
    new.phone_e164 := null;
  end if;
  v_phone := nullif(trim(coalesce(to_jsonb(new)->>'phone_e164','')), '');
  if v_phone is null then
    v_phone := regexp_replace(coalesce(to_jsonb(new)->>'phone',''), '[^0-9]', '', 'g');
    if length(v_phone) = 11 and left(v_phone,1) = '0' then
      v_phone := '+234' || substr(v_phone,2);
    elsif length(v_phone) = 13 and left(v_phone,3) = '234' then
      v_phone := '+' || v_phone;
    elsif length(v_phone) = 10 then
      v_phone := '+234' || v_phone;
    elsif v_phone <> '' then
      v_phone := '+' || v_phone;
    end if;
    if v_phone ~ '@PLUS@[1-9][0-9]{7,14}$' then
      new.phone_e164 := v_phone;
    end if;
  end if;
$new$, '@PLUS@', chr(92));
begin
  select pg_get_functiondef('public.enforce_farmer_identity_cross_table_uniqueness()'::regprocedure)
    into v_definition;
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
  elsif position('new.phone_e164 := v_phone' in v_definition) = 0 then
    raise exception 'Unexpected phone uniqueness trigger body; refusing migration';
  end if;
  v_definition := replace(v_definition, chr(92)||chr(92)||'+', chr(92)||'+');
  execute v_definition;
end;
$migration$;
