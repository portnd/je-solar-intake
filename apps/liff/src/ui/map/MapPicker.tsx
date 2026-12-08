import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';

/**
 * A map with a pin fixed in the centre (ADR 0001 §7, Leaflet + OpenStreetMap per ADR 0002): the
 * customer drags the map until their roof is under the pin. Reports the centre after each move.
 */

export interface MapView {
  readonly lat: number;
  readonly lng: number;
  readonly zoom: number;
}

export interface MapPickerProps {
  /** Where the map starts. */
  readonly initial: MapView;
  /** A requested jump (e.g. "use my position"); `seq` changes for each new request. */
  readonly target: (MapView & { readonly seq: number }) | null;
  /** Called after the customer moves the map (not after programmatic jumps). */
  readonly onMove: (center: { readonly lat: number; readonly lng: number }) => void;
}

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export function MapPicker({ initial, target, onMove }: MapPickerProps): ReactNode {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const reportMove = useEffectEvent(onMove);

  useEffect(() => {
    const element = container.current;
    if (element === null) return undefined;
    const instance = L.map(element, {
      center: [initial.lat, initial.lng],
      zoom: initial.zoom,
      zoomControl: true,
      attributionControl: true,
      maxZoom: 19,
      minZoom: 5,
    });
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(instance);
    // A drag or a zoom means the customer placed the pin. Plain 'moveend' would also fire when
    // the map first sizes itself, which would accept the default centre without a choice.
    instance.on('dragend zoomend', () => {
      const center = instance.getCenter();
      reportMove({ lat: center.lat, lng: center.lng });
    });
    map.current = instance;
    // The container gets its final size after the first layout.
    const frame = requestAnimationFrame(() => {
      instance.invalidateSize();
    });
    return () => {
      cancelAnimationFrame(frame);
      instance.remove();
      map.current = null;
    };
    // The map is created once; later `initial` values are ignored on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (target === null) return;
    map.current?.setView([target.lat, target.lng], target.zoom, { animate: true });
  }, [target]);

  return (
    <div className="map">
      <div
        ref={container}
        className="map__canvas"
        role="application"
        aria-label="แผนที่ เลื่อนให้หมุดอยู่บนบ้านของคุณ"
      />
      <div className="map__pin" aria-hidden="true">
        <svg viewBox="0 0 32 44" width="36" height="50" focusable="false">
          <path
            d="M16 1C7.7 1 1 7.6 1 15.8 1 26.9 16 43 16 43s15-16.1 15-27.2C31 7.6 24.3 1 16 1z"
            className="map__pin-body"
          />
          <circle cx="16" cy="16" r="6" className="map__pin-dot" />
        </svg>
      </div>
      <div className="map__shadow" aria-hidden="true" />
    </div>
  );
}
