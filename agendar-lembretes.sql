-- Rode no SQL Editor do Supabase, DEPOIS de publicar a função send-push-reminders.
-- Antes de rodar: troque COLE_AQUI pela mesma senha que você colocou em CRON_SECRET.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

-- Guarda a senha no cofre do Supabase (Vault)
do $$
declare
  senha text := 'COLE_AQUI';
  existente uuid;
begin
  if senha = 'COLE_AQUI' or length(senha) < 32 then
    raise exception 'Troque COLE_AQUI pela sua senha CRON_SECRET (32 caracteres ou mais).';
  end if;
  select id into existente from vault.secrets where name = 'ap05_cron_secret';
  if existente is null then
    perform vault.create_secret(senha, 'ap05_cron_secret');
  else
    perform vault.update_secret(existente, senha);
  end if;
end $$;

-- 09h, 12h, 15h, 18h e 21h de Brasília = 12, 15, 18, 21 e 00h no horário do servidor (UTC)
select cron.schedule(
  'ap05-lembretes-push',
  '0 0,12,15,18,21 * * *',
  $$
  select net.http_post(
    url := 'https://ozbzexfhvqrhenejixbv.supabase.co/functions/v1/send-push-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ap05_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- ===== PARA TESTAR (selecione só o trecho e rode, sem os dois traços) =====
-- Enviar agora:
-- select cron.schedule('ap05-teste', '* * * * *', (select command from cron.job where jobname = 'ap05-lembretes-push'));
-- Depois de receber a notificação, PARE o teste:
-- select cron.unschedule('ap05-teste');
-- Ver a resposta da função:
-- select status_code, content, error_msg, created from net._http_response order by created desc limit 5;
-- Desligar os lembretes de vez:
-- select cron.unschedule('ap05-lembretes-push');
