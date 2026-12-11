import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { open as pickPath } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Archive,
  Bot,
  ArchiveRestore,
  ChevronDown,
  Code,
  GitBranch,
  GitMerge,
  GitPullRequestArrow,
  ListOrdered,
  GitBranchPlus,
  GitPullRequestCreate,
  History,
  Redo2,
  RefreshCw,
  Search,
  SquareTerminal,
  Undo2,
  Workflow,
  X,
  Cherry,
  CircleDot,
  Combine,
  Copy,
  FileDown,
  Flag,
  GitCompareArrows,
  Layers,
  Link,
  Pencil,
  RotateCcw,
  ScanSearch,
  Scissors,
  SkipForward,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  AppWindow,
  ArchiveX,
  ArrowLeftRight,
  ArrowUpToLine,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Focus,
  FolderGit2,
  GitPullRequest,
  Link2,
  Trash2,
  Unlink,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  api,
  date,
  short,
  type Extras,
  type Op,
  type OpLog,
  GRAPH_STEP,
  type Opened,
  type CheckState,
  type Pr,
  type RefLabel,
  type Refs,
  type Row,
  type Stash,
  type Status,
  type BisectTerm,
  type Submodule,
  type Target,
  type Worktree,
} from "@/lib/api";
import { ask, confirm } from "@/lib/prompt";
import { account, actionFor, aiRun, getSettings, prettyCombo, useSettings, ACTIONS } from "@/lib/settings";
import type { MenuItem } from "@/components/Menu";
import { Graph } from "@/components/Graph";
import { Sidebar } from "@/components/Sidebar";
import { DiffView } from "@/components/DiffView";
import { WorkPanel } from "@/components/WorkPanel";
import { CommitPanel, ComparePanel } from "@/components/CommitPanel";
import { ConflictView } from "@/components/ConflictView";
import { FileView } from "@/components/FileView";
import { StatusBar } from "@/components/StatusBar";
import { DropMenu, type DropItem } from "@/components/DropMenu";
import { ReflogView } from "@/components/ReflogView";
import { RebaseDialog } from "@/components/RebaseDialog";
import { PrView } from "@/components/PrView";
import { AgentsView } from "@/components/AgentsView";
import { TerminalPanel } from "@/components/TerminalPanel";
import { Palette, type PaletteItem } from "@/components/Palette";
import { reportProblem } from "@/lib/update";
import { petMood } from "@/lib/pet";
import { useT } from "@/lib/i18n";

const LONG = new Set(["fetch", "pull", "push", "delete-remote-branch", "push-tag", "lfs-pull", "submodule-add", "submodule-update"]);
const KEEPS_REFS = new Set(["stage", "unstage", "discard"]);
const PROVIDER_NAME = { github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", azure: "Azure DevOps", "bitbucket-server": "Bitbucket" } as const;

type Center =
  | { kind: "graph" }
  | { kind: "diff"; target: Target; path: string }
  | { kind: "conflict"; path: string }
  | { kind: "file"; path: string; tab: "history" | "blame" }
  | { kind: "reflog" }
  | { kind: "pr"; pr: Pr }
  | { kind: "agents" };

type View = { hidden: string[]; solo: string | null };

const loadView = (root: string): View => {
  try {
    return { hidden: [], solo: null, ...JSON.parse(localStorage.getItem(`githawk.view.${root}`) ?? "{}") };
  } catch {
    return { hidden: [], solo: null };
  }
};

type Props = {
  root: string;
  initial?: Opened;
  progress: string;
  active: boolean;
  onOpenRepo: (path: string) => void;
  onOpenSettings: () => void;
  /** A branch, tag or commit to select, e.g. from a githawk:// link. */
  goto?: { ref: string; n: number };
};

export const linkTo = (root: string, ref: string) => `githawk://open?path=${encodeURIComponent(root)}&ref=${encodeURIComponent(ref)}`;

export function RepoView({ root, initial, progress, active, onOpenRepo, onOpenSettings, goto }: Props) {
  const settings = useSettings();
  const t = useT();
  const [view, setView] = useState<View>(() => loadView(root));
  const hiddenSet = useMemo(() => new Set(view.hidden), [view.hidden]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [opened, setOpened] = useState<Opened | null>(view.hidden.length || view.solo ? null : (initial ?? null));
  const [version, setVersion] = useState(0);
  const [statusVersion, setStatusVersion] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [extras, setExtras] = useState<Extras | null>(null);
  const [prs, setPrs] = useState<{ list: Pr[] | null; error: string } | null>(null);
  const [hostAccount, setHostAccount] = useState("");
  const [checks, setChecks] = useState<Record<string, CheckState>>({});
  const [avatars, setAvatars] = useState<Record<string, string> | null>(null);
  const [drop, setDrop] = useState<{ src: RefLabel; target: RefLabel; at: { x: number; y: number }; counts: [number, number] | null } | null>(null);
  const [sidebar, setSidebar] = useState(() => {
    try {
      return localStorage.getItem("githawk.sidebar") !== "hidden";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("githawk.sidebar", sidebar ? "shown" : "hidden");
    } catch {
      /* preference just won't persist */
    }
  }, [sidebar]);
  const [oplog, setOplog] = useState<OpLog | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [compare, setCompare] = useState<{ from: string; to: string } | null>(null);
  const [marked, setMarked] = useState<Map<string, number>>(new Map());
  const markedSet = useMemo(() => new Set(marked.keys()), [marked]);
  const anchor = useRef<number | null>(null);
  const [center, setCenter] = useState<Center>({ kind: "graph" });
  const [jump, setJump] = useState<{ index: number; n: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [codeSearch, setCodeSearch] = useState(false);
  const [rebaseBase, setRebaseBase] = useState<{ base: string | null } | null>(null);
  const [terminal, setTerminal] = useState(false);
  const [agentsOpened, setAgentsOpened] = useState(false);
  const [palette, setPalette] = useState<string | null>(null);
  const files = useRef<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const search = useRef<{ q: string; hits: number[]; pos: number }>({ q: "", hits: [], pos: -1 });
  const graphJob = useRef<"idle" | "running" | "again">("idle");
  const graphLimit = useRef(GRAPH_STEP);

  const refreshGraph = useCallback(async () => {
    if (graphJob.current !== "idle") {
      graphJob.current = "again";
      return;
    }
    do {
      graphJob.current = "running";
      try {
        const v = viewRef.current;
        setOpened(await api.open(root, v.hidden, v.solo, graphLimit.current));
        setVersion((x) => x + 1);
      } catch (e) {
        toast.error(String(e));
      }
    } while ((graphJob.current as string) === "again");
    graphJob.current = "idle";
  }, [root]);

  useEffect(() => {
    if (active || graphLimit.current === GRAPH_STEP) return;
    graphLimit.current = GRAPH_STEP;
    refreshGraph();
  }, [active, refreshGraph]);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await api.status(root));
      setStatusVersion((v) => v + 1);
    } catch (e) {
      toast.error(String(e));
    }
  }, [root]);

  const refreshRefs = useCallback(() => {
    api.refs(root).then(setRefs).catch((e) => toast.error(String(e)));
    api.extras(root).then(setExtras).catch(() => {});
    api.oplog(root).then(setOplog).catch(() => {});
    api.files(root).then((f) => (files.current = f)).catch(() => {});
  }, [root]);

  useEffect(() => {
    if (!opened) refreshGraph();
    refreshRefs();
    refreshStatus();
    api.watch(root).catch((e) => toast.error(t("File watcher failed: {error}", { error: String(e) })));
    const un = listen<{ root: string; refs: boolean }>("repo-changed", (e) => {
      if (e.payload.root !== root) return;
      refreshStatus();
      if (e.payload.refs) {
        refreshRefs();
        refreshGraph();
      }
    });
    return () => {
      un.then((f) => f());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  useEffect(() => {
    try {
      localStorage.setItem(`githawk.view.${root}`, JSON.stringify(view));
    } catch {
      /* view filter just won't persist */
    }
  }, [root, view]);

  const firstStatus = useRef(true);
  useEffect(() => {
    if (status && firstStatus.current) {
      firstStatus.current = false;
      if (status.files.length) setSelected((s) => s ?? "wip");
    }
  }, [status]);

  const originUrl = refs ? (refs.urls.origin ?? Object.values(refs.urls)[0]) : undefined;
  const loadPrs = useCallback(async () => {
    if (!originUrl) return setPrs(null);
    const d = await api.detect(originUrl).catch(() => null);
    if (!d) return setPrs(null);
    const acct = account(d.key);
    setHostAccount(acct);
    if (!(await api.hasToken(acct).catch(() => false))) {
      return setPrs({ list: null, error: t("Connect {provider} in Settings to see pull requests.", { provider: PROVIDER_NAME[d.provider] }) });
    }
    api
      .prs(acct, originUrl)
      .then((list) => setPrs({ list, error: list.length ? "" : t("No open pull requests.") }))
      .catch((e) => setPrs({ list: null, error: String(e) }));
  }, [originUrl]);
  useEffect(() => {
    loadPrs();
  }, [loadPrs, settings.active]);

  const remoteUrls = refs ? [...new Set(Object.values(refs.urls))].join("\n") : "";
  useEffect(() => {
    setAvatars(null);
    if (!remoteUrls) return;
    let live = true;
    (async () => {
      const merged: Record<string, string> = {};
      let found = false;
      for (const url of remoteUrls.split("\n")) {
        const d = await api.detect(url).catch(() => null);
        if (!d || (d.provider !== "github" && d.provider !== "gitlab")) continue;
        const acct = account(d.key);
        if (d.provider !== "github" && !(await api.hasToken(acct).catch(() => false))) continue;
        const map = await api.avatars(acct, url, root).catch(() => null);
        if (!map) continue;
        found = true;
        for (const [email, photo] of Object.entries(map)) merged[email] ??= photo;
      }
      if (live && found) setAvatars(merged);
    })();
    return () => {
      live = false;
    };
  }, [remoteUrls, root, settings.active]);

  const remoteName = refs && (refs.urls.origin ? "origin" : Object.keys(refs.urls)[0]);
  const heads = (prs?.list ?? [])
    .map((pr) => [pr.head, (refs?.remote.find((r) => r.name === `${remoteName}/${pr.head}`) ?? refs?.local.find((b) => b.name === pr.head))?.tip] as const)
    .filter((h): h is readonly [string, string] => !!h[1]);
  const headsKey = heads.map((h) => h.join("@")).join(",");
  useEffect(() => {
    if (!settings.showChecks || !originUrl || !hostAccount || !heads.length) return setChecks({});
    const load = () =>
      api
        .checks(hostAccount, originUrl, heads.map((h) => h[1]))
        .then((bySha) => {
          const next: Record<string, CheckState> = {};
          for (const [name, sha] of heads) {
            if (!bySha[sha]) continue;
            next[name] = bySha[sha];
            next[`${remoteName}/${name}`] = bySha[sha];
          }
          setChecks(next);
        })
        .catch(() => setChecks({}));
    load();
    // ponytail: 2-minute poll; webhooks would need a server, which GitHawk doesn't have
    const timer = setInterval(load, 120_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headsKey, settings.showChecks, hostAccount, originUrl]);

  const run = useCallback(
    async (op: Op, label?: string): Promise<boolean> => {
      const long = LONG.has(op.op);
      if (long) {
        setBusy(label ?? op.op);
        petMood("busy");
      }
      try {
        await api.run(root, op);
        if (label) toast.success(label);
        petMood("done");
        return true;
      } catch (e) {
        const msg = String(e);
        petMood("failed");
        if (op.op === "push" && !op.force && /rejected|non-fast-forward|fetch first/i.test(msg)) {
          setBusy(null);
          const ok = await confirm(
            t("Push rejected"),
            t("The remote has commits you don't have. Force push with lease? It refuses to overwrite commits pushed since your last fetch."),
            t("Force push"),
          );
          return ok ? run({ ...op, force: true }, label) : false;
        }
        if (op.op === "delete-branch" && !op.force && /not fully merged/i.test(msg)) {
          if (await confirm(t("{name} is not fully merged", { name: op.name }), t("Delete it anyway? You can undo this, and its commits stay in the reflog."), t("Delete")))
            return run({ ...op, force: true }, label);
          return false;
        }
        toast.error(msg);
        return false;
      } finally {
        if (long) setBusy(null);
        refreshStatus();
        if (!KEEPS_REFS.has(op.op)) {
          refreshRefs();
          refreshGraph();
        }
      }
    },
    [root, refreshGraph, refreshRefs, refreshStatus],
  );

  const refreshAll = () => {
    refreshStatus();
    refreshRefs();
    refreshGraph();
  };

  async function undo(redo = false) {
    try {
      const label = await (redo ? api.redo(root) : api.undo(root));
      toast.success(redo ? t("Redid: {label}", { label }) : t("Undid: {label}", { label }));
    } catch (e) {
      toast.error(String(e));
    } finally {
      refreshAll();
    }
  }

  const current = status?.branch ?? null;
  const remoteOf = (name: string) => refs?.remotes.find((r) => name.startsWith(`${r}/`)) ?? name.split("/")[0];

  async function reveal(index: number) {
    if (index < graphLimit.current) return;
    graphLimit.current = Math.ceil((index + 1) / GRAPH_STEP) * GRAPH_STEP;
    await refreshGraph();
  }

  async function select(id: string) {
    setCompare(null);
    setSelected(id);
    setMarked(new Map());
    setCenter({ kind: "graph" });
    if (id === "wip") return;
    const index = await api.findRow(root, id);
    if (index === null) return;
    await reveal(index);
    setJump({ index, n: Date.now() });
  }

  useEffect(() => {
    if (!goto) return;
    api
      .commit(root, goto.ref)
      .then((c) => select(c.id))
      .catch(() => toast.error(t("{ref} isn't in this repository", { ref: goto.ref })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goto?.n]);

  async function onGraphSelect(id: string, index: number, mods: { range: boolean; toggle: boolean }, row?: Row) {
    setCenter((c) => (c.kind === "graph" ? c : { kind: "graph" }));
    setCompare((c) => (c ? null : c));
    setSelectedRow(row ?? null);
    if (id === "wip" || index < 0) {
      setSelected(id);
      setMarked((m) => (m.size ? new Map() : m));
      return;
    }
    if (mods.toggle) {
      const next = new Map(marked);
      if (selected && selected !== "wip" && !next.size && anchor.current !== null) next.set(selected, anchor.current);
      if (next.has(id)) next.delete(id);
      else next.set(id, index);
      setMarked(next);
      setSelected(id);
      anchor.current = index;
      return;
    }
    if (mods.range && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, index), Math.max(anchor.current, index)];
      const rows = await api.page(root, a, Math.min(b - a + 1, 500));
      setMarked(new Map(rows.map((r, i) => [r.id, a + i])));
      setSelected(id);
      return;
    }
    anchor.current = index;
    setSelected(id);
    setMarked((m) => (m.size ? new Map() : m));
  }

  async function push(branch = current) {
    if (!branch || !refs) return toast.error(t("Not on a branch"));
    const b = refs.local.find((x) => x.name === branch);
    if (b?.upstream) {
      const remote = remoteOf(b.upstream);
      const rb = b.upstream.slice(remote.length + 1);
      return run({ op: "push", remote, branch: rb === branch ? branch : `${branch}:${rb}`, force: false, setUpstream: false }, t("Pushed {branch}", { branch }));
    }
    if (!refs.remotes.length) return toast.error(t("This repository has no remote"));
    const r = await ask({
      title: t("Push {branch}", { branch }),
      description: t("This branch has no upstream yet. It will be set to the remote branch of the same name."),
      fields: [{ name: "remote", label: t("Remote"), value: refs.remotes.includes("origin") ? "origin" : refs.remotes[0] }],
      confirm: t("Push"),
    });
    if (r) run({ op: "push", remote: r.text.remote.trim(), branch, force: false, setUpstream: true }, t("Pushed {branch}", { branch }));
  }

  async function createBranch(at: string) {
    const r = await ask({
      title: t("Create branch"),
      description: at === "HEAD" ? undefined : t("At {ref}", { ref: short(at) }),
      fields: [{ name: "name", label: t("Branch name") }],
      checks: [{ name: "checkout", label: t("Check out after creating"), value: true }],
      confirm: t("Create"),
    });
    if (r) run({ op: "create-branch", name: r.text.name.trim(), at, checkout: r.checked.checkout });
  }

  async function stash() {
    const r = await ask({
      title: t("Stash changes"),
      fields: [{ name: "message", label: t("Message"), optional: true }],
      checks: [{ name: "untracked", label: t("Include untracked files"), value: true }],
      confirm: t("Stash"),
    });
    if (r) run({ op: "stash-save", message: r.text.message, untracked: r.checked.untracked }, t("Stashed"));
  }

  async function reset(id: string, mode: "soft" | "mixed" | "hard") {
    if (mode === "hard" && !(await confirm(t("Hard reset {from} to {to}?", { from: current ?? "HEAD", to: short(id) }), t("Uncommitted changes will be lost; the commits can be restored with Undo."), t("Reset"))))
      return;
    run({ op: "reset", id, mode });
  }

  async function addWorktree(branch?: string) {
    const parent = root.replace(/[\\/][^\\/]*$/, "");
    const name = root.split(/[\\/]/).pop();
    const r = await ask({
      title: t("Add worktree"),
      description: t("Check out a branch in a separate folder, so you can work on it alongside this one."),
      fields: [
        { name: "branch", label: t("Branch"), value: branch ?? "" },
        { name: "path", label: t("Folder"), value: `${parent}/${name}-${(branch ?? "worktree").replace(/[\\/]/g, "-")}` },
      ],
      checks: [{ name: "create", label: t("Create this branch"), value: !branch }],
      confirm: t("Add"),
    });
    if (!r) return;
    if (await run({ op: "worktree-add", path: r.text.path.trim(), branch: r.text.branch.trim(), create: r.checked.create }, t("Worktree added"))) {
      if (await confirm(t("Open the new worktree in a tab?"), r.text.path.trim(), t("Open"))) onOpenRepo(r.text.path.trim());
    }
  }

  async function createPr(from?: string, into?: string) {
    const branch = from ?? current;
    if (!originUrl || !branch) return toast.error(t("Check out a branch with a remote first"));
    const d = await api.detect(originUrl);
    if (!d) return toast.error(t("The remote isn't on GitHub, GitLab, Bitbucket, Azure DevOps or a server added in Settings"));
    const b = refs?.local.find((x) => x.name === branch);
    if (!b?.upstream) {
      if (!(await confirm(t("{branch} isn't on the remote yet", { branch }), t("Push it first, then create the pull request?"), t("Push")))) return;
      await push(branch);
    }
    const base = into ?? ["main", "master", "develop"].find((n) => refs?.remote.some((r) => r.name === `${remoteOf(b?.upstream ?? "origin/")}/${n}`)) ?? "main";
    const head = await api.commit(root, branch).catch(() => null);
    const r = await ask({
      title: t("Create pull request on {provider}", { provider: PROVIDER_NAME[d.provider] }),
      description: t("{branch} → base branch", { branch }),
      fields: [
        { name: "title", label: t("Title"), value: head?.message.split("\n")[0] ?? branch },
        { name: "body", label: t("Description"), optional: true },
        { name: "base", label: t("Base branch"), value: base },
      ],
      confirm: t("Create"),
    });
    if (!r) return;
    try {
      const url = await api.createPr(account(d.key), originUrl, {
        title: r.text.title.trim(),
        body: r.text.body,
        head: branch,
        base: r.text.base.trim(),
      });
      toast.success(t("Pull request created"), { action: { label: t("Open"), onClick: () => openUrl(url) } });
      loadPrs();
    } catch (e) {
      toast.error(String(e));
    }
  }

  const flow = extras?.flow ?? null;
  const flowKind = flow && current ? (["feature", "release", "hotfix"] as const).find((k) => current.startsWith(flow[k])) : undefined;

  async function flowInit() {
    const main = ["main", "master"].find((n) => refs?.local.some((b) => b.name === n)) ?? current ?? "main";
    const r = await ask({
      title: t("Initialise Gitflow"),
      description: t("Uses feature/, release/ and hotfix/ branch prefixes. Stored in this repo's git config, compatible with the git-flow tools."),
      fields: [
        { name: "main", label: t("Production branch"), value: main },
        { name: "develop", label: t("Development branch"), value: "develop" },
      ],
      confirm: t("Initialise"),
    });
    if (!r) return;
    const develop = r.text.develop.trim();
    run({ op: "flow-init", main: r.text.main.trim(), develop, createDevelop: !refs?.local.some((b) => b.name === develop) }, t("Gitflow initialised"));
  }

  async function flowStart(kind: "feature" | "release" | "hotfix") {
    if (!flow) return;
    const r = await ask({
      title: t("Start {kind}", { kind }),
      description: t("Branches from {branch}.", { branch: kind === "hotfix" ? flow.main : flow.develop }),
      fields: [{ name: "name", label: kind === "feature" ? t("Feature name") : t("Version"), placeholder: kind === "feature" ? "login-form" : "1.2.0" }],
      confirm: t("Start"),
    });
    if (r) run({ op: "create-branch", name: flow[kind] + r.text.name.trim(), at: kind === "hotfix" ? flow.main : flow.develop, checkout: true });
  }

  async function flowFinish() {
    if (!flow || !flowKind || !current) return;
    const name = current.slice(flow[flowKind].length);
    if (flowKind === "feature") {
      if (await confirm(t("Finish {branch}?", { branch: current }), t("Merges it into {branch} and deletes the branch.", { branch: flow.develop }), t("Finish")))
        run({ op: "flow-finish", branch: current, into: [flow.develop], tag: null }, t("Finished {branch}", { branch: current }));
      return;
    }
    const r = await ask({
      title: t("Finish {branch}", { branch: current }),
      description: t("Merges it into {main} and {develop}, tags {main}, and deletes the branch.", { main: flow.main, develop: flow.develop }),
      fields: [{ name: "tag", label: t("Tag"), value: flow.tag + name, optional: true }],
      confirm: t("Finish"),
    });
    if (r) run({ op: "flow-finish", branch: current, into: [flow.main, flow.develop], tag: r.text.tag.trim() || null }, t("Finished {branch}", { branch: current }));
  }

  async function changelog(from: string) {
    const toastId = toast.loading(t("Writing changelog…"));
    try {
      const text = await aiRun(root, { kind: "changelog", from, to: "HEAD" });
      toast.dismiss(toastId);
      if (await ask({ title: t("Changelog since {ref}", { ref: refs?.tags.find((x) => x.tip === from)?.name ?? short(from) }), body: text, confirm: t("Copy") }))
        navigator.clipboard.writeText(text);
    } catch (e) {
      toast.error(String(e), { id: toastId });
    }
  }

  const setFilter = (v: View) => {
    setView(v);
    viewRef.current = v;
    refreshGraph();
  };

  const compareWith = (from: string, to: string) => {
    setCompare({ from, to });
    setCenter({ kind: "graph" });
  };

  async function reword(row: Row) {
    const info = await api.commit(root, row.id).catch((e) => void toast.error(String(e)));
    if (!info) return;
    const [summary, ...rest] = info.message.trim().split("\n");
    const r = await ask({
      title: t("Edit commit message"),
      description: row.head ? undefined : t("Rewrites this commit and every commit after it on the current branch. You can undo this."),
      fields: [
        { name: "summary", label: t("Summary"), value: summary },
        { name: "body", label: t("Description"), value: rest.join("\n").trim(), optional: true, multiline: true },
      ],
      confirm: t("Save"),
    });
    if (!r || !r.text.summary.trim()) return;
    const message = [r.text.summary.trim(), r.text.body.trim()].filter(Boolean).join("\n\n");
    const base = row.parents[0] ?? null;
    try {
      const todo = await api.rebaseTodo(root, base);
      if (!todo.some((item) => item.id === row.id)) return toast.error(t("Only commits on the current branch can be edited"));
      await api.rebase(root, base, todo.map((item) => (item.id === row.id ? { action: "reword", id: item.id, message } : { action: "pick", id: item.id, message: "" })), null);
      toast.success(t("Commit message updated"));
    } catch (e) {
      toast.error(String(e));
    } finally {
      refreshAll();
    }
  }

  async function split(row: Row) {
    const ok = await confirm(
      t("Split commit {ref}?", { ref: short(row.id) }),
      row.head
        ? t("Its changes come back as unstaged changes. Stage and commit them in as many parts as you like. You can undo this.")
        : t("Its changes come back as unstaged changes. Stage and commit them in as many parts as you like, then press Continue to replay the later commits. You can undo this."),
      t("Split"),
    );
    if (!ok) return;
    try {
      await api.splitCommit(root, row.id);
      select("wip");
    } catch (e) {
      toast.error(String(e));
    } finally {
      refreshAll();
    }
  }

  const bisecting = status?.state === "bisect";
  const staged = status?.files.some((f) => f.staged) ?? false;
  const bisectMarks = useMemo(() => {
    const m: Record<string, BisectTerm> = {};
    const b = status?.bisect;
    for (const id of b?.good ?? []) m[id] = "good";
    for (const id of b?.skip ?? []) m[id] = "skip";
    if (b?.bad) m[b.bad] = "bad";
    return m;
  }, [status?.bisect]);
  const bisect = (term: BisectTerm, id: string) => run({ op: "bisect", term, id, start: !bisecting });

  const multi = (row: Row) => marked.size > 1 && marked.has(row.id);

  async function exportPatches(ids: string[]) {
    const dir = await pickPath({ directory: true, title: t("Save patches in folder") });
    if (!dir) return;
    try {
      const n = await api.exportPatches(root, ids, dir);
      toast.success(n === 1 ? t("Saved {count} patch file", { count: n }) : t("Saved {count} patch files", { count: n }));
    } catch (e) {
      toast.error(String(e));
    }
  }

  async function applyPatches() {
    const picked = await pickPath({ multiple: true, title: t("Apply patch files"), filters: [{ name: t("Patches"), extensions: ["patch", "diff", "mbox", "eml"] }] });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (paths.length) run({ op: "am", paths: [...paths].sort() }, t("Patches applied"));
  }
  // Graph index grows with age, so a higher index is an older commit.
  const byIndex = (newestFirst: boolean) => [...marked].sort((a, b) => (newestFirst ? a[1] - b[1] : b[1] - a[1])).map(([id]) => id);

  const rowMenu = (row: Row): MenuItem[] =>
    multi(row)
      ? [
          { icon: Cherry, label: t("Cherry-pick {count} commits", { count: marked.size }), onSelect: () => run({ op: "cherry-pick", ids: byIndex(false) }, t("Cherry-picked")) },
          { icon: Undo2, label: t("Revert {count} commits", { count: marked.size }), onSelect: () => run({ op: "revert", ids: byIndex(true) }, t("Reverted")) },
          ...(marked.size === 2
            ? [
                { icon: GitCompareArrows, label: t("Compare these commits"), onSelect: () => compareWith(byIndex(false)[0], byIndex(false)[1]) },
                ...(bisecting
                  ? []
                  : [
                      {
                        icon: ScanSearch,
                        label: t("Bisect between these commits"),
                        onSelect: async () => {
                          const [bad, good] = byIndex(true);
                          if (await run({ op: "bisect", term: "bad", id: bad, start: true })) run({ op: "bisect", term: "good", id: good });
                        },
                      },
                    ]),
              ]
            : []),
          "-",
          { icon: FileDown, label: t("Export {count} commits as patches…", { count: marked.size }), onSelect: () => exportPatches(byIndex(false)) },
          { icon: Copy, label: t("Copy commit SHAs"), onSelect: () => navigator.clipboard.writeText(byIndex(false).join("\n")) },
        ]
      : [
          ...(row.head && flowKind
            ? [{ icon: Flag, label: t("Finish {kind} {name}…", { kind: flowKind, name: current?.slice(flow![flowKind].length) ?? "" }), onSelect: flowFinish }, "-" as const]
            : []),
          { icon: CircleDot, label: t("Checkout this commit"), onSelect: () => run({ op: "checkout-detached", id: row.id }) },
          { icon: GitBranchPlus, label: t("Create branch here…"), onSelect: () => createBranch(row.id) },
          {
            icon: Tag,
            label: t("Create tag here…"),
            onSelect: async () => {
              const r = await ask({
                title: t("Create tag"),
                description: t("At {ref}", { ref: short(row.id) }),
                fields: [
                  { name: "name", label: t("Tag name") },
                  { name: "message", label: t("Message (makes an annotated tag)"), optional: true },
                ],
                confirm: t("Create"),
              });
              if (r) run({ op: "tag", name: r.text.name.trim(), at: row.id, message: r.text.message });
            },
          },
          { icon: Pencil, label: t("Edit commit message…"), onSelect: () => reword(row) },
          ...(row.parents.length === 1 ? [{ icon: Scissors, label: t("Split commit…"), onSelect: () => split(row) }] : []),
          ...(row.head ? [] : [{ icon: GitCompareArrows, label: t("Compare with {ref}", { ref: current ?? "HEAD" }), onSelect: () => compareWith(row.id, "HEAD") }]),
          "-",
          { icon: Cherry, label: t("Cherry-pick commit"), onSelect: () => run({ op: "cherry-pick", ids: [row.id] }, t("Cherry-picked")) },
          { icon: Undo2, label: t("Revert commit"), onSelect: () => run({ op: "revert", ids: [row.id] }, t("Reverted")) },
          { icon: FileDown, label: t("Export as patch…"), onSelect: () => exportPatches([row.id]) },
          ...(staged
            ? [
                { icon: Wrench, label: t("Fixup staged changes into this commit"), onSelect: () => run({ op: "fixup", id: row.id }, t("Fixup commit created")) },
                {
                  icon: Combine,
                  label: t("Fixup staged changes and squash now"),
                  onSelect: () => run({ op: "fixup", id: row.id, squash: true, base: row.parents[0] ?? null }, t("Squashed into commit")),
                },
              ]
            : []),
          { icon: ListOrdered, label: t("Interactive rebase from here…"), onSelect: () => setRebaseBase({ base: row.parents[0] ?? null }) },
          { icon: Layers, label: t("Squash fixup commits from here"), onSelect: () => run({ op: "autosquash", base: row.parents[0] ?? null }, t("Fixups squashed")) },
          "-",
          { icon: ThumbsDown, label: bisecting ? t("Bisect: mark as bad") : t("Start bisect: mark as bad"), onSelect: () => bisect("bad", row.id) },
          { icon: ThumbsUp, label: bisecting ? t("Bisect: mark as good") : t("Start bisect: mark as good"), onSelect: () => bisect("good", row.id) },
          ...(bisecting ? [{ icon: SkipForward, label: t("Bisect: skip"), onSelect: () => bisect("skip", row.id) }] : []),
          { icon: Sparkles, label: t("AI changelog from here to {ref}…", { ref: current ?? "HEAD" }), onSelect: () => changelog(row.id) },
          "-",
          { icon: RotateCcw, label: t("Reset {ref} here: soft", { ref: current ?? "HEAD" }), onSelect: () => reset(row.id, "soft") },
          { icon: RotateCcw, label: t("Reset {ref} here: mixed", { ref: current ?? "HEAD" }), onSelect: () => reset(row.id, "mixed") },
          { icon: RotateCcw, label: t("Reset {ref} here: hard", { ref: current ?? "HEAD" }), onSelect: () => reset(row.id, "hard"), destructive: true },
          "-",
          { icon: Copy, label: t("Copy commit SHA"), onSelect: () => navigator.clipboard.writeText(row.id) },
          { icon: Link, label: t("Copy GitHawk link"), onSelect: () => navigator.clipboard.writeText(linkTo(root, row.id)) },
        ];

  const mergeRebase = (name: string): MenuItem[] =>
    current && name !== current
      ? [
          { icon: GitMerge, label: t("Merge {branch} into {into}", { branch: name, into: current }), onSelect: () => run({ op: "merge", name }) },
          { icon: ArrowUpToLine, label: t("Rebase {branch} onto {onto}", { branch: current, onto: name }), onSelect: () => run({ op: "rebase", onto: name }) },
        ]
      : [];

  const viewItems = (name: string): MenuItem[] => [
    ...(name === current ? [] : [{ icon: GitCompareArrows, label: t("Compare with {ref}", { ref: current ?? "HEAD" }), onSelect: () => compareWith(current ?? "HEAD", name) }]),
    view.hidden.includes(name)
      ? { icon: Eye, label: t("Show {ref} in graph", { ref: name }), onSelect: () => setFilter({ ...view, hidden: view.hidden.filter((h) => h !== name) }) }
      : { icon: EyeOff, label: t("Hide {ref} in graph", { ref: name }), onSelect: () => setFilter({ ...view, hidden: [...view.hidden, name] }) },
    view.solo === name
      ? { icon: Layers, label: t("Show all branches"), onSelect: () => setFilter({ ...view, solo: null }) }
      : { icon: Focus, label: t("Solo {ref}", { ref: name }), onSelect: () => setFilter({ ...view, solo: name }) },
  ];

  const upstreamOf = (branch: string) => refs?.local.find((b) => b.name === branch)?.upstream ?? null;
  const refMenu = (ref: RefLabel): MenuItem[] => {
    if (ref.kind === "tag") {
      return [
        { icon: CircleDot, label: t("Checkout {ref}", { ref: ref.name }), onSelect: () => run({ op: "checkout-detached", id: ref.name }, t("Checked out {ref}", { ref: ref.name })) },
        {
          icon: ArrowUpFromLine,
          label: t("Push tag {ref}", { ref: ref.name }),
          onSelect: () => {
            const remote = refs?.remotes.includes("origin") ? "origin" : refs?.remotes[0];
            if (!remote) return toast.error(t("This repository has no remote"));
            run({ op: "push-tag", remote, name: ref.name }, t("Pushed tag {ref}", { ref: ref.name }));
          },
        },
        { icon: Sparkles, label: t("AI changelog since {ref}…", { ref: ref.name }), onSelect: () => changelog(ref.name) },
        { icon: GitCompareArrows, label: t("Compare with {ref}", { ref: current ?? "HEAD" }), onSelect: () => compareWith(ref.name, current ?? "HEAD") },
        {
          icon: Trash2,
          label: t("Delete tag {ref}", { ref: ref.name }),
          destructive: true,
          onSelect: async () => (await confirm(t("Delete tag {ref}?", { ref: ref.name }))) && run({ op: "delete-tag", name: ref.name }),
        },
      ];
    }
    if (ref.kind === "remote") {
      const remote = remoteOf(ref.name);
      const name = ref.name.slice(remote.length + 1);
      return [
        { icon: CircleDot, label: t("Checkout {ref}", { ref: name }), onSelect: () => run({ op: "checkout", name }) },
        ...mergeRebase(ref.name),
        "-",
        ...viewItems(ref.name),
        "-",
        {
          icon: Trash2,
          label: t("Delete {ref} from remote", { ref: ref.name }),
          destructive: true,
          onSelect: async () =>
            (await confirm(t("Delete {branch} on {remote}?", { branch: name, remote }), t("The branch is removed for everyone using this remote. This can't be undone from here."), t("Delete"))) &&
            run({ op: "delete-remote-branch", remote, name }, t("Deleted {ref}", { ref: ref.name })),
        },
      ];
    }
    return [
      ...(ref.head ? [] : [{ icon: CircleDot, label: t("Checkout {ref}", { ref: ref.name }), onSelect: () => run({ op: "checkout", name: ref.name }) }]),
      ...(ref.head && flowKind ? [{ icon: Flag, label: t("Finish {kind} {name}…", { kind: flowKind, name: ref.name.slice(flow![flowKind].length) }), onSelect: flowFinish }] : []),
      ...mergeRebase(ref.name),
      { icon: ArrowUpFromLine, label: t("Push {ref}", { ref: ref.name }), onSelect: () => push(ref.name) },
      ...(ref.head ? [] : [{ icon: FolderGit2, label: t("Check out {ref} in a new worktree…", { ref: ref.name }), onSelect: () => addWorktree(ref.name) }]),
      {
        icon: Link2,
        label: upstreamOf(ref.name) ? t("Change upstream…") : t("Set upstream…"),
        onSelect: async () => {
          const current = upstreamOf(ref.name);
          const r = await ask({
            title: current ? t("Change upstream of {ref}", { ref: ref.name }) : t("Set upstream of {ref}", { ref: ref.name }),
            description: current ? t("Currently tracking {ref}.", { ref: current }) : t("Pull and push will use this remote branch by default."),
            fields: [
              {
                name: "up",
                label: t("Upstream"),
                value: current ?? `${refs?.remotes[0] ?? "origin"}/${ref.name}`,
                suggestions: refs?.remote.map((x) => x.name).filter((n) => !n.endsWith("/HEAD")),
              },
            ],
          });
          if (r) run({ op: "set-upstream", branch: ref.name, upstream: r.text.up.trim() }, t("{ref} now tracks {upstream}", { ref: ref.name, upstream: r.text.up.trim() }));
        },
      },
      ...(upstreamOf(ref.name) ? [{ icon: Unlink, label: t("Unset upstream"), onSelect: () => run({ op: "unset-upstream", branch: ref.name }, t("{ref} no longer tracks a remote branch", { ref: ref.name })) }] : []),
      {
        icon: Pencil,
        label: t("Rename {ref}…", { ref: ref.name }),
        onSelect: async () => {
          const r = await ask({ title: t("Rename branch"), fields: [{ name: "name", label: t("New name"), value: ref.name }], confirm: t("Rename") });
          if (r) run({ op: "rename-branch", old: ref.name, new: r.text.name.trim() });
        },
      },
      { icon: Link, label: t("Copy GitHawk link"), onSelect: () => navigator.clipboard.writeText(linkTo(root, ref.name)) },
      "-",
      ...viewItems(ref.name),
      "-",
      {
        icon: Trash2,
        label: t("Delete {ref}", { ref: ref.name }),
        destructive: true,
        onSelect: async () =>
          !ref.head && (await confirm(t("Delete branch {ref}?", { ref: ref.name }), t("You can bring it back with Undo."), t("Delete"))) && run({ op: "delete-branch", name: ref.name, force: false }),
      },
    ];
  };

  async function addRemote() {
    const r = await ask({
      title: t("Add remote"),
      fields: [
        { name: "name", label: t("Name"), value: refs?.remotes.length ? "" : "origin" },
        { name: "url", label: t("URL") },
      ],
      confirm: t("Add"),
    });
    if (r && (await run({ op: "remote-add", name: r.text.name.trim(), url: r.text.url.trim() }, t("Added {remote}", { remote: r.text.name.trim() }))))
      run({ op: "fetch", remote: r.text.name.trim() });
  }

  const remoteMenu = (remote: string): MenuItem[] => [
    { icon: RefreshCw, label: t("Fetch {remote}", { remote }), onSelect: () => run({ op: "fetch", remote }, t("Fetched {remote}", { remote })) },
    ...(refs?.urls[remote] ? [{ icon: Copy, label: t("Copy URL"), onSelect: () => navigator.clipboard.writeText(refs.urls[remote]) }] : []),
    {
      icon: Pencil,
      label: t("Change URL…"),
      onSelect: async () => {
        const r = await ask({ title: t("URL of {remote}", { remote }), fields: [{ name: "url", label: t("URL"), value: refs?.urls[remote] ?? "" }], confirm: t("Save") });
        if (r) run({ op: "remote-set-url", name: remote, url: r.text.url.trim() }, t("{remote} URL updated", { remote }));
      },
    },
    {
      icon: Pencil,
      label: t("Rename…"),
      onSelect: async () => {
        const r = await ask({ title: t("Rename remote {remote}", { remote }), fields: [{ name: "name", label: t("New name"), value: remote }], confirm: t("Rename") });
        if (r && r.text.name.trim() !== remote) run({ op: "remote-rename", old: remote, new: r.text.name.trim() });
      },
    },
    "-",
    {
      icon: Trash2,
      label: t("Remove {remote}…", { remote }),
      destructive: true,
      onSelect: async () =>
        (await confirm(t("Remove remote {remote}?", { remote }), t("Its remote-tracking branches are deleted locally. Nothing changes on the server."), t("Remove"))) &&
        run({ op: "remote-remove", name: remote }, t("Removed {remote}", { remote })),
    },
  ];

  const stashMenu = (s: Stash): MenuItem[] => [
    { icon: ArchiveRestore, label: t("Apply stash"), onSelect: () => run({ op: "stash-apply", index: s.index }) },
    { icon: ArchiveX, label: t("Pop stash"), onSelect: () => run({ op: "stash-pop", index: s.index }) },
    "-",
    {
      icon: Trash2,
      label: t("Drop stash"),
      destructive: true,
      onSelect: async () => (await confirm(t("Drop stash?"), s.message, t("Drop"))) && run({ op: "stash-drop", index: s.index }),
    },
  ];

  const worktreeMenu = (w: Worktree): MenuItem[] => [
    { icon: AppWindow, label: t("Open in new tab"), onSelect: () => onOpenRepo(w.path) },
    ...(w.main
      ? []
      : [
          "-" as const,
          {
            icon: Trash2,
            label: t("Remove worktree"),
            destructive: true,
            onSelect: async () => {
              if (!(await confirm(t("Remove worktree {path}?", { path: w.path }), t("The folder is deleted; its branch stays."), t("Remove")))) return;
              if (!(await run({ op: "worktree-remove", path: w.path, force: false })) && (await confirm(t("The worktree has changes"), t("Remove it anyway? Its uncommitted changes will be lost."), t("Remove"))))
                run({ op: "worktree-remove", path: w.path, force: true });
            },
          },
        ]),
  ];

  async function addSubmodule() {
    const r = await ask({
      title: t("Add submodule"),
      description: t("Clone another repository into a folder of this one and record which commit it uses."),
      fields: [
        { name: "url", label: t("Repository URL") },
        { name: "path", label: t("Folder"), placeholder: t("Defaults to the repository name"), optional: true },
      ],
      confirm: t("Add"),
    });
    if (r) run({ op: "submodule-add", url: r.text.url.trim(), path: r.text.path.trim() }, t("Submodule added. Commit it to record it."));
  }

  const submoduleMenu = (s: Submodule): MenuItem[] => [
    s.actual
      ? { icon: AppWindow, label: t("Open in new tab"), onSelect: () => onOpenRepo(`${root}/${s.path}`) }
      : { icon: Download, label: t("Initialise"), onSelect: () => run({ op: "submodule-update", path: s.path }, t("{path} initialised", { path: s.path })) },
    ...(s.actual && s.actual !== s.expected
      ? [{ icon: RotateCcw, label: t("Reset to recorded commit"), onSelect: () => run({ op: "submodule-update", path: s.path }, t("{path} reset to {sha}", { path: s.path, sha: s.expected?.slice(0, 7) ?? "" })) }]
      : []),
    { icon: ArrowDownToLine, label: t("Update to latest remote commit"), onSelect: () => run({ op: "submodule-update", path: s.path, remote: true }, t("{path} updated. Commit it to record the new commit.", { path: s.path })) },
    ...(s.url ? [{ icon: Copy, label: t("Copy URL"), onSelect: () => navigator.clipboard.writeText(s.url!) }] : []),
    "-",
    { icon: RefreshCw, label: t("Update all submodules"), onSelect: () => run({ op: "submodule-update" }, t("Submodules updated")) },
    { icon: ArrowLeftRight, label: t("Sync URLs from .gitmodules"), onSelect: () => run({ op: "submodule-sync" }, t("Submodule URLs synced")) },
    "-",
    {
      icon: Trash2,
      label: t("Remove submodule…"),
      destructive: true,
      onSelect: async () => {
        if (await confirm(t("Remove submodule {path}?", { path: s.path }), t("Deletes its folder and its .gitmodules entry. Commit afterwards to record the removal."), t("Remove")))
          run({ op: "submodule-remove", path: s.path }, t("{path} removed", { path: s.path }));
      },
    },
  ];

  const prMenu = (pr: Pr): MenuItem[] => [
    { icon: GitPullRequest, label: t("Review in GitHawk"), onSelect: () => setCenter({ kind: "pr", pr }) },
    { icon: ExternalLink, label: t("Open in browser"), onSelect: () => openUrl(pr.url) },
    { icon: CircleDot, label: t("Checkout {ref}", { ref: pr.head }), onSelect: () => run({ op: "checkout", name: pr.head }) },
    { icon: Link, label: t("Copy link"), onSelect: () => navigator.clipboard.writeText(pr.url) },
  ];

  const reflogMenu = (id: string): MenuItem[] => [
    { icon: GitBranchPlus, label: t("Create branch here…"), onSelect: () => createBranch(id) },
    { icon: CircleDot, label: t("Checkout this commit"), onSelect: () => run({ op: "checkout-detached", id }) },
    { icon: RotateCcw, label: t("Reset {ref} here: mixed", { ref: current ?? "HEAD" }), onSelect: () => reset(id, "mixed") },
    { icon: RotateCcw, label: t("Reset {ref} here: hard", { ref: current ?? "HEAD" }), onSelect: () => reset(id, "hard"), destructive: true },
    "-",
    { icon: Copy, label: t("Copy commit SHA"), onSelect: () => navigator.clipboard.writeText(id) },
  ];

  const ignore = (pattern: string) =>
    api
      .ignore(root, pattern)
      .then(() => toast.success(t("Added {pattern} to .gitignore", { pattern })))
      .catch((e) => toast.error(String(e)))
      .finally(refreshStatus);

  const fileMenu = (path: string): MenuItem[] => {
    const untracked = status?.files.some((f) => f.path === path && f.unstaged === "?");
    const name = path.split("/").pop()!;
    const ext = name.lastIndexOf(".") > 0 ? name.slice(name.lastIndexOf(".")) : null;
    const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : null;
    return [
      { icon: History, label: t("File history"), onSelect: () => setCenter({ kind: "file", path, tab: "history" }) },
      { icon: UserRound, label: t("Blame"), onSelect: () => setCenter({ kind: "file", path, tab: "blame" }) },
      ...(untracked
        ? [
            "-" as const,
            { icon: EyeOff, label: t("Ignore this file"), onSelect: () => ignore(`/${path}`) },
            ...(ext ? [{ icon: EyeOff, label: t("Ignore all *{ext} files", { ext }), onSelect: () => ignore(`*${ext}`) }] : []),
            ...(dir ? [{ icon: EyeOff, label: t("Ignore folder /{dir}", { dir }), onSelect: () => ignore(`/${dir}`) }] : []),
          ]
        : []),
    ];
  };

  const wipMenu = (): MenuItem[] => [
    { icon: Archive, label: t("Stash changes…"), onSelect: stash },
    {
      icon: Trash2,
      label: t("Discard all changes"),
      destructive: true,
      onSelect: async () => {
        if (!status || !(await confirm(t("Discard all changes?"), t("Every uncommitted change will be lost."), t("Discard")))) return;
        if (await run({ op: "reset", id: "HEAD", mode: "hard" })) run({ op: "discard", tracked: [], untracked: ["."] });
      },
    },
  ];

  const closeDrop = useCallback(() => setDrop(null), []);

  async function onOpenRef(r: RefLabel) {
    if (r.kind === "tag") return;
    if (r.kind === "local") return r.head || run({ op: "checkout", name: r.name });
    const name = r.name.slice(remoteOf(r.name).length + 1);
    const local = refs?.local.find((b) => b.name === name);
    if (!local) return run({ op: "checkout", name }, t("Checked out {ref}", { ref: name }));
    const [ahead, behind] = await api.aheadBehind(root, name, r.name).catch(() => [0, 0]);
    const checkout = async () => local.head || run({ op: "checkout", name });
    if (!ahead && !behind) return checkout();
    if (!ahead) return (await checkout()) && run({ op: "merge", name: r.name }, t("Fast-forwarded {branch}", { branch: name }));
    const message = behind
      ? ahead === 1
        ? t("Drops {count} local commit on {branch} that isn't on the remote, and brings in {behind} from it. Uncommitted changes are kept, and you can undo this.", { count: ahead, branch: name, behind })
        : t("Drops {count} local commits on {branch} that aren't on the remote, and brings in {behind} from it. Uncommitted changes are kept, and you can undo this.", { count: ahead, branch: name, behind })
      : ahead === 1
        ? t("Drops {count} local commit on {branch} that isn't on the remote. Uncommitted changes are kept, and you can undo this.", { count: ahead, branch: name })
        : t("Drops {count} local commits on {branch} that aren't on the remote. Uncommitted changes are kept, and you can undo this.", { count: ahead, branch: name });
    if (!(await confirm(t("Reset {branch} to {ref}?", { branch: name, ref: r.name }), message, t("Reset")))) return;
    if (await checkout()) run({ op: "reset", id: r.name, mode: "keep" }, t("{branch} now matches {ref}", { branch: name, ref: r.name }));
  }

  function onDropRef(src: RefLabel, target: RefLabel, at: { x: number; y: number }) {
    setDrop({ src, target, at, counts: null });
    api
      .aheadBehind(root, src.name, target.name)
      .then((counts) => setDrop((d) => (d && d.src === src ? { ...d, counts } : d)))
      .catch(() => {});
  }

  const dropItems = (src: RefLabel, target: RefLabel): DropItem[] => {
    const b = (name: string) => <b className="font-semibold">{name}</b>;
    const rich = (key: string, vars: Record<string, string>) =>
      t(key).split(/(\{from\}|\{to\})/g).map((part) => (part === "{from}" ? b(vars.from) : part === "{to}" ? b(vars.to) : part));
    const branchOf = (r: RefLabel) => (r.kind === "remote" ? r.name.slice(remoteOf(r.name).length + 1) : r.name);
    const checkout = async (name: string) => current === name || run({ op: "checkout", name });
    const tip = (name: string) => [...(refs?.local ?? []), ...(refs?.remote ?? [])].find((x) => x.name === name)?.tip;
    const items: DropItem[] = [];
    if (target.kind === "local") {
      items.push({
        icon: GitMerge,
        label: rich("Merge {from} into {to}", { from: src.name, to: target.name }),
        run: async () => (await checkout(target.name)) && run({ op: "merge", name: src.name }, t("Merged {from} into {to}", { from: src.name, to: target.name })),
      });
    }
    if (src.kind === "local") {
      items.push(
        {
          icon: GitPullRequestArrow,
          label: rich("Rebase {from} onto {to}", { from: src.name, to: target.name }),
          run: async () => (await checkout(src.name)) && run({ op: "rebase", onto: target.name }, t("Rebased {from} onto {to}", { from: src.name, to: target.name })),
        },
        {
          icon: ListOrdered,
          label: rich("Interactive rebase onto {to}…", { to: target.name }),
          run: async () => {
            const base = tip(target.name);
            if (base && (await checkout(src.name))) setRebaseBase({ base });
          },
        },
      );
      const remote = target.kind === "remote" ? remoteOf(target.name) : remoteName;
      if (remote) {
        const dest = target.kind === "remote" ? branchOf(target) : src.name;
        items.push({
          icon: ArrowUpFromLine,
          label: rich("Push {from} to {to}", { from: src.name, to: target.kind === "remote" ? target.name : remote }),
          run: () => run({ op: "push", remote, branch: dest === src.name ? src.name : `${src.name}:${dest}`, force: false, setUpstream: false }, t("Pushed")),
        });
      }
    }
    if (prs && branchOf(src) !== branchOf(target)) {
      items.push({ icon: GitPullRequestCreate, label: rich("Open pull request into {to}…", { to: branchOf(target) }), run: () => createPr(branchOf(src), branchOf(target)) });
    }
    return items;
  };

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const s = search.current;
    const key = `${codeSearch ? "code" : "msg"}:${q}`;
    if (s.q !== key) {
      s.q = key;
      s.hits = codeSearch
        ? await toast
            .promise(api.searchCode(root, q), { loading: t("Searching code changes…") })
            .unwrap()
            .catch((e) => {
              toast.error(String(e));
              return [];
            })
        : await api.search(root, q);
      s.pos = -1;
    }
    if (!s.hits.length) return toast(t("No matching commits"));
    s.pos = (s.pos + 1) % s.hits.length;
    const index = s.hits[s.pos];
    await reveal(index);
    const [r] = await api.page(root, index, 1);
    if (r) {
      setSelected(r.id);
      setMarked(new Map());
      anchor.current = index;
      setCenter({ kind: "graph" });
      setJump({ index, n: Date.now() });
    }
  }

  const actions: Record<string, () => void> = {
    palette: () => setPalette(""),
    files: () => setPalette("file "),
    undo: () => undo(false),
    redo: () => undo(true),
    fetch: () => run({ op: "fetch" }, t("Fetched")),
    pull: () => run({ op: "pull", mode: "merge" }, t("Pulled")),
    push: () => push(),
    branch: () => createBranch("HEAD"),
    stash,
    pop: () => run({ op: "stash-pop", index: 0 }, t("Popped stash")),
    terminal: () => setTerminal((v) => !v),
    reflog: () => setCenter({ kind: "reflog" }),
    agents: () => {
      setAgentsOpened(true);
      setCenter((c) => (c.kind === "agents" ? { kind: "graph" } : { kind: "agents" }));
    },
    search: () => searchRef.current?.focus(),
    settings: onOpenSettings,
    sidebar: () => setSidebar((x) => !x),
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const a = actionFor(e);
      if (!a) return;
      const target = e.target as HTMLElement;
      const inTerminal = !!target.closest?.(".xterm");
      const typing = target.matches?.("input, textarea, select, [contenteditable=true]");
      if ((inTerminal && a !== "terminal") || (typing && (a === "undo" || a === "redo" || !/mod|ctrl/.test(getSettings().shortcuts[a])))) return;
      e.preventDefault();
      actionsRef.current[a]?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  useEffect(() => {
    if (!active || !settings.autoFetch) return;
    const timer = setInterval(() => {
      api
        .run(root, { op: "fetch" })
        .then(() => {
          refreshRefs();
          refreshGraph();
        })
        .catch(() => {});
    }, settings.autoFetch * 60_000);
    return () => clearInterval(timer);
  }, [active, settings.autoFetch, root, refreshRefs, refreshGraph]);

  const paletteItems = (): PaletteItem[] => {
    const items: PaletteItem[] = Object.entries(ACTIONS)
      .filter(([id]) => id !== "palette")
      .map(([id, label]) => ({ id: `a:${id}`, label: t(label), group: t("Action"), shortcut: id, run: () => actions[id]() }));
    items.push(
      { id: "a:pr", label: t("Create pull request…"), group: t("Action"), run: () => createPr() },
      { id: "a:worktree", label: t("Add worktree…"), group: t("Action"), run: () => addWorktree() },
      { id: "a:submodule", label: t("Add submodule…"), group: t("Action"), run: () => addSubmodule() },
      { id: "a:remote", label: t("Add remote…"), group: t("Action"), run: () => addRemote() },
      { id: "a:report", label: t("Report a problem…"), group: t("Action"), run: () => reportProblem() },
      ...(flow
        ? (["feature", "release", "hotfix"] as const).map((k) => ({ id: `a:flow-${k}`, label: t("Gitflow: start {kind}…", { kind: k }), group: t("Action"), run: () => flowStart(k) }))
        : [{ id: "a:flow-init", label: t("Gitflow: initialise…"), group: t("Action"), run: flowInit }]),
      ...(flowKind ? [{ id: "a:flow-finish", label: t("Gitflow: finish {branch}…", { branch: current ?? "HEAD" }), group: t("Action"), run: flowFinish }] : []),
      { id: "a:am", label: t("Apply patch files…"), group: t("Action"), run: applyPatches },
      { id: "a:rebase", label: t("Interactive rebase {ref}…", { ref: current ?? "HEAD" }), group: t("Action"), hint: t("pick the base commit in the graph"), run: () => toast(t("Right-click the commit to rebase from, then choose Interactive rebase.")) },
    );
    if (extras?.submodules.length) items.push({ id: "a:sub", label: t("Update submodules"), group: t("Action"), run: () => run({ op: "submodule-update" }, t("Submodules updated")) });
    if (extras?.submodules.length)
      items.push(
        { id: "a:submodule-update", label: t("Update all submodules"), group: t("Action"), run: () => run({ op: "submodule-update" }, t("Submodules updated")) },
        { id: "a:submodule-sync", label: t("Sync submodule URLs"), group: t("Action"), run: () => run({ op: "submodule-sync" }, t("Submodule URLs synced")) },
      );
    if (bisecting)
      items.push(
        { id: "a:bisect-good", label: t("Bisect: mark current commit good"), group: t("Action"), run: () => bisect("good", "HEAD") },
        { id: "a:bisect-bad", label: t("Bisect: mark current commit bad"), group: t("Action"), run: () => bisect("bad", "HEAD") },
        { id: "a:bisect-skip", label: t("Bisect: skip current commit"), group: t("Action"), run: () => bisect("skip", "HEAD") },
        { id: "a:bisect-stop", label: t("Stop bisect"), group: t("Action"), run: () => run({ op: "abort", state: "bisect" }) },
      );
    if (extras?.lfs) items.push({ id: "a:lfs", label: t("Git LFS pull"), group: t("Action"), run: () => run({ op: "lfs-pull" }, t("LFS files pulled")) });
    for (const b of refs?.local ?? []) items.push({ id: `b:${b.name}`, label: b.name, group: t("Branch"), hint: b.head ? t("current") : t("checkout"), run: () => (b.head ? select(b.tip) : run({ op: "checkout", name: b.name })) });
    for (const b of refs?.remote ?? []) items.push({ id: `r:${b.name}`, label: b.name, group: t("Remote"), hint: t("checkout"), run: () => run({ op: "checkout", name: b.name.slice(remoteOf(b.name).length + 1) }) });
    for (const tag of refs?.tags ?? []) items.push({ id: `t:${tag.name}`, label: tag.name, group: t("Tag"), run: () => select(tag.tip) });
    for (const f of files.current) items.push({ id: `f:${f}`, label: f, group: t("File"), hint: t("history"), run: () => setCenter({ kind: "file", path: f, tab: "history" }) });
    return items;
  };

  const inProgress = status && ["merge", "rebase", "cherry-pick", "revert"].includes(status.state);
  const conflicts = status?.files.filter((f) => f.conflicted).length ?? 0;
  const wip = status?.files.length ?? 0;
  const canUndo = !!oplog && oplog.pos > 0;
  const canRedo = !!oplog && oplog.pos < oplog.entries.length;
  const kbd = (id: string) => (settings.shortcuts[id] ? ` (${prettyCombo(settings.shortcuts[id])})` : "");
  const undoLabel = canUndo ? t("Undo: {label}", { label: oplog!.entries[oplog!.pos - 1].label }) : t("Undo");
  const redoLabel = canRedo ? t("Redo: {label}", { label: oplog!.entries[oplog!.pos].label }) : t("Redo");

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        className={`flex min-h-[54px] shrink-0 items-center gap-0.5 overflow-x-auto border-b bg-panel px-3 py-1 ${settings.ui.toolbarLabels ? "" : "[&_button]:min-w-10 [&_button]:text-[0px]"}`}
      >
        <div className="flex h-11 max-w-56 min-w-24 shrink-0 flex-col justify-center overflow-hidden px-2.5">
          <span className="text-[10.5px] tracking-[0.6px] text-dim uppercase">{t("Branch")}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold" title={t("Current branch")}>
            <GitBranch className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{current ?? t("detached HEAD")}</span>
          </span>
        </div>
        <span className="min-w-3 flex-1" />
        <Button variant="ghost" size="tool" aria-label={undoLabel} title={`${undoLabel}${kbd("undo")}`} disabled={!canUndo} onClick={() => undo(false)}>
          <Undo2 /> {t("Undo")}
        </Button>
        <Button variant="ghost" size="tool" aria-label={redoLabel} title={`${redoLabel}${kbd("redo")}`} disabled={!canRedo} onClick={() => undo(true)}>
          <Redo2 /> {t("Redo")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="tool" aria-label={t("Operation history")} disabled={!oplog?.entries.length} />}>
            <History /> {t("History")}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-96 w-80 overflow-auto">
            {oplog?.entries
              .map((e, i) => ({ e, i }))
              .reverse()
              .map(({ e, i }) => (
                <DropdownMenuItem key={i} disabled className={`flex justify-between gap-2 opacity-100! ${i >= oplog.pos ? "text-muted-foreground line-through" : ""}`}>
                  <span className="truncate">{e.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{date(e.time)}</span>
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="mx-1.5 h-7 w-px shrink-0 bg-border" />
        <div className="flex">
          <Button variant="ghost" size="tool" disabled={!!busy} onClick={actions.pull} title={`${t("Pull")}${kbd("pull")}`}>
            <ArrowDownToLine /> {t("Pull")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" className="self-center" aria-label={t("Pull options")} disabled={!!busy} />}>
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => run({ op: "pull", mode: "merge" }, t("Pulled"))}>{t("Pull (fast-forward if possible)")}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => run({ op: "pull", mode: "ff-only" }, t("Pulled"))}>{t("Pull (fast-forward only)")}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => run({ op: "pull", mode: "rebase" }, t("Pulled"))}>{t("Pull (rebase)")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button variant="ghost" size="tool" disabled={!!busy} onClick={() => push()} title={`${t("Push")}${kbd("push")}`}>
          <ArrowUpFromLine /> {t("Push")}
        </Button>
        <Button variant="ghost" size="tool" disabled={!!busy} onClick={actions.fetch} title={`${t("Fetch")}${kbd("fetch")}`}>
          <RefreshCw className={busy === "Fetched" ? "animate-spin" : ""} /> {t("Fetch")}
        </Button>
        <span className="mx-1.5 h-7 w-px shrink-0 bg-border" />
        <Button variant="ghost" size="tool" onClick={actions.branch} title={`${t("Create branch")}${kbd("branch")}`}>
          <GitBranchPlus /> {t("Branch")}
        </Button>
        <Button variant="ghost" size="tool" disabled={!wip} onClick={stash} title={`${t("Stash")}${kbd("stash")}`}>
          <Archive /> {t("Stash")}
        </Button>
        <Button variant="ghost" size="tool" disabled={!refs?.stashes.length} onClick={actions.pop} title={`${t("Pop stash")}${kbd("pop")}`}>
          <ArchiveRestore /> {t("Pop")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="tool" />}>
            <Workflow /> Gitflow
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-64">
            {flow ? (
              <>
                <DropdownMenuItem onClick={() => flowStart("feature")}>{t("Start feature…")}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => flowStart("release")}>{t("Start release…")}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => flowStart("hotfix")}>{t("Start hotfix…")}</DropdownMenuItem>
                <DropdownMenuItem disabled={!flowKind} onClick={flowFinish}>
                  {flowKind ? t("Finish {branch}…", { branch: current ?? "HEAD" }) : t("Finish (check out a Gitflow branch first)")}
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem onClick={flowInit}>{t("Initialise Gitflow…")}</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {prs && (
          <Button variant="ghost" size="tool" onClick={() => createPr()}>
            <GitPullRequestCreate /> {t("PR")}
          </Button>
        )}
        <Button variant="ghost" size="tool" onClick={actions.reflog} title={`${t("Reflog")}${kbd("reflog")}`}>
          <History /> {t("Reflog")}
        </Button>
        <Button variant="ghost" size="tool" onClick={actions.agents} title={`${t("Agents")}${kbd("agents")}`}>
          <Bot /> {t("Agents")}
        </Button>
        <Button variant="ghost" size="tool" aria-pressed={terminal} title={`${t("Terminal")}${kbd("terminal")}`} onClick={actions.terminal}>
          <SquareTerminal /> {t("Terminal")}
        </Button>
        {busy && (
          <span className="ml-2 flex min-w-0 items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
            <span className="truncate">{progress || t("Working…")}</span>
            <Button size="xs" variant="outline" onClick={() => api.cancel()}>
              {t("Cancel")}
            </Button>
          </span>
        )}
        <span className="min-w-3 flex-1" />
        <form onSubmit={onSearch} className="relative shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            aria-label={codeSearch ? t("Search commits that add or remove this text") : t("Search commits by message, author or SHA")}
            placeholder={codeSearch ? t("Search code changes") : t("Search commits")}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            className="h-8 w-64 rounded-lg bg-panel-2 pr-9 pl-8"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t("Search code changes")}
            title={t("Search commits that add or remove this text")}
            aria-pressed={codeSearch}
            onClick={() => setCodeSearch(!codeSearch)}
            className="absolute top-1/2 right-1 min-w-0! -translate-y-1/2 text-muted-foreground aria-pressed:text-primary"
          >
            <Code />
          </Button>
        </form>
      </div>

      {inProgress && (
        <div role="status" className="flex items-center gap-3 border-b bg-[var(--diff-del)] px-3 py-1.5 text-sm">
          <span className="font-medium">{status!.state === "am" ? t("Applying patches") : t("{state} in progress", { state: status!.state[0].toUpperCase() + status!.state.slice(1) })}</span>
          <span className="text-muted-foreground">
            {conflicts ? (
              conflicts === 1
                ? t("{count} conflicted file: open each to resolve it", { count: conflicts })
                : t("{count} conflicted files: open each to resolve it", { count: conflicts })
            ) : t("No conflicts left")}
          </span>
          <span className="ml-auto flex gap-1">
            <Button size="xs" variant="outline" onClick={() => run({ op: "abort", state: status!.state })}>
              {t("Abort")}
            </Button>
            <Button size="xs" disabled={conflicts > 0} onClick={() => run({ op: "continue", state: status!.state })}>
              {t("Continue")}
            </Button>
          </span>
        </div>
      )}

      {bisecting && (
        <div role="status" className="flex items-center gap-3 border-b bg-[var(--diff-add)] px-3 py-1.5 text-sm">
          {status!.bisect?.found ? (
            <>
              <span className="font-medium">{t("First bad commit found: {ref}", { ref: short(status!.bisect.found) })}</span>
              <span className="ml-auto flex gap-1">
                <Button size="xs" variant="outline" onClick={() => select(status!.bisect!.found!)}>
                  {t("Show commit")}
                </Button>
                <Button size="xs" onClick={() => run({ op: "abort", state: "bisect" }, t("Bisect finished"))}>
                  {t("Finish")}
                </Button>
              </span>
            </>
          ) : (
            <>
              <span className="font-medium">{t("Bisecting")}</span>
              <span className="text-muted-foreground">
                {status!.bisect?.bad && status!.bisect.good.length
                  ? t("{count} commits left, about {steps} more steps. Test the checked-out commit, then mark it.", {
                      count: status!.bisect.remaining,
                      steps: Math.ceil(Math.log2(status!.bisect.remaining)),
                    })
                  : status!.bisect?.bad
                    ? t("Mark a good commit from its menu to begin.")
                    : t("Mark a bad commit from its menu to begin.")}
              </span>
              <span className="ml-auto flex gap-1">
                <Button size="xs" variant="outline" onClick={() => run({ op: "abort", state: "bisect" })}>
                  {t("Stop")}
                </Button>
                <Button size="xs" variant="outline" onClick={() => bisect("skip", "HEAD")}>
                  {t("Skip")}
                </Button>
                <Button size="xs" variant="outline" onClick={() => bisect("good", "HEAD")}>
                  {t("Good")}
                </Button>
                <Button size="xs" variant="destructive" onClick={() => bisect("bad", "HEAD")}>
                  {t("Bad")}
                </Button>
              </span>
            </>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar
          collapsed={!sidebar}
          onCollapse={(c) => setSidebar(!c)}
          refs={refs}
          extras={extras}
          prs={prs}
          hidden={hiddenSet}
          solo={view.solo}
          onToggleHidden={(name) =>
            setFilter({ ...view, hidden: view.hidden.includes(name) ? view.hidden.filter((h) => h !== name) : [...view.hidden, name] })
          }
          onClearSolo={() => setFilter({ ...view, solo: null })}
          onJump={select}
          onCheckout={(name) => run({ op: "checkout", name })}
          onCreatePr={() => createPr()}
          onAddSubmodule={addSubmodule}
          onAddRemote={addRemote}
          remoteMenu={remoteMenu}
          refMenu={refMenu}
          stashMenu={stashMenu}
          worktreeMenu={worktreeMenu}
          submoduleMenu={submoduleMenu}
          prMenu={prMenu}
          checks={checks}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative flex min-h-0 flex-1">
            {center.kind === "diff" && (
              <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background">
                <DiffView
                  root={root}
                  target={center.target}
                  path={center.path}
                  version={center.target.kind === "staged" || center.target.kind === "unstaged" ? statusVersion : 0}
                  onClose={() => setCenter({ kind: "graph" })}
                  onFile={(tab) => setCenter({ kind: "file", path: center.path, tab })}
                />
              </div>
            )}
            {center.kind === "conflict" && (
              <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background">
                <ConflictView root={root} path={center.path} onClose={() => setCenter({ kind: "graph" })} />
              </div>
            )}
            {center.kind === "file" && (
              <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background">
                <FileView
                  root={root}
                  avatars={settings.ui.avatars ? (avatars ?? {}) : null}
                  path={center.path}
                  tab={center.tab}
                  onTab={(tab) => setCenter({ ...center, tab })}
                  onSelectCommit={select}
                  onClose={() => setCenter({ kind: "graph" })}
                />
              </div>
            )}
            {center.kind === "pr" && originUrl && (
              <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background">
                <PrView
                  account={hostAccount}
                  url={originUrl}
                  pr={center.pr}
                  onCheckout={() => run({ op: "checkout", name: center.pr.head })}
                  onMerged={() => {
                    setCenter({ kind: "graph" });
                    loadPrs();
                    actions.fetch();
                  }}
                  onClose={() => setCenter({ kind: "graph" })}
                />
              </div>
            )}
            {center.kind === "reflog" && (
              <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background">
                <ReflogView root={root} version={version} menu={reflogMenu} onSelectCommit={(id) => { setSelected(id); setMarked(new Map()); }} onClose={() => setCenter({ kind: "graph" })} />
              </div>
            )}
            {agentsOpened && (
              <div className={center.kind === "agents" ? "absolute inset-0 z-10 flex min-h-0 min-w-0 bg-background" : "hidden"}>
                <AgentsView root={root} run={run} onOpenRepo={onOpenRepo} onClose={() => setCenter({ kind: "graph" })} />
              </div>
            )}
            <div
              aria-hidden={center.kind !== "graph"}
              inert={center.kind !== "graph" || undefined}
              className={center.kind === "graph" ? "flex min-h-0 min-w-0 flex-1" : "invisible pointer-events-none flex min-h-0 min-w-0 flex-1"}
            >
              {opened ? (
                opened.total === 0 && (view.solo || view.hidden.length) ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                    {t("Every branch is hidden.")}
                    <Button size="sm" variant="outline" onClick={() => setFilter({ hidden: [], solo: null })}>
                      {t("Show all branches")}
                    </Button>
                  </div>
                ) : (
                  <Graph
                    root={root}
                    opened={opened}
                    version={version}
                    wip={wip}
                    selected={selected}
                    marked={markedSet}
                    onSelect={onGraphSelect}
                    onLoadMore={() => {
                      graphLimit.current += GRAPH_STEP;
                      refreshGraph();
                    }}
                    jump={jump}
                    rowMenu={rowMenu}
                    refMenu={refMenu}
                    wipMenu={wipMenu}
                    onDropRef={onDropRef}
                    onOpenRef={onOpenRef}
                    checks={checks}
                    bisect={bisectMarks}
                    avatars={settings.ui.avatars ? avatars : null}
                  />
                )
              ) : (
                <p className="p-4 text-sm text-muted-foreground">{t("Loading history…")}</p>
              )}
            </div>
          </div>
          {terminal && (
            <div className="h-64 shrink-0 border-t">
              <TerminalPanel root={root} />
            </div>
          )}
        </div>
        <aside className={center.kind === "agents" || center.kind === "pr" ? "hidden" : "flex w-96 shrink-0 flex-col border-l bg-panel"} aria-label={t("Details")}>
          {compare ? (
            <ComparePanel
              root={root}
              from={compare.from}
              to={compare.to}
              open={center.kind === "diff" ? center : null}
              onOpen={(target, path) => setCenter({ kind: "diff", target, path })}
              onSwap={() => {
                setCompare({ from: compare.to, to: compare.from });
                setCenter((c) => (c.kind === "diff" && c.target.kind === "range" ? { ...c, target: { kind: "range", from: c.target.to, to: c.target.from } } : c));
              }}
              onClose={() => {
                setCompare(null);
                setCenter({ kind: "graph" });
              }}
              fileMenu={fileMenu}
            />
          ) : marked.size > 1 ? (
            <div className="grid gap-2 p-3 text-sm">
              <p className="font-medium">{t("{count} commits selected", { count: marked.size })}</p>
              <Button size="sm" onClick={() => run({ op: "cherry-pick", ids: byIndex(false) }, t("Cherry-picked"))}>
                {t("Cherry-pick onto {ref}", { ref: current ?? "HEAD" })}
              </Button>
              <Button size="sm" variant="outline" onClick={() => run({ op: "revert", ids: byIndex(true) }, t("Reverted"))}>
                {t("Revert all")}
              </Button>
              {marked.size === 2 && (
                <Button size="sm" variant="outline" onClick={() => compareWith(byIndex(false)[0], byIndex(false)[1])}>
                  {t("Compare these commits")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setMarked(new Map())}>
                {t("Clear selection")}
              </Button>
            </div>
          ) : selected === "wip" && status ? (
            <WorkPanel
              root={root}
              status={status}
              open={center.kind === "diff" ? center : null}
              onOpen={(target, path) => setCenter({ kind: "diff", target, path })}
              onConflict={(path) => setCenter({ kind: "conflict", path })}
              fileMenu={fileMenu}
              run={run}
              onPush={() => push()}
            />
          ) : selected ? (
            <CommitPanel
              root={root}
              id={selected}
              preview={selectedRow?.id === selected ? selectedRow : undefined}
              open={center.kind === "diff" ? center : null}
              onOpen={(target, path) => setCenter({ kind: "diff", target, path })}
              onSelect={select}
              fileMenu={fileMenu}
              avatars={settings.ui.avatars ? avatars : null}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              {t("Select a commit to see its details.")}
              {wip > 0 && (
                <Button size="sm" variant="outline" onClick={() => setSelected("wip")}>
                  {wip === 1 ? t("Review {count} changed file", { count: wip }) : t("Review {count} changed files", { count: wip })}
                </Button>
              )}
            </div>
          )}
          {center.kind !== "graph" && (
            <Button variant="ghost" size="sm" className="m-2 self-start" onClick={() => setCenter({ kind: "graph" })}>
              <X /> {t("Back to graph")}
            </Button>
          )}
        </aside>
      </div>
      <StatusBar root={root} fetched={extras?.fetched} urls={refs?.urls} />
      {drop && (
        <DropMenu
          at={drop.at}
          title={
            drop.counts
              ? drop.counts[0] === 1
                ? t("Dropped on {ref} · {ahead} commit ahead, {behind} behind", { ref: drop.target.name, ahead: drop.counts[0], behind: drop.counts[1] })
                : t("Dropped on {ref} · {ahead} commits ahead, {behind} behind", { ref: drop.target.name, ahead: drop.counts[0], behind: drop.counts[1] })
              : t("Dropped on {ref}", { ref: drop.target.name })
          }
          items={dropItems(drop.src, drop.target)}
          undoKey={prettyCombo(settings.shortcuts.undo ?? "mod+z")}
          onClose={closeDrop}
        />
      )}
      {rebaseBase && (
        <RebaseDialog
          root={root}
          base={rebaseBase.base}
          onClose={() => setRebaseBase(null)}
          onDone={() => {
            setRebaseBase(null);
            refreshAll();
          }}
        />
      )}
      <Palette open={palette !== null} initial={palette ?? ""} onOpenChange={(o) => !o && setPalette(null)} items={paletteItems} />
    </div>
  );
}
