import { MAX_ADDRESS_NOTE_CHARS, parseLocation } from '@je-solar/domain/contract';
import { lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { roundCoordinate } from '../../domain/draft.ts';
import type { LocatePosition } from '../../infrastructure/geolocation.ts';
import { Button, FieldError, StepActions, TextAreaField } from '../components/controls.tsx';
import { LocateIcon } from '../components/icons.tsx';
import { Screen } from '../components/Layout.tsx';
import type { Basemap } from '../map/basemaps.ts';
import type { MapView } from '../map/MapPicker.tsx';
import type { StepProps } from './step-props.ts';

/**
 * Leaflet is a third of the page's script and only this step needs it, so it loads on its own;
 * `preloadMap()` starts the download while the customer reads the consent screen.
 */
const loadMap = () => import('../map/MapPicker.tsx');
const MapPicker = lazy(async () => ({ default: (await loadMap()).MapPicker }));

export function preloadMap(): void {
  void loadMap().catch(() => undefined);
}

/** Lampang town, JE's home area, when the customer has not placed the pin yet. */
export const DEFAULT_VIEW: MapView = { lat: 18.2888, lng: 99.493, zoom: 13 };
const HOUSE_ZOOM = 18;

type LocateState =
  | { readonly status: 'idle' }
  | { readonly status: 'locating' }
  | { readonly status: 'message'; readonly text: string };

export const LOCATE_MESSAGES = {
  denied: 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เลื่อนแผนที่ไปที่บ้านของคุณได้เลย',
  unavailable: 'หาตำแหน่งปัจจุบันไม่สำเร็จ เลื่อนแผนที่ไปที่บ้านของคุณได้เลย',
  unsupported: 'อุปกรณ์นี้ใช้ตำแหน่งปัจจุบันไม่ได้ เลื่อนแผนที่ไปที่บ้านของคุณได้เลย',
  outside: 'ตำแหน่งปัจจุบันอยู่นอกประเทศไทย กรุณาเลื่อนแผนที่ไปที่บ้านของคุณ',
} as const;

/** Step 2: the house pin, by dragging the map or from the phone's position. */
export function LocationStep({
  config,
  draft,
  errors,
  progress,
  update,
  next,
  back,
  locate,
  basemaps,
}: StepProps & {
  readonly locate: LocatePosition;
  readonly basemaps: readonly Basemap[];
}): ReactNode {
  const id = useId();
  const [initial] = useState<MapView>(() =>
    draft.location === null ? DEFAULT_VIEW : { ...draft.location, zoom: HOUSE_ZOOM },
  );
  const [target, setTarget] = useState<(MapView & { readonly seq: number }) | null>(null);
  const [locateState, setLocateState] = useState<LocateState>({ status: 'idle' });

  const locateMe = async (): Promise<void> => {
    setLocateState({ status: 'locating' });
    const position = await locate();
    if (!position.ok) {
      setLocateState({ status: 'message', text: LOCATE_MESSAGES[position.reason] });
      return;
    }
    const checked = parseLocation({ lat: position.lat, lng: position.lng });
    if (!checked.ok) {
      setLocateState({ status: 'message', text: LOCATE_MESSAGES.outside });
      return;
    }
    setLocateState({ status: 'idle' });
    update({ location: checked.value });
    setTarget((previous) => ({
      ...checked.value,
      zoom: HOUSE_ZOOM,
      seq: (previous?.seq ?? 0) + 1,
    }));
  };

  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="บ้านของคุณอยู่ตรงไหน"
      lead="เลื่อนแผนที่ให้หมุดอยู่บนหลังคาบ้านที่จะติดตั้ง"
      footer={<StepActions onBack={back} onNext={next} />}
    >
      <Suspense
        fallback={<div className="map map--loading" aria-busy="true" aria-label="กำลังโหลดแผนที่" />}
      >
        <MapPicker
          basemaps={basemaps}
          initial={initial}
          target={target}
          onMove={(center) => {
            update({
              location: { lat: roundCoordinate(center.lat), lng: roundCoordinate(center.lng) },
            });
          }}
        />
      </Suspense>
      <div className="map-tools">
        <Button
          variant="secondary"
          busy={locateState.status === 'locating'}
          onClick={() => {
            void locateMe();
          }}
        >
          <LocateIcon /> ใช้ตำแหน่งปัจจุบัน
        </Button>
        <p
          className={draft.location === null ? 'pin-status' : 'pin-status pin-status--set'}
          aria-live="polite"
        >
          {draft.location === null ? 'ยังไม่ได้ปักหมุด' : 'ปักหมุดแล้ว'}
        </p>
      </div>
      {locateState.status === 'message' ? (
        <p className="field-hint" role="status">
          {locateState.text}
        </p>
      ) : null}
      <FieldError id={`${id}-location`} message={errors.location} />
      <TextAreaField
        label="รายละเอียดเพิ่มเติมเพื่อหาบ้าน"
        value={draft.addressNote}
        max={MAX_ADDRESS_NOTE_CHARS}
        rows={2}
        placeholder="เช่น บ้านหลังที่ 2 ในซอยวัด ประตูสีเขียว"
        error={errors.addressNote}
        onChange={(addressNote) => {
          update({ addressNote });
        }}
      />
    </Screen>
  );
}
