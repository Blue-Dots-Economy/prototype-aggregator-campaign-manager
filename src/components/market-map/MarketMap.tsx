import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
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

/** True while <html class="dark">; follows the toggle. */
function useDark() {
  const [dark, setDark] = useState(false);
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
  const [map, setMap] = useState<MlMap | null>(null);
  const [failed, setFailed] = useState(false);
  const styleUrl = dark ? STREETS.dark : STREETS.light;

  // maplibre-gl needs a browser, so it loads here and never on the server.
  useEffect(() => {
    let m: MlMap | undefined;
    let gone = false;
    import("maplibre-gl")
      .then((ml) => {
        if (gone || !box.current) return;
        ml.setWorkerUrl(workerUrl);
        m = new ml.Map({
          container: box.current,
          style: styleUrl,
          center: [77.45, 28.7],
          zoom: 9.5,
          attributionControl: { compact: true },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        m.on("error", (e) => {
          console.warn("Market map:", e.error?.message);
          // Without its worker the map never draws anything: say so instead of a blank box.
          if (/worker/i.test(e.error?.message ?? "") && !gone) setFailed(true);
        });
        m.once("load", () => !gone && setMap(m!));
      })
      .catch((e) => {
        console.error("Market map could not start", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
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
        description="This browser could not draw the map. The numbers and tables below still work."
      />
    );
  return (
    <>
      {/* maplibre sets position: relative on its own box, so the box fills a positioned wrapper. */}
      <div className="absolute inset-0">
        <div ref={box} className="h-full w-full" aria-label={`Map of ${props.view.district}`} role="region" />
      </div>
      {map ? <Layers {...props} map={map} satellite={type === "hybrid"} /> : null}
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
      <Legend view={props.view} />
    </>
  );
}

const SRC = { sat: "mm-sat", fade: "mm-fade", outline: "mm-outline", zones: "mm-zones", pick: "mm-pick" } as const;
const LAYERS = ["mm-sat", "mm-fade", "mm-outline", "mm-zones-halo", "mm-zones-line", "mm-pick-fill", "mm-pick-line"];

function Layers({ result, view, selected, onSelect, map, satellite }: Props & { map: MlMap; satellite: boolean }) {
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
    const moved = () => setMoveN((n) => n + 1);
    map.on("move", moved);
    return () => {
      map.off("move", moved);
    };
  }, [map]);

  // Cards are placed once per district and map size, after the map has been still for 250 ms. After that they
  // never move relative to their pin: not on zoom or pan, and not when the filters or the selection change.
  const [stable, setStable] = useState({ key: "", n: 0 });
  useEffect(() => {
    let t = 0;
    const settle = () => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        const c = map.getContainer();
        const key = `${view.district}|${c.clientWidth}x${c.clientHeight}`;
        setStable((s) => (s.key === key ? s : { key, n: s.n + 1 }));
      }, 250);
    };
    settle();
    map.on("moveend", settle);
    return () => {
      clearTimeout(t);
      map.off("moveend", settle);
    };
  }, [map, view.district]);

  // One card per market (name, seekers, jobs), placed by placeAll so nothing overlaps; joined to its pin by a right-angle line.
  const layout = useMemo(() => {
    const out = new Map<string, { cx: number; cy: number; cw: number; path: string }>();
    if (!stable.n) return out;
    const markets = result.markets.filter((m) => !m.isRest && m.lat != null);
    const order = [...markets].sort((a, b) => b.seekers + b.demand - (a.seekers + a.demand));
    if (!order.length) return out;
    const c = map.getContainer(),
      w = c.clientWidth,
      h = c.clientHeight;
    const items = order.map((m) => {
      const p = map.project([m.lng!, m.lat!]);
      return { id: m.market_id, name: m.market.replace(" and ", " & "), x: p.x, y: p.y };
    });
    // Things cards must not cover: the legend (bottom-left), the Map/Satellite switch (top-right), zoom buttons and credits (bottom-right).
    const blocked: Box[] = [
      { l: 0, t: h - 150, r: 250, b: h },
      { l: w - 200, t: 0, r: w, b: 60 },
      { l: w - 64, t: h - 120, r: w, b: h },
    ];
    const boxes = placeAll(items, w, h, blocked);
    for (const p of items) {
      const b = boxes.get(p.id)!;
      const path = leader(p.x, p.y, b)
        .map(([x1, y1, x2, y2], k) => `${k ? "" : `M${x1 - p.x} ${y1 - p.y} `}L${x2 - p.x} ${y2 - p.y}`)
        .join(" ");
      out.set(p.id, { cx: b.l - p.x, cy: b.t - p.y, cw: b.r - b.l, path });
    }
    return out;
    // Runs when `stable` changes (new district or map size), reading the current map and markets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stable.key, stable.n]);
  // Current numbers on the fixed positions; a market not laid out yet waits for the next settle.
  const placed = result.markets.flatMap((m) => {
    const l = layout.get(m.market_id);
    if (!l || m.lat == null) return [];
    const d = map.project([m.lng!, m.lat]);
    return [{ m, ...l, x: d.x, y: d.y }];
  });

  return createPortal(
    <div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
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
              title={`${m.market}: ${callText(m.call)}`}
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
                <span className="sr-only">, {callText(m.call)}</span>
              </b>
              <span className="flex items-center gap-1.5 font-medium tabular-nums text-muted-foreground">
                <i className="inline-block size-2 rounded-full bg-chart-4" />
                {fmtInt(m.seekers)}
                <span className="sr-only"> seekers,</span>
                <i className="ml-1 inline-block size-2 rounded-full bg-chart-1" />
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

function Legend({ view }: { view: View }) {
  const row = (cls: string, text: string) => (
    <div className="flex items-center gap-2">
      <i className={cn("inline-block size-2.5 shrink-0 rounded-full", cls)} />
      {text}
    </div>
  );
  return (
    <div className="absolute bottom-3 left-3 z-10 grid w-auto gap-1 sm:w-56 rounded-lg border bg-card p-3 text-xs text-muted-foreground shadow-sm">
      <p className="font-medium text-foreground">{ageLabel(view.age)}</p>
      {row("bg-chart-4", "Seekers in the market")}
      {row(
        "bg-chart-1",
        view.measure === "openings" ? "Openings in the market" : "Job postings in the market",
      )}
      <p className="mt-1 hidden leading-snug sm:block">
        Card edge: green = at least 2× the district's jobs per seeker, red = half or less, grey = under 30 seekers or a new hub. Click a card to open it.
      </p>
    </div>
  );
}
