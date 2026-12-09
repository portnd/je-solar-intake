import { act, fireEvent, render, screen } from '@testing-library/react';
import L from 'leaflet';
import { describe, expect, it, vi } from 'vitest';
import { basemapsFor, STREETS } from './basemaps.ts';
import { MapPicker } from './MapPicker.tsx';

const VIEW = { lat: 18.2888, lng: 99.493, zoom: 13 };

function tileUrls(map: L.Map): string[] {
  const urls: string[] = [];
  map.eachLayer((layer) => {
    if (layer instanceof L.TileLayer) {
      urls.push((layer as L.TileLayer & { _url: string })._url);
    }
  });
  return urls;
}

function spyOnMap(): { readonly get: () => L.Map } {
  let created: L.Map | undefined;
  const original = L.map;
  vi.spyOn(L, 'map').mockImplementation((element, options) => {
    created = original(element, options);
    return created;
  });
  return {
    get: () => {
      if (created === undefined) throw new Error('map not created');
      return created;
    },
  };
}

describe('MapPicker', () => {
  it('draws the street map with attribution and a centre pin, and no switch', () => {
    const map = spyOnMap();
    const { container } = render(
      <MapPicker initial={VIEW} target={null} onMove={vi.fn()} basemaps={[STREETS]} />,
    );
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
    expect(container.querySelector('.map__pin')).not.toBeNull();
    expect(container.textContent).toContain('OpenStreetMap');
    expect(tileUrls(map.get())).toEqual([STREETS.url]);
    expect(screen.queryByRole('button', { name: 'ภาพดาวเทียม' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'แผนที่ถนน' })).toBeNull();
  });

  it('starts on satellite and switches between satellite and streets', () => {
    const map = spyOnMap();
    const [satellite] = basemapsFor('AAPT-test-key-0123456789');
    if (satellite === undefined) throw new Error('no satellite basemap');
    const { container } = render(
      <MapPicker
        initial={VIEW}
        target={null}
        onMove={vi.fn()}
        basemaps={basemapsFor('AAPT-test-key-0123456789')}
      />,
    );
    expect(tileUrls(map.get())).toEqual([satellite.url]);
    expect(container.textContent).toContain('Esri');

    fireEvent.click(screen.getByRole('button', { name: 'แผนที่ถนน' }));
    expect(tileUrls(map.get())).toEqual([STREETS.url]);
    expect(container.textContent).toContain('OpenStreetMap');

    fireEvent.click(screen.getByRole('button', { name: 'ภาพดาวเทียม' }));
    expect(tileUrls(map.get())).toEqual([satellite.url]);
  });

  it('reports the centre after the customer drags or zooms, and jumps to a target', () => {
    const onMove = vi.fn();
    const spy = spyOnMap();
    const { rerender, unmount } = render(
      <MapPicker initial={VIEW} target={null} onMove={onMove} basemaps={[STREETS]} />,
    );
    const map = spy.get();
    act(() => {
      map.fire('dragend');
    });
    expect(onMove).toHaveBeenCalledWith({
      lat: expect.closeTo(18.2888, 4) as unknown,
      lng: expect.closeTo(99.493, 4) as unknown,
    });

    const setView = vi.spyOn(map, 'setView');
    rerender(
      <MapPicker
        initial={VIEW}
        target={{ lat: 18.3, lng: 99.5, zoom: 18, seq: 1 }}
        onMove={onMove}
        basemaps={[STREETS]}
      />,
    );
    expect(setView).toHaveBeenCalledWith(
      [18.3, 99.5],
      18,
      expect.objectContaining({ animate: true }),
    );
    const remove = vi.spyOn(map, 'remove');
    unmount();
    expect(remove).toHaveBeenCalled();
  });
});
