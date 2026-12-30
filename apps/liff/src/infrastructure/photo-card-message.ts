import type SendMessages from '@line/liff/send-messages';
import type { PhotoCard } from '../domain/photo-card.ts';

type LiffMessage = Parameters<ReturnType<SendMessages['install']>>[0][number];

const NAVY = '#0B2545';
const MUTED = '#56657A';

/** The card as a Flex Message; from `liff.sendMessages` its buttons may only carry URI actions. */
export function photoCardMessage(card: PhotoCard): LiffMessage {
  return {
    type: 'flex',
    altText: card.title,
    contents: {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          { type: 'text', text: card.title, weight: 'bold', size: 'lg', color: NAVY, wrap: true },
          { type: 'text', text: card.reason, size: 'sm', color: MUTED, wrap: true },
          ...card.photos.map((photo, index) => ({
            type: 'text' as const,
            text: `${String(index + 1)}. ${photo}`,
            size: 'md' as const,
            color: NAVY,
            wrap: true,
          })),
          { type: 'text', text: card.safety, size: 'sm', color: MUTED, wrap: true },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          ...card.buttons.map(({ label, url }, index) => ({
            type: 'button' as const,
            style: index === 0 ? ('primary' as const) : ('secondary' as const),
            ...(index === 0 ? { color: NAVY } : {}),
            action: { type: 'uri' as const, label, uri: url },
          })),
          { type: 'text', text: card.later, size: 'sm', color: MUTED, wrap: true, align: 'center' },
        ],
      },
    },
  };
}
