import type { ApiResult, StaffApi } from '../infrastructure/api-client.ts';

/**
 * The API as the pages use it: the first 401 also tells the app, which signs in again (ADR 0003
 * §1: an expired token is a 401 and the page signs in again). Several calls can fail at once;
 * only the first one is reported. The pages then only show the failure.
 */
export function withSignIn(api: StaffApi, onUnauthenticated: () => void): StaffApi {
  let reported = false;
  const watch = async <T>(call: Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
    const result = await call;
    if (!reported && !result.ok && result.error.kind === 'unauthenticated') {
      reported = true;
      onUnauthenticated();
    }
    return result;
  };
  return {
    me: () => watch(api.me()),
    listIntakes: (query) => watch(api.listIntakes(query)),
    getIntake: (reference) => watch(api.getIntake(reference)),
    changeStatus: (reference, change) => watch(api.changeStatus(reference, change)),
    listMembers: () => watch(api.listMembers()),
    addMember: (member) => watch(api.addMember(member)),
    updateMember: (id, patch) => watch(api.updateMember(id, patch)),
    getSettings: () => watch(api.getSettings()),
    saveSettings: (basedOnVersion, estimator) => watch(api.saveSettings(basedOnVersion, estimator)),
  };
}
