import { PHOTOS, PHOTO_LABELS, type Photo } from './labels.ts';

/**
 * A card posted in the chat after the summary, with buttons that open the camera and the album.
 * LINE opens those two links only from a chat, never from a LIFF page, and only on a phone
 * (https://developers.line.biz/en/docs/line-login/using-line-url-scheme/). So the buttons live in
 * the chat, where they also stay for a customer who wants to send the photos later.
 */

export const CAMERA_URL = 'https://line.me/R/nv/camera/';
export const ALBUM_URL = 'https://line.me/R/nv/cameraRoll/multi';

export const PHOTO_SAFETY = 'เพื่อความปลอดภัย กรุณาอย่าไขหรือถอดฝาตู้ไฟ';

export interface PhotoCard {
  readonly title: string;
  /** Why the photos help. */
  readonly reason: string;
  readonly photos: readonly string[];
  readonly safety: string;
  readonly later: string;
  readonly buttons: readonly { readonly label: string; readonly url: string }[];
}

/** The photos asked for: the board, and the bill when the customer chose to send it as a photo. */
export function photosFor(billPhoto: boolean): readonly Photo[] {
  return PHOTOS.filter((photo) => photo !== 'bill' || billPhoto);
}

/** The camera button's label; the done screen names it, so both must match. */
export function cameraLabel(billPhoto: boolean): string {
  return billPhoto ? 'ถ่ายรูป' : 'ถ่ายรูปตู้ไฟ';
}

export function buildPhotoCard(billPhoto: boolean): PhotoCard {
  return {
    title: billPhoto ? 'ส่งรูปบิลและตู้ไฟให้วิศวกร' : 'ส่งรูปตู้ไฟให้วิศวกร',
    reason: 'เพื่อให้ประเมินราคาได้ใกล้เคียงยิ่งขึ้น',
    photos: photosFor(billPhoto).map((photo) => PHOTO_LABELS[photo]),
    safety: PHOTO_SAFETY,
    later: 'หากยังไม่สะดวก กลับมากดภายหลังได้',
    buttons: [
      { label: cameraLabel(billPhoto), url: CAMERA_URL },
      { label: 'เลือกจากอัลบั้ม', url: ALBUM_URL },
    ],
  };
}
