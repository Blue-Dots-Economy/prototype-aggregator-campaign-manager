import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./market-map.css";
// The worker ships as its own file; maplibre looks for it next to its own module, which a bundler moves.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import * as turf from "@turf/turf";
import { Map as MapIcon } from "lucide-react";
import { Segmented } from "./ui";
import { EmptyState } from "./ui";
import { cn } from "@/lib/utils";
import { ageLabel, fmtInt } from "./lib/logic";
import { zonesFor } from "./lib/zones";
import { widen } from "./lib/widen";
import type { DistrictResult, View } from "./lib/logic";
import { CENTRES, OUTLINES } from "./markets";
import { callText, callTone, demandWord } from "./view";
import { CARD_H, leader, placeAll, type Box } from "./lib/place";

// Free map tiles, no key: OpenFreeMap (OpenStreetMap data) for streets, Esri World Imagery for satellite.
const STREETS = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const SATELLITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SAT_CREDIT = "Imagery © Esri, Maxar, Earthstar Geographics";

/** A CSS colour token as rgb(), which the map can read (the tokens are oklch). */
function tokenRgb(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!v) return fallback;
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return fallback;
  c.fillStyle = fallback;
  c.fillStyle = v;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

/** True while <html class="dark">; follows the toggle. Starts from the page, so a dark page never loads the light map first. */
function useDark() {
  const [dark, setDark] = useState(() => typeof document !== "undefined" && document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

type Geom = Feature<Polygon | MultiPolygon>;
const outerRings = (g: Geom) =>
  (g.geometry.type === "Polygon" ? [g.geometry.coordinates] : g.geometry.coordinates).map((poly) => poly[0]);

interface Props {
  result: DistrictResult;
  view: View;
  /** Market to highlight (its area lights up, the others fade); "" for none. */
  selected: string;
  onSelect: (id: string) => void;
}

/** Map of the district (MapLibre, free tiles): one card per market (seekers, jobs), coloured by its call. */
export function MarketMap(props: Props) {
  const [type, setType] = useState<"roadmap" | "hybrid">("roadmap");
  const dark = useDark();
  const box = useRef<HTMLDivElement>(null);
  const legend = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [failed, setFailed] = useState(false);
  const styleUrl = dark ? STREETS.dark : STREETS.light;

  // maplibre-gl needs a browser, so it loads here and never on the server.
  useEffect(() => {
    let m: MlMap | undefined;
    let gone = false;
    // A map whose style never arrives (map server blocked, offline) would stay a blank box: say so after 30 s.
    // Once the style is in, slow tiles are fine.
    let styled = false;
    const fail = () => {
      if (gone) return;
      setFailed(true);
      m?.remove(); // frees the drawing context straight away
      m = undefined;
    };
    const slow = window.setTimeout(() => !styled && fail(), 30_000);
    import("maplibre-gl")
      .then((ml) => {
        if (gone || !box.current) return;
        ml.setWorkerUrl(workerUrl);
        m = new ml.Map({
          container: box.current,
          style: styleUrl,
          center: [77.45, 28.7],
          zoom: 9.5,
          // Credits always showing (OpenStreetMap and Esri ask for it); the cards keep clear of them.
          attributionControl: { compact: false },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        m.on("error", (e) => {
          console.warn("Market map:", e.error?.message);
          // No worker, or no style before it loaded: nothing will ever show, so say so instead of a blank box.
          // A failed tile, sprite or font (it names a source or tile) is never fatal.
          const part = "sourceId" in e || "tile" in e;
          if (/worker/i.test(e.error?.message ?? "") || (!styled && !part)) fail();
        });
        m.once("style.load", () => {
          styled = true;
        });
        m.once("load", () => {
          if (!gone && m) setMap(m);
        });
      })
      .catch((e) => {
        console.error("Market map could not start", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      clearTimeout(slow);
      m?.remove();
      setMap(null);
    };
    // The style follows the theme below without a new map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Theme switch: a full reload (not a diff), so "style.load" fires and Layers draws its shapes again.
  const shownStyle = useRef(styleUrl);
  useEffect(() => {
    if (!map || shownStyle.current === styleUrl) return;
    shownStyle.current = styleUrl;
    map.setStyle(styleUrl, { diff: false });
  }, [map, styleUrl]);

  if (failed)
    return (
      <EmptyState
        icon={MapIcon}
        title="The map could not load"
        description="The map could not be drawn here (no connection to the map tiles, or the browser cannot draw it). The numbers and tables still work."
      />
    );
  return (
    <>
      {/* maplibre sets position: relative on its own box, so the box fills a positioned wrapper. */}
      <div className="market-map absolute inset-0">
        <div ref={box} className="h-full w-full" aria-label={`Map of ${props.view.district}`} role="region" />
      </div>
      {map ? <Layers {...props} map={map} satellite={type === "hybrid"} legend={legend} /> : null}
      <div className="absolute right-3 top-3 z-10 rounded-lg bg-card shadow-sm">
        <Segmented
          label="Map type"
          value={type}
          onChange={setType}
          options={[
            ["roadmap", "Map"],
            ["hybrid", "Satellite"],
          ]}
        />
      </div>
      <Legend view={props.view} box={legend} />
    </>
  );
}

const SRC = { sat: "mm-sat", fade: "mm-fade", outline: "mm-outline", zones: "mm-zones", pick: "mm-pick" } as const;
const LAYERS = ["mm-sat", "mm-fade", "mm-outline", "mm-zones-halo", "mm-zones-line", "mm-pick-fill", "mm-pick-line"];

function Layers({
  result,
  view,
  selected,
  onSelect,
  map,
  satellite,
  legend,
}: Props & { map: MlMap; satellite: boolean; legend: RefObject<HTMLDivElement | null> }) {
  const dark = useDark(); // token colours are read when layers are drawn, so redraw on a theme change
  const outline = OUTLINES.features.find((f) => f.properties.district === view.district) as Geom | undefined;
  const select = useRef(onSelect);
  select.current = onSelect;
  // Bumps on every style load (theme switch), so our layers are drawn again on the new style.
  const [styleN, setStyleN] = useState(0);
  useEffect(() => {
    const bump = () => setStyleN((n) => n + 1);
    map.on("style.load", bump);
    return () => {
      map.off("style.load", bump);
    };
  }, [map]);

  // Fit to the district outline whenever the district or the map box changes.
  useEffect(() => {
    if (!outline) return;
    const [w, s, e, n] = turf.bbox(outline);
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        map.resize();
        const wide = map.getContainer().clientWidth >= 760;
        map.fitBounds([[w, s], [e, n]], { padding: wide ? { top: 60, bottom: 40, left: 110, right: 110 } : 16, animate: false });
      });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(map.getContainer());
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [map, outline]);

  // A click on the map (not a card) clears the selection.
  useEffect(() => {
    const clear = () => select.current("");
    map.on("click", clear);
    return () => {
      map.off("click", clear);
    };
  }, [map]);

  // The chosen market's own area lights up (drawn from the same centres the counts use; borders can differ by a few hundred metres).
  const zones = useMemo(() => zonesFor(view.district, CENTRES, OUTLINES), [view.district]);
  // One border around the whole group of market areas, none between neighbours. Each area is widened by 10 m
  // before joining, so hairline gaps between cells do not show.
  const joined = useMemo(
    () => (zones.length ? turf.union(turf.featureCollection(zones.map((z) => widen(z, 10)))) : null),
    [zones],
  );

  // Satellite under the labels, the faded outside, the district border, the market areas' border and the picked area.
  useEffect(() => {
    // Only wait for the style's JSON ("style.load" bumps styleN), not for tiles: isStyleLoaded() stays false while tiles load.
    if (!outline || !map.getStyle()) return;
    const draw = () => {
    const navy = tokenRgb("--brand-navy", "#283571");
    const card = tokenRgb("--card", "#ffffff");
    const primary = tokenRgb("--primary", "#1f6f66");
    const firstLabel = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    const [w, s, e, n] = turf.bbox(outline);
    const pad = 3;
    const fade: Feature<Polygon> = {
      type: "Feature",
      properties: {},
      geometry: { type: "Polygon", coordinates: [[[w - pad, n + pad], [e + pad, n + pad], [e + pad, s - pad], [w - pad, s - pad], [w - pad, n + pad]], ...outerRings(outline)] },
    };
    const pick = zones.find((z) => z.properties.market_id === selected);
    const empty = { type: "FeatureCollection" as const, features: [] };
    const put = (id: string, data: unknown) => {
      const src = map.getSource(id) as GeoJSONSource | undefined;
      if (src) src.setData(data as Parameters<GeoJSONSource["setData"]>[0]);
      else map.addSource(id, { type: "geojson", data: data as Parameters<GeoJSONSource["setData"]>[0] });
    };
    for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
    if (satellite) {
      if (!map.getSource(SRC.sat)) map.addSource(SRC.sat, { type: "raster", tiles: [SATELLITE], tileSize: 256, maxzoom: 19, attribution: SAT_CREDIT });
      map.addLayer({ id: "mm-sat", type: "raster", source: SRC.sat }, firstLabel);
    }
    put(SRC.fade, fade);
    put(SRC.outline, outline);
    put(SRC.zones, joined ?? empty);
    put(SRC.pick, pick ?? empty);
    map.addLayer({ id: "mm-fade", type: "fill", source: SRC.fade, paint: { "fill-color": card, "fill-opacity": 0.6 } });
    map.addLayer({ id: "mm-outline", type: "line", source: SRC.outline, paint: { "line-color": navy, "line-width": 2.5, "line-opacity": 0.9 } });
    map.addLayer({ id: "mm-zones-halo", type: "line", source: SRC.zones, paint: { "line-color": card, "line-width": 4, "line-opacity": 0.85 } });
    map.addLayer({ id: "mm-zones-line", type: "line", source: SRC.zones, paint: { "line-color": navy, "line-width": 2, "line-opacity": 0.9 } });
    map.addLayer({ id: "mm-pick-fill", type: "fill", source: SRC.pick, paint: { "fill-color": primary, "fill-opacity": 0.18 } });
    map.addLayer({ id: "mm-pick-line", type: "line", source: SRC.pick, paint: { "line-color": primary, "line-width": 3 } });
    }
    try {
      draw();
    } catch (e) {
      // A new style is still parsing; its "style.load" runs this again.
      console.debug("Market map layers wait for the style", e);
    }
  }, [map, outline, zones, joined, selected, satellite, dark, styleN]);

  // Redraw the cards as the map moves: they follow their pins.
  const [, setMoveN] = useState(0);
  useEffect(() => {
    // Rendered in the same frame as the map, so cards and lines do not trail their pins while panning.
    const moved = () => flushSync(() => setMoveN((n) => n + 1));
    map.on("move", moved);
    return () => {
      map.off("move", moved);
    };
  }, [map]);

  // Cards are placed again, 250 ms after the map stops, when the district, map size, zoom, chosen market, map type
  // (the credits change), the pins in view or the view change. During a drag and when the filters change they keep
  // their place relative to their pin. While a zoom runs the cards hide.
  const [stable, setStable] = useState({ key: "", n: 0 });
  const [zooming, setZooming] = useState(false);
  const markets = useRef(result.markets);
  markets.current = result.markets;
  useEffect(() => {
    let t = 0;
    const settle = () => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        const c = map.getContainer(),
          w = c.clientWidth,
          h = c.clientHeight;
        const inView = markets.current
          .filter((m) => {
            if (m.isRest || m.lat == null) return false;
            const p = map.project([m.lng!, m.lat]);
            return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
          })
          .map((m) => m.market_id)
          .join(",");
        // Any pan places them again too, so no card hangs off the edge or under a control after a drag.
        const anchor = map.project([77.45, 28.7]); // any fixed point: it moves on screen exactly as far as the map
        const pan = `${Math.round(anchor.x)},${Math.round(anchor.y)}`;
        const key = `${view.district}|${w}x${h}|${map.getZoom().toFixed(2)}|${selected}|${satellite}|${inView}|${pan}`;
        setStable((s) => (s.key === key ? s : { key, n: s.n + 1 }));
        setZooming(false);
      }, 250);
    };
    const zoomStart = () => setZooming(true);
    settle();
    map.on("moveend", settle);
    map.on("zoomstart", zoomStart);
    return () => {
      clearTimeout(t);
      map.off("moveend", settle);
      map.off("zoomstart", zoomStart);
    };
  }, [map, view.district, selected, satellite]);

  // One card per market (name, seekers, jobs), placed by placeAll so nothing overlaps; joined to its pin by a right-angle line.
  const { layout, tried, hidden } = useMemo(() => {
    const out = new Map<string, { cx: number; cy: number; cw: number; path: string }>();
    const tried = new Set<string>();
    let hidden = 0;
    if (!stable.n) return { layout: out, tried, hidden };
    const c = map.getContainer(),
      w = c.clientWidth,
      h = c.clientHeight;
    // Only markets whose pin is in view get a card (zoomed in, the others are off the map). The market the page
    // is about goes first, so it always gets its card; then the biggest.
    const items = result.markets
      .filter((m) => !m.isRest && m.lat != null)
      .sort((a, b) => Number(b.market_id === selected) - Number(a.market_id === selected) || b.seekers + b.demand - (a.seekers + a.demand))
      .map((m) => {
        const p = map.project([m.lng!, m.lat!]);
        return { id: m.market_id, name: m.market.replace(" and ", " & "), x: p.x, y: p.y };
      })
      .filter((p) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h);
    if (!items.length) return { layout: out, tried, hidden };
    // Things cards must not cover, as drawn: the legend (bottom-left), the Map/Satellite switch (top-right), the
    // zoom buttons (bottom-right), the map credits (bottom, they wrap when narrow) and the note's corner (top-left).
    const phone = w < 640;
    const at = c.getBoundingClientRect();
    const rel = (el: Element | null | undefined): Box | null => {
      const b = el?.getBoundingClientRect();
      return b && b.width ? { l: b.left - at.left, t: b.top - at.top, r: b.right - at.left, b: b.bottom - at.top } : null;
    };
    const credits = rel(c.querySelector(".maplibregl-ctrl-attrib"));
    const opaque: Box[] = [
      rel(legend.current) ?? { l: 0, t: h - 200, r: 250, b: h },
      { l: w - 200, t: 0, r: w, b: phone ? 64 : 56 },
      { l: w - (phone ? 64 : 48), t: h - (phone ? 170 : 120), r: w, b: h },
      { l: 0, t: 0, r: phone ? w * 0.42 : 240, b: phone ? 128 : 64 },
    ];
    const blocked: Box[] = [
      ...opaque,
      { l: 0, t: h - (phone ? 56 : 28), r: w, b: h },
      ...(credits ? [{ ...credits, l: Math.min(credits.l, w - 64) }] : []),
    ];
    // A pin hidden under the legend, the switch or the zoom buttons gets no card, only its dot (which follows the
    // map, so it shows as soon as a pan brings it out). The market the page is about always gets a card.
    const under = (p: { x: number; y: number }) => opaque.slice(0, 3).some((z) => p.x >= z.l && p.x <= z.r && p.y >= z.t && p.y <= z.b);
    const covered = new Set(items.filter((p) => p.id !== selected && under(p)).map((p) => p.id));
    for (const p of items) if (!covered.has(p.id)) tried.add(p.id);
    hidden = covered.size;
    // Covered pins get no card, but lines still keep off them.
    const boxes = placeAll(items, w, h, blocked, selected || undefined, covered);
    for (const p of items) {
      const b = boxes.get(p.id);
      if (!b) continue; // no room for this card at this size: its pin stays, and the note says so
      const path = leader(p.x, p.y, b)
        .map(([x1, y1, x2, y2], k) => `${k ? "" : `M${x1 - p.x} ${y1 - p.y} `}L${x2 - p.x} ${y2 - p.y}`)
        .join(" ");
      out.set(p.id, { cx: b.l - p.x, cy: b.t - p.y, cw: b.r - b.l, path });
    }
    return { layout: out, tried, hidden };
    // Runs when `stable` changes (see above), reading the current map, markets and selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stable.key, stable.n]);
  // Current numbers on the fixed positions; a market not laid out yet waits for the next settle.
  const placed = result.markets.flatMap((m) => {
    const l = layout.get(m.market_id);
    if (!l || m.lat == null) return [];
    const d = map.project([m.lng!, m.lat]);
    return [{ m, ...l, x: d.x, y: d.y }];
  });
  // Markets in view with no card: their dot follows the map (so a pan brings a covered one out at once), and it can
  // be clicked. The note counts only the ones not hidden under a control.
  const dots = result.markets.filter((m) => !m.isRest && m.lat != null && !layout.has(m.market_id));
  const left = dots.filter((m) => tried.has(m.market_id));
  // No jobs in the district for these filters: there is no call to show, so the cards do not name one.
  const noRate = result.demand === 0;

  return createPortal(
    <div className={cn("pointer-events-none absolute inset-0 z-[1] overflow-hidden transition-opacity", zooming && "opacity-0")}>
      {(left.length > 0 || hidden > 0) && (
        <p className="absolute left-3 top-3 max-w-[38%] rounded-md bg-card/95 px-2 py-1 text-xs text-muted-foreground shadow-sm sm:max-w-56">
          {left.length > 0 && (
            <>
              {left.length === 1 ? "1 market has" : `${left.length} markets have`} no room for a card. Select{" "}
              {left.length === 1 ? "its pin" : "a pin"} to open it.{" "}
            </>
          )}
          {hidden > 0 && `${hidden === 1 ? "1 market is" : `${hidden} markets are`} under the legend or buttons: drag the map to see ${hidden === 1 ? "it" : "them"}.`}
        </p>
      )}
      {dots.map((m) => {
        const d = map.project([m.lng!, m.lat!]);
        return (
          <button
            key={m.market_id}
            type="button"
            title={m.market}
            aria-label={`${m.market}: ${fmtInt(m.seekers)} seekers, ${fmtInt(m.demand)} ${demandWord(view)}`}
            // A 12 px dot with a 44 px tap area around it.
            className={cn(
              "pointer-events-auto absolute -ml-1.5 -mt-1.5 size-3 rounded-full border-2 border-card bg-brand-navy shadow after:absolute after:-inset-4 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring",
              selected && m.market_id !== selected && "opacity-40",
            )}
            style={{ left: d.x, top: d.y }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(m.market_id);
            }}
          />
        );
      })}
      {placed.map(({ m, x, y, cx, cy, cw, path }) => {
        const on = m.market_id === selected;
        const tone = callTone(m.call);
        return (
          <div key={m.market_id} className="absolute size-0" style={{ left: x, top: y, zIndex: on ? 1000 : 100 }}>
            {/* Right-angle path from the pin to its card (90° turns only). */}
            <svg
              className={cn("pointer-events-none absolute left-0 top-0 overflow-visible", selected && !on && "opacity-40")}
              width="1"
              height="1"
              aria-hidden
            >
              {/* White outline under the navy line so it reads on satellite imagery too. */}
              <path d={path} className="fill-none stroke-card" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
              <path d={path} className="fill-none stroke-brand-navy" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            <span
              className={cn(
                "pointer-events-none absolute -left-1.5 -top-1.5 size-3 rounded-full border-2 border-card bg-brand-navy shadow",
                selected && !on && "opacity-40",
              )}
            />
            <button
              type="button"
              title={noRate ? m.market : `${m.market}: ${callText(m.call)}`}
              className={cn(
                "pointer-events-auto absolute grid content-center gap-0.5 overflow-hidden whitespace-nowrap rounded-lg border border-l-4 bg-card px-2.5 text-left text-xs shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-ring",
                tone === "success" && "border-l-emerald-600 dark:border-l-emerald-400",
                tone === "danger" && "border-l-red-600 dark:border-l-red-400",
                tone === "neutral" && "border-l-muted-foreground",
                on && "ring-2 ring-primary",
                selected && !on && "bg-muted shadow-none",
              )}
              style={{ left: cx, top: cy, width: cw, height: CARD_H }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(m.market_id);
              }}
            >
              <b className="font-semibold text-brand-navy">
                {m.market.replace(" and ", " & ")}
                {noRate ? null : <span className="sr-only">, {callText(m.call)}</span>}
              </b>
              <span className="flex items-center gap-1.5 font-medium tabular-nums text-muted-foreground">
                <i className="inline-block size-2 rounded-full bg-[var(--brand-dot)]" />
                {fmtInt(m.seekers)}
                <span className="sr-only"> seekers,</span>
                <i className="ml-1 inline-block size-2 rounded-full bg-amber-500 dark:bg-amber-400" />
                {fmtInt(m.demand)}
                <span className="sr-only"> {demandWord(view)}</span>
              </span>
            </button>
          </div>
        );
      })}
    </div>,
    map.getContainer(),
  );
}

// Seekers blue and jobs amber (fixed, not a chart token: those change with the pilot theme): neither is the green
// or red that marks a card's call.
function Legend({ view, box }: { view: View; box: RefObject<HTMLDivElement | null> }) {
  const row = (cls: string, text: string) => (
    <div className="flex items-center gap-2">
      <i className={cn("inline-block size-2.5 shrink-0 rounded-full", cls)} />
      {text}
    </div>
  );
  return (
    // Sits above the map credits (bottom strip), so both stay readable.
    <div
      ref={box}
      className="absolute bottom-16 left-3 z-10 grid w-auto gap-1 rounded-lg border bg-card p-3 text-xs text-muted-foreground shadow-sm sm:bottom-12 sm:w-56"
    >
      <p className="font-medium text-foreground">{ageLabel(view.age)}</p>
      {row("bg-[var(--brand-dot)]", "Seekers in the market")}
      {row(
        "bg-amber-500 dark:bg-amber-400",
        view.measure === "openings" ? "Openings in the market" : "Job postings in the market",
      )}
      <p className="mt-1 hidden leading-snug sm:block">
        Card edge: green = at least 2× the district's jobs per seeker, red = half or less, grey = near the district
        rate, under 30 seekers, or a new hub. Click a card to open it.
      </p>
    </div>
  );
}
