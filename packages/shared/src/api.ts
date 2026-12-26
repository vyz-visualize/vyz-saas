// Contrato da API /api/v1 (site ↔ app nativo). Mudou aqui, mudou nos dois.

export type ApiError = { code: string; message: string; fields?: Record<string, string> };

export type MeResponse = {
  user: { id: string; email: string | null; fullName: string; avatarUrl: string | null };
  defaultWorkspaceId: string | null;
  credits: number;
  workspaces: {
    id: string;
    name: string;
    role: "viewer" | "member" | "admin" | "owner";
    onboardingDone: boolean;
    plan: string | null;
    hasAccess: boolean;
    /** Teste grátis de 7 dias (conta criada no site sem comprar): acesso até periodEnd, sem plano (plan null). */
    trial?: boolean;
    /** Onde o plano foi contratado: no site muda no site; na loja muda no app. */
    planSource: "site" | "app_store" | "play_store" | null;
    period: "mensal" | "anual" | null;
    accounts: number;
    cancelAtPeriodEnd: boolean;
    periodEnd: string | null;
    /** Limite de usuários do plano. Ilimitado (Padrão para cima) vem como um número interno alto: use unlimitedMembers e nunca mostre este número. */
    maxMembers: number;
    /** Usuários ilimitados no plano: mostrar só o uso, sem total e sem bloquear convite. */
    unlimitedMembers: boolean;
    /** Marca da organização (cor e logo), em todos os planos. */
    brand: { color: string | null; logoUrl: string | null };
  }[];
  /**
   * Dashboards que um parceiro compartilhou com este login (cliente de quem contrata o VYZ).
   * Sem organização própria e com algum item aqui, o app abre na visão de cliente.
   */
  shared: SharedDashboard[];
  /** A senha ainda é a provisória que o parceiro gerou: o app pede uma nova antes de continuar. */
  mustSetPassword: boolean;
};

/** Um dashboard compartilhado com a pessoa logada (visão de cliente). */
export type SharedDashboard = {
  accessId: string;
  dashboardId: string;
  name: string;
  clientName: string;
  /** Nome de quem compartilhou (a organização do parceiro). */
  sharedBy: string;
  /** Marca de quem compartilhou. hideVyz só no Personalizado. */
  brand: { color: string | null; logoUrl: string | null; hideVyz: boolean };
  /** O parceiro escolheu não mostrar o investimento. */
  hideSpend: boolean;
};

export type DashboardSummary = {
  id: string;
  name: string;
  clientName: string;
  templateId: string;
  period: string;
  updatedAt: string;
  /** Cliente (workspace do painel) a que o dashboard pertence. */
  projectId: string | null;
  projectName: string | null;
  /** Pessoas com acesso ativo (link ou app) e a última visita de qualquer uma delas. */
  people: number;
  lastVisitAt: string | null;
};
export type DashboardsResponse = { dashboards: DashboardSummary[]; canCreate: boolean };

// ---- Criar dashboard pelo app -----------------------------------------------------------------

/** GET /workspaces/:id/dashboard-options: o que a pessoa pode escolher ao criar. */
export type DashboardOptionsResponse = {
  /** Dashboards em uso e o limite do plano. */
  used: number;
  limit: number;
  objectives: { id: string; label: string; hint: string }[];
  /** Visuais; locked = de um plano acima. */
  visuals: { id: string; name: string; description: string; locked: boolean }[];
  clients: { id: string; name: string }[];
  /** Contas ativas que podem alimentar o dashboard. */
  accounts: { id: string; name: string; platform: string; platformLabel: string; projectId: string | null; businessName: string | null }[];
};

/** POST /workspaces/:id/dashboards. As páginas saem das contas escolhidas (o servidor monta). */
export type CreateDashboardRequest = { name: string; objective: string; visual: string; projectId: string | null; accountIds: string[] };
export type CreateDashboardResponse = { id: string };

// ---- Clientes e acessos -----------------------------------------------------------------------

/** Situação do cliente pela última visita: até 7 dias, usando; até 21, esfriando; depois, parado. */
export type ApiClientStatus = "usando" | "esfriando" | "parado" | "nunca_abriu" | "sem_link";

export const CLIENT_STATUS_LABEL: Record<ApiClientStatus, string> = { usando: "Usando", esfriando: "Esfriando", parado: "Parado", nunca_abriu: "Nunca abriu", sem_link: "Sem acesso" };

/** Um cliente do parceiro (workspace do painel). */
export type ApiClient = {
  id: string;
  name: string;
  color: string | null;
  logoUrl: string | null;
  dashboards: number;
  /** Pessoas com acesso ativo aos dashboards dele. */
  people: number;
  status: ApiClientStatus;
  lastVisitAt: string | null;
  visits30: number;
};
export type ClientsResponse = { clients: ApiClient[] };

/** Uma pessoa com acesso a um dashboard: pelo link do navegador e, com login, pelo app. */
export type ApiClientPerson = {
  accessId: string;
  name: string;
  /** E-mail do login no app (null = só o link). */
  email: string | null;
  app: boolean;
  dashboardId: string;
  dashboardName: string;
  state: "active" | "expired" | "revoked";
  hideSpend: boolean;
  lastVisitAt: string | null;
  visits30: number;
  seconds30: number;
  status: ApiClientStatus;
  /** Quem está logado pode tirar este acesso (quem criou ou um admin). */
  canRevoke: boolean;
};

export type ApiClientVisit = { id: string; at: string; who: string; dashboardName: string; seconds: number; pages: string[]; device: "desktop" | "mobile" | "tablet" | null };

/** GET /workspaces/:id/clients/:clientId */
export type ClientDetailResponse = { client: ApiClient; dashboards: DashboardSummary[]; people: ApiClientPerson[]; timeline: ApiClientVisit[]; canShare: boolean };

/** GET /dashboards/:id/access */
export type DashboardAccessResponse = { people: ApiClientPerson[]; canShare: boolean };

/** POST /dashboards/:id/access. Com e-mail, a pessoa ganha (ou reaproveita) um login no app. */
export type GrantAccessRequest = { name: string; email?: string | null; hideSpend?: boolean };
export type GrantAccessResponse = {
  person: ApiClientPerson;
  /** Link do navegador (aparece só aqui). */
  url: string;
  /**
   * Login do app, quando foi pedido com e-mail. password vem só para conta nova (provisória:
   * o app pede a troca no primeiro acesso); existingAccount = a pessoa já tinha conta no VYZ.
   */
  login: { email: string; password: string | null; existingAccount: boolean } | null;
  /** Links do app nas lojas (null enquanto a loja não tem o link público). */
  stores: { appStore: string | null; playStore: string | null };
};

// ---- Notificações -----------------------------------------------------------------------------

/** O que a pessoa recebe por push. */
export type NotificationPrefs = {
  /** Resumo da manhã (o destaque mais importante do dia). */
  digest: boolean;
  /** Tipos de destaque que entram nas notificações. */
  attention: boolean;
  wins: boolean;
  ideas: boolean;
  /** Tarefas novas que o VYZ criou no A Fazer. */
  tasks: boolean;
  /** Um cliente abriu um dashboard compartilhado. */
  clientActivity: boolean;
  /** Nada no sábado e no domingo. */
  weekdaysOnly: boolean;
  /** Dashboards silenciados. */
  mutedDashboardIds: string[];
};
export type NotificationPrefsResponse = { prefs: NotificationPrefs };

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { digest: true, attention: true, wins: true, ideas: true, tasks: true, clientActivity: true, weekdaysOnly: false, mutedDashboardIds: [] };

export type PushTokenInput = { platform: "ios" | "android"; token: string; appVersion?: string };

export type DeleteAccountResponse = { deleted: true };

/** O que o app usa do dashboard live (o site recebe o objeto completo). */
export type ApiKpi = {
  id: string;
  label: string;
  value: number | null;
  previous?: number | null;
  delta: number | null;
  format: "money" | "int" | "decimal" | "pct" | "ratio";
  better: "up" | "down" | "neutral";
  note?: string;
  help?: string;
  /** Série diária (null = sem dado no dia). */
  spark?: (number | null)[];
};

export type ApiDailyPoint = { date: string; spend: number | null; value: number; conversions: number; roas: number | null; maturing: boolean };

export type ApiCampaign = {
  id: string;
  name: string;
  status: string;
  kind: string | null;
  spend: number | null;
  /** Fatia do investimento do período (0–1). */
  spendShare: number;
  value: number;
  conversions: number;
  roas: number | null;
  cpa: number | null;
  ctr?: number | null;
  cpc?: number | null;
  belowBreakEven?: boolean;
  resultLabel?: string;
};

export type ApiFunnelStep = { id: string; label: string; count: number; rate: number | null; cost: number | null };

export type ApiCreative = {
  id: string;
  name: string;
  format: string;
  thumbnailUrl: string | null;
  spend: number | null;
  value: number;
  conversions: number;
  roas: number | null;
  linkCtr: number | null;
  hookRate?: number | null;
  frequency?: number | null;
  fatigue?: { frequencyChange: number; ctrChange: number } | null;
};

export type ApiSlice = { key: string; label: string; spend: number | null; spendShare?: number; value: number; valueShare?: number; conversions: number; roas: number | null };

export type ApiAgeGender = { age: string; gender: string; spend: number | null; value: number; conversions: number; roas: number | null; valueShare: number };
export type ApiHeatCell = { weekday: number; hour: number; conversions: number; value: number; spend: number | null };
export type ApiSearchTerm = { term: string; matchType: string; campaignName: string; spend: number | null; clicks: number; conversions: number; value: number; roas: number | null };
export type ApiProduct = { id: string; title: string; imageUrl: string | null; spend: number | null; value: number; valueShare: number; conversions: number; roas: number | null };

export type ApiDashboardView = {
  kpis: ApiKpi[];
  daily?: ApiDailyPoint[];
  campaigns?: ApiCampaign[];
  breakEvenRoas?: number | null;
  hasData?: boolean;
  /** Meta */
  funnel?: ApiFunnelStep[];
  creatives?: ApiCreative[];
  placements?: ApiSlice[];
  ageGender?: ApiAgeGender[];
  regions?: ApiSlice[];
  devices?: ApiSlice[];
  /** Google */
  channels?: { channel: string; label: string; spend: number | null; value: number; conversions: number; roas: number | null }[];
  heatmap?: ApiHeatCell[];
  searchTerms?: ApiSearchTerm[];
  wastedTerms?: ApiSearchTerm[];
  wastedSpend?: number | null;
  wastedShare?: number;
  products?: ApiProduct[];
  impressionShare?: { share: number | null; lostBudget: number | null; lostRank: number | null };
  filterInfo?: { labels?: Record<string, Record<string, string>> };
};

/** Análise automática (o que mudou, o que vai bem, o que pede atenção). */
export type ApiInsight = {
  id: string;
  dashboardId: string;
  dashboardName: string;
  tone: "good" | "bad" | "info";
  title: string;
  body: string;
  metric?: string;
  campaignId?: string;
  /** Peso para ordenar (maior = mais importante). */
  weight?: number;
  /** Cliente (workspace do painel) do dashboard, quando a lista é da organização. */
  projectId?: string | null;
  projectName?: string | null;
};

export type ApiPulse = {
  id: string;
  name: string;
  platform: "meta" | "google" | "import";
  currency: string;
  spend: number | null;
  value: number;
  conversions: number;
  roas: number | null;
  previousSpend?: number | null;
  previousConversions?: number;
  projectId?: string | null;
  projectName?: string | null;
};

export type InsightsResponse = {
  period: "7d" | "30d" | "mes";
  insights: ApiInsight[];
  pulse: ApiPulse[];
  /** Quantos dashboards entraram no pulso e nos destaques, e quantos existem (a soma avisa quando não cobre tudo). */
  coverage?: { dashboards: number; total: number };
};

/** Resposta do VYZ no app. */
export type AgentReply = {
  text: string;
  card: { label: string; value: string; delta?: { text: string; good: boolean | null }; note?: string; hint?: string } | null;
  chart: { title: string; items: { label: string; value: number; display: string }[] } | null;
  dashboardId: string | null;
  suggestions: string[] | null;
  understood: boolean;
};

export type DashboardDataResponse = {
  /** Marca do dashboard: a logo dele (senão a do cliente, senão a da organização) e se a marca VYZ some (Personalizado). */
  brand?: { logoUrl: string | null; hideVyz: boolean };
  dashboard: {
    dashboard: { id: string; name: string; clientName: string; templateId: string };
    platform: "meta" | "google" | "import";
    status: "ok" | "no_accounts" | "no_data";
    currency: string;
    hideSpend?: boolean;
    current: { from: string; to: string; days: number };
    previous?: { from: string; to: string; days: number };
    maturingFrom?: string | null;
    view: ApiDashboardView;
    /** Ordem das seções configurada no desktop (paridade Desktop ↔ Mobile). */
    sectionOrder?: string[];
    /** Preferências de métricas (metric_prefs) configuradas no desktop. */
    metricPrefs?: unknown;
    /** Site (GA4) das propriedades ligadas. */
    site?: { sessions: number; previousSessions: number; conversions: number; previousConversions: number; revenue: number; channels: { channel: string; sessions: number; conversions: number }[] };
    /** Dashboards com Meta e Google: as duas plataformas (filtro com ?plataforma=). */
    platforms?: ("meta" | "google")[];
  };
  insights?: ApiInsight[];
};

// ---- A Fazer ---------------------------------------------------------------------------------

export type ApiTaskStatus = "planejado" | "em_andamento" | "concluido" | "cancelado";
export type ApiTaskStage = "midia_paga" | "cro" | "crm" | "criativos" | "relatorio" | "outro";
export type ApiTaskPriority = "alta" | "media" | "baixa";
export type ApiTaskSituation = "no_prazo" | "atrasado" | "concluido" | "sem_prazo";

export type ApiTask = {
  id: string;
  title: string;
  detail: string | null;
  status: ApiTaskStatus;
  stage: ApiTaskStage;
  priority: ApiTaskPriority;
  situation: ApiTaskSituation;
  startDate: string | null;
  dueDate: string | null;
  assignees: string[];
  groupId: string | null;
  projectId: string | null;
  projectName: string | null;
  dashboardId: string | null;
  platform: string | null;
  source: "manual" | "insight" | "playbook";
  autoNote: string | null;
  /** Criada pelo VYZ e ainda não aberta. */
  isNew: boolean;
  createdAt: string;
  completedAt: string | null;
  /** Mudança de campanha que a tarefa sugere (pausar ou orçamento), ou null. */
  action: { kind: "pause" | "budget"; platform: "meta" | "google" | "tiktok"; campaignName: string; from: number | "active" | "paused"; to: number | "active" | "paused"; currency: string } | null;
  /** A sugestão pronta para mostrar, ou null. O VYZ não altera a conta: a pessoa faz no gerenciador e marca a tarefa (feita ou ignorada). */
  suggestion?: ApiTaskSuggestion | null;
  /** Legado (botão de aplicar das versões antigas do app): sempre null. */
  actionText: string | null;
};

/** O que mudar numa campanha e como fazer no gerenciador da plataforma. */
export type ApiTaskSuggestion = {
  kind: "pause" | "budget";
  platform: "meta" | "google" | "tiktok";
  /** "Pausar a campanha X" ou "Orçamento diário de X: de R$ 100,00 para R$ 80,00". */
  text: string;
  /** Os dois lados do "de → para", já formatados. */
  from: string;
  to: string;
  steps: string[];
  managerName: string;
  managerUrl: string;
};

/** Legado: mudança aplicada numa plataforma. O VYZ não aplica mais; a lista vem vazia. */
export type ApiOptimizationRun = {
  id: string;
  taskId: string | null;
  description: string;
  mode: "manual" | "auto";
  status: "applied" | "failed" | "undone" | "undo_failed";
  error: string | null;
  appliedAt: string;
  undoneAt: string | null;
  canUndo: boolean;
};

/** GET /workspaces/:id/tasks (?abertas=1 só as abertas). */
export type TasksResponse = { today: string; level: "basic" | "full"; canEdit: boolean; tasks: ApiTask[]; runs: ApiOptimizationRun[] };

/** Legado: POST /workspaces/:id/tasks/:taskId/apply e POST /workspaces/:id/optimizations/:runId/undo (respondem "forbidden"). */
export type OptimizationRunResponse = { run: ApiOptimizationRun };

/** PATCH /workspaces/:id/tasks/:taskId (no app: status, prioridade, etapa, prazo). */
export type TaskPatchRequest = Partial<{ title: string; status: ApiTaskStatus; stage: ApiTaskStage; priority: ApiTaskPriority; dueDate: string | null }>;
export type TaskPatchResponse = { task: ApiTask };

export const TASK_STATUS_LABEL: Record<ApiTaskStatus, string> = { planejado: "Planejado", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
export const TASK_STAGE_LABEL: Record<ApiTaskStage, string> = { midia_paga: "Mídia paga", cro: "CRO", crm: "CRM", criativos: "Criativos", relatorio: "Relatório", outro: "Outro" };
export const TASK_PRIORITY_LABEL: Record<ApiTaskPriority, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };
export const TASK_SITUATION_LABEL: Record<ApiTaskSituation, string> = { no_prazo: "No prazo", atrasado: "Atrasado", concluido: "Concluído", sem_prazo: "Sem prazo" };
