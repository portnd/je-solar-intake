import { describe, expect, it } from 'vitest';
import { ALBUM_URL, CAMERA_URL, buildPhotoCard } from './photo-card.ts';

describe('the photo card', () => {
  it('asks for the two board photos and opens the camera or the album', () => {
    const card = buildPhotoCard(false);
    expect(card.title).toBe('ส่งรูปตู้ไฟให้วิศวกร');
    expect(card.reason).toBe('เพื่อให้ประเมินราคาได้ใกล้เคียงยิ่งขึ้น');
    expect(card.photos).toEqual(['ตู้ไฟระยะใกล้', 'ตู้ไฟระยะไกล ให้เห็นบริเวณรอบตู้']);
    expect(card.buttons).toEqual([
      { label: 'ถ่ายรูปตู้ไฟ', url: CAMERA_URL },
      { label: 'เลือกจากอัลบั้ม', url: ALBUM_URL },
    ]);
  });

  it('adds the bill when the customer chose to send it as a photo', () => {
    const card = buildPhotoCard(true);
    expect(card.title).toBe('ส่งรูปบิลและตู้ไฟให้วิศวกร');
    expect(card.photos[0]).toBe('บิลค่าไฟเดือนล่าสุด');
    expect(card.photos).toHaveLength(3);
    expect(card.buttons[0]?.label).toBe('ถ่ายรูป');
  });
});
