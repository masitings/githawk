import { Fragment, useEffect, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { Copy, ExternalLink, KeyRound, Upload, Pencil, Plus, Search, Settings as Gear, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { appVersion, checkForUpdate, reportProblem } from "@/lib/update";
import { gravatarUrl } from "@/lib/avatars";
import { addPet, browsePets, choosePet, install, usePets } from "@/lib/pet";
import { open as pickFile } from "@tauri-apps/plugin-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api, date, type DateStyle, type GpgKey, type Provider, type Server, type SshKey } from "@/lib/api";
import { ACTIONS, DEFAULT_SHORTCUTS, account, activeProfile, comboOf, getSettings, prettyCombo, setSettings, useSettings, type Profile, type TerminalPrefs, type UiPrefs } from "@/lib/settings";
import { ask, confirm } from "@/lib/prompt";
import { LANGUAGES, languageLabel, useT, type Language } from "@/lib/i18n";

type Keyed = { id: string; name: string; url: string; hint: string };

export const PROVIDERS: (Keyed & { id: Provider })[] = [
  {
    id: "github",
    name: "GitHub",
    url: "https://github.com/settings/tokens/new?scopes=repo,write:public_key,write:ssh_signing_key&description=GitHawk",
    hint: "Token with the repo, write:public_key and write:ssh_signing_key scopes",
  },
  {
    id: "gitlab",
    name: "GitLab",
    url: "https://gitlab.com/-/user_settings/personal_access_tokens?name=GitHawk&scopes=api",
    hint: "Personal access token with the api scope",
  },
  {
    id: "bitbucket",
    name: "Bitbucket",
    url: "https://bitbucket.org/account/settings/app-passwords/new",
    hint: "username:app_password, or an access token",
  },
  {
    id: "azure",
    name: "Azure DevOps",
    url: "https://dev.azure.com/",
    hint: "Personal access token with Code (read & write)",
  },
];

const AI_KEYS: Record<"anthropic" | "openai", Keyed> = {
  anthropic: { id: "ai-anthropic", name: "API key", url: "https://platform.claude.com/settings/keys", hint: "Paste your API key" },
  openai: { id: "ai-openai", name: "API key", url: "https://platform.openai.com/api-keys", hint: "Leave empty for local servers" },
};

const SECTIONS = [
  ["general", "General", "theme appearance dark light fetch background update about report problem bug issue"],
  ["profiles", "Profiles", "author name email signing key identity azure organisation"],
  ["integrations", "Integrations", "github gitlab bitbucket azure token server enterprise self-hosted pull request merge checks ci"],
  ["keys", "SSH, GPG and HTTPS", "ssh key generate gpg signing credential helper https password"],
  ["git", "Git", "default branch pull rebase prune upstream line endings autocrlf sign version"],
  ["ai", "AI assistant", "anthropic openai ollama model key commit message explain changelog"],
  ["interface", "Interface", "ui customization notifications toasts position date time format toolbar labels avatars initials spell checking graph columns author sha branch tag"],
  ["terminal", "Terminal", "in-app terminal font size line height cursor blink dim unfocused monospace"],
  ["pet", "Pet", "pet companion codex pets animated mascot size"],
  ["shortcuts", "Keyboard shortcuts", "keys hotkeys keyboard"],
] as const;
export type SettingsSection = (typeof SECTIONS)[number][0];

const control = "h-8 rounded-[7px] border bg-panel-2 px-2.5 text-[12.5px] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const kbd = "rounded-[4px] border bg-panel-2 px-1.5 py-px font-mono text-[11px] text-muted-foreground";

export function SettingsView({ initial = "general", onClose }: { initial?: SettingsSection; onClose: () => void }) {
  const t = useT();
  const s = useSettings();
  const profile = activeProfile(s);
  const [section, setSection] = useState<SettingsSection>(initial);
  const [version, setVersion] = useState("");
  useEffect(() => {
    appVersion().then(setVersion).catch(() => {});
  }, []);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const q = query.trim().toLowerCase();
  const nav = SECTIONS.filter(([, label, words]) => !q || `${label} ${words}`.toLowerCase().includes(q));
  const updateProfile = (patch: Partial<Profile>) =>
    setSettings({ profiles: s.profiles.map((p) => (p.id === profile.id ? { ...p, ...patch } : p)) });

  return (
    <div className="flex min-h-0 flex-1 bg-panel">
      <aside aria-label={t("Settings sections")} className="flex w-60 shrink-0 flex-col border-r px-2.5 py-[18px]">
        <div className="flex items-center gap-2 px-1.5 pb-3.5">
          <Gear className="size-4 text-muted-foreground" aria-hidden />
          <b className="text-[14px]">{t("Settings")}</b>
        </div>
        <label className="mx-0.5 mb-3 flex h-[30px] items-center gap-2 rounded-[7px] border bg-panel-2 px-2.5 text-dim focus-within:ring-3 focus-within:ring-ring/50">
          <Search className="size-3.5 shrink-0" aria-hidden />
          <input
            placeholder={t("Search settings")}
            aria-label={t("Search settings")}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              const v = e.currentTarget.value.trim().toLowerCase();
              const hit = SECTIONS.find(([, label, words]) => `${label} ${words}`.toLowerCase().includes(v));
              if (v && hit) setSection(hit[0]);
            }}
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-dim"
          />
        </label>
        <nav className="flex flex-col gap-0.5">
          {nav.map(([id, label]) => (
            <button
              key={id}
              aria-current={section === id ? "page" : undefined}
              onClick={() => setSection(id)}
              className={`flex h-[34px] items-center rounded-[7px] px-3 text-left text-sm ${
                section === id ? "bg-raised font-semibold text-foreground" : "text-muted-foreground hover:bg-panel-2"
              }`}
            >
              {t(label)}
            </button>
          ))}
          {!nav.length && <p className="px-3 py-2 text-xs text-dim">{t("No matching settings")}</p>}
        </nav>
        <div className="mx-1.5 mt-[18px] border-t pt-3.5 text-[11.5px] leading-[17px] text-dim">
          {t("Profile: {name}", { name: profile.name })}
          <br />
          {t("Settings are stored on this device.")}
        </div>
      </aside>

      <main className="relative min-w-0 flex-1 overflow-y-auto bg-background">
        <Button variant="ghost" size="icon-sm" aria-label={t("Close settings")} title={t("Close (Esc)")} className="absolute top-4 right-4 text-muted-foreground" onClick={onClose}>
          <X />
        </Button>
        <div className="max-w-[760px] px-8 pt-7 pb-12">
          {section === "general" && (
            <>
              <Title title={t("General")} text={t("Appearance and background activity.")} />
              <H3>{t("Appearance")}</H3>
              <div role="radiogroup" aria-label={t("Theme")} className="flex flex-wrap gap-3">
                {(
                  [
                    ["dark", t("Dark"), "#0F1113", "#15181C", "#2B313A"],
                    ["light", t("Light"), "#F4F5F7", "#FFFFFF", "#D8DDE3"],
                    ["system", t("Match system"), "linear-gradient(90deg, #0F1113 50%, #F4F5F7 50%)", "#15181C", "#8A929C"],
                  ] as const
                ).map(([id, label, bg, side, line]) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={s.theme === id}
                    onClick={() => setSettings({ theme: id })}
                    className={`flex w-42 flex-col gap-2 rounded-[10px] border-2 bg-panel p-2 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none ${
                      s.theme === id ? "border-primary" : "border-border"
                    }`}
                  >
                    <span aria-hidden className="flex h-21 overflow-hidden rounded-md border" style={{ background: bg, borderColor: line }}>
                      <span className="w-[34px] border-r" style={{ background: side, borderColor: line }} />
                      <span className="flex flex-1 flex-col gap-[7px] p-2.5">
                        <span className="h-1.5 w-[70%] rounded-full bg-[#F4A62A]" />
                        <span className="h-1.5 w-[85%] rounded-full" style={{ background: line }} />
                        <span className="h-1.5 w-[55%] rounded-full" style={{ background: line }} />
                      </span>
                    </span>
                    <span className="px-0.5 text-[12.5px] font-medium">{label}</span>
                  </button>
                ))}
              </div>
              <H3>{t("Repositories")}</H3>
              <Card>
                <Row label={t("Fetch in the background")} text={t("Keeps remote branches and pull requests current")}>
                  <select aria-label={t("Fetch in the background")} className={`${control} w-50`} value={s.autoFetch} onChange={(e) => setSettings({ autoFetch: Number(e.currentTarget.value) })}>
                    <option value={0}>{t("Off")}</option>
                    <option value={5}>{t("Every 5 minutes")}</option>
                    <option value={15}>{t("Every 15 minutes")}</option>
                    <option value={60}>{t("Every hour")}</option>
                  </select>
                </Row>
              </Card>
              <H3>{t("Language")}</H3>
              <Card>
                <Row label={t("Use system language")} text={t("Follow the language of your system")}>
                  <Switch
                    label={t("Use system language")}
                    checked={s.language.useSystem}
                    onChange={(v) => setSettings({ language: { ...s.language, useSystem: v } })}
                  />
                </Row>
                <Row label={languageLabel(s.language.selected)} text={t("Choose the language used across the app")}>
                  <select
                    aria-label={languageLabel(s.language.selected)}
                    className={`${control} w-50`}
                    value={s.language.selected}
                    disabled={s.language.useSystem}
                    onChange={(e) => setSettings({ language: { ...s.language, selected: e.currentTarget.value as Language } })}
                  >
                    {LANGUAGES.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Row>
              </Card>
              <H3>{t("About")}</H3>
              <Card>
                <Row label={t("GitHawk {version}", { version })} text={t("Checks GitHub Releases on launch. Updates are signed and verified before installing.")}>
                  <Button variant="outline" size="sm" onClick={() => checkForUpdate(true)}>
                    {t("Check for updates")}
                  </Button>
                </Row>
                <Row label={t("Report a problem")} text={t("GitHawk has no telemetry. Opens a GitHub issue with your app, OS and git versions filled in.")}>
                  <Button variant="outline" size="sm" onClick={() => reportProblem()}>
                    {t("Report a problem")}
                  </Button>
                </Row>
                <Row label={t("Open source licenses")} text={t("GitHawk is built on open source software. These are the licenses of the packages it includes.")}>
                  <Licenses />
                </Row>
              </Card>
              <H3>{t("Contributors")}</H3>
              <Contributors />
              <H3>{t("Special thanks")}</H3>
              <Thanks />
            </>
          )}

          {section === "profiles" && (
            <>
              <Title title={t("Profiles")} text={t("Each profile keeps its own Git identity, signing key and connected providers.")} />
              <div className="mt-5 flex flex-col gap-2">
                {s.profiles.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-[10px] border bg-panel px-4 py-3">
                    <ProfilePhoto email={p.gitEmail} className="size-8 border-2 border-[var(--lane-0)] text-xs">
                      {(p.name.trim()[0] ?? "?").toUpperCase()}
                    </ProfilePhoto>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{p.name || t("Untitled profile")}</div>
                      <div className="truncate text-xs text-dim">{p.gitEmail || t("Uses git config identity")}</div>
                    </div>
                    {p.id === s.active ? (
                      <span className="rounded-full border border-primary/60 bg-primary/15 px-2 py-0.5 text-xs font-medium">{t("Active")}</span>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setSettings({ active: p.id })}>
                        {t("Switch")}
                      </Button>
                    )}
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    const id = crypto.randomUUID();
                    setSettings({
                      profiles: [...s.profiles, { id, name: t("New profile"), gitName: "", gitEmail: "", signingKey: "", azureOrg: "" }],
                      active: id,
                    });
                  }}
                >
                  <Plus /> {t("New profile")}
                </Button>
              </div>
              <H3>{t("{name} · Git identity", { name: profile.name })}</H3>
              <Card>
                {(
                  [
                    ["name", t("Profile name"), "", t("Work")],
                    ["gitName", t("Author name"), t("Used for commits in repositories opened with this profile"), t("Leave empty to use git config")],
                    ["gitEmail", t("Author email"), "", t("Leave empty to use git config")],
                    ["signingKey", t("Signing key"), t("GPG key id or SSH public key path, used when commit signing is on"), "~/.ssh/id_ed25519.pub"],
                    ["azureOrg", t("Azure DevOps organisation"), t("Needed for Azure DevOps pull requests"), "my-org"],
                  ] as const
                ).map(([k, label, text, placeholder]) => (
                  <Row key={k} label={label} text={text || undefined}>
                    <Input aria-label={label} value={profile[k]} placeholder={placeholder} onChange={(e) => updateProfile({ [k]: e.currentTarget.value })} className={`${control} w-64`} />
                  </Row>
                ))}
              </Card>
              <div className="mt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  disabled={s.profiles.length < 2}
                  onClick={async () => {
                    if (!(await confirm(t("Delete profile {name}?", { name: profile.name }), t("Its saved integration tokens are removed from the keychain."), t("Delete")))) return;
                    await Promise.all([...PROVIDERS, ...Object.values(AI_KEYS), ...s.servers.map((x) => ({ id: x.host }))].map((p) => api.deleteToken(account(p.id, s))));
                    const rest = s.profiles.filter((p) => p.id !== profile.id);
                    setSettings({ profiles: rest, active: rest[0].id });
                  }}
                >
                  <Trash2 /> {t("Delete profile")}
                </Button>
              </div>
            </>
          )}

          {section === "integrations" && (
            <>
              <Title title={t("Integrations")} text={t("Connect hosting providers to clone from your repository list and work with pull requests.")} />
              <H3>{t("Providers · {name}", { name: profile.name })}</H3>
              <Card>
                {PROVIDERS.map((p) => (
                  <TokenRow key={`${profile.id}/${p.id}`} provider={p} azureOrg={profile.azureOrg} />
                ))}
              </Card>
              <H3>{t("Self-hosted servers")}</H3>
              <Card>
                {s.servers.map((srv, i) => (
                  <div key={i} className="border-b last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                      <Input
                        aria-label={t("Server host")}
                        placeholder="git.example.com"
                        value={srv.host}
                        onChange={(e) => setSettings({ servers: s.servers.map((x, j) => (j === i ? { ...x, host: e.currentTarget.value } : x)) })}
                        className={`${control} min-w-48 flex-1`}
                      />
                      <select
                        className={control}
                        aria-label={t("Server type")}
                        value={srv.kind}
                        onChange={(e) => setSettings({ servers: s.servers.map((x, j) => (j === i ? { ...x, kind: e.currentTarget.value as Server["kind"] } : x)) })}
                      >
                        <option value="github">{t("GitHub Enterprise")}</option>
                        <option value="gitlab">{t("GitLab self-managed")}</option>
                        <option value="bitbucket-server">{t("Bitbucket Data Center")}</option>
                      </select>
                      <Button variant="ghost" size="icon-sm" aria-label={t("Remove {name}", { name: srv.host || t("server") })} onClick={() => setSettings({ servers: s.servers.filter((_, j) => j !== i) })}>
                        <Trash2 />
                      </Button>
                    </div>
                    {srv.host.trim() && (
                      <TokenRow
                        key={`${profile.id}/${srv.host}`}
                        provider={{ id: srv.host.trim(), name: srv.host.trim(), url: `https://${srv.host.trim()}`, hint: "Personal or HTTP access token" }}
                        azureOrg=""
                      />
                    )}
                  </div>
                ))}
                <div className="px-4 py-2.5">
                  <Button variant="ghost" size="sm" onClick={() => setSettings({ servers: [...s.servers, { host: "", kind: "github" }] })}>
                    <Plus /> {t("Add server")}
                  </Button>
                </div>
              </Card>
              <H3>{t("Pull requests")}</H3>
              <Card>
                <Row label={t("Default merge method")} text={t("Used by the Merge button on a pull request")}>
                  <div role="group" aria-label={t("Default merge method")} className="inline-flex overflow-hidden rounded-[7px] border">
                    {(["merge", "squash", "rebase"] as const).map((m) => (
                      <button
                        key={m}
                        aria-pressed={s.prMerge === m}
                        onClick={() => setSettings({ prMerge: m })}
                        className={`h-8 px-3 text-[12.5px] capitalize ${s.prMerge === m ? "bg-raised font-medium text-foreground" : "bg-panel-2 text-muted-foreground hover:text-foreground"}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </Row>
                <Row label={t("Show checks in the graph")} text={t("CI status next to branches that have an open pull request")}>
                  <Switch label={t("Show checks in the graph")} checked={s.showChecks} onChange={(v) => setSettings({ showChecks: v })} />
                </Row>
              </Card>
              <Note>{t("Tokens are kept in the OS keychain (Keychain, Credential Manager or Secret Service), never in files or logs, and are only sent to their provider.")}</Note>
            </>
          )}

          {section === "interface" && <InterfaceSection />}

          {section === "terminal" && <TerminalSection />}

          {section === "pet" && <PetSection />}

          {section === "ai" && (
            <>
              <Title title={t("AI assistant")} text={t("Bring your own key or run a local model.")} />
              <H3>{t("Provider")}</H3>
              <Card>
                <Row label={t("Provider")}>
                  <div role="group" aria-label={t("AI provider")} className="inline-flex overflow-hidden rounded-[7px] border">
                    {(
                      [
                        ["anthropic", "Anthropic"],
                        ["openai", t("OpenAI-compatible")],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        aria-pressed={s.ai.provider === id}
                        onClick={() =>
                          setSettings({
                            ai: id === "anthropic" ? { provider: id, model: "claude-opus-5-5", baseUrl: "" } : { provider: id, model: "llama3.2", baseUrl: "http://localhost:11434/v1" },
                          })
                        }
                        className={`h-8 px-3 text-[12.5px] ${s.ai.provider === id ? "bg-raised font-medium text-foreground" : "bg-panel-2 text-muted-foreground hover:text-foreground"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Row>
                <TokenRow key={`${profile.id}/${s.ai.provider}`} provider={AI_KEYS[s.ai.provider]} azureOrg="" text={t("Stored in the OS keychain")} />
                <Row label={t("Model")}>
                  <Input aria-label={t("Model")} value={s.ai.model} onChange={(e) => setSettings({ ai: { ...s.ai, model: e.currentTarget.value } })} className={`${control} w-64`} />
                </Row>
                <Row label={t("Server URL")} text={s.ai.provider === "anthropic" ? t("Leave empty for the Anthropic API") : t("OpenAI, Ollama, LM Studio or any compatible server")}>
                  <Input
                    aria-label={t("Server URL")}
                    value={s.ai.baseUrl}
                    placeholder={s.ai.provider === "anthropic" ? "https://api.anthropic.com" : "http://localhost:11434/v1"}
                    onChange={(e) => setSettings({ ai: { ...s.ai, baseUrl: e.currentTarget.value } })}
                    className={`${control} w-64`}
                  />
                </Row>
              </Card>
              <Note>{t("A diff is sent to your provider only when you press a Generate or Explain button. Nothing is sent in the background.")}</Note>
            </>
          )}

          {section === "keys" && <KeysSection profile={profile} onUse={(signingKey) => updateProfile({ signingKey })} onConnect={() => setSection("integrations")} />}
          {section === "git" && <GitSection />}
          {section === "shortcuts" && <Shortcuts shortcuts={s.shortcuts} />}
        </div>
      </main>
    </div>
  );
}

const FONTS = ["JetBrains Mono Variable", "SF Mono", "Menlo", "Monaco", "Cascadia Code", "Cascadia Mono", "Consolas", "Fira Code", "Source Code Pro", "Hack", "Ubuntu Mono", "DejaVu Sans Mono", "Courier New"];

const SAMPLE_TIME = Math.floor(Date.now() / 1000) - 3 * 3600;

function InterfaceSection() {
  const t = useT();
  const ui = useSettings().ui;
  const set = (patch: Partial<UiPrefs>) => setSettings({ ui: { ...getSettings().ui, ...patch } });
  const toggle = (key: keyof UiPrefs, label: string, text?: string) => (
    <Row label={label} text={text}>
      <Switch label={label} checked={ui[key] as boolean} onChange={(v) => set({ [key]: v })} />
    </Row>
  );
  return (
    <>
      <Title title={t("Interface")} text={t("Adjust how GitHawk looks. Theme lives under General.")} />
      <H3>{t("Display")}</H3>
      <Card>
        <Row label={t("Notification position")} text={t("Where success and error messages appear")}>
          <select aria-label={t("Notification position")} className={`${control} w-50`} value={ui.toasts} onChange={(e) => set({ toasts: e.currentTarget.value as UiPrefs["toasts"] })}>
            <option value="bottom-right">{t("Bottom right")}</option>
            <option value="bottom-center">{t("Bottom center")}</option>
            <option value="bottom-left">{t("Bottom left")}</option>
            <option value="top-right">{t("Top right")}</option>
            <option value="top-center">{t("Top center")}</option>
            <option value="top-left">{t("Top left")}</option>
          </select>
        </Row>
        <Row label={t("Date format")} text={t("Uses your system language and time zone. Example: {sample}", { sample: date(SAMPLE_TIME, ui.dates) })}>
          <select aria-label={t("Date format")} className={`${control} w-50`} value={ui.dates} onChange={(e) => set({ dates: e.currentTarget.value as DateStyle })}>
            <option value="relative">{t("Relative ({sample})", { sample: date(SAMPLE_TIME, "relative") })}</option>
            <option value="short">{t("Short ({sample})", { sample: date(SAMPLE_TIME, "short") })}</option>
            <option value="medium">{t("Medium ({sample})", { sample: date(SAMPLE_TIME, "medium") })}</option>
            <option value="long">{t("Long")}</option>
            <option value="iso">{t("ISO ({sample})", { sample: date(SAMPLE_TIME, "iso") })}</option>
          </select>
        </Row>
        {toggle("toolbarLabels", t("Show toolbar labels"), t("Text under the toolbar icons. Off shows icons only."))}
        {toggle("avatars", t("Show author photos"), t("Off shows initials or a generic icon instead of photos from GitHub or GitLab"))}
        {toggle("spellcheck", t("Spell check commit messages"))}
      </Card>
      <H3>{t("Commit graph columns")}</H3>
      <Card>
        {toggle("graphRefs", t("Branches and tags"))}
        {toggle("graphSha", t("Commit SHA"))}
        {toggle("graphAuthor", t("Author"))}
        {toggle("graphDate", t("Date"))}
      </Card>
    </>
  );
}

function PetSection() {
  const t = useT();
  const pet = useSettings().pet;
  const pets = usePets();
  const set = (patch: Partial<typeof pet>) => setSettings({ pet: { ...getSettings().pet, ...patch } });
  return (
    <>
      <Title title={t("Pet")} text={t("An animated companion that keeps you company and reacts when fetches, pushes and other git operations run, succeed or fail.")} />
      <H3>{t("Your pet")}</H3>
      <Card>
        <Row label={t("Show pet")} text={t("Drag it anywhere in the window. Right-click it for quick options.")}>
          <Switch label={t("Show pet")} checked={pet.enabled && !!pet.id} onChange={(v) => (!v ? set({ enabled: false }) : pets.some((p) => p.id === pet.id) ? set({ enabled: true }) : pets[0] ? choosePet(pets[0].id) : addPet())} />
        </Row>
        <Row label={t("Pet")} text={pets.length ? undefined : t("No pets yet. Add one below.")}>
          <select aria-label={t("Pet")} className={`${control} w-50`} value={pet.id} disabled={!pets.length} onChange={(e) => choosePet(e.currentTarget.value)}>
            {!pet.id && <option value="">{t("Choose a pet")}</option>}
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t("Size")} text={t("{size}px tall", { size: pet.size })}>
          <input
            type="range"
            aria-label={t("Pet size")}
            min={60}
            max={320}
            step={10}
            value={pet.size}
            onChange={(e) => set({ size: Number(e.currentTarget.value) })}
            className="w-50 accent-primary"
          />
        </Row>
        <Row label={t("Position")} text={t("Move it back to the bottom-right corner")}>
          <Button variant="outline" size="sm" onClick={() => set({ x: 24, y: 40 })}>
            {t("Reset position")}
          </Button>
        </Row>
      </Card>
      <H3>{t("Get more pets")}</H3>
      <Card>
        <Row label={t("Add from codex-pets.net")} text={t("Paste a pet link or id. Pets are saved in ~/.codex/pets, so Codex can use them too.")}>
          <Button variant="outline" size="sm" onClick={() => addPet()}>
            {t("Add pet…")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => browsePets()}>
            {t("Browse pets")}
          </Button>
        </Row>
        <Row label={t("Add from a file")} text={t("A .codex-pet.zip with pet.json and a spritesheet")}>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const file = await pickFile({ filters: [{ name: t("Pet package"), extensions: ["zip"] }] });
              if (typeof file === "string") install(file);
            }}
          >
            {t("Choose file…")}
          </Button>
        </Row>
      </Card>
    </>
  );
}

function TerminalSection() {
  const t = useT();
  const term = useSettings().terminal;
  const set = (patch: Partial<TerminalPrefs>) => setSettings({ terminal: { ...getSettings().terminal, ...patch } });
  const num = (v: string, min: number, max: number) => {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
  };
  return (
    <>
      <Title title={t("Terminal")} text={t("The built-in terminal panel. Changes apply to open terminals right away.")} />
      <H3>{t("Text")}</H3>
      <Card>
        <Row label={t("Font")} text={t("Any font installed on this computer. JetBrains Mono ships with GitHawk.")}>
          <Input
            aria-label={t("Terminal font")}
            list="terminal-fonts"
            defaultValue={term.font}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim() || "JetBrains Mono Variable";
              if (v !== term.font) set({ font: v });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${control} w-56 font-mono`}
          />
          <datalist id="terminal-fonts">
            {FONTS.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Row>
        <Row label={t("Font size")} text={t("8 to 32 pixels")}>
          <Input
            aria-label={t("Terminal font size")}
            type="number"
            min={8}
            max={32}
            defaultValue={term.fontSize}
            onBlur={(e) => {
              const n = num(e.currentTarget.value, 8, 32);
              if (n !== null) set({ fontSize: Math.round(n) });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${control} w-24`}
          />
        </Row>
        <Row label={t("Line height")} text={t("1 is tight, 1.2 adds a little air between lines")}>
          <Input
            aria-label={t("Terminal line height")}
            type="number"
            min={1}
            max={2}
            step={0.1}
            defaultValue={term.lineHeight}
            onBlur={(e) => {
              const n = num(e.currentTarget.value, 1, 2);
              if (n !== null) set({ lineHeight: n });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${control} w-24`}
          />
        </Row>
      </Card>
      <H3>{t("Cursor and focus")}</H3>
      <Card>
        <Row label={t("Cursor style")}>
          <select aria-label={t("Cursor style")} className={`${control} w-40`} value={term.cursor} onChange={(e) => set({ cursor: e.currentTarget.value as TerminalPrefs["cursor"] })}>
            <option value="block">{t("Block")}</option>
            <option value="bar">{t("Bar")}</option>
            <option value="underline">{t("Underline")}</option>
          </select>
        </Row>
        <Row label={t("Blinking cursor")}>
          <Switch label={t("Blinking cursor")} checked={term.blink} onChange={(v) => set({ blink: v })} />
        </Row>
        <Row label={t("Dim when unfocused")} text={t("Fade the terminal while you work elsewhere in the app")}>
          <Switch label={t("Dim when unfocused")} checked={term.dimUnfocused} onChange={(v) => set({ dimUnfocused: v })} />
        </Row>
      </Card>
    </>
  );
}

/** Gravatar for `email`, or `children` (initials) when there is none or it fails to load. */
export function ProfilePhoto({ email, className, children }: { email: string; className: string; children: ReactNode }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    let live = true;
    gravatarUrl(email, 96).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [email]);
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised font-semibold ${className}`}>
      {url && !failed ? <img src={url} alt="" className="size-full object-cover" onError={() => setFailed(true)} /> : children}
    </span>
  );
}

function Title({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h2 className="text-xl leading-7 font-semibold">{title}</h2>
      <p className="mt-1 text-sm leading-[19px] text-muted-foreground">{text}</p>
    </>
  );
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-[26px] mb-2 text-[11px] font-semibold tracking-[0.7px] text-dim uppercase">{children}</h3>;
}

function Card({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-[10px] border bg-panel">{children}</div>;
}

const KINDS: Record<string, string> = {
  bug: "🐛 Bug reports",
  design: "🎨 Design",
  doc: "📖 Documentation",
  ideas: "🤔 Ideas",
  translation: "🌍 Translation",
  test: "⚠️ Tests",
  review: "👀 Reviews",
  userTesting: "📓 User testing",
  maintenance: "🚧 Maintenance",
  question: "💬 Answering questions",
  infra: "🚇 Infrastructure",
  security: "🛡️ Security",
  a11y: "♿️ Accessibility",
  financial: "💵 Financial support",
  promotion: "📣 Promotion",
};

function Thanks() {
  const t = useT();
  type Person = { login: string; name?: string; avatar_url: string; profile?: string; contributions: string[] };
  const [list, setList] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.thanks().then((l) => setList(l as Person[]), () => setFailed(true));
  }, []);
  const shown = list?.filter((p) => p.contributions.some((c) => c !== "code"));
  return (
    <Card>
      <div className="flex flex-wrap gap-2 p-3">
        {shown?.map((p) => {
          const kinds = p.contributions.filter((c) => c !== "code");
          return (
            <button
              key={p.login}
              className="flex items-center gap-2 rounded-full border bg-panel-2 py-1 pr-3 pl-1 text-[12.5px] hover:bg-raised"
              title={kinds.map((k) => t(KINDS[k] ?? k)).join("\n")}
              onClick={() => openUrl(p.profile || `https://github.com/${p.login}`)}
            >
              <img src={`${p.avatar_url}${p.avatar_url.includes("?") ? "&" : "?"}s=48`} alt="" className="size-6 rounded-full" />
              {p.name || p.login}
              <span aria-label={kinds.map((k) => t(KINDS[k] ?? k)).join(", ")}>{kinds.map((k) => (KINDS[k] ?? "✨").split(" ")[0]).join("")}</span>
            </button>
          );
        })}
        {!list && <span className="px-1 text-xs text-dim">{failed ? t("Couldn't load the list. Check your connection.") : t("Loading…")}</span>}
        {shown?.length === 0 && <span className="px-1 text-xs text-dim">{t("No one yet. Report a bug or share an idea to be the first.")}</span>}
      </div>
      <div className="border-t px-4 py-2.5 text-xs text-dim">
        {t("Design, bug reports, translations and ideas count too.")}{" "}
        <button className="text-[var(--lane-1)] hover:underline" onClick={() => openUrl("https://github.com/masitings/githawk/blob/main/CONTRIBUTING.md#getting-credited")}>
          {t("How to get credited")}
        </button>
      </div>
    </Card>
  );
}

function Licenses() {
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          fetch("/third-party-licenses.txt")
            .then((r) => (r.ok ? r.text() : Promise.reject()))
            .then(setText, () => toast.error(t("License list is only included in release builds")))
        }
      >
        {t("View licenses")}
      </Button>
      <Dialog open={text !== null} onOpenChange={(o) => !o && setText(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("Open source licenses")}</DialogTitle>
          </DialogHeader>
          <pre tabIndex={0} className="max-h-[65vh] overflow-auto rounded-md border bg-panel-2 p-3 font-mono text-[11.5px] leading-[17px] whitespace-pre-wrap">
            {text}
          </pre>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Contributors() {
  const t = useT();
  const [list, setList] = useState<Awaited<ReturnType<typeof api.contributors>> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.contributors().then(setList, () => setFailed(true));
  }, []);
  return (
    <Card>
      <div className="flex flex-wrap gap-2 p-3">
        {list?.slice(0, 10).map((c) => (
          <button
            key={c.login}
            className="flex items-center gap-2 rounded-full border bg-panel-2 py-1 pr-3 pl-1 text-[12.5px] hover:bg-raised"
            title={c.commits === 1 ? t("1 commit") : t("{count} commits", { count: c.commits })}
            onClick={() => openUrl(c.url)}
          >
            <img src={`${c.avatar}&s=48`} alt="" className="size-6 rounded-full" />
            {c.login}
          </button>
        ))}
        {!list && <span className="px-1 text-xs text-dim">{failed ? t("Couldn't load contributors. Check your connection.") : t("Loading…")}</span>}
      </div>
      <div className="flex gap-4 border-t px-4 py-2.5 text-xs">
        {list && list.length > 10 && (
          <button className="text-[var(--lane-1)] hover:underline" onClick={() => openUrl("https://github.com/masitings/githawk/graphs/contributors")}>
            {t("See all {count} contributors on GitHub", { count: list.length })}
          </button>
        )}
        <button className="text-[var(--lane-1)] hover:underline" onClick={() => openUrl("https://github.com/masitings/githawk/blob/main/CONTRIBUTING.md")}>
          {t("Become a contributor")}
        </button>
      </div>
    </Card>
  );
}

function Row({ label, text, children }: { label: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-4 border-b px-4 py-2.5 last:border-b-0">
      <div className="min-w-0 flex-[1_1_260px]">
        <div className="text-sm font-medium">{label}</div>
        {text && <div className="mt-0.5 text-xs leading-[17px] text-dim">{text}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 flex gap-2.5 rounded-[10px] border bg-panel-2 px-3.5 py-3 text-xs leading-[18px] text-muted-foreground">
      <ShieldCheck className="mt-px size-4 shrink-0 text-[var(--lane-3)]" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

function TokenRow({ provider, azureOrg, text }: { provider: Keyed; azureOrg: string; text?: string }) {
  const t = useT();
  const [has, setHas] = useState(false);
  const [token, setToken] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [canSignIn, setCanSignIn] = useState(false);
  const acct = account(provider.id);
  const name = provider.id.startsWith("ai-") ? t(provider.name) : provider.name;

  useEffect(() => {
    api.hasToken(acct).then(setHas).catch(() => setHas(false));
  }, [acct]);

  useEffect(() => {
    if (provider.id === "github") api.githubSignInAvailable().then(setCanSignIn).catch(() => {});
  }, [provider.id]);

  async function signIn() {
    try {
      const d = await api.githubDeviceStart();
      setCode(d.user_code);
      await navigator.clipboard.writeText(d.user_code).catch(() => {});
      await openUrl(d.verification_uri);
      await api.githubDevicePoll(acct, d.device_code, d.interval);
      setHas(true);
      toast.success(t("{name} saved", { name }));
    } catch (e) {
      toast.error(String(e));
    } finally {
      setCode(null);
    }
  }

  async function save() {
    const value = provider.id === "azure" ? `${azureOrg.trim()}\n${token.trim()}` : token.trim();
    try {
      await api.saveToken(acct, value);
      setToken("");
      setHas(true);
      toast.success(t("{name} saved", { name }));
    } catch (e) {
      toast.error(String(e));
    }
  }

  return (
    <div className="flex min-h-14 flex-wrap items-center gap-4 border-b px-4 py-2.5 last:border-b-0">
      <div className="min-w-0 flex-[1_1_220px]">
        <div className="text-sm font-medium">{name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-dim">
          <span aria-hidden className={`size-[7px] rounded-full ${has ? "bg-[var(--lane-3)]" : "bg-dim/50"}`} />
          {has ? t("Connected") : (text ?? t("Not connected"))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {has ? (
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await api.deleteToken(acct);
              setHas(false);
            }}
          >
            {t("Disconnect")}
          </Button>
        ) : code ? (
          <span className="text-xs text-dim">
            {t("Enter {code} in the browser (copied)", { code })}
          </span>
        ) : (
          <>
            {canSignIn && (
              <Button size="sm" onClick={signIn}>
                {t("Sign in with GitHub")}
              </Button>
            )}
            <Input
              type="password"
              autoComplete="off"
              aria-label={t("{name} token", { name })}
              placeholder={t(provider.hint)}
              value={token}
              onChange={(e) => setToken(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && token.trim() && save()}
              className={`${control} w-56`}
            />
            <Button size="sm" disabled={!token.trim()} onClick={save}>
              {t("Save")}
            </Button>
          </>
        )}
        <Button variant="ghost" size="icon-sm" aria-label={t("Create a {name} token in the browser", { name })} title={t("Create token")} onClick={() => openUrl(provider.url).catch((e) => toast.error(String(e)))}>
          <ExternalLink />
        </Button>
      </div>
    </div>
  );
}

function Shortcuts({ shortcuts }: { shortcuts: Record<string, string> }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = Object.entries(ACTIONS).filter(([id, label]) => !q || t(label).toLowerCase().includes(q) || prettyCombo(shortcuts[id] ?? "").toLowerCase().includes(q));
  return (
    <>
      <Title title={t("Keyboard shortcuts")} text={t("Every action can be reached from the keyboard. Click a shortcut to change it.")} />
      <div className="mt-5 mb-3 flex flex-wrap items-center gap-2">
        <label className="flex h-8 w-72 max-w-full items-center gap-2 rounded-[7px] border bg-panel-2 px-2.5 text-dim focus-within:ring-3 focus-within:ring-ring/50">
          <Search className="size-3.5 shrink-0" aria-hidden />
          <input
            placeholder={t("Search actions or keys")}
            aria-label={t("Search shortcuts")}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-dim"
          />
        </label>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          onClick={async () => (await confirm(t("Reset all shortcuts?"), t("Every shortcut goes back to GitHawk's default."), t("Reset"))) && setSettings({ shortcuts: DEFAULT_SHORTCUTS })}
        >
          {t("Reset to defaults")}
        </Button>
      </div>
      <Card>
        {rows.map(([id, label]) => (
          <ShortcutRow key={id} id={id} label={t(label)} combo={shortcuts[id] ?? ""} />
        ))}
        {!rows.length && <p className="px-4 py-3 text-sm text-dim">{t("No matching actions")}</p>}
      </Card>
    </>
  );
}

function ShortcutRow({ id, label, combo }: { id: string; label: string; combo: string }) {
  const t = useT();
  const [recording, setRecording] = useState(false);
  return (
    <div className="flex min-h-11 items-center gap-4 border-b px-4 py-1.5 last:border-b-0">
      <span className="min-w-0 flex-1 text-sm">{label}</span>
      <button
        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") return setRecording(false);
          if (["Meta", "Control", "Alt", "Shift"].includes(e.key)) return;
          const s = getSettings();
          setSettings({ shortcuts: { ...s.shortcuts, [id]: comboOf(e.nativeEvent) } });
          setRecording(false);
        }}
        aria-label={t("Shortcut for {label}: {combo}. Press to change.", { label, combo: combo ? prettyCombo(combo) : t("none") })}
      >
        {recording ? (
          <span className="text-xs text-primary">{t("Press new shortcut…")}</span>
        ) : combo ? (
          combo.split("+").map((k, i) => (
            <kbd key={i} className={kbd}>
              {prettyCombo(k)}
            </kbd>
          ))
        ) : (
          <span className="text-xs text-dim">{t("Not set")}</span>
        )}
        <Pencil className="ml-1 size-3 text-dim" aria-hidden />
      </button>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[18px] w-8 shrink-0 rounded-full border transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none ${
        checked ? "border-primary bg-primary" : "bg-raised"
      }`}
    >
      <span className={`absolute top-1/2 size-3 -translate-y-1/2 rounded-full transition-all ${checked ? "left-[15px] bg-primary-foreground" : "left-0.5 bg-muted-foreground"}`} />
    </button>
  );
}

function KeysSection({ profile, onUse, onConnect }: { profile: Profile; onUse: (key: string) => void; onConnect: () => void }) {
  const t = useT();
  const { servers } = useSettings();
  const [targets, setTargets] = useState<{ key: string; name: string; github: boolean }[]>([]);
  const [ssh, setSsh] = useState<SshKey[] | null>(null);
  const [gpg, setGpg] = useState<GpgKey[] | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});

  const load = () => {
    api.sshKeys().then(setSsh).catch((e) => toast.error(String(e)));
    api.gpgKeys().then(setGpg).catch(() => setGpg([]));
    api.gitConfig().then(setConfig).catch(() => {});
  };
  useEffect(load, []);

  useEffect(() => {
    const all = [
      ...PROVIDERS.filter((p) => p.id !== "azure").map((p) => ({ key: p.id, name: p.name, github: p.id === "github" })),
      ...servers.filter((x) => x.host.trim()).map((x) => ({ key: x.host.trim(), name: x.host.trim(), github: x.kind === "github" })),
    ];
    Promise.all(all.map((t) => api.hasToken(account(t.key)).catch(() => false))).then((has) => setTargets(all.filter((_, i) => has[i])));
  }, [servers, profile.id]);

  async function upload(key: SshKey, to: { key: string; name: string }, signing = false) {
    const id = toast.loading(t("Adding the key to {name}…", { name: to.name }));
    try {
      await api.addSshKey(to.key, account(to.key), key.path, signing);
      toast.success(signing ? t("SSH signing key added to {name}", { name: to.name }) : t("SSH key added to {name}", { name: to.name }), { id });
    } catch (e) {
      toast.error(String(e), { id });
    }
  }

  const copy = (key: SshKey) => navigator.clipboard.writeText(key.public).then(() => toast.success(t("Public key copied")));

  async function generate() {
    const r = await ask({
      title: t("Generate SSH key"),
      description: t("Creates an ed25519 key pair in ~/.ssh without a passphrase. Use Add to… afterwards to put the public key on your hosting provider."),
      fields: [
        { name: "name", label: t("File name"), value: "id_ed25519_githawk" },
        { name: "email", label: t("Comment (usually your email)"), value: profile.gitEmail },
      ],
      confirm: t("Generate"),
    });
    if (!r) return;
    try {
      const key = await api.sshGenerate(r.text.name.trim(), r.text.email.trim());
      await navigator.clipboard.writeText(key.public).catch(() => {});
      toast.success(t("Key created and public key copied"));
      load();
    } catch (e) {
      toast.error(String(e));
    }
  }

  const helper = config["credential.helper"] ?? "";
  const using = (key: string) => profile.signingKey.trim() === key;

  return (
    <>
      <Title title={t("SSH, GPG and HTTPS")} text={t("Keys for authenticating with remotes and signing commits. Private keys never leave your machine.")} />
      <H3>{t("SSH keys")}</H3>
      <Card>
        {ssh?.map((k) => (
          <Row key={k.path} label={k.path.split(/[\\/]/).pop()!.replace(/\.pub$/, "")} text={`${k.kind}${k.comment ? ` · ${k.comment}` : ""}`}>
            {using(k.path) ? (
              <span className="rounded-full border border-primary/60 bg-primary/15 px-2 py-0.5 text-xs font-medium">{t("Signing key · {name}", { name: profile.name })}</span>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onUse(k.path)}>
                {t("Use for signing")}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => copy(k)}>
              <Copy /> {t("Copy public key")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                <Upload /> {t("Add to…")}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                {targets.map((to) => (
                  <Fragment key={to.key}>
                    <DropdownMenuItem onClick={() => upload(k, to)}>{to.name}</DropdownMenuItem>
                    {to.github && (
                      <DropdownMenuItem onClick={() => upload(k, to, true)}>{t("{name} · signing key", { name: to.name })}</DropdownMenuItem>
                    )}
                  </Fragment>
                ))}
                {!targets.length && <DropdownMenuItem onClick={onConnect}>{t("Connect a provider first…")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </Row>
        ))}
        {ssh && !ssh.length && <p className="border-b px-4 py-3 text-sm text-dim">{t("No SSH keys in ~/.ssh yet.")}</p>}
        <div className="px-4 py-2.5">
          <Button variant="ghost" size="sm" onClick={generate}>
            <KeyRound /> {t("Generate new key")}
          </Button>
        </div>
      </Card>
      <H3>{t("GPG keys")}</H3>
      <Card>
        {gpg?.map((k) => (
          <Row key={k.id} label={k.uid || k.id} text={k.id}>
            {using(k.id) ? (
              <span className="rounded-full border border-primary/60 bg-primary/15 px-2 py-0.5 text-xs font-medium">{t("Signing key · {name}", { name: profile.name })}</span>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onUse(k.id)}>
                {t("Use for signing")}
              </Button>
            )}
          </Row>
        ))}
        {gpg && !gpg.length && <p className="px-4 py-3 text-sm text-dim">{t("No GPG secret keys found, or gpg isn't installed.")}</p>}
      </Card>
      <H3>HTTPS</H3>
      <Card>
        <Row label={t("Credential helper")} text={t("Remembers HTTPS passwords and tokens for git push and pull. Global git setting.")}>
          <select
            aria-label={t("Credential helper")}
            className={`${control} w-50`}
            value={helper}
            onChange={async (e) => {
              const v = e.currentTarget.value;
              try {
                await api.setGitConfig("credential.helper", v);
                setConfig({ ...config, "credential.helper": v });
              } catch (err) {
                toast.error(String(err));
              }
            }}
          >
            <option value="">{t("None")}</option>
            <option value="osxkeychain">{t("macOS Keychain")}</option>
            <option value="manager">Git Credential Manager</option>
            <option value="libsecret">libsecret (Linux)</option>
            <option value="cache">{t("Cache in memory")}</option>
            <option value="store">{t("Plain-text file")}</option>
            {helper && !["osxkeychain", "manager", "libsecret", "cache", "store"].includes(helper) && <option value={helper}>{helper}</option>}
          </select>
        </Row>
      </Card>
      <Note>{t("The signing key you pick is used for commits made with the {name} profile. SSH keys sign with gpg.format=ssh automatically.", { name: profile.name })}</Note>
    </>
  );
}

function GitSection() {
  const t = useT();
  const [config, setConfig] = useState<Record<string, string> | null>(null);
  const [version, setVersion] = useState("");
  useEffect(() => {
    api.gitConfig().then(setConfig).catch((e) => toast.error(String(e)));
    api.gitVersion().then(setVersion).catch(() => {});
  }, []);

  async function set(key: string, value: string) {
    try {
      await api.setGitConfig(key, value);
      setConfig((c) => ({ ...c, [key]: value }));
    } catch (e) {
      toast.error(String(e));
    }
  }

  if (!config) return <Title title={t("Git")} text={t("Loading global git settings…")} />;
  const on = (k: string) => config[k] === "true";

  return (
    <>
      <Title title={t("Git")} text={t("Global git settings from ~/.gitconfig. They apply on the command line too.")} />
      <H3>{t("Branches and syncing")}</H3>
      <Card>
        <Row label={t("Default branch name")} text={t("Used by git init and new repositories")}>
          <Input
            aria-label={t("Default branch name")}
            defaultValue={config["init.defaultBranch"]}
            placeholder="master"
            onBlur={(e) => e.currentTarget.value.trim() !== config["init.defaultBranch"] && set("init.defaultBranch", e.currentTarget.value.trim())}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${control} w-50`}
          />
        </Row>
        <Row label={t("When pulling")} text={t("What git pull does when your branch and the remote have both moved")}>
          <select aria-label={t("When pulling")} className={`${control} w-50`} value={config["pull.rebase"]} onChange={(e) => set("pull.rebase", e.currentTarget.value)}>
            <option value="">{t("Git default (merge)")}</option>
            <option value="false">{t("Merge")}</option>
            <option value="true">{t("Rebase")}</option>
            <option value="merges">{t("Rebase, keep merges")}</option>
          </select>
        </Row>
        <Row label={t("Prune on fetch")} text={t("Remove remote branches that were deleted on the server")}>
          <Switch label={t("Prune on fetch")} checked={on("fetch.prune")} onChange={(v) => set("fetch.prune", v ? "true" : "")} />
        </Row>
        <Row label={t("Set upstream automatically")} text={t("Push new branches without --set-upstream")}>
          <Switch label={t("Set upstream automatically")} checked={on("push.autoSetupRemote")} onChange={(v) => set("push.autoSetupRemote", v ? "true" : "")} />
        </Row>
      </Card>
      <H3>{t("Commits")}</H3>
      <Card>
        <Row label={t("Sign commits by default")} text={t("Uses the signing key from your profile")}>
          <Switch label={t("Sign commits by default")} checked={on("commit.gpgSign")} onChange={(v) => set("commit.gpgSign", v ? "true" : "")} />
        </Row>
        <Row label={t("Line endings")} text={t("core.autocrlf: convert CRLF and LF when checking files in and out")}>
          <select aria-label={t("Line endings")} className={`${control} w-50`} value={config["core.autocrlf"]} onChange={(e) => set("core.autocrlf", e.currentTarget.value)}>
            <option value="">{t("Leave as is")}</option>
            <option value="input">{t("LF in repo (input)")}</option>
            <option value="true">{t("CRLF on checkout (Windows)")}</option>
            <option value="false">{t("Never convert")}</option>
          </select>
        </Row>
      </Card>
      <H3>{t("About")}</H3>
      <Card>
        <Row label={t("Git version")} text={t("GitHawk runs the git found on your PATH")}>
          <span className="font-mono text-xs text-muted-foreground">{version || t("not found")}</span>
        </Row>
      </Card>
    </>
  );
}
