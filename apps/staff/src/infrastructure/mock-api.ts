import {
  INTAKE_STATUSES,
  MAX_STAFF_LABEL_CHARS,
  STAFF_ROLES,
  changeStatus,
  parseEstimatorSettings,
  type EstimatorSettings,
  type IntakeStatus,
  type StaffRole,
} from '@je-solar/domain/contract';
import {
  ENROLMENT_CODE,
  MAX_STAFF_NOTE_CHARS,
  textLength,
  type IntakeDetail,
  type IntakeSummary,
  type SettingsVersion,
  type StaffMember,
} from '../domain/staff.ts';

/**
 * A stand-in for the staff API (docs/api.md, "Staff API v1") for previewing the page with
 * `VITE_LIFF_MOCK=1` in a desktop browser. Like the LIFF mock, only `main.tsx` loads it, behind
 * the build-time mock check, so it is never in a production bundle. Status moves are checked with
 * the real domain lifecycle, so the errors look like the API's. State lives in memory and resets
 * on reload.
 */

export interface MockResponse {
  readonly status: number;
  readonly body?: unknown;
}

export interface MockRequest {
  readonly method: string;
  readonly path: string;
  readonly search: URLSearchParams;
  readonly authorization: string | null;
  readonly body: unknown;
}

/** Who the preview signs in as: a manager, a viewer, or someone not on the list yet. */
export type MockRole = StaffRole | 'none';

export interface MockState {
  readonly role: MockRole;
  readonly surveys: IntakeDetail[];
  /** Survey ids, the keyset cursor (the real API uses the row's UUIDv7). */
  readonly ids: Map<string, string>;
  readonly members: StaffMember[];
  readonly enrolled: Map<string, string>;
  /** Saved estimator settings, oldest first; empty until the first save. */
  readonly settings: (SettingsVersion & { readonly estimator: EstimatorSettings })[];
  readonly pageSize: number;
  readonly now: () => Date;
  readonly newId: () => string;
}

const problem = (status: number, details?: { field?: string; reason?: string }): MockResponse => ({
  status,
  body: {
    type: 'about:blank',
    title: 'mock',
    status,
    code: 'MOCK',
    requestId: 'mock',
    ...(details === undefined ? {} : { details }),
  },
});

const ok = (body: unknown, status = 200): MockResponse => ({ status, body });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A code that stands for the preview's not-yet-staff person (43 base64url characters). */
export const MOCK_ENROLMENT_CODE = 'mOcKcOdE-' + 'x'.repeat(34);

const MANAGER_ID = '01936b2e-0000-7000-8000-000000000001';
const VIEWER_ID = '01936b2e-0000-7000-8000-000000000002';

function seedSurveys(now: Date): { surveys: IntakeDetail[]; ids: Map<string, string> } {
  const hoursAgo = (hours: number): string =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  const base = {
    usageKind: 'bill_amount',
    roofType: 'metal_sheet',
    source: 'richmenu',
    quoteSatang: null,
    location: { lat: 18.338188, lng: 99.542938 },
    addressNote: null,
    daytimeUse: 'some',
    plannedLoads: [],
    batteryInterest: 'no',
    phase: 'single',
    customerNote: null,
    staffNote: null,
    consentVersion: '2026-12-01',
    statusChangedAt: null,
    statusChangedBy: null,
  } as const;
  const estimate = (kw: number) =>
    ({
      kind: 'estimate',
      systemType: 'on_grid',
      watt: kw * 1000,
      panelCount: Math.ceil((kw * 1000) / 580),
      demandKwh: kw * 120,
      daytimeDemandKwh: kw * 60,
      monthlyProductionKwh: { low: kw * 110, high: kw * 135 },
      monthlySavingSatang: { low: kw * 45_000, high: kw * 52_000 },
      priceSatang: { low: kw * 2_600_000, high: kw * 2_990_000 },
      paybackMonths: { low: 50, high: 66 },
    }) as const;
  const submitted = (at: string) => ({
    at,
    action: 'intake.submitted',
    by: null,
    from: null,
    to: 'new' as const,
  });
  const rows: {
    readonly code: string;
    readonly hours: number;
    readonly detail: Partial<IntakeDetail>;
  }[] = [
    {
      code: 'JE-7K3QX',
      hours: 1,
      detail: {
        billAmountSatang: 250_000,
        estimate: estimate(5),
        addressNote: 'บ้านสีขาว ข้างร้านกาแฟ',
        customerNote: 'สะดวกช่วงเย็น',
        plannedLoads: ['ev'],
        batteryInterest: 'unsure',
        daytimeUse: 'most',
      },
    },
    {
      code: 'JE-9M2PA',
      hours: 5,
      detail: {
        usageKind: 'bill_photo',
        billAmountSatang: null,
        roofType: 'tile',
        estimate: { kind: 'unavailable', reason: 'no_usage' },
      },
    },
    {
      code: 'JE-4H8TR',
      hours: 26,
      detail: {
        status: 'contacted',
        billAmountSatang: 480_000,
        estimate: estimate(8),
        phase: 'three',
        statusChangedBy: 'คุณเอ',
      },
    },
    {
      code: 'JE-2B6WN',
      hours: 50,
      detail: {
        status: 'survey_scheduled',
        usageKind: 'unsure',
        billAmountSatang: null,
        roofType: 'concrete_deck',
        estimate: { kind: 'unavailable', reason: 'no_usage' },
        source: null,
      },
    },
    {
      code: 'JE-8C1DF',
      hours: 98,
      detail: {
        status: 'quoted',
        billAmountSatang: 320_000,
        estimate: estimate(5),
        quoteSatang: 15_900_000,
        staffNote: 'ลูกค้าขอดูแบบไฮบริดด้วย',
      },
    },
    {
      code: 'JE-6V5GZ',
      hours: 170,
      detail: {
        status: 'won',
        billAmountSatang: 600_000,
        estimate: estimate(10),
        quoteSatang: 27_500_000,
      },
    },
  ];
  const ids = new Map<string, string>();
  const surveys = rows.map((row, index): IntakeDetail => {
    const createdAt = hoursAgo(row.hours);
    ids.set(row.code, `01936b2e-0000-7000-8000-${String(900 - index).padStart(12, '0')}`);
    const status: IntakeStatus = row.detail.status ?? 'new';
    const history =
      status === 'new'
        ? [submitted(createdAt)]
        : [
            submitted(createdAt),
            {
              at: hoursAgo(row.hours - 1),
              action: 'intake.status_changed',
              by: 'คุณเอ',
              from: 'new' as const,
              to: status,
            },
          ];
    return {
      ...base,
      estimate: estimate(5),
      billAmountSatang: null,
      ...row.detail,
      referenceCode: row.code,
      createdAt,
      status,
      statusChangedAt: status === 'new' ? null : hoursAgo(row.hours - 1),
      statusChangedBy: status === 'new' ? null : 'คุณเอ',
      history,
    };
  });
  return { surveys, ids };
}

export function createMockState(options: {
  readonly role: MockRole;
  readonly now: () => Date;
  readonly newId: () => string;
  readonly pageSize?: number;
}): MockState {
  const { surveys, ids } = seedSurveys(options.now());
  const created = new Date(options.now().getTime() - 30 * 86_400_000).toISOString();
  return {
    role: options.role,
    surveys,
    ids,
    members: [
      { id: MANAGER_ID, label: 'คุณเอ', role: 'manager', active: true, createdAt: created },
      { id: VIEWER_ID, label: 'ช่างบี', role: 'viewer', active: true, createdAt: created },
    ],
    enrolled: new Map(),
    settings: [],
    pageSize: options.pageSize ?? 4,
    now: options.now,
    newId: options.newId,
  };
}

function summaryOf(detail: IntakeDetail): IntakeSummary {
  return {
    referenceCode: detail.referenceCode,
    createdAt: detail.createdAt,
    status: detail.status,
    usageKind: detail.usageKind,
    billAmountSatang: detail.billAmountSatang,
    roofType: detail.roofType,
    estimate: detail.estimate,
    source: detail.source,
    quoteSatang: detail.quoteSatang,
  };
}

function signedIn(state: MockState): StaffMember | null {
  if (state.role === 'none') return null;
  const id = state.role === 'manager' ? MANAGER_ID : VIEWER_ID;
  return state.members.find((member) => member.id === id && member.active) ?? null;
}

function listIntakes(state: MockState, search: URLSearchParams): MockResponse {
  const status = search.get('status');
  if (status !== null && !INTAKE_STATUSES.some((s) => s === status)) {
    return problem(400, { field: 'status', reason: 'unknown status' });
  }
  const before = search.get('before');
  const matching = state.surveys.filter((s) => status === null || s.status === status);
  const start =
    before === null ? 0 : matching.findIndex((s) => state.ids.get(s.referenceCode) === before) + 1;
  const page = matching.slice(start, start + state.pageSize);
  const last = page.at(-1);
  const more = matching.length > start + state.pageSize && last !== undefined;
  return ok({
    items: page.map(summaryOf),
    nextCursor: more ? (state.ids.get(last.referenceCode) ?? null) : null,
  });
}

function moveStatus(
  state: MockState,
  index: number,
  actor: StaffMember,
  body: unknown,
): MockResponse {
  const current = state.surveys[index];
  if (current === undefined || !isRecord(body)) return problem(400, { field: 'body' });
  const to = INTAKE_STATUSES.find((s) => s === body['status']);
  if (to === undefined) return problem(400, { field: 'status', reason: 'unknown status' });
  const quote = body['quoteSatang'];
  const decision = changeStatus(current.status, {
    to,
    quoteSatang: typeof quote === 'number' ? quote : null,
  });
  if (!decision.ok) {
    const field = decision.error.details?.['field'];
    return problem(400, { field: typeof field === 'string' ? field : 'status' });
  }
  let staffNote = current.staffNote;
  if ('note' in body) {
    const note = typeof body['note'] === 'string' ? body['note'].trim() : '';
    if (textLength(note) > MAX_STAFF_NOTE_CHARS) return problem(400, { field: 'note' });
    staffNote = note === '' ? null : note;
  }
  const at = state.now().toISOString();
  const next: IntakeDetail = {
    ...current,
    status: decision.value.status,
    quoteSatang: decision.value.quoteSatang ?? current.quoteSatang,
    staffNote,
    statusChangedAt: at,
    statusChangedBy: actor.label,
    history: [
      ...current.history,
      { at, action: 'intake.status_changed', by: actor.label, from: current.status, to },
    ],
  };
  state.surveys[index] = next;
  return ok(next);
}

function addMember(state: MockState, body: unknown): MockResponse {
  if (!isRecord(body)) return problem(400, { field: 'body' });
  const code = typeof body['code'] === 'string' ? body['code'].trim() : '';
  if (!ENROLMENT_CODE.test(code)) return problem(400, { field: 'code' });
  const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
  if (label === '' || textLength(label) > MAX_STAFF_LABEL_CHARS) {
    return problem(400, { field: 'label' });
  }
  const role = STAFF_ROLES.find((r) => r === body['role']);
  if (role === undefined) return problem(400, { field: 'role' });
  if (state.enrolled.has(code)) return problem(409, { reason: 'already_staff' });
  const id = state.newId();
  state.enrolled.set(code, id);
  state.members.push({ id, label, role, active: true, createdAt: state.now().toISOString() });
  return ok({ members: state.members }, 201);
}

function updateMember(
  state: MockState,
  id: string,
  actor: StaffMember,
  body: unknown,
): MockResponse {
  const index = state.members.findIndex((m) => m.id === id);
  const member = state.members[index];
  if (member === undefined) return problem(404);
  if (!isRecord(body)) return problem(400, { field: 'body' });
  if (id === actor.id && ('role' in body || 'active' in body)) {
    return problem(403, { reason: 'cannot_change_own_access' });
  }
  const label = typeof body['label'] === 'string' ? body['label'].trim() : member.label;
  if (label === '' || textLength(label) > MAX_STAFF_LABEL_CHARS) {
    return problem(400, { field: 'label' });
  }
  const role = STAFF_ROLES.find((r) => r === body['role']) ?? member.role;
  const active = typeof body['active'] === 'boolean' ? body['active'] : member.active;
  // No last-manager check: the signed-in manager can change neither their own role nor access,
  // so here one active manager always remains. The real API also guards against races.
  const next: StaffMember = { ...member, label, role, active };
  state.members[index] = next;
  return ok(next);
}

/** How many versions the API lists. */
const SETTINGS_HISTORY_SIZE = 20;

function getSettings(state: MockState): MockResponse {
  const current = state.settings.at(-1);
  return ok({
    current: current ?? null,
    history: state.settings
      .slice(-SETTINGS_HISTORY_SIZE)
      .reverse()
      .map(({ version, savedAt, savedBy }) => ({ version, savedAt, savedBy })),
  });
}

/**
 * Saves a new version as the API does: the domain checks the figures (its field names come back
 * as they are), and a save based on an old version is refused with `settings_changed`. The body's
 * shape is trusted: only the page's own client calls the preview's fake API.
 */
function saveSettings(state: MockState, actor: StaffMember, body: unknown): MockResponse {
  if (!isRecord(body) || !isRecord(body['estimator'])) return problem(400, { field: 'body' });
  const basedOn = body['basedOnVersion'];
  const currentVersion = state.settings.at(-1)?.version ?? null;
  if (basedOn !== currentVersion) return problem(409, { reason: 'settings_changed' });
  const parsed = parseEstimatorSettings(body['estimator'] as unknown as EstimatorSettings);
  if (!parsed.ok) {
    const field = parsed.error.details?.['field'];
    return problem(400, { field: typeof field === 'string' ? field : 'estimator' });
  }
  const version = (currentVersion ?? 0) + 1;
  state.settings.push({
    version,
    savedAt: state.now().toISOString(),
    savedBy: actor.label,
    estimator: parsed.value,
  });
  return ok({ version }, 201);
}

/** Answers one request against the in-memory state, as the API would. */
export function handleMockRequest(request: MockRequest, state: MockState): MockResponse {
  if (request.authorization?.startsWith('Bearer ') !== true) return problem(401);
  const route = `${request.method} ${request.path}`;
  const actor = signedIn(state);
  if (route === 'GET /v1/staff/me') {
    return actor === null
      ? ok({ kind: 'not_staff', enrolmentCode: MOCK_ENROLMENT_CODE })
      : ok({ kind: 'staff', id: actor.id, label: actor.label, role: actor.role });
  }
  if (actor === null) return problem(403, { reason: 'not_staff' });
  const manager = actor.role === 'manager';

  if (route === 'GET /v1/staff/intakes') return listIntakes(state, request.search);
  const intake = /^\/v1\/staff\/intakes\/(?<ref>[^/]+)(?<status>\/status)?$/u.exec(
    request.path,
  )?.groups;
  if (intake !== undefined) {
    const index = state.surveys.findIndex((s) => s.referenceCode === intake['ref']);
    if (intake['status'] !== undefined) {
      if (request.method !== 'POST') return problem(404);
      if (!manager) return problem(403, { reason: 'needs_manager' });
      return index < 0 ? problem(404) : moveStatus(state, index, actor, request.body);
    }
    if (request.method !== 'GET') return problem(404);
    return index < 0 ? problem(404) : ok(state.surveys[index]);
  }

  const settingsPath = request.path === '/v1/staff/settings';
  if ((request.path.startsWith('/v1/staff/members') || settingsPath) && !manager) {
    return problem(403, { reason: 'needs_manager' });
  }
  if (route === 'GET /v1/staff/settings') return getSettings(state);
  if (route === 'POST /v1/staff/settings') return saveSettings(state, actor, request.body);
  if (route === 'GET /v1/staff/members') return ok({ members: state.members });
  if (route === 'POST /v1/staff/members') return addMember(state, request.body);
  const member = /^\/v1\/staff\/members\/(?<id>[^/]+)$/u.exec(request.path)?.groups?.['id'];
  if (member !== undefined && request.method === 'POST') {
    return updateMember(state, member, actor, request.body);
  }
  return problem(404);
}

/**
 * A `fetch` that answers the staff API's routes in the page itself, so the preview exercises the
 * real API client (headers, status handling, response checks). `failList` turns the survey list
 * into a 503, to preview the retry screen.
 */
export function createMockFetch(options: {
  readonly state: MockState;
  readonly delayMs: number;
  readonly failList?: boolean;
}): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(init?.headers);
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    const result =
      options.failList === true && url.pathname === '/v1/staff/intakes'
        ? problem(503)
        : handleMockRequest(
            {
              method: init?.method ?? 'GET',
              path: decodeURIComponent(url.pathname),
              search: url.searchParams,
              authorization: headers.get('Authorization'),
              body,
            },
            options.state,
          );
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
