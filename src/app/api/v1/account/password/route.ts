// POST /api/v1/account/password { password }: o cliente troca a senha provisória
// (gerada pelo parceiro ao compartilhar) pela dele, no primeiro acesso ao app.
// Só vale enquanto a senha da conta ainda é a provisória.

import { z } from "zod";
import { apiFailure } from "@/server/auth/api-errors";
import { apiJson, bearerSession, unauthorized, apiError } from "@/server/auth/bearer";
import { hitRateLimit } from "@/server/security/rate-limit";
import { replaceTempPassword } from "@/server/share/client-access";

const Input = z.object({ password: z.string().min(8).max(72) });

export async function POST(request: Request) {
  const session = await bearerSession(request);
  if (!session) return unauthorized();
  if (!(await hitRateLimit("temp_password_user", session.userId))) return apiError("rate_limited", "Muitas tentativas. Espere um pouco.", 429);
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("validation", "A senha precisa ter pelo menos 8 caracteres.", 400);
  try {
    await replaceTempPassword(session, parsed.data.password);
    return apiJson({ ok: true });
  } catch (err) {
    return apiFailure(err, "senha provisória", "Não foi possível salvar a senha agora. Tente de novo.");
  }
}
