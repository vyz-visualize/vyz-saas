"use client";

// Páginas do orgânico (Instagram e Página do Facebook): "Orgânico" (cards, série
// diária e a tabela por perfil) e "Conteúdo" (ranking de posts, reels e stories e
// o que cada formato entrega). Os números vêm em data.organic (server/analytics/queries).

import { useState } from "react";
import { PostLink } from "@/features/analytics/creatives/PostLink";
import { LineChart } from "@/components/charts/LineChart";
import { addDays, diffDays } from "@/features/sync/dates";
import { int, pct } from "@/lib/format";
import { KIND_LABEL, type OrganicPostVM, type OrganicProfileVM } from "../organic";
import { ddmm } from "../ranges";
import type { PageProps } from "../shared";
import { DataTable, InlineBar, KpiCard, NoData, Panel, Thumb } from "../ui";

const PLATFORM_LABEL = { instagram: "Instagram", facebook: "Página do Facebook" } as const;
const num = (v: number | null) => (v === null ? "—" : int(v));
const rate = (v: number | null) => (v === null ? "—" : pct(v, 1));

function NoOrganic() {
  return (
    <Panel title="Orgânico">
      <NoData text="Ligue um Instagram ou uma Página do Facebook a este dashboard (em Editar) para ver os números do orgânico." />
    </Panel>
  );
}

export function OrganicOverview({ data, only }: PageProps & { only?: "instagram" | "facebook" }) {
  const o = data.organic;
  if (!o || !o.profiles.length) return <NoOrganic />;
  const today = addDays(data.current.to, 1);
  const ago = o.daily.map((d) => diffDays(d.date, today));
  // só as publicações das redes desta aba (Instagram ou Página)
  const nets = new Set(only ? [only] : o.profiles.map((p) => p.platform));
  const posts = o.posts.filter((p) => nets.has(p.platform));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 @[640px]:grid-cols-3 @[1040px]:grid-cols-4 @[1280px]:grid-cols-7">
        {o.kpis.map((k) => (
          <KpiCard key={k.id} kpi={k} currency={data.currency} maturing={0} featured={k.id === "followers"} />
        ))}
      </div>
      <div className="grid gap-3 @[1040px]:grid-cols-3">
        <Panel title="Visualizações por dia" subtitle={`${ddmm(data.current.from)} a ${ddmm(data.current.to)} · somando os perfis`} className="min-w-0 @[1040px]:col-span-2">
          {o.daily.length ? (
            <LineChart
              height={220}
              values={o.daily.map((d) => d.views)}
              ago={ago}
              formatY={(v) => int(v)}
              summary={`Visualizações por dia: ${int(o.daily.reduce((a, d) => a + d.views, 0))} no período.`}
            />
          ) : (
            <NoData />
          )}
        </Panel>
        <Panel title="Interações por formato" subtitle="Só as publicações feitas no período, com os números de vida inteira de cada uma (o total do topo conta tudo o que o perfil recebeu no período, inclusive em posts antigos).">
          <KindBars data={data} />
        </Panel>
      </div>
      <Panel title="Publicações" subtitle={postsSubtitle(posts.length, only ? (o.postsByPlatform[only] ?? posts.length) : o.postsInPeriod)}>
        <PostGallery posts={posts} />
      </Panel>
      <Panel title="Cada perfil" subtitle="Seguidores no fim do período e o que cada um entregou.">
        <ProfilesTable rows={o.byProfile} />
      </Panel>
    </div>
  );
}

/** "30 com mais interações, de 107 publicações do período" (a lista é o ranking, não as mais recentes). */
function postsSubtitle(shown: number, total: number): string {
  const tail = "números de vida inteira de cada uma";
  if (shown < total) return `As ${int(shown)} com mais interações, de ${int(total)} publicações do período · ${tail}`;
  return `${int(shown)} ${shown === 1 ? "publicação" : "publicações"} do período, da com mais interações para a com menos · ${tail}`;
}

function KindBars({ data }: PageProps) {
  const kinds = data.organic?.byKind ?? [];
  if (!kinds.length) return <NoData text="Nenhum post no período." />;
  const max = Math.max(...kinds.map((k) => k.interactions)) || 1;
  return (
    <ul className="space-y-2.5 text-[12.5px] tnum">
      {kinds.map((k) => (
        <li key={k.kind}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <span className="font-medium">
              {KIND_LABEL[k.kind] ?? k.kind} <span className="font-normal text-fg-2">· {int(k.posts)} {k.posts === 1 ? "post" : "posts"}</span>
            </span>
            <span className="font-semibold">{int(k.interactions)}</span>
          </div>
          <InlineBar share={k.interactions / max} />
        </li>
      ))}
    </ul>
  );
}

function ProfilesTable({ rows }: { rows: OrganicProfileVM[] }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      caption="Números de cada perfil no período"
      minWidth={640}
      initialSort={{ key: "views", dir: "desc" }}
      columns={[
        { key: "name", label: "Perfil", sticky: true, render: (r) => <span className="font-medium">{r.name}</span> },
        { key: "platform", label: "Rede", render: (r) => <span className="text-fg-2">{PLATFORM_LABEL[r.platform]}</span> },
        { key: "followers", label: "Seguidores", align: "right", sort: (r) => r.followers, render: (r) => num(r.followers) },
        { key: "net", label: "Novos", align: "right", sort: (r) => r.followersNet, render: (r) => (r.followersNet === null ? "—" : `${r.followersNet > 0 ? "+" : ""}${int(r.followersNet)}`) },
        { key: "views", label: "Visualizações", align: "right", sort: (r) => r.views, render: (r) => int(r.views) },
        { key: "reach", label: "Alcance", align: "right", sort: (r) => r.reach, render: (r) => num(r.reach) },
        { key: "interactions", label: "Interações", align: "right", sort: (r) => r.interactions, render: (r) => int(r.interactions) },
        { key: "engagement", label: "Engajamento", align: "right", sort: (r) => r.engagement, render: (r) => rate(r.engagement) },
        { key: "posts", label: "Posts", align: "right", sort: (r) => r.posts, render: (r) => int(r.posts) },
      ]}
    />
  );
}

export function OrganicContent({ data }: PageProps) {
  const o = data.organic;
  if (!o || !o.profiles.length) return <NoOrganic />;
  const top = o.posts.slice(0, 4);
  return (
    <div className="space-y-3">
      <Panel title="O que mais engajou" subtitle="Os 4 conteúdos do período com mais interações.">
        {top.length ? (
          <ul className="grid gap-2.5 @[640px]:grid-cols-2 @[1040px]:grid-cols-4">
            {top.map((p) => (
              <TopPost key={p.id} post={p} />
            ))}
          </ul>
        ) : (
          <NoData text="Nenhum post no período." />
        )}
      </Panel>
      <Panel title="Todos os conteúdos" subtitle="Números de vida inteira de cada post, reel e story publicado no período.">
        <DataTable
          rows={o.posts}
          rowKey={(r) => r.id}
          caption="Conteúdos do período"
          limit={10}
          minWidth={860}
          initialSort={{ key: "interactions", dir: "desc" }}
          columns={[
            {
              key: "caption",
              label: "Conteúdo",
              sticky: true,
              render: (r) => (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="max-w-[260px] truncate font-medium" title={r.caption}>
                    {r.caption}
                  </span>
                  <PostLink url={r.permalink} />
                </span>
              ),
            },
            { key: "kind", label: "Formato", render: (r) => <span className="text-fg-2">{KIND_LABEL[r.kind] ?? r.kind}</span> },
            { key: "profile", label: "Perfil", render: (r) => <span className="text-fg-2">{r.profile}</span> },
            { key: "date", label: "Data", sort: (r) => r.publishedAt, render: (r) => ddmm(r.publishedAt.slice(0, 10)) },
            { key: "views", label: "Visualizações", align: "right", sort: (r) => r.views, render: (r) => num(r.views) },
            { key: "reach", label: "Alcance", align: "right", sort: (r) => r.reach, render: (r) => num(r.reach) },
            { key: "likes", label: "Curtidas", align: "right", sort: (r) => r.likes, render: (r) => num(r.likes) },
            { key: "comments", label: "Comentários", align: "right", sort: (r) => r.comments, render: (r) => num(r.comments) },
            { key: "shares", label: "Compart.", align: "right", sort: (r) => r.shares, render: (r) => num(r.shares) },
            { key: "saves", label: "Salvos", align: "right", sort: (r) => r.saves, render: (r) => num(r.saves) },
            { key: "interactions", label: "Interações", align: "right", sort: (r) => r.interactions, render: (r) => <span className="font-semibold">{int(r.interactions)}</span> },
            { key: "engagement", label: "Engajamento", align: "right", sort: (r) => r.engagement, render: (r) => rate(r.engagement) },
          ]}
        />
      </Panel>
    </div>
  );
}

function TopPost({ post }: { post: OrganicPostVM }) {
  return (
    <li className="min-w-0 overflow-hidden rounded-[10px] border border-line bg-bg">
      <Thumb seed={post.id} url={post.thumbnailUrl} label={post.caption} badge={KIND_LABEL[post.kind] ?? post.kind} className="aspect-[4/3] w-full" />
      <div className="space-y-1 p-2.5 text-[12px]">
        <p className="truncate font-medium" title={post.caption}>
          {post.caption}
        </p>
        <p className="text-fg-2">
          {post.profile} · {ddmm(post.publishedAt.slice(0, 10))}
        </p>
        <p className="flex flex-wrap gap-x-3 tnum">
          <span>
            <b>{int(post.interactions)}</b> interações
          </span>
          <span className="text-fg-2">{num(post.views)} visualizações</span>
        </p>
      </div>
    </li>
  );
}

type PostSort = "recent" | "interactions" | "views" | "reach";
const POST_SORTS: { id: PostSort; label: string }[] = [
  { id: "recent", label: "Mais recentes" },
  { id: "interactions", label: "Interações" },
  { id: "views", label: "Visualizações" },
  { id: "reach", label: "Alcance" },
];
const POST_PAGE = 12;

/** Cada publicação com a imagem e os números dela; ordena e mostra mais de 12 em 12. */
function PostGallery({ posts }: { posts: OrganicPostVM[] }) {
  const [sort, setSort] = useState<PostSort>("recent");
  const [shown, setShown] = useState(POST_PAGE);
  if (!posts.length) return <NoData text="Nenhuma publicação no período." />;
  const sorted = [...posts].sort((a, b) => (sort === "recent" ? b.publishedAt.localeCompare(a.publishedAt) : (b[sort] ?? -1) - (a[sort] ?? -1)));
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Ordenar publicações">
        {POST_SORTS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={sort === o.id}
            onClick={() => setSort(o.id)}
            className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${sort === o.id ? "border-transparent bg-accent text-on-accent" : "border-line text-fg-2 hover:text-fg"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-3 @[640px]:grid-cols-3 @[1040px]:grid-cols-4 @[1280px]:grid-cols-6" data-publicacoes>
        {sorted.slice(0, shown).map((p) => (
          <PostCard key={p.id} post={p} />
        ))}
      </ul>
      {shown < sorted.length && (
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={() => setShown((n) => n + POST_PAGE)} className="rounded-full border border-line px-4 py-1.5 text-[12.5px] font-medium hover:bg-surface-2">
            Ver mais ({int(sorted.length - shown)})
          </button>
        </div>
      )}
    </div>
  );
}

function PostCard({ post }: { post: OrganicPostVM }) {
  const stats: { label: string; v: string }[] = [
    { label: "Visualizações", v: num(post.views) },
    { label: "Alcance", v: num(post.reach) },
    { label: "Curtidas", v: num(post.likes) },
    { label: "Comentários", v: num(post.comments) },
    { label: "Compart.", v: num(post.shares) },
    { label: "Salvos", v: num(post.saves) },
  ];
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-line bg-bg">
      <div className="relative">
        <Thumb seed={post.id} url={post.thumbnailUrl} label={post.caption} badge={KIND_LABEL[post.kind] ?? post.kind} className="aspect-square w-full" />
        <span className="absolute right-2 bottom-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white tnum backdrop-blur-sm">
          {int(post.interactions)} interações
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2.5 text-[12px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="min-w-0 flex-1 truncate font-medium" title={post.caption}>
            {post.caption || "Sem legenda"}
          </p>
          <PostLink url={post.permalink} />
        </div>
        <p className="text-[11px] text-fg-2">
          {ddmm(post.publishedAt.slice(0, 10))} · engajamento <b className="text-fg tnum">{rate(post.engagement)}</b>
        </p>
        <dl className="grid grid-cols-3 gap-x-2 gap-y-1.5 border-t border-line pt-2 tnum">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="truncate text-[10px] text-fg-2">{s.label}</dt>
              <dd className="text-[12.5px] font-semibold">{s.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </li>
  );
}
