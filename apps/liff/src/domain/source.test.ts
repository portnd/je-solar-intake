import { describe, expect, it } from 'vitest';
import { loginReturnUrl, sourceFromSearch } from './source.ts';

describe('sourceFromSearch', () => {
  it('reads ?src= directly', () => {
    expect(sourceFromSearch('?src=richmenu')).toBe('richmenu');
    expect(sourceFromSearch('src=fb_ads-2026')).toBe('fb_ads-2026');
  });

  it('reads src from liff.state before liff.init rewrites the address', () => {
    expect(sourceFromSearch('?liff.state=%3Fsrc%3Drichmenu')).toBe('richmenu');
    expect(sourceFromSearch('?liff.state=%2Fsurvey%3Fa%3D1%26src%3Dposter')).toBe('poster');
  });

  it('drops values that do not match the contract pattern', () => {
    expect(sourceFromSearch('?src=Rich%20Menu')).toBeNull();
    expect(sourceFromSearch('?src=')).toBeNull();
    expect(sourceFromSearch(`?src=${'a'.repeat(41)}`)).toBeNull();
    expect(sourceFromSearch('?src=<script>')).toBeNull();
    expect(sourceFromSearch('?liff.state=%3Fsrc%3DBAD!')).toBeNull();
  });

  it('is null when nothing carries a source', () => {
    expect(sourceFromSearch('')).toBeNull();
    expect(sourceFromSearch('?other=1')).toBeNull();
    expect(sourceFromSearch('?liff.state=%2Fsurvey')).toBeNull();
  });

  it('prefers a direct src over liff.state', () => {
    expect(sourceFromSearch('?src=direct&liff.state=%3Fsrc%3Dstate')).toBe('direct');
  });
});

describe('loginReturnUrl', () => {
  it('returns to the page with only the source in the query', () => {
    expect(loginReturnUrl('https://survey.example/?liff.state=%3Fsrc%3Drichmenu', 'richmenu')).toBe(
      'https://survey.example/?src=richmenu',
    );
    expect(loginReturnUrl('https://survey.example/form?code=abc&state=x#top', 'poster')).toBe(
      'https://survey.example/form?src=poster',
    );
  });

  it('drops the query when there is no valid source', () => {
    expect(loginReturnUrl('https://survey.example/?code=abc', null)).toBe(
      'https://survey.example/',
    );
    expect(loginReturnUrl('https://survey.example/', 'Rich Menu')).toBe('https://survey.example/');
  });
});
