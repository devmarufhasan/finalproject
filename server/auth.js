const { randomBytes, scryptSync, timingSafeEqual, createHmac } = require('node:crypto');
const { eq } = require('drizzle-orm');
const { db } = require('./db');
const { users } = require('./db/schema');

const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error('Set SESSION_SECRET in server/.env (at least 32 characters).');

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password, stored) {
  const [method, salt, hash] = stored.split(':');
  if (method !== 'scrypt' || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
function tokenFor(userId) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}
async function requireAuth(req, res, next) {
  try {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    const [payload, signature] = token?.split('.') || [];
    if (!payload || !signature) return res.status(401).json({ error: 'Please log in.' });
    const expected = createHmac('sha256', secret).update(payload).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw Error('Invalid token');
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.exp < Date.now()) throw Error('Expired token');
    const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, data.userId)).limit(1);
    if (!user) throw Error('Unknown user');
    req.user = user;
    next();
  } catch { res.status(401).json({ error: 'Session expired. Please log in again.' }); }
}
module.exports = { hashPassword, verifyPassword, tokenFor, requireAuth };
