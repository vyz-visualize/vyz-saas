-- =============================================================================
-- VYZ · Endurecimento de segurança (Auditoria de 14 Pontos)
--
-- 1. Revoga EXECUTE de public.rls_auto_enable() para PUBLIC, anon e
--    authenticated (mantém o event trigger ensure_rls sob o owner postgres).
-- 2. Cria RPC atômica public.whatsapp_code_consume() com SELECT ... FOR UPDATE
--    para eliminar condição de corrida no contador de tentativas e no consumo
--    do código OTP de verificação do WhatsApp.
-- =============================================================================

revoke all on function public.rls_auto_enable() from public, anon, authenticated;

create or replace function public.whatsapp_code_consume(
  p_code_id uuid,
  p_matched boolean,
  p_max_attempts integer default 5
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.whatsapp_verification_codes%rowtype;
  v_next integer;
begin
  select *
  into v_row
  from public.whatsapp_verification_codes
  where id = p_code_id
  for update;

  if not found
     or v_row.consumed_at is not null
     or v_row.expires_at < now()
     or v_row.attempts >= p_max_attempts then
    return -1;
  end if;

  if p_matched then
    update public.whatsapp_verification_codes
    set consumed_at = now()
    where id = p_code_id;
    return 0;
  end if;

  v_next := v_row.attempts + 1;
  update public.whatsapp_verification_codes
  set attempts = v_next
  where id = p_code_id;
  return v_next;
end;
$$;

revoke all on function public.whatsapp_code_consume(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.whatsapp_code_consume(uuid, boolean, integer) to service_role;
