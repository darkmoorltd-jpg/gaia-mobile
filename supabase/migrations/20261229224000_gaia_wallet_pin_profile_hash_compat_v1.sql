-- The old profile verifier and input-provider route used two SHA-256 encodings.
-- Keep both available only for successful one-time migration to bcrypt.
do $$
declare v_def text; v_old text; v_new text;
begin
 v_old := 'v_ok:=v_profile_hash=encode(extensions.digest(convert_to(p_pin||p_user_id::text,''UTF8''),''sha256''),''hex'');';
 v_new := 'v_ok:=v_profile_hash=encode(extensions.digest(convert_to(p_pin||p_user_id::text,''UTF8''),''sha256''),''hex'') or v_profile_hash=encode(extensions.digest(convert_to(p_pin,''UTF8''),''sha256''),''hex'') or (p_legacy_hash is not null and v_profile_hash=p_legacy_hash);';
 v_def:=pg_get_functiondef('public.gaia_wallet_pin_verify_internal(uuid,text,text)'::regprocedure);
 if position(v_old in v_def)=0 then raise exception 'Legacy profile hash comparison not found'; end if;
 execute replace(v_def,v_old,v_new);
end $$;
