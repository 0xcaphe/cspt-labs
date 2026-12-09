export const COOKIE_NAME = '__Host-opsdesk';

export function readSessionCookie(header) {
  if (!header) return { status: 'absent' };
  // Node decodes HTTP header bytes as Latin-1, not UTF-8.
  if (Buffer.byteLength(header, 'latin1') > 2048) return { status: 'oversized' };

  let id;
  for (const pair of header.split(';')) {
    const field = pair.replace(/^[\t ]+|[\t ]+$/g, '');
    const equals = field.indexOf('=');
    const name = equals === -1 ? field : field.slice(0, equals);
    if (name !== COOKIE_NAME) continue;
    if (id !== undefined || equals === -1) return { status: 'invalid' };
    id = field.slice(equals + 1);
    if (!/^[0-9a-f]{64}$/.test(id)) return { status: 'invalid' };
  }
  return id === undefined ? { status: 'absent' } : { status: 'present', id };
}
