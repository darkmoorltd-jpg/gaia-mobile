create or replace function public.eudr_record_batch_transformation_service(p_operator_id uuid,p_type text,p_facility_supplier_id uuid,p_occurred_at timestamptz,p_loss_reason text,p_notes text,p_lines jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_input numeric; v_output numeric; v_count int;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<2 then raise exception 'invalid_lines'; end if;
 if p_facility_supplier_id is not null and not exists(select 1 from public.eudr_suppliers s where s.id=p_facility_supplier_id and (s.owner_id=p_operator_id or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_operator_id and r.status='active'))) then raise exception 'facility_access_denied'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where coalesce(x->>'direction','') not in('input','output') or nullif(x->>'batch_id','') is null or nullif(x->>'quantity_kg','') is null or (x->>'quantity_kg')::numeric<=0) then raise exception 'invalid_batch_line'; end if;
 select count(*),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='input'),0),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='output'),0) into v_count,v_input,v_output from jsonb_array_elements(p_lines) x;
 if v_count<2 or v_input<=0 or v_output<=0 then raise exception 'input_and_output_required'; end if;
 if v_output>v_input then raise exception 'mass_balance_output_exceeds_input'; end if;
 if v_output<v_input and nullif(btrim(p_loss_reason),'') is null then raise exception 'loss_reason_required'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where not exists(select 1 from public.batches b join public.farms f on f.id=b.source_farm_id where b.id=(x->>'batch_id')::uuid and (f.user_id=p_operator_id or exists(select 1 from public.eudr_supplier_farm_links l join public.eudr_supplier_relationships r on r.supplier_id=l.supplier_id where l.farm_id=f.id and l.status='active' and r.operator_id=p_operator_id and r.status='active')))) then raise exception 'invalid_or_unauthorized_batch_line'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where x->>'direction'='input' and exists(select 1 from jsonb_array_elements(p_lines) y where y->>'direction'='output' and y->>'batch_id'=x->>'batch_id')) then raise exception 'batch_cannot_be_input_and_output'; end if;
 insert into public.eudr_batch_transformations(operator_id,transformation_type,facility_supplier_id,occurred_at,loss_reason,notes,created_by) values(p_operator_id,p_type,p_facility_supplier_id,p_occurred_at,p_loss_reason,p_notes,p_operator_id) returning id into v_id;
 insert into public.eudr_batch_transformation_lines(transformation_id,batch_id,direction,quantity_kg) select v_id,(x->>'batch_id')::uuid,x->>'direction',(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x; return v_id;
end $$;