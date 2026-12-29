-- Fix E.164 phone validation with a bracketed plus sign.
alter table public.user_phone_numbers
  drop constraint if exists user_phone_numbers_phone_e164_check;
alter table public.user_phone_numbers
  add constraint user_phone_numbers_phone_e164_check
  check (phone_e164 ~ '^[+][1-9][0-9]{6,14}$');