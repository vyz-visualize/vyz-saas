// Quem tem acesso a um dashboard: uma linha por pessoa (pelo link do navegador
// e, com login, pelo app), com a situação de uso. Tocar abre a folha com os
// detalhes e o "tirar acesso" (dois toques: o segundo confirma).

import { CLIENT_STATUS_LABEL, type ApiClientPerson } from "@vyz/shared";
import { useState } from "react";
import { Text, View } from "react-native";
import { api } from "@/lib/api";
import { statusColor } from "./cards";
import { IconLink, IconPhone } from "./icons";
import { Avatar, Button, Card, Chip, Divider, ListRow, Notice, Sheet, tapDone } from "./kit";
import { useTheme } from "./theme";
import { ago, duration, plural } from "./time";

function caption(p: ApiClientPerson, showDashboard: boolean): string {
  const seen = ago(p.lastVisitAt);
  // com vários dashboards na lista, o nome do dashboard vale mais que o e-mail (que está na folha)
  return [showDashboard ? p.dashboardName : (p.email ?? "Só pelo link"), seen ? `abriu ${seen}` : "ainda não abriu"].join(" · ");
}

export function PeopleList({ people, onChanged, showDashboard = false }: { people: ApiClientPerson[]; onChanged: () => void; showDashboard?: boolean }) {
  const t = useTheme();
  const [open, setOpen] = useState<ApiClientPerson | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = people.filter((p) => p.state !== "revoked");

  const close = () => {
    setOpen(null);
    setConfirm(false);
    setError(null);
  };
  const revoke = async () => {
    if (!open) return;
    if (!confirm) return setConfirm(true);
    setBusy(true);
    setError(null);
    try {
      await api(`/dashboards/${open.dashboardId}/access/${open.accessId}`, { method: "DELETE" });
      tapDone();
      close();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (list.length === 0) return null;
  return (
    <>
      <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
        {list.map((p, i) => {
          const c = statusColor(t, p.status);
          return (
            <View key={p.accessId}>
              {i > 0 ? <Divider inset={62} /> : null}
              <ListRow
                label={p.name}
                caption={caption(p, showDashboard)}
                icon={<Avatar name={p.name} size={36} />}
                right={
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Chip label={p.state === "expired" ? "Expirado" : p.app ? "App" : "Link"} tone={p.state === "expired" ? "warn" : p.app ? "accent" : "neutral"} />
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg }} />
                      <Text style={{ color: t.fg3, fontSize: 11.5 }}>{CLIENT_STATUS_LABEL[p.status]}</Text>
                    </View>
                  </View>
                }
                onPress={() => setOpen(p)}
              />
            </View>
          );
        })}
      </Card>

      <Sheet open={!!open} onClose={close} title={open?.name} caption={open ? `Acesso a ${open.dashboardName}` : undefined}>
        {open ? (
          <>
            <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
              <ListRow label={open.app ? "Entra pelo app e pelo link" : "Entra só pelo link"} caption={open.email ?? "Sem login no app"} icon={open.app ? <IconPhone color={t.fg2} size={18} /> : <IconLink color={t.fg2} size={18} />} />
              <Divider inset={62} />
              <ListRow
                label={open.lastVisitAt ? `Abriu ${ago(open.lastVisitAt)}` : "Ainda não abriu"}
                caption={open.visits30 > 0 ? `${plural(open.visits30, "visita", "visitas")} em 30 dias · ${duration(open.seconds30)} no total` : "Sem visitas nos últimos 30 dias"}
                icon={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: statusColor(t, open.status).fg }} />}
              />
            </Card>
            {open.hideSpend ? <Notice tone="info" text="Esta pessoa não vê o investimento." /> : null}
            <Notice text={error} />
            {open.canRevoke ? (
              <Button tone="danger" size="md" label={confirm ? "Confirmar: tirar o acesso" : "Tirar acesso"} busy={busy} onPress={revoke} />
            ) : (
              <Notice tone="info" text="Só quem criou este acesso ou um administrador pode tirar." />
            )}
            {confirm ? <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18, textAlign: "center" }}>O link para de abrir e o dashboard some do app da pessoa.</Text> : null}
          </>
        ) : null}
      </Sheet>
    </>
  );
}
