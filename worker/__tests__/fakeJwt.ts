/**
 * A token shaped like a live Supabase session token, so it passes
 * isPlausibleJwt() and reaches the faked Supabase Auth. `tag` becomes the
 * signature part, which the fakes use to tell users apart.
 */
const b64url = (value: string) =>
  Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const HEADER = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
const PAYLOAD = b64url(JSON.stringify({ sub: 'test-user', exp: 4102444800 }));

export const fakeJwt = (tag: string): string => `${HEADER}.${PAYLOAD}.${tag}`;

/** The tag of a token made by fakeJwt, read back from an Authorization header. */
export const fakeJwtTag = (authorization: string | null): string =>
  (authorization ?? '').replace(/^Bearer\s+/, '').split('.')[2] ?? '';
