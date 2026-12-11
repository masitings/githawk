import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check, CircleCheck, CircleDot, CircleX, Cloud, Laptop, Tag } from "lucide-react";
import { api, date, lane, short, type BisectTerm, type CheckState, type Opened, type RefLabel, type Row } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { WithMenu, type MenuItem } from "@/components/Menu";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { avatarImage, avatarUrl } from "@/lib/avatars";
import { useSettings } from "@/lib/settings";
import { useT } from "@/lib/i18n";

const ROW = 34;
const LANE = 22;
const PAGE = 500;
const REFS_W = 210;
const GRAPH_MIN = 100;
// ponytail: fixed cap until the graph column is resizable
const MAX_LANES = 24;
const DRAG_TYPE = "application/x-githawk-ref";

const AVATAR_FILLS = ["#8A6A48", "#8C4A66", "#4A7A8C", "#4A8A68", "#6A5E92"];
const avatarFill = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  return AVATAR_FILLS[Math.abs(h) % AVATAR_FILLS.length];
};

type Props = {
  root: string;
  opened: Opened;
  version: number;
  wip: number;
  selected: string | null;
  marked: Set<string>;
  onSelect: (id: string, index: number, mods: { range: boolean; toggle: boolean }, row?: Row) => void;
  jump: { index: number; n: number } | null;
  onLoadMore: () => void;
  rowMenu: (row: Row) => MenuItem[];
  refMenu: (ref: RefLabel) => MenuItem[];
  wipMenu: () => MenuItem[];
  onDropRef: (source: RefLabel, target: RefLabel, at: { x: number; y: number }) => void;
  onOpenRef: (ref: RefLabel) => void;
  /** CI status by branch name, for branches with an open pull request. */
  checks: Record<string, CheckState>;
  bisect: Record<string, BisectTerm>;
  /** Photo URLs by lowercased commit email; null when the remote isn't on GitHub. */
  avatars: Record<string, string> | null;
};

const BISECT_STYLE = { bad: "bg-[var(--diff-del-strong)] text-del", good: "bg-[var(--diff-add-strong)] text-add", skip: "bg-raised text-muted-foreground" };
const CHECK_ICON = { success: CircleCheck, failure: CircleX, pending: CircleDot };
export function CheckBadge({ state }: { state: CheckState | undefined }) {
  const t = useT();
  if (!state) return null;
  const I = CHECK_ICON[state];
  const text = state === "success" ? t("Checks passed") : state === "failure" ? t("Checks failed") : t("Checks running");
  return (
    <I
      role="img"
      aria-label={text}
      className={`size-3.5 shrink-0 ${state === "success" ? "text-[var(--lane-3)]" : state === "failure" ? "text-del" : "text-[var(--lane-0)]"}`}
    >
      <title>{text}</title>
    </I>
  );
}

export function Graph(p: Props) {
  const t = useT();
  const pages = useRef(new Map<number, Row[] | null>());
  const [lanes, setLanes] = useState(1);
  const [more] = useState(() => MenuPrimitive.createHandle<RefLabel[]>());
  const [pageTick, rerender] = useReducer((x: number) => x + 1, 0);
  const ui = useSettings().ui;
  const refsW = ui.graphRefs ? REFS_W : 8;
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<{ colors: string[]; bg: string } | null>(null);
  const drawnRef = useRef({ top: -1, bottom: -1, width: 0, dpr: 0 });
  const drawFrame = useRef(0);
  const pendingForce = useRef(false);
  const versionRef = useRef(p.version);
  versionRef.current = p.version;
  const off = p.wip ? 1 : 0;
  const total = p.opened.total + off;

  useEffect(() => {
    pages.current.clear();
    drawnRef.current.top = -1;
    setLanes(1);
    rerender();
  }, [p.version, p.root]);

  const v = useVirtualizer({
    count: total,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    overscan: 10,
  });
  const items = v.getVirtualItems();
  const first = items[0]?.index ?? 0;
  const last = items[items.length - 1]?.index ?? 0;
  const graphW = Math.max(GRAPH_MIN, Math.min(lanes, MAX_LANES) * LANE + 10);
  const row = (data: number) => (data < 0 ? undefined : pages.current.get(Math.floor(data / PAGE))?.[data % PAGE]);

  const readPalette = useCallback(() => {
    const css = getComputedStyle(document.documentElement);
    paletteRef.current = {
      colors: Array.from({ length: 8 }, (_, i) => css.getPropertyValue(`--lane-${i}`)),
      bg: css.getPropertyValue("--background"),
    };
  }, []);

  const scheduleDraw = useCallback((force: boolean) => {
    if (force) pendingForce.current = true;
    if (drawFrame.current) return;
    drawFrame.current = requestAnimationFrame(() => {
      drawFrame.current = 0;
      const f = pendingForce.current;
      pendingForce.current = false;
      drawRef.current(f);
    });
  }, []);

  useEffect(() => {
    readPalette();
    const o = new MutationObserver(() => {
      readPalette();
      scheduleDraw(true);
    });
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  }, [readPalette, scheduleDraw]);

  useEffect(() => {
    if (p.jump) v.scrollToIndex(p.jump.index + off, { align: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.jump]);

  useEffect(() => {
    if (!p.opened.total) return;
    const version = p.version;
    const need = new Set([Math.floor(Math.max(0, first - off) / PAGE), Math.floor(Math.max(0, last - off) / PAGE)]);
    if (p.opened.head !== null) need.add(Math.floor(p.opened.head / PAGE));
    for (const pg of need) {
      if (pages.current.has(pg)) continue;
      pages.current.set(pg, null);
      api.page(p.root, pg * PAGE, PAGE).then((rows) => {
        if (version !== versionRef.current) return;
        pages.current.set(pg, rows);
        let max = 0;
        for (const r of rows) {
          // Straight lanes go last so a line bending into an occupied lane is covered by that lane's own colour.
          r.edges.sort((a, b) => Number(a.from === a.to) - Number(b.from === b.to));
          max = Math.max(max, r.col);
          for (const e of r.edges) max = Math.max(max, e.from, e.to);
        }
        setLanes((l) => Math.max(l, max + 1));
        rerender();
      });
    }
  }, [p.opened.total, p.opened.head, p.version, p.root, first, last, off]);

  const onAvatarLoad = useCallback(() => scheduleDraw(true), [scheduleDraw]);

  const draw = (force = false) => {
    const canvas = canvasRef.current;
    const el = scrollRef.current;
    if (!canvas || !el) return;
    const dpr = devicePixelRatio;
    const view = el.clientHeight;
    if (!view) return;
    const contentH = total * ROW;
    const scrollTop = el.scrollTop;
    const margin = Math.floor(view * 0.35);
    const d = drawnRef.current;
    if (
      !force &&
      d.width === graphW &&
      d.dpr === dpr &&
      d.top >= 0 &&
      (d.top === 0 || scrollTop >= d.top + margin) &&
      (d.bottom >= contentH || scrollTop + view <= d.bottom - margin)
    ) {
      return;
    }
    // Canvas scrolls with the rows and covers a screen above and below, so async/momentum scrolling never outruns a redraw.
    const top = Math.max(0, Math.floor((scrollTop - view) / ROW) * ROW);
    const h = Math.max(1, Math.min(view * 3, Math.max(0, contentH - top)));
    drawnRef.current = { top, bottom: top + h, width: graphW, dpr };
    canvas.style.transform = `translate3d(0, ${top}px, 0)`;
    const cw = Math.round(graphW * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      canvas.style.width = `${graphW}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, graphW, h);
    if (!total) return;

    if (!paletteRef.current) readPalette();
    const { colors, bg } = paletteRef.current!;
    const color = (i: number) => colors[i % 8];
    const x = (col: number) => col * LANE + 14;
    const y = (visual: number) => visual * ROW + ROW / 2 - top;
    const start = Math.max(0, Math.floor(top / ROW) - 1);
    const end = Math.min(total - 1, Math.ceil((top + h) / ROW));
    const R = 8;

    if (off && start === 0) {
      const head = p.opened.head === null ? undefined : row(p.opened.head);
      const cx = x(head?.col ?? 0);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = color(head?.color ?? 0);
      ctx.lineWidth = 2;
      if (head && p.opened.head !== null) {
        ctx.beginPath();
        ctx.moveTo(cx, y(0));
        ctx.lineTo(cx, y(p.opened.head + off));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.setLineDash([3, 2]);
      ctx.arc(cx, y(0), 8, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.lineWidth = 2;
    // Batch straight vertical segments by lane colour so wide graphs issue <= 8 stroke calls instead of thousands.
    const straight: Path2D[] = Array.from({ length: 8 }, () => new Path2D());
    const hasStraight = new Uint8Array(8);
    for (let i = Math.max(start, off); i <= end; i++) {
      const r = row(i - off);
      if (!r) continue;
      const y1 = y(i);
      const y2 = y(i + 1);
      for (const e of r.edges) {
        if (e.from > MAX_LANES && e.to > MAX_LANES) continue;
        const x1 = x(e.from);
        const x2 = x(e.to);
        const s = Math.sign(x2 - x1);
        if (s === 0) {
          const ci = e.color % 8;
          straight[ci].moveTo(x1, y1);
          straight[ci].lineTo(x2, y2);
          hasStraight[ci] = 1;
        } else {
          ctx.strokeStyle = color(e.color);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          if (e.from !== r.col || r.parents.length === 1) {
            // Only a merge's line leaves at its own row; anything else turning there meets the lane above at a hard corner.
            ctx.lineTo(x1, y2 - R);
            ctx.quadraticCurveTo(x1, y2, x1 + s * R, y2);
            ctx.lineTo(x2, y2);
          } else {
            ctx.lineTo(x2 - s * R, y1);
            ctx.quadraticCurveTo(x2, y1, x2, y1 + R);
            ctx.lineTo(x2, y2);
          }
          ctx.stroke();
        }
      }
    }
    // Straight lanes go last so a line bending into an occupied lane is covered by that lane's own colour.
    for (let ci = 0; ci < 8; ci++) {
      if (!hasStraight[ci]) continue;
      ctx.strokeStyle = colors[ci];
      ctx.stroke(straight[ci]);
    }
    if (p.opened.more && end >= total - 1) {
      // Lanes run on into history not loaded yet: fade them out below the last row instead of cutting them off.
      const fade = ctx.createLinearGradient(0, y(total - 1), 0, y(total - 1) + ROW / 2);
      fade.addColorStop(0, "rgba(0,0,0,0)");
      fade.addColorStop(1, "rgba(0,0,0,1)");
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = fade;
      ctx.fillRect(0, y(total - 1), graphW, ROW / 2);
      ctx.restore();
    }

    for (let i = Math.max(start, off); i <= end; i++) {
      const r = row(i - off);
      if (!r || r.col > MAX_LANES) continue;
      const [cx, cy] = [x(r.col), y(i)];
      const merge = r.parents.length > 1;
      if (r.refs.length) {
        ctx.strokeStyle = color(r.color);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(cx - (merge ? 4.5 : 10), cy);
        ctx.stroke();
      }
      ctx.beginPath();
      if (merge) {
        ctx.fillStyle = color(r.color);
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = avatarFill(r.author);
      ctx.fill();
      ctx.strokeStyle = color(r.color);
      ctx.lineWidth = 2;
      ctx.stroke();
      const url = p.avatars && avatarUrl(r.email, p.avatars);
      const photo = url && avatarImage(url, onAvatarLoad);
      if (photo) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(photo, cx - 8.5, cy - 8.5, 17, 17);
        ctx.restore();
        continue;
      }
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.beginPath();
      ctx.arc(cx, cy - 1.6, 2.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 5.4, cy + 6.6);
      ctx.quadraticCurveTo(cx, cy + 0.6, cx + 5.4, cy + 6.6);
      ctx.arc(cx, cy, 8.5, Math.asin(6.6 / 8.5), Math.PI - Math.asin(6.6 / 8.5));
      ctx.fill();
    }
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    drawRef.current(true);
  }, [p.version, p.root, graphW, total, off, p.opened.head, p.opened.more, p.avatars, pageTick]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => scheduleDraw(false);
    const ro = new ResizeObserver(() => scheduleDraw(false));
    el.addEventListener("scroll", onScroll, { passive: true });
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      if (drawFrame.current) {
        cancelAnimationFrame(drawFrame.current);
        drawFrame.current = 0;
      }
    };
  }, [scheduleDraw]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const cur = p.selected === "wip" ? 0 : -1;
    let idx = cur;
    if (p.selected && p.selected !== "wip") {
      for (const [pg, rows] of pages.current) {
        const k = rows?.findIndex((r) => r.id === p.selected) ?? -1;
        if (k >= 0) idx = pg * PAGE + k + off;
      }
    }
    const nextIdx = Math.min(total - 1, Math.max(0, idx + (e.key === "ArrowDown" ? 1 : -1)));
    if (off && nextIdx === 0) return p.onSelect("wip", -1, { range: false, toggle: false });
    const r = row(nextIdx - off);
    if (r) {
      p.onSelect(r.id, nextIdx - off, { range: e.shiftKey, toggle: false }, r);
      v.scrollToIndex(nextIdx);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <MoreRefs handle={more} refMenu={p.refMenu} />
      <div aria-hidden className="flex h-7 shrink-0 items-center overflow-hidden border-b bg-panel text-[11px] font-semibold tracking-[0.6px] whitespace-nowrap text-dim uppercase">
        <span className="shrink-0 truncate pl-3" style={{ width: refsW }}>{ui.graphRefs && t("Branch / tag")}</span>
        <span className="shrink-0" style={{ width: graphW }}>{t("Graph")}</span>
        <span className="min-w-40 flex-1 truncate pr-3">{t("Commit message")}</span>
        {ui.graphSha && <span className="w-18 min-w-0 truncate pr-2">SHA</span>}
        {ui.graphAuthor && <span className="w-30 min-w-0 truncate pr-2">{t("Author")}</span>}
        {ui.graphDate && <span className="w-32 min-w-0 truncate pr-2">{t("Date")}</span>}
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          tabIndex={0}
          onKeyDown={onKey}
          role="listbox"
          aria-label={t("Commit graph")}
          aria-multiselectable
          className="h-full overflow-auto outline-none"
          style={{ contain: "strict" }}
        >
          <div className="relative" style={{ height: v.getTotalSize() }}>
            <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute top-0 z-10 will-change-transform" style={{ left: refsW }} />
            {items.map((it) => {
              const style = { top: 0, transform: `translateY(${it.start}px)`, height: ROW, contain: "layout style" as const };
              if (off && it.index === 0) {
                const sel = p.selected === "wip";
                return (
                  <WithMenu
                    key="wip"
                    items={p.wipMenu}
                    role="option"
                    aria-selected={sel}
                    onClick={() => p.onSelect("wip", -1, { range: false, toggle: false })}
                    className={`absolute inset-x-1 flex items-center overflow-hidden rounded-md border-y-2 border-transparent bg-clip-padding text-sm ${sel ? "bg-raised" : "hover:bg-panel-2"}`}
                    style={style}
                  >
                    <div style={{ width: refsW - 4 + graphW }} className="shrink-0" />
                    <span className="min-w-40 flex-1 truncate pr-3 italic text-muted-foreground">
                      {p.wip === 1 ? t("// WIP · {count} changed file", { count: p.wip }) : t("// WIP · {count} changed files", { count: p.wip })}
                    </span>
                  </WithMenu>
                );
              }
              const r = row(it.index - off);
              if (!r) return <div key={it.key} className="absolute inset-x-0" style={style} />;
              const sel = p.selected === r.id || p.marked.has(r.id);
              const index = it.index - off;
              return (
                <WithMenu
                  key={it.key}
                  items={() => p.rowMenu(r)}
                  role="option"
                  aria-selected={sel}
                  onClick={(e: React.MouseEvent) => p.onSelect(r.id, index, { range: e.shiftKey, toggle: e.metaKey || e.ctrlKey }, r)}
                  className={`absolute inset-x-1 flex items-center overflow-hidden rounded-md border-y-2 border-transparent bg-clip-padding text-sm ${sel ? "" : "hover:bg-panel-2"} ${r.head ? "font-medium" : ""}`}
                  style={{
                    ...style,
                    background: sel ? `color-mix(in oklab, ${lane(r.color)} 26%, transparent)` : undefined,
                  }}
                >
                  <div className="relative flex shrink-0 items-center gap-1 overflow-hidden pr-3 pl-1.5" style={{ width: refsW - 4 }}>
                    {ui.graphRefs && r.refs.length > 0 && (
                      <span aria-hidden className="absolute top-1/2 right-0 left-3 h-0.5 -translate-y-1/2" style={{ background: lane(r.color) }} />
                    )}
                    {ui.graphRefs && <Pills row={r} refMenu={p.refMenu} onDropRef={p.onDropRef} onOpenRef={p.onOpenRef} more={more} checks={p.checks} />}
                  </div>
                  <div className="shrink-0" style={{ width: graphW }} />
                  <span className="min-w-40 flex-1 truncate pr-3">
                    {p.bisect[r.id] && (
                      <span className={`mr-2 rounded px-1.5 py-px text-[11px] font-semibold uppercase ${BISECT_STYLE[p.bisect[r.id]]}`}>{p.bisect[r.id]}</span>
                    )}
                    {r.summary}
                  </span>
                  {ui.graphSha && <span className="w-18 min-w-0 truncate pr-2 font-mono text-xs text-dim">{short(r.id)}</span>}
                  {ui.graphAuthor && <span className="w-30 min-w-0 truncate pr-2 text-xs text-muted-foreground">{r.author}</span>}
                  {ui.graphDate && (
                    <time className="w-32 min-w-0 truncate pr-2 text-xs text-dim" title={date(r.time, "long")}>
                      {date(r.time)}
                    </time>
                  )}
                </WithMenu>
              );
            })}
          </div>
          {p.opened.more && (
            <div className="flex justify-center py-3">
              <Button size="sm" variant="outline" onClick={p.onLoadMore}>
                {t("Load more")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const iconOf = (r: RefLabel) => (r.kind === "tag" ? Tag : r.kind === "remote" ? Cloud : r.head ? Check : Laptop);

// The root lives outside the rows: a Base UI menu nested in a row's ContextMenu.Trigger attaches to that context menu and never shows.
type MoreHandle = MenuPrimitive.Handle<RefLabel[]>;

function MoreRefs({ handle, refMenu }: { handle: MoreHandle; refMenu: (ref: RefLabel) => MenuItem[] }) {
  return (
    <MenuPrimitive.Root handle={handle}>
      {({ payload }) => (
        <DropdownMenuContent className="w-auto min-w-48">
          {payload?.map((ref) => {
            const I = iconOf(ref);
            return (
              <DropdownMenuSub key={`${ref.kind}:${ref.name}`}>
                <DropdownMenuSubTrigger>
                  <I className="size-3.5" aria-hidden />
                  <span className="truncate">{ref.name}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-52">
                  {refMenu(ref).map((it, i) =>
                    it === "-" ? (
                      <DropdownMenuSeparator key={i} />
                    ) : (
                      <DropdownMenuItem key={i} variant={it.destructive ? "destructive" : "default"} onClick={it.onSelect}>
                        {it.label}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            );
          })}
        </DropdownMenuContent>
      )}
    </MenuPrimitive.Root>
  );
}

function Pills({
  row,
  refMenu,
  onDropRef,
  onOpenRef,
  more,
  checks,
}: {
  row: Row;
  refMenu: (ref: RefLabel) => MenuItem[];
  onDropRef: (source: RefLabel, target: RefLabel, at: { x: number; y: number }) => void;
  onOpenRef: (ref: RefLabel) => void;
  more: MoreHandle;
  checks: Record<string, CheckState>;
}) {
  const t = useT();
  if (!row.refs.length) return null;
  const main = row.refs[0];
  const tracked = row.refs.some((r) => r.kind === "remote" && main.kind === "local" && r.name.endsWith(`/${main.name}`));
  const rest = row.refs.filter(
    (r) => r !== main && !(tracked && r.kind === "remote" && r.name.endsWith(`/${main.name}`)),
  );
  const Icon = iconOf(main);
  return (
    <>
      <span className="relative min-w-0" onContextMenu={(e) => e.stopPropagation()}>
        <WithMenu
          items={() => refMenu(main)}
          draggable={main.kind !== "tag"}
          onDoubleClick={(e: React.MouseEvent) => {
            e.stopPropagation();
            onOpenRef(main);
          }}
          onDragStart={(e: React.DragEvent) => e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(main))}
          onDragOver={(e: React.DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault()}
          onDrop={(e: React.DragEvent) => {
            e.preventDefault();
            const src = JSON.parse(e.dataTransfer.getData(DRAG_TYPE)) as RefLabel;
            if (src.name !== main.name) onDropRef(src, main, { x: e.clientX, y: e.clientY });
          }}
          title={row.refs.map((r) => r.name).join("\n")}
          className="flex h-5 max-w-full cursor-grab items-center gap-1 rounded-full border px-2 text-xs font-semibold"
          style={{ background: `color-mix(in oklab, ${lane(row.color)} 18%, var(--background))`, borderColor: lane(row.color) }}
        >
          <Icon className="size-3 shrink-0" aria-hidden />
          {tracked && <Cloud className="size-3 shrink-0" aria-label={t("tracked on remote")} />}
          <span className="truncate">{main.name}</span>
          <CheckBadge state={checks[main.name]} />
        </WithMenu>
      </span>
      {rest.length > 0 && (
        <MenuPrimitive.Trigger
          handle={more}
          payload={rest}
          aria-label={t("{count} more: {names}", { count: rest.length, names: rest.map((r) => r.name).join(", ") })}
          title={rest.map((r) => r.name).join("\n")}
          className="relative shrink-0 rounded-full border bg-background px-1.5 text-xs text-muted-foreground hover:text-foreground data-popup-open:text-foreground"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          +{rest.length}
        </MenuPrimitive.Trigger>
      )}
    </>
  );
}

