// Edge Function: envia o lembrete por Web Push para os aparelhos inscritos.
// Só responde a quem souber a senha CRON_SECRET (o agendador do banco).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const MENSAGEM = "Lembrete Finanças Ap05: hora de registrar os lançamentos diários!";

// Só enviamos para os serviços oficiais de notificação (Google, Apple, Mozilla, Microsoft)
const SERVIDORES = ["fcm.googleapis.com", "android.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];

function enderecoConfiavel(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && SERVIDORES.some((s) =>
      s.startsWith(".") ? url.hostname.endsWith(s) : url.hostname === s
    );
  } catch {
    return false;
  }
}

function responder(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

// Usa a chave secreta nova do Supabase se existir; senão, a antiga (service_role)
function chaveDoServidor(): string | undefined {
  try {
    const nova = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (nova) return nova;
  } catch { /* formato inesperado: usa a antiga */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return responder({ erro: "Use POST" }, 405);

  const senha = Deno.env.get("CRON_SECRET");
  if (!senha || req.headers.get("x-cron-secret") !== senha) return responder({ erro: "Não autorizado" }, 401);

  const publica = Deno.env.get("VAPID_PUBLIC_KEY");
  const privada = Deno.env.get("VAPID_PRIVATE_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const chave = chaveDoServidor();
  if (!publica || !privada || !url || !chave) return responder({ erro: "Faltam variáveis de ambiente" }, 500);

  try {
    webpush.setVapidDetails(url, publica.trim(), privada.trim());
    const banco = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

    const inscricoes = await banco.from("push_subscriptions").select("id,user_id,household_id,endpoint,p256dh,auth").limit(1000);
    if (inscricoes.error) throw inscricoes.error;
    const membros = await banco.from("household_members").select("user_id,household_id");
    if (membros.error) throw membros.error;

    // Só recebe quem realmente faz parte da família informada na inscrição
    const permitidos = new Set((membros.data ?? []).map((m) => `${m.user_id}:${m.household_id}`));
    const destinos = (inscricoes.data ?? []).filter((i) =>
      permitidos.has(`${i.user_id}:${i.household_id}`) && enderecoConfiavel(i.endpoint)
    );

    let enviados = 0, removidos = 0, falhas = 0;
    await Promise.all(destinos.map(async (i) => {
      try {
        await webpush.sendNotification(
          { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
          JSON.stringify({ body: MENSAGEM }),
          { TTL: 2 * 60 * 60, urgency: "high", timeout: 10000 }, // vale por 2 horas
        );
        enviados++;
      } catch (erro) {
        const status = (erro as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) { // aparelho que cancelou: apaga a inscrição
          const apagar = await banco.from("push_subscriptions").delete().eq("id", i.id);
          if (!apagar.error) removidos++;
        } else {
          falhas++;
          console.error("Falha no envio", i.id, status ?? String(erro));
        }
      }
    }));

    return responder({ inscricoes: inscricoes.data?.length ?? 0, enviados, removidos, falhas });
  } catch (erro) {
    console.error(erro);
    return responder({ erro: "Falha ao enviar. Veja os Logs da função." }, 500);
  }
});
