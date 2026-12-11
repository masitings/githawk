import { useState, type ReactNode } from "react";
import { Archive, Check, ChevronRight, Cloud, Eye, EyeOff, Folder, FolderTree, GitPullRequest, Laptop, Package, PanelLeftClose, PanelLeftOpen, Plus, Search, Server, Tag, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CheckState, Extras, Pr, RefLabel, Refs, Stash, Submodule, Worktree } from "@/lib/api";
import { CheckBadge } from "@/components/Graph";
import { WithMenu, type MenuItem } from "@/components/Menu";
import { useT } from "@/lib/i18n";

type Props = {
  refs: Refs | null;
  extras: Extras | null;
  prs: { list: Pr[] | null; error: string } | null;
  hidden: Set<string>;
  solo: string | null;
  onToggleHidden: (name: string) => void;
  onClearSolo: () => void;
  onJump: (tip: string) => void;
  onCheckout: (name: string) => void;
  onCreatePr: () => void;
  onAddSubmodule: () => void;
  onAddRemote: () => void;
  remoteMenu: (remote: string) => MenuItem[];
  refMenu: (ref: RefLabel) => MenuItem[];
  stashMenu: (s: Stash) => MenuItem[];
  worktreeMenu: (w: Worktree) => MenuItem[];
  submoduleMenu: (s: Submodule) => MenuItem[];
  prMenu: (p: Pr) => MenuItem[];
  checks: Record<string, CheckState>;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
};

export function Sidebar(p: Props) {
  const t = useT();
  const [filter, setFilter] = useState("");
  const q = filter.toLowerCase();
  const match = (name: string) => name.toLowerCase().includes(q);
  const { refs } = p;
  if (p.collapsed) {
    const rail: [LucideIcon, string, number | undefined][] = [
      [Laptop, t("Local branches"), refs?.local.length],
      [Cloud, t("Remotes"), refs?.remotes.length],
      [GitPullRequest, t("Pull requests"), p.prs?.list?.length],
      [Tag, t("Tags"), refs?.tags.length],
      [Archive, t("Stashes"), refs?.stashes.length],
      [FolderTree, t("Worktrees"), p.extras?.worktrees.length],
      [Package, t("Submodules"), p.extras?.submodules.length],
    ];
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center gap-1 border-r py-2" aria-label={t("References (collapsed)")}>
        <button
          className="mb-1 flex size-[30px] items-center justify-center rounded-lg text-muted-foreground hover:bg-panel-2 hover:text-foreground"
          aria-label={t("Expand sidebar")}
          title={t("Expand sidebar")}
          onClick={() => p.onCollapse(false)}
        >
          <PanelLeftOpen className="size-4" />
        </button>
        {rail.map(([I, label, n]) => (
          <button
            key={label}
            className="flex w-9 flex-col items-center rounded-md py-1 text-muted-foreground hover:bg-panel-2 hover:text-foreground"
            aria-label={`${label}${n === undefined ? "" : `: ${n}`}`}
            title={label}
            onClick={() => p.onCollapse(false)}
          >
            <I className="size-4" aria-hidden />
            {n !== undefined && <span className="text-[10.5px] leading-4 text-[var(--lane-1)]">{n}</span>}
          </button>
        ))}
      </aside>
    );
  }
  if (!refs) return <aside className="w-60 shrink-0 border-r" />;

  const byRemote = new Map<string, typeof refs.remote>(refs.remotes.map((r) => [r, []]));
  for (const r of refs.remote) {
    if (!match(r.name)) continue;
    const remote = refs.remotes.find((x) => r.name.startsWith(`${x}/`)) ?? r.name.split("/")[0];
    let list = byRemote.get(remote);
    if (!list) byRemote.set(remote, (list = []));
    list.push(r);
  }

  const eye = (name: string) => {
    const off = p.hidden.has(name);
    return (
      <button
        className={`shrink-0 rounded p-0.5 hover:bg-panel-2 ${off ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
        aria-label={off ? t("Show {name} in graph", { name }) : t("Hide {name} in graph", { name })}
        aria-pressed={off}
        onClick={(e) => {
          e.stopPropagation();
          p.onToggleHidden(name);
        }}
      >
        {off ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </button>
    );
  };

  const item = (o: {
    key: string;
    label: ReactNode;
    icon: ReactNode;
    menu: () => MenuItem[];
    onClick: () => void;
    extra?: ReactNode;
    onDouble?: () => void;
    dim?: boolean;
    active?: boolean;
    sub?: ReactNode;
  }) => (
    <li key={o.key}>
      <WithMenu
        items={o.menu}
        role="button"
        tabIndex={0}
        onClick={o.onClick}
        onDoubleClick={o.onDouble}
        onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && o.onClick()}
        className={`group flex items-center gap-2 rounded-md px-2 text-sm ${o.sub ? "py-1" : "h-7"} ${
          o.active ? "bg-primary/12 font-semibold text-foreground hover:bg-primary/18" : "hover:bg-raised"
        } ${o.dim ? "opacity-50" : ""}`}
      >
        {o.icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{o.label}</span>
          {o.sub && <span className="block truncate text-xs font-normal text-dim">{o.sub}</span>}
        </span>
        {o.extra}
      </WithMenu>
    </li>
  );

  const folders = <T,>(list: T[], name: (x: T) => string, render: (x: T, label: string) => ReactNode, key: string, current?: (x: T) => boolean) => {
    const groups = new Map<string, T[]>();
    const nodes: [boolean, string, ReactNode][] = [];
    for (const x of list) {
      const n = name(x);
      const i = n.indexOf("/");
      if (i < 0) {
        nodes.push([false, n, render(x, n)]);
      } else {
        const prefix = n.slice(0, i);
        let group = groups.get(prefix);
        if (!group) groups.set(prefix, (group = []));
        group.push(x);
      }
    }
    for (const [g, items] of groups) {
      nodes.push([
        items.length > 1,
        g,
        items.length === 1 ? (
          render(items[0], name(items[0]))
        ) : (
          <li key={`${key}/${g}/`}>
            <details open={!!q || items.some((x) => current?.(x))} className="group/folder">
              <summary className="flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-raised">
                <ChevronRight className="size-3 shrink-0 transition-transform group-open/folder:rotate-90" aria-hidden />
                <Folder className="size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{g}</span>
                <span className="text-xs">{items.length}</span>
              </summary>
              <ul className="pl-4">{items.map((x) => render(x, name(x).slice(g.length + 1)))}</ul>
            </details>
          </li>
        ),
      ]);
    }
    return nodes.sort(([fa, a], [fb, b]) => Number(fb) - Number(fa) || a.localeCompare(b)).map(([, , n]) => n);
  };

  const icon = (I: typeof Laptop, label?: string) => <I className="size-3.5 shrink-0 text-muted-foreground" aria-label={label} />;

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r" aria-label={t("References")}>
      <div className="grid gap-2 overflow-hidden px-2 pt-2.5 pb-2 [scrollbar-gutter:stable]">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            className="flex size-[30px] shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-panel-2 hover:text-foreground"
            aria-label={t("Collapse sidebar")}
            title={t("Collapse sidebar")}
            onClick={() => p.onCollapse(true)}
          >
            <PanelLeftClose className="size-4" />
          </button>
          <label className="flex h-[30px] min-w-0 flex-1 items-center gap-2 rounded-lg border bg-panel px-2.5 text-dim focus-within:ring-2 focus-within:ring-ring/50">
            <Search className="size-3.5 shrink-0" aria-hidden />
            <input
              placeholder={t("Filter branches, tags…")}
              aria-label={t("Filter references")}
              value={filter}
              onChange={(e) => setFilter(e.currentTarget.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-dim"
            />
          </label>
        </div>
        {p.solo && (
          <div className="flex items-center gap-1 rounded-md bg-raised px-2 py-1 text-xs">
            <span className="flex-1 truncate">{t("Solo: {name}", { name: p.solo })}</span>
            <button aria-label={t("Show all branches")} onClick={p.onClearSolo} className="rounded p-0.5 hover:bg-panel-2">
              <X className="size-3" />
            </button>
          </div>
        )}
        {p.extras?.lfs && <span className="w-fit rounded border px-1.5 text-xs text-muted-foreground">Git LFS</span>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-2 pb-3 [scrollbar-gutter:stable]">
        <Section title={t("Local")} icon={Laptop} count={refs.local.length} empty={t("No local branches")}>
          {folders(
            refs.local.filter((b) => match(b.name)),
            (b) => b.name,
            (b, label) =>
              item({
                key: b.name,
                label,
                icon: b.head ? <Check className="size-3.5 shrink-0 text-primary" aria-label={t("current")} /> : icon(Laptop),
                active: b.head,
                menu: () => p.refMenu({ name: b.name, kind: "local", head: b.head }),
                onClick: () => p.onJump(b.tip),
                onDouble: () => !b.head && p.onCheckout(b.name),
                dim: p.hidden.has(b.name),
                extra: (
                  <>
                    {(b.ahead > 0 || b.behind > 0) && (
                      <span className="flex shrink-0 gap-0.5 font-mono text-[10.5px] text-muted-foreground" title={t("{ahead} ahead, {behind} behind {upstream}", { ahead: b.ahead, behind: b.behind, upstream: String(b.upstream) })}>
                        {b.ahead > 0 && <span className="rounded bg-raised px-1">↑{b.ahead}</span>}
                        {b.behind > 0 && <span className="rounded bg-raised px-1">↓{b.behind}</span>}
                      </span>
                    )}
                    {eye(b.name)}
                  </>
                ),
              }),
            "local",
            (b) => b.head,
          )}
        </Section>
        <Section
          title={t("Remote")}
          icon={Cloud}
          count={refs.remotes.length}
          empty={t("No remotes. Add one to push and pull.")}
          action={
            <Button size="icon-xs" variant="ghost" aria-label={t("Add remote")} onClick={p.onAddRemote}>
              <Plus />
            </Button>
          }
        >
          {[...byRemote].map(([remote, list]) => (
            <li key={remote}>
              <details open className="group/remote">
                <WithMenu
                  items={() => p.remoteMenu(remote)}
                  render={<summary />}
                  className="flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-raised"
                >
                  <ChevronRight className="size-3 shrink-0 transition-transform group-open/remote:rotate-90" aria-hidden />
                  <Server className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={refs.urls[remote]}>
                    {remote}
                  </span>
                  <span className="text-xs">{list.length}</span>
                </WithMenu>
                <ul className="pl-4">
                  {folders(
                    list,
                    (r) => r.name.slice(remote.length + 1),
                    (r, label) =>
                      item({
                        key: r.name,
                        label,
                        icon: icon(Cloud),
                        menu: () => p.refMenu({ name: r.name, kind: "remote", head: false }),
                        onClick: () => p.onJump(r.tip),
                        onDouble: () => p.onCheckout(r.name.slice(remote.length + 1)),
                        dim: p.hidden.has(r.name),
                        extra: eye(r.name),
                      }),
                    remote,
                  )}
                </ul>
              </details>
            </li>
          ))}
        </Section>
        {p.prs && (
          <Section
            title={t("Pull requests")}
            icon={GitPullRequest}
            count={p.prs.list?.length ?? 0}
            empty={p.prs.error ? undefined : t("No open pull requests")}
            action={
              <Button size="icon-xs" variant="ghost" aria-label={t("Create pull request")} onClick={p.onCreatePr}>
                <Plus />
              </Button>
            }
          >
            {p.prs.error && <li className="px-2 pb-1.5 text-xs leading-[17px] text-dim">{p.prs.error}</li>}
            {p.prs.list?.filter((pr) => match(pr.title) || match(pr.head)).map((pr) =>
              item({
                key: `pr${pr.number}`,
                label: <span title={pr.title}>{pr.title}</span>,
                sub: (
                  <span title={t("{head} → {base} by {author}", { head: pr.head, base: pr.base, author: pr.author })}>
                    {t("#{number} · {author} · {head} → {base}", { number: pr.number, author: pr.author, head: pr.head, base: pr.base })}
                  </span>
                ),
                icon: icon(GitPullRequest),
                extra: <CheckBadge state={p.checks[pr.head]} />,
                menu: () => p.prMenu(pr),
                onClick: () => p.prMenu(pr).find((m) => m !== "-")?.onSelect(),
                dim: pr.draft,
              }),
            )}
          </Section>
        )}
        <Section title={t("Tags")} icon={Tag} count={refs.tags.length} empty={t("No tags yet")}>
          {refs.tags
            .filter((t) => match(t.name))
            .map((t) =>
              item({
                key: t.name,
                label: t.name,
                icon: icon(Tag),
                menu: () => p.refMenu({ name: t.name, kind: "tag", head: false }),
                onClick: () => p.onJump(t.tip),
              }),
            )}
        </Section>
        <Section title={t("Stashes")} icon={Archive} count={refs.stashes.length} empty={t("No stashes. Stash changes to set them aside.")}>
          {refs.stashes
            .filter((s) => match(s.message))
            .map((s) =>
              item({ key: `stash${s.index}`, label: s.message, icon: icon(Archive), menu: () => p.stashMenu(s), onClick: () => p.onJump(s.tip) }),
            )}
        </Section>
        {p.extras && p.extras.worktrees.length > 1 && (
          <Section title={t("Worktrees")} icon={FolderTree} count={p.extras.worktrees.length}>
            {p.extras.worktrees.map((w) =>
              item({
                key: w.path,
                label: <span title={w.path}>{w.branch ?? t("detached {sha}", { sha: w.head.slice(0, 7) })}</span>,
                icon: icon(FolderTree),
                menu: () => p.worktreeMenu(w),
                onClick: () => p.worktreeMenu(w).find((m) => m !== "-")?.onSelect(),
                extra: w.main ? <span className="text-xs text-muted-foreground">{t("main")}</span> : undefined,
              }),
            )}
          </Section>
        )}
        {p.extras && (
          <Section
            title={t("Submodules")}
            icon={Package}
            count={p.extras.submodules.length}
            empty={t("No submodules")}
            action={
              <Button size="icon-xs" variant="ghost" aria-label={t("Add submodule")} onClick={p.onAddSubmodule}>
                <Plus />
              </Button>
            }
          >
            {p.extras.submodules.map((s) =>
              item({
                key: s.path,
                label: <span title={s.url ?? ""}>{s.path}</span>,
                icon: icon(Package),
                menu: () => p.submoduleMenu(s),
                onClick: () => p.submoduleMenu(s).find((m) => m !== "-")?.onSelect(),
                extra:
                  !s.actual ? (
                    <span className="text-xs text-muted-foreground">{t("not initialised")}</span>
                  ) : s.actual !== s.expected ? (
                    <span className="text-xs text-[var(--lane-4)]">{t("modified")}</span>
                  ) : undefined,
              }),
            )}
          </Section>
        )}
      </div>
    </aside>
  );
}

function Section({
  title,
  icon: Icon,
  count,
  empty,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
  count: number;
  empty?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <details open className="group/section shrink-0 rounded-[10px] border bg-panel p-1">
      <summary className="flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase hover:text-foreground">
        <ChevronRight className="size-3 shrink-0 transition-transform group-open/section:rotate-90" aria-hidden />
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="flex-1">{title}</span>
        <span className="rounded-full bg-raised px-1.5 text-[10.5px] font-medium tracking-normal">{count}</span>
        {action}
      </summary>
      {count === 0 && empty ? (
        <p className="px-2 pb-1.5 text-xs leading-[17px] text-dim">{empty}</p>
      ) : (
        <ul className="max-h-37 overflow-y-auto">{children}</ul>
      )}
    </details>
  );
}
