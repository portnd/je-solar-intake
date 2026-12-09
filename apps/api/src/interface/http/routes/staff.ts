import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import type { EstimatorSettings } from '@je-solar/domain';
import type { FastifyRequest } from 'fastify';
import type { IntakeDetail, IntakeSummary, StaffMember } from '../../../application/staff-ports.js';
import type { StaffService } from '../../../application/staff-service.js';
import { problemSchema } from '../problem.js';
import {
  staffAddBody,
  staffIntakeDetailResponse,
  staffIntakeListQuery,
  staffIntakeListResponse,
  staffMeResponse,
  staffMemberListResponse,
  staffMemberParams,
  staffMemberResponse,
  staffReferenceParams,
  staffSaveSettingsBody,
  staffSaveSettingsResponse,
  staffSettingsResponse,
  staffStatusBody,
  staffUpdateBody,
} from '../schemas.js';

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

/** The stored figures as plain (mutable) JSON for the response schema. */
function wireEstimator(estimator: EstimatorSettings) {
  return {
    ...estimator,
    offers: estimator.offers.map((offer) => ({ ...offer })),
    daytimeShareBp: { ...estimator.daytimeShareBp },
    plannedLoadKwh: { ...estimator.plannedLoadKwh },
    tariff: { ...estimator.tariff, tiers: estimator.tariff.tiers.map((tier) => ({ ...tier })) },
  };
}

function summary(item: IntakeSummary) {
  return {
    referenceCode: item.referenceCode,
    createdAt: item.createdAt.toISOString(),
    status: item.status,
    usageKind: item.usageKind,
    billAmountSatang: item.billAmountSatang,
    roofType: item.roofType,
    estimate: item.estimate,
    source: item.source,
    quoteSatang: item.quoteSatang,
  };
}

function detail(item: IntakeDetail) {
  return {
    ...summary(item),
    location: item.location,
    addressNote: item.addressNote,
    daytimeUse: item.daytimeUse,
    plannedLoads: [...item.plannedLoads],
    batteryInterest: item.batteryInterest,
    phase: item.phase,
    customerNote: item.customerNote,
    staffNote: item.staffNote,
    consentVersion: item.consentVersion,
    statusChangedAt: item.statusChangedAt?.toISOString() ?? null,
    statusChangedBy: item.statusChangedBy,
    history: item.history.map((entry) => ({ ...entry, at: entry.at.toISOString() })),
  };
}

function member(item: StaffMember) {
  return {
    id: item.id,
    label: item.label,
    role: item.role,
    active: item.active,
    createdAt: item.createdAt.toISOString(),
  };
}

function actorOf(request: FastifyRequest) {
  /* c8 ignore next 2 -- the auth hook guarantees a staff member on staff routes */
  if (request.staff === undefined) throw new Error('Staff route without a staff member');
  return request.staff;
}

/** The staff routes (ADR 0003). The auth hook signs the caller in and checks the role. */
export const staffRoutes: FastifyPluginCallbackZod<{ staff: StaffService }> = (
  app,
  { staff },
  done,
) => {
  app.get(
    '/v1/staff/me',
    {
      config: { auth: 'staff', staffEntry: true },
      schema: { response: { 200: staffMeResponse, ...errors } },
    },
    async (request) => {
      /* c8 ignore next 2 -- the auth hook always sets the LINE user on the entry route */
      if (request.lineUser === undefined) throw new Error('Staff entry without a LINE user');
      const signedIn = await staff.signIn(request.lineUser);
      return signedIn.kind === 'staff'
        ? { kind: 'staff' as const, ...signedIn.actor }
        : { kind: 'not_staff' as const, enrolmentCode: signedIn.enrolmentCode };
    },
  );

  app.get(
    '/v1/staff/intakes',
    {
      config: { auth: 'staff', role: 'viewer' },
      schema: {
        querystring: staffIntakeListQuery,
        response: { 200: staffIntakeListResponse, ...errors },
      },
    },
    async (request) => {
      const result = await staff.listIntakes(actorOf(request), request.query);
      if (!result.ok) throw result.error;
      return { items: result.value.items.map(summary), nextCursor: result.value.nextCursor };
    },
  );

  app.get(
    '/v1/staff/intakes/:reference',
    {
      config: { auth: 'staff', role: 'viewer' },
      schema: {
        params: staffReferenceParams,
        response: { 200: staffIntakeDetailResponse, ...errors },
      },
    },
    async (request) => {
      const result = await staff.openIntake(actorOf(request), request.params.reference);
      if (!result.ok) throw result.error;
      return detail(result.value);
    },
  );

  app.post(
    '/v1/staff/intakes/:reference/status',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: {
        params: staffReferenceParams,
        body: staffStatusBody,
        response: { 200: staffIntakeDetailResponse, ...errors },
      },
    },
    async (request) => {
      const result = await staff.changeIntakeStatus(
        actorOf(request),
        request.params.reference,
        request.body,
      );
      if (!result.ok) throw result.error;
      return detail(result.value);
    },
  );

  app.get(
    '/v1/staff/members',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: { response: { 200: staffMemberListResponse, ...errors } },
    },
    async (request) => {
      const result = await staff.listStaff(actorOf(request));
      if (!result.ok) throw result.error;
      return { members: result.value.map(member) };
    },
  );

  app.post(
    '/v1/staff/members',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: { body: staffAddBody, response: { 201: staffMemberListResponse, ...errors } },
    },
    async (request, reply) => {
      const result = await staff.addStaff(actorOf(request), request.body);
      if (!result.ok) throw result.error;
      return reply.code(201).send({ members: result.value.map(member) });
    },
  );

  app.post(
    '/v1/staff/members/:id',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: {
        params: staffMemberParams,
        body: staffUpdateBody,
        response: { 200: staffMemberResponse, ...errors },
      },
    },
    async (request) => {
      const result = await staff.updateStaff(actorOf(request), request.params.id, request.body);
      if (!result.ok) throw result.error;
      return member(result.value);
    },
  );

  app.get(
    '/v1/staff/settings',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: { response: { 200: staffSettingsResponse, ...errors } },
    },
    async (request) => {
      const result = await staff.getSettings(actorOf(request));
      if (!result.ok) throw result.error;
      const { current, history } = result.value;
      return {
        current:
          current === null
            ? null
            : {
                version: current.version,
                savedAt: current.savedAt.toISOString(),
                savedBy: current.savedBy,
                estimator: current.estimator === null ? null : wireEstimator(current.estimator),
              },
        history: history.map((entry) => ({ ...entry, savedAt: entry.savedAt.toISOString() })),
      };
    },
  );

  app.post(
    '/v1/staff/settings',
    {
      config: { auth: 'staff', role: 'manager' },
      schema: {
        body: staffSaveSettingsBody,
        response: { 201: staffSaveSettingsResponse, ...errors },
      },
    },
    async (request, reply) => {
      const result = await staff.saveSettings(actorOf(request), request.body);
      if (!result.ok) throw result.error;
      return reply.code(201).send(result.value);
    },
  );
  done();
};
