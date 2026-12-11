import { invoke } from "@tauri-apps/api/core";
import { t } from "@/lib/i18n";

export type Edge = { from: number; to: number; color: number };
export type RefLabel = { name: string; kind: "local" | "remote" | "tag"; head: boolean };
export type Row = {
  id: string;
  parents: string[];
  summary: string;
  author: string;
  email: string;
  time: number;
  refs: RefLabel[];
  head: boolean;
  col: number;
  color: number;
  edges: Edge[];
};
export type Opened = { root: string; total: number; head: number | null; more: boolean };
export type FileStatus = {
  path: string;
  staged: string | null;
  unstaged: string | null;
  conflicted: boolean;
};
export type BisectTerm = "good" | "bad" | "skip";
export type Bisect = { bad: string | null; good: string[]; skip: string[]; remaining: number; found: string | null };
export type Status = { files: FileStatus[]; state: string; branch: string | null; bisect: Bisect | null };
export type Line = { origin: " " | "+" | "-"; old: number | null; new: number | null; text: string };
export type Hunk = { header: string; lines: Line[] };
export type FileDiff = {
  path: string;
  old_path: string | null;
  status: string;
  binary: boolean;
  added: number;
  deleted: number;
  hunks: Hunk[];
};
export type CommitInfo = {
  id: string;
  parents: string[];
  author: string;
  email: string;
  time: number;
  committer: string;
  message: string;
};
export type Branch = {
  name: string;
  tip: string;
  head: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
};
export type Named = { name: string; tip: string };
export type Stash = { index: number; message: string; tip: string };
export type Refs = {
  local: Branch[];
  remote: Named[];
  remotes: string[];
  urls: Record<string, string>;
  tags: Named[];
  stashes: Stash[];
};
export type PetInfo = { id: string; displayName: string; description: string };

export type Target = { kind: "commit"; id: string } | { kind: "range"; from: string; to: string } | { kind: "staged" } | { kind: "unstaged" };
export type Mode = "stage" | "unstage" | "discard";

export type Op =
  | { op: "checkout"; name: string }
  | { op: "checkout-detached"; id: string }
  | { op: "create-branch"; name: string; at: string; checkout: boolean }
  | { op: "rename-branch"; old: string; new: string }
  | { op: "delete-branch"; name: string; force: boolean }
  | { op: "delete-remote-branch"; remote: string; name: string }
  | { op: "set-upstream"; branch: string; upstream: string }
  | { op: "unset-upstream"; branch: string }
  | { op: "fetch"; remote?: string }
  | { op: "remote-add"; name: string; url: string }
  | { op: "remote-remove"; name: string }
  | { op: "remote-rename"; old: string; new: string }
  | { op: "remote-set-url"; name: string; url: string }
  | { op: "pull"; mode: "merge" | "ff-only" | "rebase" }
  | { op: "push"; remote: string; branch: string; force: boolean; setUpstream: boolean }
  | { op: "merge"; name: string }
  | { op: "rebase"; onto: string }
  | { op: "abort"; state: string }
  | { op: "continue"; state: string }
  | { op: "clean"; ignored?: boolean }
  | { op: "am"; paths: string[] }
  | { op: "stash-save"; message: string; untracked: boolean; staged?: boolean; paths?: string[] }
  | { op: "stash-apply"; index: number }
  | { op: "stash-pop"; index: number }
  | { op: "stash-drop"; index: number }
  | { op: "tag"; name: string; at: string; message: string }
  | { op: "delete-tag"; name: string }
  | { op: "push-tag"; remote: string; name: string }
  | { op: "stage"; paths: string[] }
  | { op: "unstage"; paths: string[] }
  | { op: "discard"; tracked: string[]; untracked: string[] }
  | { op: "commit"; summary: string; description: string; amend: boolean; sign: boolean }
  | { op: "fixup"; id: string; squash?: boolean; base?: string | null }
  | { op: "autosquash"; base: string | null }
  | { op: "cherry-pick"; ids: string[] }
  | { op: "revert"; ids: string[] }
  | { op: "bisect"; term: BisectTerm; id: string; start?: boolean }
  | { op: "lfs-pull" }
  | { op: "submodule-add"; url: string; path: string }
  | { op: "submodule-update"; path?: string; remote?: boolean }
  | { op: "submodule-sync" }
  | { op: "submodule-remove"; path: string }
  | { op: "worktree-add"; path: string; branch: string; create: boolean }
  | { op: "worktree-remove"; path: string; force: boolean }
  | { op: "reset"; id: string; mode: "soft" | "mixed" | "hard" | "keep" }
  | { op: "flow-init"; main: string; develop: string; createDevelop: boolean }
  | { op: "flow-finish"; branch: string; into: string[]; tag: string | null };

export type Snapshot = { head: string; refs: Record<string, string> };
export type OpEntry = { label: string; soft: boolean; time: number; before: Snapshot; after: Snapshot };
export type OpLog = { entries: OpEntry[]; pos: number };
export type TodoItem = { id: string; summary: string; message: string };
export type Step = { action: string; id: string; message: string };
export type Conflict = { base: string | null; ours: string | null; theirs: string | null; merged: string };
export type FileCommit = { id: string; author: string; email: string; time: number; summary: string; path: string };
export type BlameLine = { id: string; author: string; time: number; text: string };
export type ReflogEntry = { id: string; old: string; message: string; time: number };
export type Worktree = { path: string; branch: string | null; head: string; main: boolean };
export type Submodule = { name: string; path: string; url: string | null; expected: string | null; actual: string | null };
export type Flow = { main: string; develop: string; feature: string; release: string; hotfix: string; tag: string };
export type Extras = { worktrees: Worktree[]; submodules: Submodule[]; lfs: boolean; flow: Flow | null; fetched: number | null };
export type SshKey = { path: string; kind: string; comment: string; public: string };
export type GpgKey = { id: string; uid: string };
export type MergeMethod = "merge" | "squash" | "rebase";
export type CheckState = "success" | "failure" | "pending";
export type Logged = { cwd: string; args: string[]; code: number | null; ms: number; time: number; stderr: string };
export type Signature = { status: string; signer: string };
export type Provider = "github" | "gitlab" | "bitbucket" | "azure" | "bitbucket-server";
export type Server = { host: string; kind: "github" | "gitlab" | "bitbucket-server" };
export type LineComment = { path: string; line: number; origin: string; body: string };
export type Review = { event: "approve" | "request-changes" | "comment"; body: string; comments: LineComment[] };
export type HostRepo = { name: string; https: string; ssh: string; private: boolean };
export type Pr = { number: number; title: string; author: string; head: string; base: string; url: string; draft: boolean };

export type AiTask = { kind: "commit-message" } | { kind: "explain"; id: string } | { kind: "changelog"; from: string; to: string };
export type AiConfig = { provider: string; model: string; baseUrl: string; account: string };

export const GRAPH_STEP = 100;

export const api = {
  open: (path: string, hidden: string[] = [], solo: string | null = null, limit = GRAPH_STEP) =>
    invoke<Opened>("open_repo", { path, hidden, solo, limit }),
  close: (root: string) => invoke<void>("close_repo", { root }),
  page: (root: string, skip: number, limit: number) => invoke<Row[]>("graph_page", { root, skip, limit }),
  findRow: (root: string, id: string) => invoke<number | null>("find_row", { root, id }),
  search: (root: string, query: string) => invoke<number[]>("search", { root, query }),
  searchCode: (root: string, text: string) => invoke<number[]>("search_code", { root, text }),
  exportPatches: (root: string, ids: string[], dir: string) => invoke<number>("export_patches", { root, ids, dir }),
  commitTemplate: (root: string) => invoke<string | null>("commit_template", { root }),
  cleanPreview: (root: string) => invoke<{ untracked: string[]; ignored: string[] }>("clean_preview", { root }),
  status: (root: string) => invoke<Status>("status", { root }),
  refs: (root: string) => invoke<Refs>("refs", { root }),
  diff: (root: string, target: Target, file?: string, ignoreWhitespace = false) =>
    invoke<FileDiff[]>("diff", { root, target, file: file ?? null, ignoreWhitespace }),
  ignore: (root: string, pattern: string) => invoke<void>("ignore", { root, pattern }),
  commit: (root: string, id: string) => invoke<CommitInfo>("commit_info", { root, id }),
  blob: (root: string, rev: string, file: string) => invoke<ArrayBuffer>("blob", { root, rev, file }),
  openFile: (root: string, file: string) => invoke<void>("open_file", { root, file }),
  applyLines: (root: string, file: string, mode: Mode, selected: [number, number][]) =>
    invoke<void>("apply_lines", { root, file, mode, selected }),
  run: (root: string, op: Op) => invoke<void>("run_op", { root, op }),
  clone: (url: string, parent: string, depth?: number) => invoke<string>("clone_repo", { url, parent, depth }),
  init: (path: string) => invoke<void>("init_repo", { path }),
  cancel: () => invoke<void>("cancel"),
  watch: (root: string) => invoke<void>("watch", { root }),
  undo: (root: string) => invoke<string>("undo", { root }),
  redo: (root: string) => invoke<string>("redo", { root }),
  oplog: (root: string) => invoke<OpLog>("oplog", { root }),
  rebaseTodo: (root: string, base: string | null) => invoke<TodoItem[]>("rebase_todo", { root, base }),
  rebase: (root: string, base: string | null, steps: Step[] | null, raw: string | null) =>
    invoke<void>("interactive_rebase", { root, base, steps, raw }),
  splitCommit: (root: string, id: string) => invoke<void>("split_commit", { root, id }),
  conflict: (root: string, file: string) => invoke<Conflict>("conflict", { root, file }),
  resolve: (root: string, file: string, content: string) => invoke<void>("resolve", { root, file, content }),
  history: (root: string, file: string) => invoke<FileCommit[]>("history", { root, file }),
  blame: (root: string, file: string) => invoke<BlameLine[]>("blame", { root, file }),
  reflog: (root: string) => invoke<ReflogEntry[]>("reflog", { root }),
  files: (root: string) => invoke<string[]>("files", { root }),
  extras: (root: string) => invoke<Extras>("extras", { root }),
  commandLog: (root: string) => invoke<Logged[]>("command_log", { root }),
  aheadBehind: (root: string, a: string, b: string) => invoke<[number, number]>("ahead_behind", { root, a, b }),
  gitVersion: () => invoke<string>("git_version"),
  contributors: () => invoke<{ login: string; avatar: string; url: string; commits: number }[]>("githawk_contributors"),
  thanks: () => invoke<unknown[]>("githawk_thanks"),
  pets: () => invoke<PetInfo[]>("pets_list"),
  petSprite: (id: string) => invoke<ArrayBuffer>("pet_sprite", { id }),
  petInstall: (source: string) => invoke<string>("pet_install", { source }),
  sshKeys: () => invoke<SshKey[]>("ssh_keys"),
  sshGenerate: (name: string, email: string) => invoke<SshKey>("ssh_generate", { name, email }),
  gpgKeys: () => invoke<GpgKey[]>("gpg_keys"),
  gitConfig: () => invoke<Record<string, string>>("git_config_get"),
  setGitConfig: (key: string, value: string) => invoke<void>("git_config_set", { key, value }),
  signature: (root: string, id: string) => invoke<Signature>("signature", { root, id }),
  setIdentity: (name: string, email: string, signingKey: string) =>
    invoke<void>("set_identity", { name, email, signingKey }),
  termOpen: (root: string, cols: number, rows: number) => invoke<number>("term_open", { root, cols, rows }),
  termWrite: (id: number, data: string) => invoke<void>("term_write", { id, data }),
  termResize: (id: number, cols: number, rows: number) => invoke<void>("term_resize", { id, cols, rows }),
  termClose: (id: number) => invoke<void>("term_close", { id }),
  saveToken: (account: string, token: string) => invoke<void>("hosting_save_token", { account, token }),
  deleteToken: (account: string) => invoke<void>("hosting_delete_token", { account }),
  hasToken: (account: string) => invoke<boolean>("hosting_has_token", { account }),
  githubSignInAvailable: () => invoke<boolean>("github_sign_in_available"),
  githubDeviceStart: () =>
    invoke<{ device_code: string; user_code: string; verification_uri: string; interval: number }>("github_device_start"),
  githubDevicePoll: (account: string, deviceCode: string, interval: number) =>
    invoke<void>("github_device_poll", { account, deviceCode, interval }),
  addSshKey: (key: string, account: string, path: string, signing = false) =>
    invoke<void>("hosting_add_ssh_key", { key, account, path, signing }),
  hostRepos: (key: string, account: string) => invoke<HostRepo[]>("hosting_repos", { key, account }),
  detect: (url: string) => invoke<{ provider: Provider; path: string; key: string } | null>("hosting_detect", { url }),
  setServers: (servers: Server[]) => invoke<void>("hosting_set_servers", { servers }),
  prDiff: (account: string, url: string, number: number) => invoke<string>("hosting_pr_diff", { account, url, number }),
  review: (account: string, url: string, number: number, review: Review) => invoke<void>("hosting_review", { account, url, number, review }),
  mergePr: (account: string, url: string, number: number, method: MergeMethod) => invoke<void>("hosting_merge", { account, url, number, method }),
  avatars: (account: string, url: string, root: string) => invoke<Record<string, string>>("hosting_avatars", { account, url, root }),
  checks: (account: string, url: string, shas: string[]) => invoke<Record<string, CheckState>>("hosting_checks", { account, url, shas }),
  prs: (account: string, url: string) => invoke<Pr[]>("hosting_prs", { account, url }),
  createPr: (account: string, url: string, pr: { title: string; body: string; head: string; base: string }) =>
    invoke<string>("hosting_create_pr", { account, url, pr }),
  ai: (root: string, config: AiConfig, task: AiTask) => invoke<string>("ai_run", { root, config, task }),
  resolveLanguage: (prefs: { useSystem: boolean; selected: string }) => invoke<string>("resolve_language", { prefs }),
};

export const short = (id: string) => id.slice(0, 7);
export const lane = (i: number) => `var(--lane-${i % 8})`;
export const ago = (time: number) => {
  const s = Math.max(0, Date.now() / 1000 - time);
  if (s < 60) return t("just now");
  if (s < 3600) return t("{count} min ago", { count: Math.floor(s / 60) });
  const elapsed = (count: number, one: string, many: string) => t(count === 1 ? one : many, { count });
  if (s < 86400) return elapsed(Math.floor(s / 3600), "{count} hour ago", "{count} hours ago");
  if (s < 86400 * 60) return elapsed(Math.floor(s / 86400), "{count} day ago", "{count} days ago");
  if (s < 86400 * 730) return elapsed(Math.floor(s / (86400 * 30)), "{count} month ago", "{count} months ago");
  return elapsed(Math.floor(s / (86400 * 365)), "{count} year ago", "{count} years ago");
};

export type DateStyle = "relative" | "short" | "medium" | "long" | "iso";
let dateStyle: DateStyle = "medium";
export const setDateStyle = (s: DateStyle) => (dateStyle = s);

/** `time` is Unix seconds; shown in the user's chosen style and local time zone. */
export const date = (time: number, style = dateStyle) => {
  const d = new Date(time * 1000);
  if (style === "relative") return ago(time);
  if (style === "iso") {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  return d.toLocaleString(undefined, { dateStyle: style, timeStyle: "short" });
};
