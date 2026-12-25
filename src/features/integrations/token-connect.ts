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
      "Não precisa saber programar: leva cerca de 2 minutos. Use as credenciais oficiais da Hotmart para importar vendas aprovadas, receita líquida, reembolsos e ticket médio automaticamente. O VYZ renova o acesso sozinho.",
    steps: [
      {
        title: "Abra as credenciais da Hotmart",
        text: "No painel da Hotmart, clique em Ferramentas > Credenciais da Hotmart e depois em Criar credencial para a API de Vendas.",
        link: { href: "https://app.hotmart.com/tools/credentials", label: "Abrir Credenciais na Hotmart" },
      },
      {
        title: "Escolha a API da Hotmart (Vendas)",
        text: "Selecione a opção API da Hotmart com permissão somente de leitura de histórico e resumo de vendas. Dê um nome como VYZ.",
      },
      {
        title: "Copie o Client ID e o Client Secret",
        text: "Cole os dois códigos nos campos abaixo. O VYZ valida na hora e mantém a atualização automática ativa.",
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
      "Não precisa saber programar: leva cerca de 2 minutos. Use as credenciais da Kiwify para importar vendas pagas, receita, reembolsos, chargebacks e ticket médio todos os dias. O VYZ renova o acesso automaticamente.",
    steps: [
      {
        title: "Abra a área de API na Kiwify",
        text: "No painel da Kiwify, clique em Apps > API e depois em Criar API Key (com permissão somente de leitura de vendas).",
        link: { href: "https://dashboard.kiwify.com.br/apps/api", label: "Abrir API na Kiwify" },
      },
      {
        title: "Copie Client ID, Client Secret e Account ID",
        text: "Ao criar a chave, a Kiwify mostra o Client ID, o Client Secret e o Account ID da sua conta. Copie os três.",
      },
      {
        title: "Cole aqui",
        text: "Preencha os campos abaixo. O VYZ testa a leitura na hora e mantém a renovação automática ativa.",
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
      "Não precisa saber programar: leva cerca de 2 minutos. Gere uma chave somente leitura no painel do WordPress para importar pedidos concluídos, faturamento, reembolsos e ticket médio todos os dias.",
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
      "Não precisa saber programar: leva cerca de 2 minutos. Crie uma chave de leitura na sua loja Shopify para importar pedidos pagos, receita líquida, reembolsos e ticket médio automaticamente.",
    steps: [
      {
        title: "Crie uma chave privada na sua loja",
        text: "No admin do Shopify, clique em Configurações > Apps e canais de vendas > Desenvolver apps (é só a área onde você cria uma chave privada da própria loja, sem programação) e clique em Criar um app com o nome VYZ.",
        link: { href: "https://admin.shopify.com", label: "Abrir Admin do Shopify" },
      },
      {
        title: "Libere apenas a leitura de pedidos",
        text: "Clique em Configurar escopos da Admin API, marque somente read_orders (permissão apenas para ler pedidos) e salve.",
      },
      {
        title: "Instale e copie a chave",
        text: "Clique em Instalar app e depois em Revelar token (começa com shpat_). Cole abaixo junto com o domínio .myshopify.com da loja.",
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
      "Não precisa saber programar: leva cerca de 2 minutos. Informe o número da loja (Store ID) e a chave de leitura (Access Token) para sincronizar pedidos pagos, faturamento, cancelamentos e ticket médio.",
    steps: [
      {
        title: "Pegue o Store ID e a chave de leitura",
        text: "No Portal de Parceiros da Nuvemshop (área oficial para gerar a chave da sua loja), crie ou abra um aplicativo privado marcando somente read_orders (permissão apenas para ler pedidos), copie o Access Token e anote o número do Store ID.",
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
      "Não precisa saber programar: leva cerca de 2 minutos. Cole sua chave de leitura (Personal Token) da Eduzz para acompanhar vendas pagas, ganho líquido, reembolsos e ticket médio todos os dias.",
    steps: [
      {
        title: "Gere sua chave de leitura na Eduzz",
        text: "Entre no Console de Desenvolvedores da Eduzz (área oficial da sua conta para copiar chaves de acesso), abra seu aplicativo pessoal e gere um Personal Token marcando somente myeduzz_sales_read (permissão apenas para ler vendas).",
        link: { href: "https://console.eduzz.com", label: "Abrir Console Eduzz" },
      },
      {
        title: "Copie e cole a chave aqui",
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

  activecampaign: {
    provider: "activecampaign",
    title: "Conectar o ActiveCampaign pela API",
    intro:
      "Não precisa saber programar: leva cerca de 1 minuto. Apesar do nome 'Desenvolvedor', você só copia os dois campos prontos na tela (URL e Chave) para importar envios, aberturas, cliques e contatos ativos.",
    steps: [
      {
        title: "Abra Configurações > Desenvolvedor no ActiveCampaign",
        text: "No menu lateral do ActiveCampaign, clique em Configurações (engrenagem) e depois em Desenvolvedor. Não precisa criar nada: a URL e a Chave já aparecem prontas no bloco Acesso à API.",
      },
      {
        title: "Copie a URL e a Chave (Key) e cole aqui",
        text: "Copie a URL (ex.: https://suaconta.api-us1.com) e a Chave (Key) e cole nos campos abaixo. O VYZ valida na hora e começa a leitura das campanhas.",
      },
    ],
    fields: [
      { name: "api_url", label: "URL da API", placeholder: "https://suaconta.api-us1.com" },
      { name: "api_key", label: "Chave da API (Key)", hint: "Fica guardada criptografada no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só lê campanhas, listas e contagem de contatos: nunca envia e-mails nem altera automações.",
      "Para revogar o acesso, desconecte aqui ou gere uma nova chave em Configurações > Desenvolvedor no ActiveCampaign.",
    ],
  },

  mailchimp: {
    provider: "mailchimp",
    title: "Conectar o Mailchimp pela API Key",
    intro:
      "Não precisa saber programar: leva cerca de 2 minutos. Crie uma API Key no Mailchimp para importar campanhas enviadas, aberturas, cliques, inscritos e receita de e-commerce automaticamente.",
    steps: [
      {
        title: "Abra a página de API keys no Mailchimp",
        text: "Clique na sua foto de perfil (canto superior direito) > Account & billing > Extras > API keys (ou use o link direto abaixo).",
        link: { href: "https://admin.mailchimp.com/account/api/", label: "Abrir API keys no Mailchimp" },
      },
      {
        title: "Clique em Create A Key",
        text: "Dê um nome fácil de lembrar (como VYZ) e clique em Generate Key.",
      },
      {
        title: "Copie e cole a chave completa abaixo",
        text: "Copie a chave inteira (ela termina com um código de servidor, como -us21) e cole aqui. O VYZ identifica o servidor sozinho e inicia a leitura.",
      },
    ],
    fields: [
      { name: "api_key", label: "API Key do Mailchimp", placeholder: "Ex.: 1a2b3c4d5e6f...-us21", hint: "Fica guardada criptografada no Vault e não aparece de novo." },
    ],
    notes: [
      "O VYZ só lê campanhas enviadas e resumo da audiência: nunca dispara e-mails nem altera contatos.",
      "Para revogar o acesso, desconecte aqui ou desative a chave em Extras > API keys no Mailchimp.",
    ],
  },

  klaviyo: {
    provider: "klaviyo",
    title: "Conectar o Klaviyo pela Private API Key",
    intro:
      "Não precisa saber programar: leva cerca de 2 minutos. Gere uma chave privada somente leitura (Read-Only Key) no Klaviyo para acompanhar campanhas de e-mail e listas automaticamente.",
    steps: [
      {
        title: "Abra Settings > API Keys no Klaviyo",
        text: "Clique no nome da sua conta (canto inferior esquerdo) > Settings > API Keys (ou abra pelo link direto abaixo).",
        link: { href: "https://www.klaviyo.com/settings/account/api-keys", label: "Abrir API Keys no Klaviyo" },
      },
      {
        title: "Crie uma chave somente leitura (Read-Only Key)",
        text: "Clique em Create Private API Key, dê o nome VYZ e escolha a opção Read-Only Key (somente leitura). Depois clique em Create.",
      },
      {
        title: "Copie a chave e cole aqui",
        text: "Copie a Private API Key (começa com pk_) e cole no campo abaixo.",
      },
    ],
    fields: [
      { name: "api_key", label: "Private API Key", placeholder: "pk_...", hint: "Fica guardada criptografada no Vault e não aparece de novo." },
    ],
    notes: [
      "Escolhendo Read-Only Key, o VYZ só lê dados da conta e nunca envia campanhas ou altera perfis.",
      "Para revogar o acesso, desconecte aqui ou exclua a chave em Settings > API Keys no Klaviyo.",
    ],
  },
  mercado: {
    provider: "mercado",
    title: "Conectar o Mercado Ads com Access Token",
    intro:
      "Não precisa saber programar, leva cerca de 3 minutos. Enquanto o login de 1 clique do Mercado Livre é ativado no servidor, você pode colar o Access Token da sua conta de anunciante para importar campanhas, cliques, investimento, vendas e ACOS do Product Ads.",
    steps: [
      {
        title: "Acesse o DevCenter do Mercado Livre",
        text: "Entre com a conta do vendedor/anunciante no portal de desenvolvedores do Mercado Livre e abra a sua aplicação (ou crie uma com permissão de leitura em Product Ads).",
        link: { href: "https://developers.mercadolivre.com.br/devcenter", label: "Abrir DevCenter Mercado Livre" },
      },
      {
        title: "Copie o Access Token da conta",
        text: "Gere ou copie o Access Token autorizado para a conta de anunciante (começa normalmente com APP_USR-...). Se souber o ID do anunciante ou do vendedor, você também pode preencher abaixo (opcional).",
      },
      {
        title: "Cole aqui e clique em Conferir e conectar",
        text: "O VYZ valida o token na hora, descobre automaticamente suas contas do Product Ads e salva o acesso criptografado no Vault, somente leitura.",
      },
    ],
    fields: [
      {
        name: "token",
        label: "Access Token do Mercado Livre",
        placeholder: "APP_USR-...",
        hint: "Token autorizado com permissão de leitura em Advertising / Product Ads.",
      },
      {
        name: "user_id",
        label: "ID do anunciante / usuário (opcional)",
        placeholder: "Ex.: 123456789",
        hint: "Deixe em branco para o VYZ descobrir automaticamente suas contas de Product Ads.",
      },
    ],
    notes: [
      "Acesso somente leitura: o VYZ nunca altera orçamentos, lances ou status de campanhas no Mercado Livre.",
      "O token é guardado criptografado no Vault e pode ser revogado quando você quiser.",
    ],
  },
  rd_station_marketing: {
    provider: "rd_station_marketing",
    title: "Conectar o RD Station Marketing com Access Token",
    intro:
      "Não precisa saber programar, leva cerca de 2 minutos. Você também pode conectar por login OAuth ou colar um Access Token da API do RD Station Marketing para importar entregas, aberturas, cliques de e-mail, conversões de Landing Pages e funil.",
    steps: [
      {
        title: "Abra sua conta no RD Station App Store / Desenvolvedores",
        text: "Acesse o painel de integrações do RD Station Marketing com um usuário administrador e gere o Access Token autorizado para leitura de Analytics.",
        link: { href: "https://appstore.rdstation.com/pt-BR/publisher", label: "Abrir portal RD Station" },
      },
      {
        title: "Copie o Access Token",
        text: "Copie o token completo (sem espaços antes ou depois) e cole no campo abaixo.",
      },
      {
        title: "Clique em Conferir e conectar",
        text: "O VYZ valida a leitura da sua conta RD Station Marketing e salva a credencial criptografada no Vault.",
      },
    ],
    fields: [
      {
        name: "token",
        label: "Access Token do RD Station Marketing",
        placeholder: "eyJhbGciOi...",
        hint: "Token OAuth válido com permissão de leitura em Analytics de E-mails e Conversões.",
      },
    ],
    notes: [
      "Acesso somente leitura: o VYZ nunca dispara e-mails nem altera fluxos de automação ou leads.",
      "O token fica criptografado no Vault e pode ser revogado no RD Station a qualquer momento.",
    ],
  },
};

/** Campos que não são segredo (aparecem enquanto a pessoa digita). */
export const PLAIN_FIELDS = new Set(["app_id", "domain", "customer_id", "property", "client_id", "account_id", "store_url", "store_id", "consumer_key", "api_url"]);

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

/** Formata o tutorial de conexão por token pronto para enviar no WhatsApp. */
export function formatTokenGuideForWhatsApp(guide: TokenGuide): string {
  const lines: string[] = [`*${guide.title}*`, "", guide.intro, ""];
  guide.steps.forEach((step, idx) => {
    const linkLine = step.link ? `\n   Link: ${step.link.href}` : "";
    lines.push(`${idx + 1}. *${step.title}*: ${step.text}${linkLine}`);
  });
  lines.push("");
  lines.push("Depois de gerar, basta colar no link de conexão do VYZ (o acesso é somente leitura).");
  return lines.join("\n");
}
