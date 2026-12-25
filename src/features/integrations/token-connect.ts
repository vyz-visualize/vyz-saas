// Conexão por token: a opção secundária ao login (OAuth). O cliente gera um token no app
// dele (no Meta, um app do próprio Business Manager com um usuário do sistema), cola no VYZ
// e o VYZ confere na hora, lista as contas e guarda o token no Vault como o do login.
// Serve enquanto o login da plataforma depende de aprovação (Análise do App do Meta).
// Só dados e regras puras: o tutorial aparece na tela e o servidor usa as mesmas regras.

import type { ProviderId } from "./providers";
import { VYZ_SA_EMAIL } from "./vyz-service-account";

/** Marca gravada nos escopos da conexão: o token veio colado pelo cliente, do app dele. */
export const TOKEN_SCOPE = "vyz:token";

export const isTokenConnection = (scopes: readonly string[] | null | undefined) => !!scopes?.includes(TOKEN_SCOPE);

export type TokenField = {
  name: string;
  label: string;
  placeholder?: string;
  hint?: string;
};

export type TokenStep = {
  title: string;
  text: string;
  link?: { href: string; label: string };
  /** Lista que acompanha o passo (permissões a marcar, por exemplo). */
  items?: string[];
  /** Texto para copiar com um clique (o e-mail da conta de serviço do VYZ, por exemplo). */
  copy?: string;
};

export type TokenGuide = {
  provider: ProviderId;
  /** Título do modal. */
  title: string;
  intro: string;
  steps: TokenStep[];
  fields: TokenField[];
  notes: string[];
};

/** Permissões do token do Meta. Só leitura: o VYZ não altera as contas de anúncio. */
export const META_TOKEN_PERMISSIONS = {
  required: ["ads_read", "business_management", "pages_show_list", "pages_read_engagement", "read_insights", "instagram_basic", "instagram_manage_insights"],
} as const;

export const TOKEN_GUIDES: Partial<Record<ProviderId, TokenGuide>> = {
  meta: {
    provider: "meta",
    title: "Conectar o Meta com token",
    intro:
      "Use enquanto o login do Meta não está liberado. Você cria um app seu no Meta, gera um token que não expira e cola aqui. Leva uns 10 minutos e é uma vez só por Business Manager. Traz as contas de anúncio, as Páginas e o Instagram ligado a elas.",
    steps: [
      {
        title: "Crie um app no Meta",
        text: "Clique em Criar app. Se pedir o caso de uso, escolha o de anúncios (API de Marketing) ou Outro; se pedir o tipo, escolha Empresa. Vincule o app ao portfólio empresarial (Business Manager) que tem as contas. O app pode ficar em modo de desenvolvimento.",
        link: { href: "https://developers.facebook.com/apps", label: "Abrir Meta for Developers" },
      },
      {
        title: "Deixe o segredo do app desligado",
        text: "No app, em Configurações do app > Avançado, confira que \"Exigir segredo do app\" está desligado. Ligado, o Meta recusa as leituras do VYZ.",
      },
      {
        title: "Crie um usuário do sistema",
        text: "Nas configurações do negócio, vá em Usuários > Usuários do sistema e clique em Adicionar. Dê um nome (por exemplo, VYZ) e escolha a função Administrador ou Funcionário.",
        link: { href: "https://business.facebook.com/settings/system-users", label: "Abrir usuários do sistema" },
      },
      {
        title: "Dê acesso às contas",
        text: "No usuário do sistema, clique em Atribuir ativos e marque: o app do passo 1, as contas de anúncio e as Páginas do Facebook (o Instagram vem junto com a Página). Nas contas de anúncio, ver o desempenho basta: o VYZ só lê.",
      },
      {
        title: "Gere o token",
        text: "Ainda no usuário do sistema, clique em Gerar novo token. Escolha o app do passo 1, em expiração escolha Nunca e marque estas permissões:",
        items: [...META_TOKEN_PERMISSIONS.required],
      },
      {
        title: "Copie e cole aqui",
        text: "Copie o token inteiro (começa com EAA) e cole no campo abaixo. O VYZ confere na hora e mostra as contas que ele enxerga.",
      },
    ],
    fields: [{ name: "token", label: "Token de acesso", placeholder: "EAA…", hint: "Fica guardado criptografado e não aparece de novo." }],
    notes: [
      "Agência: contas de clientes que chegam ao seu Business Manager como parceiro podem não aparecer enquanto o app do VYZ não tiver a aprovação do Meta. Se faltar alguma, gere o token no Business Manager do próprio cliente.",
      "Para cortar o acesso, desconecte aqui ou remova o usuário do sistema no Business Manager.",
    ],
  },

  google: {
    provider: "google",
    title: "Conectar o Google Ads sem o login do Google",
    intro:
      "Use se o login do Google mostrar \"Este app está bloqueado\" ou se a sua empresa não deixa autorizar apps. Você dá ao VYZ acesso só de leitura na conta do Google Ads e informa o ID dela. Leva 2 minutos e não precisa de senha nem de chave.",
    steps: [
      {
        title: "Copie o e-mail de leitura do VYZ",
        text: "É uma conta de serviço do VYZ, usada só para ler os dados dos seus anúncios.",
        copy: VYZ_SA_EMAIL,
      },
      {
        title: "Adicione como Somente leitura no Google Ads",
        text: "No Google Ads, clique em Administrador (ícone de engrenagem) > Acesso e segurança > botão + . Cole o e-mail, escolha o nível Somente leitura e clique em Adicionar conta. Não precisa aceitar convite: o acesso vale na hora. Se você usa uma conta de administrador (MCC), pode adicionar nela para liberar todas as contas de baixo.",
        link: { href: "https://ads.google.com/aw/accountaccess/users", label: "Abrir Acesso e segurança" },
      },
      {
        title: "Informe o ID da conta",
        text: "O ID tem 10 números (123-456-7890) e aparece no topo do Google Ads, ao lado do nome da conta. Se adicionou numa MCC, informe o ID da MCC. O VYZ confere na hora e mostra as contas que enxerga.",
      },
    ],
    fields: [{ name: "customer_id", label: "ID da conta do Google Ads", placeholder: "123-456-7890" }],
    notes: [
      "O VYZ só lê: não altera campanhas, orçamentos nem anúncios. Para cortar o acesso, desconecte aqui ou tire o e-mail em Acesso e segurança.",
      "Se o Google Ads recusar o e-mail por regra de domínio da sua empresa, peça ao administrador da conta para liberar ou use a conta de administrador (MCC) de quem cuida dos anúncios.",
    ],
  },

  ga4: {
    provider: "ga4",
    title: "Conectar o GA4 sem o login do Google",
    intro:
      "Use se o login do Google mostrar \"Este app está bloqueado\" ou se a sua empresa não deixa autorizar apps. O jeito mais rápido é dar ao VYZ acesso de Leitor na propriedade e informar o ID dela (2 minutos, sem senha nem chave). Se preferir, cole a chave JSON de uma conta de serviço sua (veja no fim).",
    steps: [
      {
        title: "Copie o e-mail de leitura do VYZ",
        text: "É uma conta de serviço do VYZ, usada só para ler os relatórios do GA4.",
        copy: VYZ_SA_EMAIL,
      },
      {
        title: "Adicione como Leitor no GA4",
        text: "No GA4, vá em Administrador > Gerenciamento de acesso à propriedade > botão + > Adicionar usuários. Cole o e-mail, desmarque \"Notificar novos usuários por e-mail\", escolha a função Leitor e clique em Adicionar.",
        link: { href: "https://analytics.google.com/analytics/web/", label: "Abrir o GA4" },
      },
      {
        title: "Informe o ID da propriedade",
        text: "Em Administrador > Detalhes da propriedade, copie o ID da propriedade (só números, como 412345678) e cole abaixo. O VYZ confere na hora.",
      },
    ],
    fields: [
      { name: "property", label: "ID da propriedade do GA4", placeholder: "412345678" },
      {
        name: "json",
        label: "Ou: chave JSON da sua conta de serviço (opcional)",
        placeholder: '{ "type": "service_account", … }',
        hint: "Só se a sua empresa não deixa adicionar e-mails de fora. Com a chave colada, o ID acima não é usado. Fica guardada criptografada e não aparece de novo.",
      },
    ],
    notes: [
      "Chave própria: no Google Cloud, crie um projeto, ative a Google Analytics Data API e a Admin API, crie uma conta de serviço em IAM e administrador > Contas de serviço, baixe a chave em Chaves > Adicionar chave > JSON, adicione o e-mail dela como Leitor no GA4 e cole o conteúdo do arquivo no campo acima.",
      "O VYZ só lê. Para cortar o acesso, desconecte aqui ou tire o e-mail do GA4.",
    ],
  },

  tiktok: {
    provider: "tiktok",
    title: "Conectar o TikTok Ads com o seu app",
    intro:
      "Para quem já tem um app aprovado no TikTok for Business Developers. Você autoriza a sua conta de anúncios no seu app e cola aqui o App ID, o Secret e o código de autorização; o VYZ troca pelo token de longo prazo.",
    steps: [
      {
        title: "Abra o seu app",
        text: "No portal de desenvolvedores do TikTok for Business, vá em Meus apps e abra o app aprovado (com as permissões de gestão e de relatórios de anúncios). Copie o App ID e o Secret.",
        link: { href: "https://business-api.tiktok.com/portal/apps", label: "Abrir meus apps" },
      },
      {
        title: "Autorize a conta de anúncios",
        text: "Abra o link de autorização do anunciante (Advertiser authorization URL) do app, entre com a conta que gerencia os anúncios e confirme. O TikTok abre o endereço de retorno do app com auth_code= no endereço.",
      },
      {
        title: "Cole aqui",
        text: "Cole o App ID, o Secret e o endereço inteiro do retorno (ou só o auth_code). O código vale por 1 hora e só uma vez: se passar disso, autorize de novo.",
      },
    ],
    fields: [
      { name: "app_id", label: "App ID" },
      { name: "secret", label: "Secret", hint: "Usado só nesta troca; não fica guardado." },
      { name: "auth_code", label: "Endereço do retorno ou auth_code" },
    ],
    notes: ["O token de longo prazo não expira. Para cortar o acesso, desconecte aqui ou revogue a autorização do app no TikTok."],
  },

  linkedin: {
    provider: "linkedin",
    title: "Conectar o LinkedIn Ads com o seu app",
    intro: "Para quem já tem um app no LinkedIn com o produto Advertising API aprovado. Você gera um token no seu app e cola aqui. O token vale 60 dias.",
    steps: [
      {
        title: "Abra o seu app",
        text: "No portal de desenvolvedores do LinkedIn, abra o app que tem o Advertising API aprovado.",
        link: { href: "https://www.linkedin.com/developers/apps", label: "Abrir meus apps" },
      },
      {
        title: "Gere o token",
        text: "Na aba Auth, abra as ferramentas de token OAuth 2.0 e clique em Create token. Marque as permissões abaixo e autorize com a conta que acessa as contas de anúncio:",
        items: ["r_ads", "r_ads_reporting"],
      },
      { title: "Cole aqui", text: "Copie o token de acesso e cole no campo abaixo. Perto dos 60 dias, o VYZ avisa para trocar." },
    ],
    fields: [{ name: "token", label: "Token de acesso", hint: "Fica guardado criptografado e não aparece de novo." }],
    notes: ["Para cortar o acesso, desconecte aqui ou remova a autorização do app no LinkedIn."],
  },

  hubspot: {
    provider: "hubspot",
    title: "Conectar o HubSpot com token",
    intro: "Use enquanto o login do HubSpot não está liberado. Você cria um app privado na sua conta, só com leitura, e cola o token aqui. O token não expira.",
    steps: [
      {
        title: "Crie um app privado",
        text: "No HubSpot, clique na engrenagem (Configurações) > Integrações > Apps privados > Criar app privado. Em contas mais novas, o caminho é Desenvolvimento > Apps legados > Criar app legado > Privado. Dê um nome (por exemplo, VYZ).",
      },
      { title: "Marque os escopos de leitura", text: "Na aba Escopos, marque estes três:", items: ["crm.objects.contacts.read", "crm.objects.deals.read", "crm.schemas.deals.read"] },
      { title: "Copie o token", text: "Crie o app, confirme e, na aba Autenticação, mostre e copie o token de acesso (começa com pat-). Cole no campo abaixo." },
    ],
    fields: [{ name: "token", label: "Token do app privado", placeholder: "pat-…", hint: "Fica guardado criptografado e não aparece de novo." }],
    notes: ["Para cortar o acesso, desconecte aqui ou exclua o app privado no HubSpot."],
  },

  pipedrive: {
    provider: "pipedrive",
    title: "Conectar o Pipedrive com token",
    intro: "Use enquanto o login do Pipedrive não está liberado. O token pessoal da API lê o que o seu usuário vê no Pipedrive.",
    steps: [
      {
        title: "Abra a página da API",
        text: "No Pipedrive, clique na sua foto no canto superior direito > Configurações pessoais > API.",
        link: { href: "https://app.pipedrive.com/settings/api", label: "Abrir a página da API" },
      },
      { title: "Copie o token", text: "Copie o seu token de API pessoal e cole no campo abaixo." },
    ],
    fields: [{ name: "token", label: "Token de API pessoal", hint: "Fica guardado criptografado e não aparece de novo." }],
    notes: ["Se você gerar um token novo no Pipedrive, o antigo para de funcionar: use Trocar token aqui."],
  },

  kommo: {
    provider: "kommo",
    title: "Conectar o Kommo com token",
    intro: "Use enquanto o login do Kommo não está liberado. Você cria uma integração privada na sua conta, gera um token de longa duração e cola aqui com o endereço da conta.",
    steps: [
      {
        title: "Crie uma integração privada",
        text: "No Kommo, vá em Configurações > Integrações > Criar integração e escolha integração privada. Dê um nome (por exemplo, VYZ), libere o acesso aos leads e aos contatos e salve.",
      },
      { title: "Gere o token de longa duração", text: "Abra a integração, vá na aba Chaves e escopos e clique em Gerar token de longa duração. Escolha a validade mais longa e copie o token." },
      { title: "Cole aqui com o endereço da conta", text: "O endereço é o que aparece no navegador quando você usa o Kommo, como suaempresa.kommo.com." },
    ],
    fields: [
      { name: "domain", label: "Endereço da conta", placeholder: "suaempresa.kommo.com" },
      { name: "token", label: "Token de longa duração", hint: "Fica guardado criptografado e não aparece de novo." },
    ],
    notes: ["Quando o token vencer, o VYZ avisa: gere outro na mesma integração e use Trocar token."],
  },

  salesforce: {
    provider: "salesforce",
    title: "Conectar o Salesforce com token",
    intro: "Você copia o token de acesso da sua sessão do Salesforce e cola aqui com o endereço da sua organização. Não precisa criar aplicativo no Salesforce.",
    steps: [
      {
        title: "Entre pelo Salesforce CLI",
        text: "Instale o Salesforce CLI e rode sf org login web. Entre com o seu usuário do Salesforce no navegador que abrir.",
        link: { href: "https://developer.salesforce.com/tools/salesforcecli", label: "Baixar o Salesforce CLI" },
      },
      { title: "Copie o token e o endereço", text: "Rode sf org display. Copie o Access Token e o Instance Url que aparecem." },
      { title: "Cole aqui", text: "O endereço é como https://suaempresa.my.salesforce.com. O token começa com 00D." },
    ],
    fields: [
      { name: "domain", label: "Endereço da organização (Instance Url)", placeholder: "https://suaempresa.my.salesforce.com" },
      { name: "token", label: "Token de acesso (Access Token)", hint: "Fica guardado criptografado e não aparece de novo." },
    ],
    notes: [
      "O token de sessão do Salesforce vence em algumas horas (o padrão é 2 horas). Quando vencer, os números do CRM param de atualizar até você colar um token novo em Trocar token.",
      "Para não precisar trocar o token, o caminho é o login do Salesforce, que ainda vai ser liberado.",
    ],
  },

  hotmart: {
    provider: "hotmart",
    title: "Conectar a Hotmart pela API",
    intro:
      "Use as credenciais oficiais da Hotmart Developers para importar vendas aprovadas, receita líquida, reembolsos e ticket médio automaticamente. O VYZ renova o token de acesso sozinho quando vence.",
    steps: [
      {
        title: "Abra as credenciais da Hotmart",
        text: "No painel da Hotmart, acesse Ferramentas > Credenciais da Hotmart (ou Developers) e clique em Criar credencial para a API de Vendas.",
        link: { href: "https://app.hotmart.com/tools/credentials", label: "Abrir Credenciais na Hotmart" },
      },
      {
        title: "Escolha a API da Hotmart (Vendas)",
        text: "Selecione a opção API da Hotmart com permissão de leitura de histórico e resumo de vendas. Dê um nome como VYZ.",
      },
      {
        title: "Copie o Client ID e o Client Secret",
        text: "Cole os dois códigos nos campos abaixo. O VYZ valida na hora gerando um token de leitura e renova automaticamente nas próximas sincronizações.",
      },
    ],
    fields: [
      { name: "client_id", label: "Client ID", placeholder: "Ex.: 8a2f3c1e-..." },
      { name: "client_secret", label: "Client Secret", hint: "Fica guardado criptografado no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só lê o histórico de vendas: nunca altera produtos, preços ou assinaturas na Hotmart.",
      "Para revogar o acesso, desconecte aqui ou exclua a credencial no painel da Hotmart.",
    ],
  },

  kiwify: {
    provider: "kiwify",
    title: "Conectar a Kiwify pela API",
    intro:
      "Use as credenciais da API pública da Kiwify para importar vendas pagas, receita, reembolsos, chargebacks e ticket médio todos os dias. O VYZ renova o token automaticamente.",
    steps: [
      {
        title: "Abra a área de API na Kiwify",
        text: "No painel da Kiwify, acesse Apps > API e clique em Criar API Key (com permissão de leitura de vendas).",
        link: { href: "https://dashboard.kiwify.com.br/apps/api", label: "Abrir API na Kiwify" },
      },
      {
        title: "Copie Client ID, Client Secret e Account ID",
        text: "Ao criar a chave, a Kiwify exibe o Client ID, o Client Secret e o Account ID da sua conta. Copie os três.",
      },
      {
        title: "Cole aqui",
        text: "Preencha os campos abaixo. O VYZ gera o token de leitura na hora, testa a consulta de vendas e mantém a renovação automática ativa.",
      },
    ],
    fields: [
      { name: "account_id", label: "Account ID", placeholder: "Ex.: acc_123456 ou UUID da conta" },
      { name: "client_id", label: "Client ID", placeholder: "Cole o Client ID da Kiwify" },
      { name: "client_secret", label: "Client Secret", hint: "Fica guardado criptografado no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só consulta a leitura de vendas da conta informada em Account ID.",
      "Para revogar o acesso, desconecte aqui ou remova a chave em Apps > API na Kiwify.",
    ],
  },

  woocommerce: {
    provider: "woocommerce",
    title: "Conectar o WooCommerce pela API REST",
    intro:
      "Gere uma chave somente leitura no painel do WordPress para importar pedidos concluídos, faturamento, reembolsos e ticket médio todos os dias.",
    steps: [
      {
        title: "Abra as chaves da API REST no WordPress",
        text: "No painel do WordPress, acesse WooCommerce > Configurações > Avançado > API REST e clique em Adicionar chave.",
      },
      {
        title: "Crie uma chave somente leitura",
        text: "Dê uma descrição como VYZ, escolha um usuário administrador e marque Permissões como Leitura. Clique em Gerar chave de API.",
      },
      {
        title: "Informe a URL da loja e as chaves",
        text: "Copie a Consumer Key (começa com ck_) e a Consumer Secret (começa com cs_) e cole nos campos abaixo junto com o endereço HTTPS da loja.",
      },
    ],
    fields: [
      { name: "store_url", label: "URL da loja (HTTPS)", placeholder: "https://sualoja.com.br" },
      { name: "consumer_key", label: "Consumer Key", placeholder: "ck_..." },
      { name: "consumer_secret", label: "Consumer Secret", placeholder: "cs_...", hint: "Fica guardada criptografada no Vault e não aparece de novo." },
    ],
    notes: [
      "A loja precisa responder por HTTPS em endereço público válido.",
      "Com permissão de Leitura, o VYZ nunca altera pedidos, estoque ou preços no WooCommerce.",
      "Para cortar o acesso, desconecte aqui ou revogue a chave em WooCommerce > Configurações > Avançado > API REST.",
    ],
  },

  shopify: {
    provider: "shopify",
    title: "Conectar o Shopify pela Admin API",
    intro:
      "Use um token da Admin API da sua loja Shopify para importar pedidos pagos, receita líquida, reembolsos e ticket médio automaticamente.",
    steps: [
      {
        title: "Crie um app personalizado no Shopify",
        text: "No admin do Shopify, vá em Configurações > Apps e canais de vendas > Desenvolver apps e clique em Criar um app (por exemplo, VYZ).",
        link: { href: "https://admin.shopify.com", label: "Abrir Admin do Shopify" },
      },
      {
        title: "Marque a permissão read_orders",
        text: "Em Configurar escopos da Admin API, marque read_orders (somente leitura de pedidos) e salve.",
      },
      {
        title: "Instale o app e copie o token",
        text: "Clique em Instalar app e revele o Token de acesso da Admin API (começa com shpat_). Cole abaixo junto com o domínio .myshopify.com da loja.",
      },
    ],
    fields: [
      { name: "domain", label: "Domínio da loja Shopify", placeholder: "minhaloja.myshopify.com" },
      { name: "token", label: "Admin API Access Token", placeholder: "shpat_...", hint: "Fica guardado criptografado no Vault e não aparece de novo." },
    ],
    notes: [
      "Use sempre o domínio oficial .myshopify.com da loja.",
      "O VYZ só lê os pedidos e nunca cria cobranças ou altera produtos.",
      "Para revogar o acesso, desconecte aqui ou desinstale o app personalizado no Shopify.",
    ],
  },

  nuvemshop: {
    provider: "nuvemshop",
    title: "Conectar a Nuvemshop pela API",
    intro:
      "Informe o Store ID e o Access Token da sua loja Nuvemshop para sincronizar pedidos pagos, faturamento, cancelamentos e ticket médio.",
    steps: [
      {
        title: "Obtenha o Store ID e o Access Token",
        text: "No painel de parceiros ou aplicativo privado da Nuvemshop, gere um Access Token com permissão read_orders e anote o número do Store ID da loja.",
        link: { href: "https://partners.nuvemshop.com.br", label: "Abrir Portal Nuvemshop" },
      },
      {
        title: "Cole os dados abaixo",
        text: "Informe o Store ID (apenas números) e o Access Token. O VYZ valida a loja na hora e inicia a leitura dos pedidos.",
      },
    ],
    fields: [
      { name: "store_id", label: "Store ID", placeholder: "1234567" },
      { name: "token", label: "Access Token", hint: "Fica guardado criptografado no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só consulta a loja e os pedidos (somente leitura).",
      "Para revogar o acesso, desconecte aqui ou remova a autorização do aplicativo no painel da Nuvemshop.",
    ],
  },

  eduzz: {
    provider: "eduzz",
    title: "Conectar a Eduzz pela API MyEduzz",
    intro:
      "Cole o Personal Token (ou Access Token) da API MyEduzz com permissão de leitura de vendas para acompanhar vendas pagas, ganho líquido, reembolsos e ticket médio.",
    steps: [
      {
        title: "Acesse o Console de Desenvolvedores da Eduzz",
        text: "Entre no Console da Eduzz, crie ou abra seu aplicativo pessoal e gere um Personal Token com o escopo myeduzz_sales_read.",
        link: { href: "https://console.eduzz.com", label: "Abrir Console Eduzz" },
      },
      {
        title: "Copie e cole o token aqui",
        text: "Cole o token no campo abaixo. O VYZ testa a leitura na API MyEduzz v1 e já importa os últimos 90 dias de vendas.",
      },
    ],
    fields: [
      { name: "token", label: "Personal Token / Access Token", hint: "Fica guardado criptografado no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só usa leitura de vendas (myeduzz_sales_read) e nunca altera produtos ou assinaturas.",
      "Para revogar o acesso, desconecte aqui ou revogue o token no Console Eduzz.",
    ],
  },
};

/** Campos que não são segredo (aparecem enquanto a pessoa digita). */
export const PLAIN_FIELDS = new Set(["app_id", "domain", "customer_id", "property", "client_id", "account_id", "store_url", "store_id", "consumer_key"]);

/** O auth_code do TikTok, colado sozinho ou dentro do endereço do retorno. */
export function tiktokAuthCode(raw: string): string {
  const text = raw.trim();
  const fromUrl = /[?&]auth_code=([^&#\s]+)/.exec(text)?.[1];
  return decodeURIComponent(fromUrl ?? text).replace(/\s+/g, "");
}

/** Validade de um JWT (o token de longa duração do Kommo é um), sem conferir assinatura: só para avisar antes de vencer. */
export function jwtExpiry(token: string): string | undefined {
  const payload = token.split(".")[1];
  if (!payload) return undefined;
  try {
    const exp = (JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: unknown }).exp;
    return typeof exp === "number" && exp > 0 ? new Date(exp * 1000).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

export const tokenGuide = (provider: ProviderId): TokenGuide | null => TOKEN_GUIDES[provider] ?? null;

/** Tira espaços, quebras de linha, aspas e um "Bearer " colados junto com o token. */
export function cleanToken(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim()
    .replace(/^bearer\s+/i, "")
    .replace(/\s+/g, "");
}

/** Token do Meta: começa com EAA e só tem letras e números. */
export function metaTokenProblem(token: string): string | null {
  if (!token) return "Cole o token gerado no Business Manager.";
  if (!/^EAA[A-Za-z0-9]+$/.test(token)) return "Esse não parece um token do Meta: ele começa com EAA e só tem letras e números.";
  if (token.length < 60 || token.length > 2048) return "O token parece incompleto. Copie de novo, inteiro.";
  return null;
}
