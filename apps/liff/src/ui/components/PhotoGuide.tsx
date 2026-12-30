import type { ReactNode } from 'react';
import { PHOTO_LABELS, type Photo } from '../../domain/labels.ts';
import { PHOTO_SAFETY, cameraLabel, photosFor } from '../../domain/photo-card.ts';
import type { Delivery } from '../state.ts';

/** Sample pictures, drawn inline: a real customer's board would be personal data. */
const SAMPLES: Readonly<Record<Photo, ReactNode>> = {
  bill: (
    <>
      <rect
        x="52"
        y="10"
        width="56"
        height="80"
        rx="3"
        fill="#ffffff"
        stroke="#1d4477"
        strokeWidth="2"
      />
      <path d="M60 22h26M60 32h40M60 40h40M60 48h40" stroke="#9fb0c6" strokeWidth="3" />
      <rect x="60" y="60" width="40" height="18" rx="2" fill="#ffb941" />
      <path d="M67 69h26" stroke="#071a33" strokeWidth="4" />
    </>
  ),
  board_close: (
    <>
      <rect
        x="22"
        y="12"
        width="116"
        height="76"
        rx="6"
        fill="#ffffff"
        stroke="#1d4477"
        strokeWidth="2"
      />
      <rect x="32" y="30" width="96" height="40" rx="2" fill="#d9e0ea" />
      <rect x="36" y="34" width="20" height="32" rx="1" fill="#13315c" />
      <path d="M46 42v10" stroke="#ffb941" strokeWidth="6" />
      <g fill="#ffffff" stroke="#56657a" strokeWidth="1.5">
        <rect x="60" y="34" width="13" height="32" />
        <rect x="75" y="34" width="13" height="32" />
        <rect x="90" y="34" width="13" height="32" />
        <rect x="105" y="34" width="13" height="32" />
      </g>
      <path d="M66.5 44v8M81.5 44v8M96.5 44v8M111.5 44v8" stroke="#13315c" strokeWidth="5" />
    </>
  ),
  board_wide: (
    <>
      <path d="M0 84h160v16H0z" fill="#d9c9ad" />
      <rect
        x="16"
        y="26"
        width="34"
        height="58"
        fill="#b98a5a"
        stroke="#7a5a38"
        strokeWidth="1.5"
      />
      <circle cx="44" cy="56" r="2" fill="#071a33" />
      <rect
        x="72"
        y="30"
        width="30"
        height="20"
        rx="2"
        fill="#ffffff"
        stroke="#1d4477"
        strokeWidth="2"
      />
      <path d="M77 40h20" stroke="#13315c" strokeWidth="6" strokeDasharray="4 2" />
      <path d="M87 30V0" stroke="#9fb0c6" strokeWidth="3" />
      <rect
        x="118"
        y="24"
        width="30"
        height="30"
        fill="#bcd7ee"
        stroke="#7a8ca3"
        strokeWidth="1.5"
      />
      <rect
        x="66"
        y="24"
        width="42"
        height="32"
        rx="4"
        fill="none"
        stroke="#d98a04"
        strokeWidth="2.5"
        strokeDasharray="5 4"
      />
    </>
  ),
};

/** Which photos help the engineer, by example. The customer sends them in the LINE chat. */
export function PhotoGuide({
  billPhoto,
  way,
  brandName,
}: {
  /** The customer chose to send the bill as a photo instead of an amount. */
  readonly billPhoto: boolean;
  /** Outside LINE, or how far the summary and the card with the camera buttons got. */
  readonly way: Delivery | 'outside';
  readonly brandName: string;
}): ReactNode {
  const photos = photosFor(billPhoto);
  return (
    <section className="photos" aria-labelledby="photos-title">
      <h2 className="photos__title" id="photos-title">
        {billPhoto ? 'รบกวนขอรูปบิลและตู้ไฟเพิ่มเติม' : 'รบกวนขอรูปตู้ไฟเพิ่มเติม'}
      </h2>
      <p className="photos__lead">เพื่อให้วิศวกรประเมินราคาได้ใกล้เคียงยิ่งขึ้น</p>
      {way === 'sending' ? null : (
        <div className="photos__ways">
          {way === 'outside' ? (
            <p>ส่งในแชต LINE ของ {brandName} ได้ทั้งตอนนี้และภายหลัง</p>
          ) : (
            <>
              <p>
                <strong>หากสะดวกตอนนี้</strong> กดปุ่มด้านล่างเพื่อกลับไปที่แชต{' '}
                {way === 'sent_with_card'
                  ? `แล้วกด “${cameraLabel(billPhoto)}” ที่การ์ดล่าสุด`
                  : 'แล้วกดไอคอนกล้องเพื่อส่งรูป'}
              </p>
              <p>
                <strong>หากยังไม่สะดวก</strong>{' '}
                {way === 'sent_with_card' ? 'กลับมากดที่การ์ดภายหลังได้' : 'ส่งในแชตนี้ภายหลังได้'}
              </p>
            </>
          )}
        </div>
      )}
      <ul className="photos__list">
        {photos.map((photo) => (
          <li key={photo} className="photos__item">
            <svg viewBox="0 0 160 100" aria-hidden="true" focusable="false">
              <rect width="160" height="100" fill="#e6edf7" />
              {SAMPLES[photo]}
            </svg>
            <span>{PHOTO_LABELS[photo]}</span>
          </li>
        ))}
      </ul>
      <p className="photos__safety">{PHOTO_SAFETY}</p>
    </section>
  );
}
