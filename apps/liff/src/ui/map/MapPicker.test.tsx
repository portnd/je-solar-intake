import { act, render } from '@testing-library/react';
import L from 'leaflet';
import { describe, expect, it, vi } from 'vitest';
import { MapPicker, TILE_URL } from './MapPicker.tsx';

describe('MapPicker', () => {
  it('draws an OpenStreetMap map with attribution and a centre pin', () => {
    const { container } = render(
      <MapPicker
        initial={{ lat: 18.2888, lng: 99.493, zoom: 13 }}
        target={null}
        onMove={vi.fn()}
      />,
    );
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
    expect(container.querySelector('.map__pin')).not.toBeNull();
    expect(container.textContent).toContain('OpenStreetMap');
    expect(TILE_URL).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  });

  it('reports the centre after the customer drags or zooms, and jumps to a target', () => {
    const onMove = vi.fn();
    let created: L.Map | undefined;
    const original = L.map;
    vi.spyOn(L, 'map').mockImplementation((element, options) => {
      created = original(element, options);
      return created;
    });
    const { rerender, unmount } = render(
      <MapPicker initial={{ lat: 18.2888, lng: 99.493, zoom: 13 }} target={null} onMove={onMove} />,
    );
    if (created === undefined) throw new Error('map not created');
    const map = created;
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
        initial={{ lat: 18.2888, lng: 99.493, zoom: 13 }}
        target={{ lat: 18.3, lng: 99.5, zoom: 18, seq: 1 }}
        onMove={onMove}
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
