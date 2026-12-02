-- New Project is one transaction so a failed room, checklist, or board write
-- cannot leave a partly initialized project. Existing projects are not backfilled.
create function public.create_project_with_room_pages(
  project_key uuid, project_name text, client text, notes text, workflow text,
  room_specs jsonb, invoice_key uuid default null, timeline_key uuid default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  room_spec jsonb;
  room_key uuid;
  first_room uuid;
  page_key text;
  pages jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.user_profiles where id = auth.uid()
      and is_active and role in ('Admin','Employee')) then
    raise exception 'Studio team access required';
  end if;
  if workflow is null or workflow not in ('legacy','room_design_v2')
     or jsonb_typeof(room_specs) is distinct from 'array' or jsonb_array_length(room_specs) = 0 then
    raise exception 'Select a workflow and at least one room';
  end if;

  insert into public.projects(id,name,client_name,project_type,design_notes)
    values(project_key,project_name,client,'Whole Home',notes)
    on conflict (id) do nothing;
  if not found then
    -- The same dialog may retry after the server committed but the response was lost.
    select id into strict first_room from public.rooms where project_id = project_key
      order by sort_order, id limit 1;
    return first_room;
  end if;
  if workflow = 'room_design_v2' then
    insert into public.room_design_projects(project_id,created_by) values(project_key,auth.uid());
  end if;

  for room_spec in select value from jsonb_array_elements(room_specs) loop
    insert into public.rooms(project_id,name,sort_order)
      values(project_key,room_spec->>'name',(room_spec->>'sort_order')::integer)
      returning id into room_key;
    if (room_spec->>'sort_order')::integer = 0 then first_room := room_key; end if;
    page_key := case when workflow = 'room_design_v2' then 'room-design-v2:' || room_key || ':1'
                     else 'room-' || room_key end;
    pages := pages || jsonb_build_array(jsonb_build_object('id',page_key,'roomId',room_key,
      'title',room_spec->>'name','elements','[]'::jsonb));

    insert into public.material_items(project_id,room_id,item_label,client_product_name,category,sort_order,quantity,quantity_tbd)
      select project_key,room_key,item->>'item_label',item->>'client_product_name',
        item->>'category',ord - 1,null,(item->>'quantity_tbd')::boolean
      from jsonb_array_elements(room_spec->'items') with ordinality as items(item,ord);
  end loop;
  insert into public.design_boards(project_id,updated_by,board_state) values(project_key,auth.uid(),
    jsonb_build_object('pages',pages,'selectedPageId',pages->0->>'id',
      'comments','[]'::jsonb,'presentationExtraPages','[]'::jsonb));

  if invoice_key is not null then
    update public.financial_invoices set project_id=project_key,client_visible=true
      where id=invoice_key and project_id is null;
    if not found then raise exception 'Invoice is no longer available'; end if;
    update public.financial_invoice_payments set project_id=project_key where invoice_id=invoice_key;
  end if;
  if timeline_key is not null then
    update public.project_timelines set project_id=project_key,client_visible=true
      where id=timeline_key and project_id is null;
    if not found then raise exception 'Timeline is no longer available'; end if;
  end if;
  return first_room;
end;
$$;
revoke all on function public.create_project_with_room_pages(uuid,text,text,text,text,jsonb,uuid,uuid) from public, anon;
grant execute on function public.create_project_with_room_pages(uuid,text,text,text,text,jsonb,uuid,uuid) to authenticated;
