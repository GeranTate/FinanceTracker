-- All synthetic records roll back. Existing user history is unchanged.
begin;
insert into auth.users(id,aud,role,email) values('6f73b2ab-03db-4d60-9700-dff1c70e60a1','authenticated','authenticated','finance-bank-source@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','6f73b2ab-03db-4d60-9700-dff1c70e60a1',true);
do $$
declare g uuid; opening_id uuid; req uuid:=gen_random_uuid(); local_today date:=(now() at time zone 'America/New_York')::date; b bigint; cash bigint;
begin
 perform public.finance_command('initialize','{}',gen_random_uuid());
 g:=(public.finance_command('create_goal',jsonb_build_object('name','Synthetic Bank-funded goal','category','Other','color','sage','opening',0,'milestones',jsonb_build_array(jsonb_build_object('name','Main','target',10000,'due_date',local_today+90,'is_primary',true))),gen_random_uuid())->>'goal_id')::uuid;
 begin
  perform public.finance_command('deposit',jsonb_build_object('goal_id',g,'amount',100),gen_random_uuid());
  raise exception 'Unfunded goal deposit was accepted.';
 exception when others then if sqlerrm not like '%overdraw%' then raise; end if; end;
 perform public.finance_command('deposit','{"amount":10000,"note":"New cash enters Bank"}',gen_random_uuid());
 perform public.finance_command('deposit',jsonb_build_object('goal_id',g,'amount',2500),req);
 perform public.finance_command('deposit',jsonb_build_object('goal_id',g,'amount',2500),req);
 perform public.finance_command('emergency_deposit','{"amount":1500}',gen_random_uuid());
 opening_id:=(public.finance_command('create_goal',jsonb_build_object('name','Legacy new-source opening','category','Other','color','sage','opening',2000,'opening_source','new','milestones',jsonb_build_array(jsonb_build_object('name','Main','target',3000,'due_date',local_today+60,'is_primary',true))),gen_random_uuid())->>'goal_id')::uuid;
 select coalesce(sum(e.amount),0) into b from public.entries e join public.accounts a on a.id=e.account_id where a.kind='bank';
 select coalesce(sum(amount),0) into cash from public.entries;
 if b<>4000 or cash<>10000 then raise exception 'Funding created cash or failed to debit Bank.'; end if;
 if exists(select 1 from public.transactions t join public.entries e on e.transaction_id=t.id join public.accounts a on a.id=e.account_id where t.kind='deposit' and a.kind<>'bank') then raise exception 'New deposit bypassed Bank.'; end if;
 begin
  perform public.finance_command('deposit',jsonb_build_object('goal_id',g,'amount',5000),gen_random_uuid());
  raise exception 'Bank overdraft was accepted.';
 exception when others then if sqlerrm not like '%overdraw%' then raise; end if; end;
 if (select sum(amount) from public.entries)<>10000 then raise exception 'Failed funding did not roll back.'; end if;
end $$;
rollback;
select 'PASS: Bank-only goal funding, retry idempotency, Emergency Fund allocations, legacy opening requests, and insufficient-funds rollback. All test records rolled back.' as result;
