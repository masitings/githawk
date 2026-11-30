import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, date, short, type BlameLine, type FileCommit } from "@/lib/api";
import { DiffView } from "@/components/DiffView";
import { avatarUrl } from "@/lib/avatars";
import { useT } from "@/lib/i18n";

type Props = {
  root: string;
  avatars: Record<string, string> | null;
  path: string;
  tab: "history" | "blame";
  onTab: (t: "history" | "blame") => void;
  onSelectCommit: (id: string) => void;
  onClose: () => void;
};

export function FileView({ root, avatars, path, tab, onTab, onSelectCommit, onClose }: Props) {
  const t = useT();
  const [history, setHistory] = useState<FileCommit[] | null>(null);
  const [blame, setBlame] = useState<BlameLine[] | null>(null);
  const [picked, setPicked] = useState<FileCommit | null>(null);

  useEffect(() => {
    setHistory(null);
    setBlame(null);
    setPicked(null);
    api.history(root, path).then((h) => {
      setHistory(h);
      setPicked(h[0] ?? null);
    }).catch((e) => toast.error(String(e)));
  }, [root, path]);

  useEffect(() => {
    if (tab === "blame" && blame === null) api.blame(root, path).then(setBlame).catch((e) => toast.error(String(e)));
  }, [tab, blame, root, path]);

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={t("{path} {tab}", { path, tab: t(tab) })}>
      <header className="flex h-10 shrink-0 items-center gap-2 border-b px-3 text-sm">
        <span className="truncate font-medium">{path}</span>
        <div className="ml-auto flex rounded-md border p-0.5 text-xs" role="tablist">
          {(["history", "blame"] as const).map((tabId) => (
            <button key={tabId} role="tab" aria-selected={tab === tabId} className={`rounded px-2 py-0.5 capitalize ${tab === tabId ? "bg-muted" : ""}`} onClick={() => onTab(tabId)}>
              {t(tabId)}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={t("Close")} onClick={onClose}>
          <X />
        </Button>
      </header>
      {tab === "history" ? (
        <div className="flex min-h-0 flex-1">
          <ul className="w-72 shrink-0 overflow-auto border-r py-1" aria-label={t("Commits that changed this file")}>
            {history?.length === 0 && <li className="p-3 text-sm text-muted-foreground">{t("No committed history.")}</li>}
            {history?.map((c) => (
              <li key={c.id}>
                <button
                  className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm ${picked?.id === c.id ? "bg-accent" : "hover:bg-muted"}`}
                  onClick={() => setPicked(c)}
                  onDoubleClick={() => onSelectCommit(c.id)}
                >
                  <Avatar name={c.author} email={c.email} avatars={avatars} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate">{c.summary}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {short(c.id)} · {c.author} · {date(c.time)}
                      {c.path !== path && ` · ${t("was {path}", { path: c.path })}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {picked && <DiffView root={root} target={{ kind: "commit", id: picked.id }} path={picked.path} version={0} onClose={() => setPicked(null)} />}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto font-mono text-xs leading-5">
          {blame === null && <p className="p-3 font-sans text-muted-foreground">{t("Loading…")}</p>}
          <table className="w-full border-collapse">
            <tbody>
              {blame?.map((l, i) => {
                const first = i === 0 || blame[i - 1].id !== l.id;
                return (
                  <tr key={i} className={first ? "border-t" : ""}>
                    <td className="w-64 max-w-64 truncate px-2 align-top font-sans text-muted-foreground">
                      {first && (
                        <button className="truncate hover:underline" title={t("{author}, {date}", { author: l.author, date: date(l.time) })} onClick={() => onSelectCommit(l.id)}>
                          {short(l.id)} {l.author}
                        </button>
                      )}
                    </td>
                    <td className="w-10 pr-2 text-right text-muted-foreground select-none">{i + 1}</td>
                    <td className="pr-4 whitespace-pre">{l.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Avatar({ name, email, avatars }: { name: string; email: string; avatars: Record<string, string> | null }) {
  const [failed, setFailed] = useState(false);
  const url = avatars && !failed ? avatarUrl(email, avatars) : undefined;
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  return (
    <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-raised text-[10.5px] font-semibold">
      {url ? <img src={url} alt="" className="size-full object-cover" onError={() => setFailed(true)} /> : letters}
    </span>
  );
}
