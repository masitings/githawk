import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import hljs from "highlight.js/lib/common";
import { ArrowDown, ArrowUp, Columns2, Pencil, Pilcrow, Rows2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, type FileDiff, type Line, type Mode, type Target } from "@/lib/api";
import { confirm } from "@/lib/prompt";
import { changedSpans, TAB } from "@/lib/worddiff";
import { useT } from "@/lib/i18n";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|svg|avif)$/i;
const ALIAS: Record<string, string> = { tsx: "typescript", jsx: "javascript", mjs: "javascript", cjs: "javascript", yml: "yaml" };
const LIMIT = 3000;

const stored = (key: string) => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
const store = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* preference just won't persist */
  }
};

function language(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const name = ALIAS[ext] ?? ext;
  return hljs.getLanguage(name) ? name : null;
}

function highlight(text: string, lang: string | null) {
  if (!lang || text.length > 2000) return null;
  try {
    return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
}

type Props = {
  root: string;
  target: Target;
  path: string;
  version: number;
  onClose: () => void;
  /** Shows Blame and History buttons that open the file's history view. */
  onFile?: (tab: "history" | "blame") => void;
};

const seg = (on: boolean) => `rounded px-2 py-0.5 ${on ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground"}`;

function Seg({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex shrink-0 rounded-md border p-0.5 text-xs" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function DiffView({ root, target, path, version, onClose, onFile }: Props) {
  const t = useT();
  const [file, setFile] = useState<FileDiff | null>(null);
  const [error, setError] = useState("");
  const [split, setSplit] = useState(() => stored("githawk.diff.split"));
  const [ws, setWs] = useState(() => stored("githawk.diff.ignoreWhitespace"));
  const [full, setFull] = useState(() => stored("githawk.diff.fileView"));
  const scroller = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<[number, number] | null>(null);
  const [all, setAll] = useState(false);
  const lang = language(path);
  // Line staging indexes the full diff, so it is off while whitespace changes are hidden.
  const editable = (target.kind === "staged" || target.kind === "unstaged") && !ws;
  const revKey = target.kind === "commit" ? target.id : target.kind === "range" ? `${target.from}..${target.to}` : "";

  useEffect(() => {
    api
      .diff(root, target, path, ws)
      .then((d) => {
        setFile(d[0] ?? null);
        setError("");
      })
      .catch((e) => setError(String(e)));
    setSel(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, path, target.kind, revKey, version, ws]);

  useEffect(() => store("githawk.diff.split", split), [split]);
  useEffect(() => store("githawk.diff.ignoreWhitespace", ws), [ws]);
  useEffect(() => store("githawk.diff.fileView", full), [full]);

  // Jumps between blocks marked data-change in either view, relative to the current scroll position.
  function jump(dir: 1 | -1) {
    const el = scroller.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const blocks = [...el.querySelectorAll<HTMLElement>("[data-change]")].map((b) => b.getBoundingClientRect().top - top);
    const next = dir === 1 ? blocks.find((y) => y > 8) : blocks.reverse().find((y) => y < -8);
    if (next !== undefined) el.scrollBy({ top: next - 4, behavior: "smooth" });
  }

  async function apply(mode: Mode, hunk: number) {
    if (!file) return;
    const picked = [...sel].map((k) => k.split(":").map(Number) as [number, number]).filter(([h]) => h === hunk);
    const lines: [number, number][] = picked.length
      ? picked
      : file.hunks[hunk].lines.map((_, l) => [hunk, l] as [number, number]);
    if (mode === "discard" && !(await confirm(t("Discard changes?"), t("{count} line(s) in {path} will be lost.", { count: lines.length, path }), t("Discard"))))
      return;
    try {
      await api.applyLines(root, path, mode, lines);
      setSel(new Set());
    } catch (e) {
      toast.error(String(e));
    }
  }

  function toggle(h: number, l: number, shift: boolean) {
    if (!editable) return;
    const next = new Set(sel);
    if (shift && anchor && anchor[0] === h) {
      const [a, b] = [Math.min(anchor[1], l), Math.max(anchor[1], l)];
      for (let i = a; i <= b; i++) if (file!.hunks[h].lines[i].origin !== " ") next.add(`${h}:${i}`);
    } else {
      const k = `${h}:${l}`;
      if (next.has(k)) next.delete(k);
      else next.add(k);
      setAnchor([h, l]);
    }
    setSel(next);
  }

  const lineCount = useMemo(() => file?.hunks.reduce((n, h) => n + h.lines.length, 0) ?? 0, [file]);
  const revs = (() => {
    if (target.kind === "commit") return [`${target.id}^`, target.id];
    if (target.kind === "range") return [target.from, target.to];
    if (target.kind === "staged") return ["HEAD", "index"];
    return ["index", "workdir"];
  })();

  let budget = all ? Infinity : LIMIT;

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={t("Diff of {path}", { path })}>
      <header className="flex h-10 shrink-0 items-center gap-2 overflow-x-auto border-b px-3 text-sm">
        <span className="min-w-20 shrink truncate font-medium" title={path}>
          {file?.old_path ? `${file.old_path} → ${path}` : path}
        </span>
        {(target.kind === "staged" || target.kind === "unstaged") && file?.status !== "D" && (
          <Button
            size="xs"
            variant="outline"
            className="shrink-0"
            title={t("Edit in working directory")}
            onClick={() => api.openFile(root, path).catch((e) => toast.error(String(e)))}
          >
            <Pencil /> {t("Edit")}
          </Button>
        )}
        <span className="min-w-0 flex-1" />
        <Seg label={t("View")}>
          <button className={seg(full)} aria-pressed={full} onClick={() => setFull(true)}>
            {t("File view")}
          </button>
          <button className={seg(!full)} aria-pressed={!full} onClick={() => setFull(false)}>
            {t("Diff view")}
          </button>
        </Seg>
        <span className="min-w-0 flex-1" />
        {onFile && (
          <Seg label={t("File")}>
            <button className={seg(false)} onClick={() => onFile("blame")}>
              {t("Blame")}
            </button>
            <button className={seg(false)} onClick={() => onFile("history")}>
              {t("History")}
            </button>
          </Seg>
        )}
        <Seg label={t("Changes")}>
          <button className={seg(false)} aria-label={t("Previous change")} title={t("Previous change")} onClick={() => jump(-1)}>
            <ArrowUp className="size-3.5" />
          </button>
          <button className={seg(false)} aria-label={t("Next change")} title={t("Next change")} onClick={() => jump(1)}>
            <ArrowDown className="size-3.5" />
          </button>
        </Seg>
        {!full && (
          <Seg label={t("Diff layout")}>
            <button className={seg(!split)} aria-pressed={!split} aria-label={t("Unified")} title={t("Unified")} onClick={() => setSplit(false)}>
              <Rows2 className="size-3.5" />
            </button>
            <button className={seg(split)} aria-pressed={split} aria-label={t("Split")} title={t("Split")} onClick={() => setSplit(true)}>
              <Columns2 className="size-3.5" />
            </button>
          </Seg>
        )}
        <Seg label={t("Whitespace")}>
          <button
            className={seg(ws)}
            aria-pressed={ws}
            aria-label={t("Ignore whitespace")}
            title={ws && (target.kind === "staged" || target.kind === "unstaged") ? t("Ignoring whitespace. Line staging is off.") : t("Ignore whitespace")}
            onClick={() => setWs(!ws)}
          >
            <Pilcrow className="size-3.5" />
          </button>
        </Seg>
        <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label={t("Close diff")} onClick={onClose}>
          <X />
        </Button>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto font-mono text-xs leading-5" style={{ tabSize: TAB }}>
        {full && file && !file.binary && <FullFile root={root} revs={revs} file={file} lang={lang} version={version} />}
        {error && <p className="p-3 text-destructive">{error}</p>}
        {!file && !error && <p className="p-3 font-sans text-muted-foreground">{t("No changes in this file.")}</p>}
        {file && IMAGE.test(path) && <ImageDiff root={root} revs={revs} path={path} oldPath={file.old_path ?? path} version={version} />}
        {file?.binary && !IMAGE.test(path) && <p className="p-3 text-muted-foreground">{t("Binary file changed.")}</p>}
        {file && !file.binary && !file.hunks.length && !full && <p className="p-3 text-muted-foreground">{t("No content changes.")}</p>}
        {!full && file?.hunks.map((h, hi) => {
          if (budget <= 0) return null;
          const shown = h.lines.slice(0, budget);
          budget -= h.lines.length;
          const spans = changedSpans(shown);
          const nSel = [...sel].filter((k) => k.startsWith(`${hi}:`)).length;
          const what = nSel ? (nSel === 1 ? t("{count} line", { count: nSel }) : t("{count} lines", { count: nSel })) : t("hunk");
          return (
            <div key={hi} className="border-b" data-change>
              <div className="sticky top-0 z-10 flex items-center gap-2 bg-muted px-3 py-1 text-muted-foreground">
                <span className="truncate">{h.header}</span>
                {editable && (
                  <span className="ml-auto flex shrink-0 gap-1 font-sans">
                    {target.kind === "unstaged" ? (
                      <>
                        <Button size="xs" variant="outline" onClick={() => apply("discard", hi)}>
                          {t("Discard {what}", { what })}
                        </Button>
                        <Button size="xs" onClick={() => apply("stage", hi)}>
                          {t("Stage {what}", { what })}
                        </Button>
                      </>
                    ) : (
                      <Button size="xs" onClick={() => apply("unstage", hi)}>
                        {t("Unstage {what}", { what })}
                      </Button>
                    )}
                  </span>
                )}
              </div>
              {split ? (
                <SplitHunk lines={shown} hunk={hi} sel={sel} lang={lang} spans={spans} toggle={toggle} />
              ) : (
                shown.map((l, li) => (
                  <LineRow key={li} line={l} k={`${hi}:${li}`} sel={sel} lang={lang} span={spans.get(li)} onClick={(s) => toggle(hi, li, s)} />
                ))
              )}
            </div>
          );
        })}
        {!full && !all && lineCount > LIMIT && (
          <div className="p-3 font-sans">
            <Button variant="outline" size="sm" onClick={() => setAll(true)}>
              {t("Show all {count} lines", { count: lineCount.toLocaleString() })}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

/** The whole file at the new revision (old one for deletions), with changed lines tinted. */
function FullFile({ root, revs, file, lang, version }: { root: string; revs: string[]; file: FileDiff; lang: string | null; version: number }) {
  const t = useT();
  const deleted = file.status === "D";
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const rev = deleted ? revs[0] : revs[1];
  const name = deleted ? file.old_path ?? file.path : file.path;
  useEffect(() => {
    let live = true;
    setText(null);
    setError("");
    api
      .blob(root, rev, name)
      .then((b) => live && setText(new TextDecoder().decode(b)))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [root, rev, name, version]);
  const marked = useMemo(() => {
    const m = new Set<number>();
    for (const h of file.hunks)
      for (const l of h.lines) {
        if (deleted && l.origin === "-" && l.old) m.add(l.old);
        if (!deleted && l.origin === "+" && l.new) m.add(l.new);
      }
    return m;
  }, [file, deleted]);
  if (error) return <p className="p-3 font-sans text-destructive">{error}</p>;
  if (text === null) return <p className="p-3 font-sans text-muted-foreground">{t("Loading…")}</p>;
  const lines = text.replace(/\n$/, "").split("\n");
  const shown = all ? lines : lines.slice(0, LIMIT);
  return (
    <>
      {shown.map((t, i) => {
        const n = i + 1;
        const on = marked.has(n);
        const html = highlight(t, lang);
        return (
          <div
            key={n}
            data-change={on && !marked.has(n - 1) ? "" : undefined}
            className={`flex min-w-max ${on ? (deleted ? "bg-[var(--diff-del)]" : "bg-[var(--diff-add)]") : ""}`}
          >
            <span className="w-12 shrink-0 pr-2 text-right text-muted-foreground select-none">{n}</span>
            <span className="w-4 shrink-0 text-center text-muted-foreground select-none">{on ? (deleted ? "-" : "+") : ""}</span>
            {html ? <span className="pr-4 whitespace-pre" dangerouslySetInnerHTML={{ __html: html }} /> : <span className="pr-4 whitespace-pre">{t}</span>}
          </div>
        );
      })}
      {!all && lines.length > LIMIT && (
        <div className="p-3 font-sans">
          <Button variant="outline" size="sm" onClick={() => setAll(true)}>
            {t("Show all {count} lines", { count: lines.length.toLocaleString() })}
          </Button>
        </div>
      )}
    </>
  );
}

const tone = (o: string) =>
  o === "+" ? "bg-[var(--diff-add)]" : o === "-" ? "bg-[var(--diff-del)]" : "";

function LineRow({
  line,
  k,
  sel,
  lang,
  onClick,
  side,
  span,
}: {
  line: Line;
  k: string;
  sel: Set<string>;
  lang: string | null;
  onClick: (shift: boolean) => void;
  side?: "old" | "new";
  span?: [number, number];
}) {
  const html = highlight(line.text, lang);
  const picked = sel.has(k);
  const changed = line.origin !== " ";
  return (
    <div
      className={`flex min-w-max ${tone(line.origin)} ${picked ? "outline outline-1 -outline-offset-1 outline-primary" : ""} ${
        changed ? "cursor-pointer" : ""
      }`}
      onClick={(e) => changed && onClick(e.shiftKey)}
      aria-selected={changed ? picked : undefined}
    >
      {side !== "new" && <span className="w-10 shrink-0 pr-2 text-right text-muted-foreground select-none">{line.old ?? ""}</span>}
      {side !== "old" && <span className="w-10 shrink-0 pr-2 text-right text-muted-foreground select-none">{line.new ?? ""}</span>}
      <span className="w-4 shrink-0 text-center text-muted-foreground select-none">{line.origin}</span>
      <span className="relative pr-4 whitespace-pre">
        {span && (
          <span
            aria-hidden
            className={`absolute inset-y-0 rounded-sm ${line.origin === "+" ? "bg-[var(--diff-add-strong)]" : "bg-[var(--diff-del-strong)]"}`}
            style={{ left: `${span[0]}ch`, width: `${span[1] - span[0]}ch` }}
          />
        )}
        {html ? <span className="relative" dangerouslySetInnerHTML={{ __html: html }} /> : <span className="relative">{line.text}</span>}
      </span>
    </div>
  );
}

function SplitHunk({
  lines,
  hunk,
  sel,
  lang,
  spans,
  toggle,
}: {
  lines: Line[];
  hunk: number;
  sel: Set<string>;
  lang: string | null;
  spans: Map<number, [number, number]>;
  toggle: (h: number, l: number, shift: boolean) => void;
}) {
  type Cell = { line: Line; i: number } | null;
  const rows: [Cell, Cell][] = [];
  for (let i = 0; i < lines.length; ) {
    if (lines[i].origin === " ") {
      rows.push([{ line: lines[i], i }, { line: lines[i], i }]);
      i++;
      continue;
    }
    const del: Cell[] = [];
    const add: Cell[] = [];
    while (i < lines.length && lines[i].origin !== " ") {
      (lines[i].origin === "-" ? del : add).push({ line: lines[i], i });
      i++;
    }
    for (let j = 0; j < Math.max(del.length, add.length); j++) rows.push([del[j] ?? null, add[j] ?? null]);
  }
  const cell = (c: Cell, side: "old" | "new") =>
    c ? (
      <LineRow line={c.line} k={`${hunk}:${c.i}`} sel={sel} lang={lang} side={side} span={c.line.origin === " " ? undefined : spans.get(c.i)} onClick={(s) => toggle(hunk, c.i, s)} />
    ) : (
      <div className="h-5 bg-muted/40" />
    );
  return (
    <div className="grid grid-cols-2">
      {rows.map(([a, b], r) => (
        <div key={r} className="contents">
          <div className="overflow-hidden border-r">{cell(a, "old")}</div>
          <div className="overflow-hidden">{cell(b, "new")}</div>
        </div>
      ))}
    </div>
  );
}

function ImageDiff({
  root,
  revs,
  path,
  oldPath,
  version,
}: {
  root: string;
  revs: string[];
  path: string;
  oldPath: string;
  version: number;
}) {
  const t = useT();
  const [urls, setUrls] = useState<(string | null)[]>([null, null]);
  useEffect(() => {
    let made: string[] = [];
    const type = path.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "";
    Promise.all(
      [
        [revs[0], oldPath],
        [revs[1], path],
      ].map(([rev, p]) =>
        api
          .blob(root, rev, p)
          .then((b) => URL.createObjectURL(new Blob([b], type ? { type } : {})))
          .catch(() => null),
      ),
    ).then((u) => {
      made = u.filter((x): x is string => !!x);
      setUrls(u);
    });
    return () => made.forEach(URL.revokeObjectURL);
  }, [root, revs[0], revs[1], path, oldPath, version]);
  return (
    <div className="grid grid-cols-2 gap-4 p-4 font-sans">
      {(["Before", "After"] as const).map((src, i) => {
        const label = t(src);
        return (
          <figure key={src} className="grid gap-2">
            <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
            {urls[i] ? (
              <img src={urls[i]!} alt={t("{label}: {path}", { label, path })} className="max-h-96 max-w-full rounded border bg-[repeating-conic-gradient(#8882_0_25%,transparent_0_50%)] bg-[length:16px_16px] object-contain" />
            ) : (
              <p className="text-sm text-muted-foreground">{t("None")}</p>
            )}
          </figure>
        );
      })}
    </div>
  );
}
