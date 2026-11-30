begin;

create function finance_private.restore_goal(p_payload jsonb, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  previous finance_private.requests%rowtype;
  goal_id uuid;
  result jsonb;
begin
  if uid is null then raise exception 'Please sign in.'; end if;
  if p_request_id is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid request.';
  end if;

  -- Serialize with archive, goal funding, and other commands for this owner.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into previous from finance_private.requests
    where user_id = uid and request_id = p_request_id;
  if found then
    if previous.action <> 'restore_goal' or previous.payload <> p_payload then
      raise exception 'Request ID already used for a different action.';
    end if;
    return previous.result;
  end if;

  update public.goals as g set status = 'active'
    where g.id = (p_payload->>'goal_id')::uuid and g.user_id = uid and g.status = 'archived'
    returning g.id into goal_id;
  if not found then raise exception 'Archived goal not found.'; end if;

  result := jsonb_build_object('goal_id', goal_id);
  insert into finance_private.requests(user_id, request_id, action, payload, result)
    values(uid, p_request_id, 'restore_goal', p_payload, result);
  return result;
end $$;

revoke all on function finance_private.restore_goal(jsonb, uuid) from public, anon, authenticated;
grant execute on function finance_private.restore_goal(jsonb, uuid) to authenticated;

create or replace function public.finance_command(p_action text, p_payload jsonb, p_request_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select case when p_action = 'restore_goal'
    then finance_private.restore_goal(p_payload, p_request_id)
    else finance_private.command(p_action, p_payload, p_request_id)
  end;
$$;

notify pgrst, 'reload schema';
commit;
