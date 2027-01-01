/// <reference types="google.maps" />
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { APIProvider, Map as GMap, useMap } from "@vis.gl/react-google-maps";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import * as turf from "@turf/turf";
import { Map as MapIcon } from "lucide-react";
import { Segmented } from "./ui";
import { EmptyState } from "./ui";
import { cn } from "@/lib/utils";
import { ageLabel, fmtInt } from "./lib/logic";
import { zonesFor } from "./lib/zones";
import { widen } from "./lib/widen";
import { tokenColour } from "./lib/colours";
import type { DistrictResult, View } from "./lib/logic";
import { CENTRES, OUTLINES } from "./markets";
import { callText, callTone, demandWord } from "./view";
import { CARD_H, leader, placeAll, type Box } from "./lib/place";

const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

// The normal Google map (as in KYD), with shop and transit icons hidden so the market cards stand out.
// Labels are English (language="en" on APIProvider). Works without a map ID, so cards are drawn in an OverlayView.
const STYLE: google.maps.MapTypeStyle[] = [
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
];

// Dark-theme map: Google's night palette from the dark tokens (read while the dark theme is on).
const darkStyle = (): google.maps.MapTypeStyle[] => [
  { elementType: "geometry", stylers: [{ color: tokenColour("--muted", "#1a2238") }] },
  {
    elementType: "labels.text.fill",
    stylers: [{ color: tokenColour("--muted-foreground", "#9aa6c4") }],
  },
  {
    elementType: "labels.text.stroke",
    stylers: [{ color: tokenColour("--background", "#0e1424") }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: tokenColour("--border", "#2a3558") }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: tokenColour("--background", "#0b1020") }],
  },
  {
    featureType: "administrative",
    elementType: "geometry.stroke",
    stylers: [{ color: tokenColour("--input", "#3a4668") }],
  },
];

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
const toPaths = (g: Geom) =>
  (g.geometry.type === "Polygon" ? [g.geometry.coordinates] : g.geometry.coordinates).flatMap(
    (poly) => poly.map((ring) => ring.map(([lng, lat]) => ({ lat, lng }))),
  );

type LL = { lat: number; lng: number };

interface Props {
  result: DistrictResult;
  view: View;
  /** Market to highlight (its area lights up, the others fade); "" for none. */
  selected: string;
  onSelect: (id: string) => void;
}

/** Google map of the district: one card per market (seekers, jobs), coloured by its call. */
export function MarketMap(props: Props) {
  const [type, setType] = useState<"roadmap" | "hybrid">("roadmap");
  const dark = useDark();
  const styles = useMemo(() => (dark ? [...darkStyle(), ...STYLE] : STYLE), [dark]);
  if (!KEY) {
    return (
      <EmptyState
        icon={MapIcon}
        title="Map not set up"
        description="The map is not available right now. The tables below still work."
      />
    );
  }
  return (
    <APIProvider apiKey={KEY} language="en">
      <GMap
        mapTypeId={type}
        styles={type === "roadmap" ? styles : STYLE}
        defaultCenter={{ lat: 28.7, lng: 77.45 }}
        defaultZoom={10}
        isFractionalZoomEnabled
        gestureHandling="cooperative"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
        style={{ width: "100%", height: "100%" }}
      >
        <Layers {...props} />
      </GMap>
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
    </APIProvider>
  );
}

// An overlay pane React can portal into, plus the projection to place things on it. Redraws on every zoom.
function useOverlay(map: google.maps.Map | null) {
  const [ov, setOv] = useState<{
    el: HTMLElement;
    proj: google.maps.MapCanvasProjection;
    n: number;
  } | null>(null);
  useEffect(() => {
    if (!map) return;
    const o = new google.maps.OverlayView();
    const el = document.createElement("div");
    google.maps.OverlayView.preventMapHitsAndGesturesFrom(el);
    o.onAdd = () => o.getPanes()!.overlayMouseTarget.appendChild(el);
    o.draw = () => setOv((p) => ({ el, proj: o.getProjection(), n: (p?.n ?? 0) + 1 }));
    o.onRemove = () => el.remove();
    o.setMap(map);
    return () => o.setMap(null);
  }, [map]);
  return ov;
}

function Layers({ result, view, selected, onSelect }: Props) {
  const map = useMap();
  const ov = useOverlay(map);
  const dark = useDark(); // token colours are read when shapes are drawn, so redraw on a theme change
  const outline = OUTLINES.features.find((f) => f.properties.district === view.district);
  const select = useRef(onSelect);
  select.current = onSelect;

  // Fit to the district outline whenever the district changes.
  useEffect(() => {
    if (!map || !outline) return;
    const b = new google.maps.LatLngBounds();
    toPaths(outline)
      .flat()
      .forEach((p) => b.extend(p));
    // Refit when the map box changes size too (phone layout settles after the first fit).
    // Leave some room around the district so cards can also sit in the faded area outside it.
    // Google measures its own box a moment after ours changes, so a fit made straight from the observer
    // used the old, smaller size (district zoomed out and off to one side). Tell it to re-measure, then fit.
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        google.maps.event.trigger(map, "resize");
        map.fitBounds(
          b,
          map.getDiv().clientWidth >= 760 ? { top: 60, bottom: 40, left: 110, right: 110 } : 16,
        );
      });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(map.getDiv());
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [map, outline]);

  // Our district stays at full colour; everything outside it is faded (a big box with the district cut out),
  // and the district gets a dark border. A click on the map (not a card) clears the selection.
  useEffect(() => {
    if (!map || !outline) return;
    const [w, so, e, n] = turf.bbox(outline);
    const pad = 3;
    const frame = [
      { lat: n + pad, lng: w - pad },
      { lat: n + pad, lng: e + pad },
      { lat: so - pad, lng: e + pad },
      { lat: so - pad, lng: w - pad },
    ];
    // A hole only cuts out if it winds opposite to the frame (frame is clockwise, so holes must be counter-clockwise).
    const ccw = (r: LL[]) =>
      r.reduce((a, p, i) => {
        const q = r[(i + 1) % r.length];
        return a + (p.lng * q.lat - q.lng * p.lat);
      }, 0) > 0;
    const holes = (
      outline.geometry.type === "Polygon"
        ? [outline.geometry.coordinates]
        : outline.geometry.coordinates
    )
      .map((poly) => poly[0].map(([lng, lat]) => ({ lat, lng })))
      .map((r) => (ccw(r) ? r : r.reverse()));
    const shapes = [
      new google.maps.Polygon({
        map,
        paths: [frame, ...holes],
        clickable: false,
        strokeOpacity: 0,
        fillColor: tokenColour("--card", "white"),
        fillOpacity: 0.6,
        zIndex: 0,
      }),
      new google.maps.Polygon({
        map,
        paths: toPaths(outline),
        clickable: false,
        strokeColor: tokenColour("--brand-navy", "navy"),
        strokeOpacity: 0.9,
        strokeWeight: 2.5,
        fillOpacity: 0,
        zIndex: 1,
      }),
    ];
    const clear = map.addListener("click", () => select.current(""));
    return () => {
      shapes.forEach((x) => x.setMap(null));
      clear.remove();
    };
  }, [map, outline, dark]);

  // The chosen market's own area lights up (drawn from the same centres the counts use; borders can differ by a few hundred metres).
  const zones = useMemo(() => zonesFor(view.district, CENTRES, OUTLINES), [view.district]);

  // One border around the whole group of market areas, none between neighbours (white under navy, so it reads on the
  // satellite view too). Each area is widened by 10 m before joining, so hairline gaps between cells do not show.
  useEffect(() => {
    if (!map || !zones.length) return;
    const joined = turf.union(turf.featureCollection(zones.map((z) => widen(z, 10))));
    if (!joined) return;
    const base = { map, paths: toPaths(joined as Geom), clickable: false, fillOpacity: 0 };
    const shapes = [
      new google.maps.Polygon({
        ...base,
        strokeColor: tokenColour("--card", "white"),
        strokeOpacity: 0.85,
        strokeWeight: 4,
        zIndex: 1,
      }),
      new google.maps.Polygon({
        ...base,
        strokeColor: tokenColour("--brand-navy", "navy"),
        strokeOpacity: 0.9,
        strokeWeight: 2,
        zIndex: 1,
      }),
    ];
    return () => shapes.forEach((x) => x.setMap(null));
  }, [map, zones, dark]);
  useEffect(() => {
    const z = zones.find((x) => x.properties.market_id === selected);
    if (!map || !z) return;
    const area = new google.maps.Polygon({
      map,
      paths: toPaths(z),
      clickable: false,
      strokeColor: tokenColour("--primary", "blue"),
      strokeOpacity: 1,
      strokeWeight: 3,
      fillColor: tokenColour("--primary", "blue"),
      fillOpacity: 0.18,
      zIndex: 2,
    });
    return () => area.setMap(null);
  }, [map, zones, selected, dark]);

  // Cards are placed once per district and map size, after the map has been still for 250 ms. After that they
  // never move relative to their pin: not on zoom or pan, and not when the filters or the selection change.
  const [stable, setStable] = useState({ key: "", n: 0 });
  const drawN = ov?.n ?? 0;
  useEffect(() => {
    if (!map || !drawN) return;
    const t = setTimeout(() => {
      const div = map.getDiv();
      const key = `${view.district}|${div.clientWidth}x${div.clientHeight}`;
      setStable((s) => (s.key === key ? s : { key, n: drawN }));
    }, 250);
    return () => clearTimeout(t);
  }, [map, drawN, view.district]);

  // One card per market (name, seekers, jobs), placed by placeAll so nothing overlaps; joined to its pin by a right-angle line.
  const layout = useMemo(() => {
    const out = new Map<string, { cx: number; cy: number; cw: number; path: string }>();
    if (!ov || !map || !stable.n) return out;
    const markets = result.markets.filter((m) => !m.isRest && m.lat != null);
    const order = [...markets].sort((a, b) => b.seekers + b.demand - (a.seekers + a.demand));
    if (!order.length) return out;
    const div = map.getDiv(),
      w = div.clientWidth,
      h = div.clientHeight;
    const items = order.map((m) => {
      const c = ov.proj.fromLatLngToContainerPixel(new google.maps.LatLng(m.lat!, m.lng!))!;
      return { id: m.market_id, name: m.market.replace(" and ", " & "), x: c.x, y: c.y };
    });
    // Things cards must not cover: the legend (bottom-left), the Map/Satellite switch (top-right), zoom buttons (bottom-right).
    const blocked: Box[] = [
      { l: 0, t: h - 136, r: 250, b: h },
      { l: w - 200, t: 0, r: w, b: 60 },
      { l: w - 64, t: h - 120, r: w, b: h },
    ];
    const boxes = placeAll(items, w, h, blocked);
    for (const p of items) {
      const b = boxes.get(p.id)!;
      const path = leader(p.x, p.y, b)
        .map(
          ([x1, y1, x2, y2], k) =>
            `${k ? "" : `M${x1 - p.x} ${y1 - p.y} `}L${x2 - p.x} ${y2 - p.y}`,
        )
        .join(" ");
      out.set(p.id, { cx: b.l - p.x, cy: b.t - p.y, cw: b.r - b.l, path });
    }
    return out;
    // Runs when `stable` changes (new district or map size), reading the current ov, map and markets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stable.key, stable.n, !!ov]);
  // Current numbers on the fixed positions; a market not laid out yet waits for the next settle.
  const placed = ov
    ? result.markets.flatMap((m) => {
        const l = layout.get(m.market_id);
        if (!l || m.lat == null) return [];
        const d = ov.proj.fromLatLngToDivPixel(new google.maps.LatLng(m.lat, m.lng!))!;
        return [{ m, ...l, x: d.x, y: d.y }];
      })
    : [];

  return (
    <>
      {ov &&
        createPortal(
          <>
            {placed.map(({ m, x, y, cx, cy, cw, path }) => {
              const on = m.market_id === selected;
              const tone = callTone(m.call);
              return (
                <div
                  key={m.market_id}
                  className="absolute size-0"
                  style={{ left: x, top: y, zIndex: on ? 1000 : 100 }}
                >
                  {/* Right-angle path from the pin to its card (90° turns only). */}
                  <svg
                    className={cn(
                      "pointer-events-none absolute left-0 top-0 overflow-visible",
                      selected && !on && "opacity-40",
                    )}
                    width="1"
                    height="1"
                    aria-hidden
                  >
                    {/* White outline under the navy line so it reads on satellite imagery too. */}
                    <path
                      d={path}
                      className="fill-none stroke-card"
                      strokeWidth={5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={path}
                      className="fill-none stroke-brand-navy"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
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
                      "absolute grid content-center gap-0.5 overflow-hidden whitespace-nowrap rounded-lg border border-l-4 bg-card px-2.5 text-left text-xs shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-ring",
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
          </>,
          ov.el,
        )}
    </>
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
