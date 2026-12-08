/**
 * The campaign source a LIFF URL carries (`?src=richmenu`). LINE may hand it to the endpoint
 * inside `liff.state` (the path and query the user opened, URL-encoded) until `liff.init`
 * rewrites the address, so both places are read. Anything that does not match the contract's
 * pattern is dropped, never sent.
 */

const SOURCE = /^[a-z0-9_-]{1,40}$/u;

function validSource(value: string | null): string | null {
  return value !== null && SOURCE.test(value) ? value : null;
}

/** `search` is `location.search` (with or without the leading `?`). */
export function sourceFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const direct = params.get('src');
  if (direct !== null) return validSource(direct);
  const state = params.get('liff.state');
  if (state === null) return null;
  const queryStart = state.indexOf('?');
  if (queryStart === -1) return null;
  return validSource(new URLSearchParams(state.slice(queryStart + 1)).get('src'));
}
