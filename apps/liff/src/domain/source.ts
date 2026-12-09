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

/**
 * Where LINE Login sends the customer back to: the page itself, carrying only the campaign
 * source. Outside the LINE app the login round trip replaces the query (and `liff.state` with
 * it), so without this a `?src=` link would lose its source before the survey is sent. Any other
 * query (an expired `code`, `liff.state`) is dropped so it is not replayed.
 */
export function loginReturnUrl(href: string, source: string | null): string {
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  const valid = validSource(source);
  if (valid !== null) url.searchParams.set('src', valid);
  return url.href;
}
