import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { IntakePage, IntakeSummary } from '../domain/staff.ts';
import type { ApiResult } from '../infrastructure/api-client.ts';
import { MANAGER, SUMMARY } from '../test/fixtures.ts';
import { fail, fakeApi, ok } from '../test/fakes.ts';
import { StaffPages } from './StaffPages.tsx';

const CURSOR = '01936b2e-0000-7000-8000-0000000000aa';

const PHOTO: IntakeSummary = {
  ...SUMMARY,
  referenceCode: 'JE-9M2PA',
  createdAt: '2026-12-08T03:00:00.000Z',
  usageKind: 'bill_photo',
  billAmountSatang: null,
  roofType: 'tile',
  estimate: { kind: 'unavailable', reason: 'no_usage' },
};

const QUOTED: IntakeSummary = {
  ...SUMMARY,
  referenceCode: 'JE-8C1DF',
  status: 'quoted',
  usageKind: 'unsure',
  billAmountSatang: null,
  quoteSatang: 15_900_000,
};

function setup(api = fakeApi()) {
  const user = userEvent.setup();
  render(<StaffPages me={MANAGER} api={api} />);
  return { api, user };
}

describe('survey list', () => {
  it('shows each survey with its time, status, bill, roof and estimate', async () => {
    setup(
      fakeApi({
        listIntakes: vi.fn(() => ok({ items: [SUMMARY, PHOTO, QUOTED], nextCursor: null })),
      }),
    );
    const cards = await screen.findAllByRole('button', { name: /JE-/u });
    expect(cards).toHaveLength(3);
    const [first, second, third] = cards;
    if (first === undefined || second === undefined || third === undefined) throw new Error();
    expect(first).toHaveTextContent('JE-7K3QX');
    expect(first).toHaveTextContent('9 ธ.ค. 69 14:05');
    expect(first).toHaveTextContent('ใหม่');
    expect(first).toHaveTextContent('2,500 บาท/เดือน');
    expect(first).toHaveTextContent('เมทัลชีท');
    expect(first).toHaveTextContent('120,000–140,000 บาท');
    expect(first).not.toHaveTextContent('ราคาที่เสนอ');
    expect(second).toHaveTextContent('ส่งรูปบิลในแชต');
    expect(second).toHaveTextContent('กระเบื้อง');
    expect(second).toHaveTextContent('ยังไม่มีราคา');
    expect(third).toHaveTextContent('ไม่แน่ใจ');
    expect(third).toHaveTextContent('เสนอราคาแล้ว');
    expect(third).toHaveTextContent('ราคาที่เสนอ159,000 บาท');
  });

  it('filters by status, and back to all', async () => {
    const { api, user } = setup();
    await screen.findByText('JE-7K3QX');
    const chips = screen.getByRole('group', { name: 'กรองตามสถานะ' });
    expect(within(chips).getByRole('button', { name: 'ทั้งหมด' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(chips).getAllByRole('button')).toHaveLength(9);
    api.listIntakes.mockImplementation(() => ok({ items: [], nextCursor: null }));
    await user.click(within(chips).getByRole('button', { name: 'เสนอราคาแล้ว' }));
    expect(api.listIntakes).toHaveBeenLastCalledWith({ status: 'quoted' });
    expect(await screen.findByText('ไม่มีงานในสถานะนี้')).toBeInTheDocument();
    expect(within(chips).getByRole('button', { name: 'เสนอราคาแล้ว' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(chips).getByRole('button', { name: 'ทั้งหมด' }));
    expect(api.listIntakes).toHaveBeenLastCalledWith({});
    expect(await screen.findByText('ยังไม่มีงานสำรวจ')).toBeInTheDocument();
  });

  it('loads the next page with the cursor and appends it', async () => {
    const api = fakeApi({
      listIntakes: vi
        .fn()
        .mockImplementationOnce(() => ok({ items: [SUMMARY], nextCursor: CURSOR }))
        .mockImplementationOnce(() => ok({ items: [PHOTO], nextCursor: null })),
    });
    const { user } = setup(api);
    await user.click(await screen.findByRole('button', { name: 'โหลดเพิ่ม' }));
    expect(api.listIntakes).toHaveBeenLastCalledWith({ before: CURSOR });
    expect(await screen.findByText('JE-9M2PA')).toBeInTheDocument();
    expect(screen.getByText('JE-7K3QX')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'โหลดเพิ่ม' })).not.toBeInTheDocument();
  });

  it('keeps the filter when loading more', async () => {
    const api = fakeApi({ listIntakes: vi.fn(() => ok({ items: [QUOTED], nextCursor: CURSOR })) });
    const { user } = setup(api);
    await screen.findByText('JE-8C1DF');
    await user.click(screen.getByRole('button', { name: 'เสนอราคาแล้ว' }));
    await user.click(await screen.findByRole('button', { name: 'โหลดเพิ่ม' }));
    expect(api.listIntakes).toHaveBeenLastCalledWith({ status: 'quoted', before: CURSOR });
  });

  it('retries a failed first page and a failed next page', async () => {
    const api = fakeApi({
      listIntakes: vi
        .fn()
        .mockImplementationOnce(() => fail({ kind: 'unavailable' }))
        .mockImplementationOnce(() => ok({ items: [SUMMARY], nextCursor: CURSOR }))
        .mockImplementationOnce(() => fail({ kind: 'rate_limited', retryAfterSeconds: 30 }))
        .mockImplementationOnce(() => ok({ items: [PHOTO], nextCursor: null })),
    });
    const { user } = setup(api);
    expect(await screen.findByText('เชื่อมต่อไม่ได้')).toBeInTheDocument();
    expect(screen.queryByText('ยังไม่มีงานสำรวจ')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await user.click(await screen.findByRole('button', { name: 'โหลดเพิ่ม' }));
    expect(await screen.findByText('รอ 30 วินาที แล้วลองใหม่')).toBeInTheDocument();
    expect(screen.getByText('JE-7K3QX')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(api.listIntakes).toHaveBeenLastCalledWith({ before: CURSOR });
    expect(await screen.findByText('JE-9M2PA')).toBeInTheDocument();
  });

  it('drops the answer to a filter the user has already left', async () => {
    let answerAll: (value: ApiResult<IntakePage>) => void = () => undefined;
    const api = fakeApi({
      listIntakes: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<ApiResult<IntakePage>>((resolve) => {
              answerAll = resolve;
            }),
        )
        .mockImplementationOnce(() => ok({ items: [QUOTED], nextCursor: null })),
    });
    const { user } = setup(api);
    await user.click(screen.getByRole('button', { name: 'เสนอราคาแล้ว' }));
    expect(await screen.findByText('JE-8C1DF')).toBeInTheDocument();
    answerAll({ ok: true, value: { items: [SUMMARY], nextCursor: null } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText('JE-7K3QX')).not.toBeInTheDocument();
  });

  it('opens a survey and comes back to the same list', async () => {
    const { api, user } = setup();
    await user.click(await screen.findByRole('button', { name: /JE-7K3QX/u }));
    expect(api.getIntake).toHaveBeenCalledWith('JE-7K3QX');
    expect(await screen.findByRole('heading', { name: 'JE-7K3QX' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /กลับไปรายการ/u }));
    expect(await screen.findByRole('heading', { name: 'งานสำรวจ' })).toBeInTheDocument();
    expect(api.listIntakes).toHaveBeenCalledOnce();
  });
});
