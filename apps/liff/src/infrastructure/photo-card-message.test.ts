import { describe, expect, it } from 'vitest';
import { ALBUM_URL, CAMERA_URL, buildPhotoCard } from '../domain/photo-card.ts';
import { photoCardMessage } from './photo-card-message.ts';

describe('photoCardMessage', () => {
  it('is a Flex bubble with the photos and two URI buttons', () => {
    const message = photoCardMessage(buildPhotoCard(false));
    expect(message).toMatchObject({
      type: 'flex',
      altText: 'ส่งรูปตู้ไฟให้วิศวกร',
      contents: {
        type: 'bubble',
        footer: {
          contents: [
            { type: 'button', style: 'primary', action: { type: 'uri', uri: CAMERA_URL } },
            { type: 'button', style: 'secondary', action: { type: 'uri', uri: ALBUM_URL } },
            { type: 'text' },
          ],
        },
      },
    });
    const text = JSON.stringify(message);
    expect(text).toContain('เพื่อให้ประเมินราคาได้ใกล้เคียงยิ่งขึ้น');
    expect(text).toContain('1. ตู้ไฟระยะใกล้');
    expect(text).toContain('2. ตู้ไฟระยะไกล');
    expect(text).toContain('กรุณาอย่าไขหรือถอดฝาตู้ไฟ');
  });
});
