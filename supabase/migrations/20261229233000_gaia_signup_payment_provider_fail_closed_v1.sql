-- Do not infer payment readiness from a country's legacy default provider field.
-- Preserve the existing Nigerian Paystack path; other countries remain unconfigured until provider certification.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_first text;
  v_last text;
  v_phone text;
  v_code text;
  v_country_code text;
  v_country_name text;
  v_payment_provider text;
  v_language text;
begin
  begin
    v_first := coalesce(
      new.raw_user_meta_data->>'first_name',
      new.raw_user_meta_data->>'full_name',
      split_part(coalesce(new.email, ''), '@', 1)
    );
    v_last := coalesce(new.raw_user_meta_data->>'last_name', '');
    v_phone := nullif(trim(coalesce(new.raw_user_meta_data->>'phone', new.phone, '')), '');
    v_country_code := upper(nullif(trim(new.raw_user_meta_data->>'country_code'), ''));

    if v_country_code is not null then
      select c.name,
             case when c.code = 'NG' then c.payment_provider else null end,
             c.default_language
        into v_country_name, v_payment_provider, v_language
        from public.countries c
       where c.code = v_country_code
         and c.enabled = true;
      if not found then
        v_country_code := null;
        v_country_name := null;
        v_payment_provider := null;
        v_language := null;
      end if;
    end if;

    v_code := upper(substring(md5(new.id::text || clock_timestamp()::text), 1, 8));

    insert into public.user_profiles (
      user_id, first_name, last_name, phone, email, referral_code,
      country, country_code, residence_country_code,
      payment_provider, preferred_language
    ) values (
      new.id, v_first, v_last, v_phone, new.email, v_code,
      v_country_name, v_country_code, v_country_code,
      v_payment_provider, coalesce(nullif(new.raw_user_meta_data->>'preferred_language', ''), v_language)
    )
    on conflict (user_id) do nothing;

  exception when unique_violation then
    begin
      insert into public.user_profiles (
        user_id, first_name, last_name, email, country,
        country_code, residence_country_code, payment_provider, preferred_language
      ) values (
        new.id, v_first, v_last, new.email, v_country_name,
        v_country_code, v_country_code, v_payment_provider,
        coalesce(nullif(new.raw_user_meta_data->>'preferred_language', ''), v_language)
      )
      on conflict (user_id) do nothing;
    exception when others then
      raise warning 'handle_new_user: profile insert failed for % — %', new.id, sqlerrm;
    end;
  when others then
    raise warning 'handle_new_user: unexpected error for % — %', new.id, sqlerrm;
  end;

  return new;
end;
$function$;
