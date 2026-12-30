import type { Map as MapView } from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { cameraFor, pinPoints, routeLine, type LatLng, type MapPin } from '../lib/mapView';
import { useAppTheme } from '../theme';
import { loadMapLibre } from '../web/mapLibre';

// The map in a browser: the same free tiles, line and pins as on the phone (TripMap.tsx), drawn by MapLibre's web library.
// The offline helper (public/sw.js) keeps the places that were looked at.

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const mapAvailable = true;

type Props = { route?: LatLng[]; pins?: MapPin[]; style?: StyleProp<ViewStyle>; onFail?: () => void; interactive?: boolean; dashed?: boolean };

/** A trail joined from moments, not a recorded route: dots, without the white casing. */
const DASH = [0.2, 2];

const ROUTE = 'wayfare-route';
const PINS = 'wayfare-pins';
/** No map after this long (a very weak signal): the drawn route is better than a grey box. */
const PATIENCE_MS = 20_000;

export function TripMap({ route = [], pins = [], style, onFail, interactive = true, dashed = false }: Props) {
  const { colors } = useAppTheme();
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapView | null>(null);
  const line = useMemo(() => routeLine(route), [route]);
  const points = useMemo(() => pinPoints(pins), [pins]);
  const camera = useMemo(() => cameraFor([...route, ...pins]), [route, pins]);
  const shown = camera != null;
  // What the map shows when it is ready, whenever that is.
  const latest = useRef({ line, points, camera, onFail, dashed });
  latest.current = { line, points, camera, onFail, dashed };

  useEffect(() => {
    if (!shown || !box.current) return;
    let live = true;
    const container = box.current;
    const giveUp = () => {
      if (live) latest.current.onFail?.();
    };
    const patience = setTimeout(giveUp, PATIENCE_MS);
    loadMapLibre()
      .then(({ Map, AttributionControl }) => {
        const { camera: look } = latest.current;
        if (!live || !look) return;
        const m = new Map({
          container,
          style: MAP_STYLE_URL,
          ...('bounds' in look ? { bounds: look.bounds, fitBoundsOptions: { padding: 36, maxZoom: 15 } } : { center: look.center, zoom: look.zoom }),
          maxZoom: 17,
          interactive,
          // One finger scrolls the page, two move the map: the map lies in the middle of a long page.
          cooperativeGestures: interactive,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: false,
        });
        map.current = m;
        m.touchZoomRotate.disableRotation();
        m.addControl(new AttributionControl({ compact: true }), 'bottom-right');
        m.on('load', () => {
          clearTimeout(patience);
          const { line: l, points: p } = latest.current;
          m.addSource(ROUTE, { type: 'geojson', data: l ?? { type: 'FeatureCollection', features: [] } });
          const rounded = { 'line-join': 'round', 'line-cap': 'round' } as const;
          m.addLayer({ id: `${ROUTE}-casing`, type: 'line', source: ROUTE, layout: rounded, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 } });
          m.addLayer({ id: `${ROUTE}-line`, type: 'line', source: ROUTE, layout: rounded, paint: { 'line-color': colors.primary, 'line-width': 4.5 } });
          if (latest.current.dashed) {
            m.setPaintProperty(`${ROUTE}-line`, 'line-dasharray', DASH);
            m.setPaintProperty(`${ROUTE}-casing`, 'line-opacity', 0);
          }
          m.addSource(PINS, { type: 'geojson', data: p });
          m.addLayer({
            id: `${PINS}-dots`,
            type: 'circle',
            source: PINS,
            paint: {
              'circle-radius': ['get', 'r'],
              'circle-color': ['match', ['get', 'kind'], 'start', '#16a34a', 'end', colors.secondary, 'person', colors.primary, '#7c3aed'],
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2.5,
            },
          });
        });
        // Without the style there is no map at all; a single missing piece is only a gap in it.
        m.on('error', () => {
          if (!m.isStyleLoaded() && !m.getSource(PINS)) giveUp();
        });
      })
      .catch(giveUp);
    return () => {
      live = false;
      clearTimeout(patience);
      map.current?.remove();
      map.current = null;
    };
  }, [shown, interactive, colors]);

  // New points while it is open (a route being recorded, someone on the way): only what changed is drawn again.
  useEffect(() => {
    const m = map.current;
    const routeSource = m?.getSource(ROUTE) as { setData?: (d: unknown) => void } | undefined;
    const pinSource = m?.getSource(PINS) as { setData?: (d: unknown) => void } | undefined;
    routeSource?.setData?.(line ?? { type: 'FeatureCollection', features: [] });
    pinSource?.setData?.(points);
  }, [line, points]);

  // A recording that starts turns the trail into the route: solid again.
  useEffect(() => {
    const m = map.current;
    try {
      if (!m?.getLayer(`${ROUTE}-line`)) return;
      m.setPaintProperty(`${ROUTE}-line`, 'line-dasharray', dashed ? DASH : undefined);
      m.setPaintProperty(`${ROUTE}-casing`, 'line-opacity', dashed ? 0 : 0.9);
    } catch {
      // the map's style isn't ready yet: the load handler draws it as it should be
    }
  }, [dashed]);

  if (!shown) return null;
  return (
    <View style={[{ overflow: 'hidden' }, style]} accessibilityLabel="Map">
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
    </View>
  );
}
