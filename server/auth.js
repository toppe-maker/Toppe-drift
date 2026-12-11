const crypto = require('node:crypto');

const SESSION_DAYS = 30;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

function verifyPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltHex, keyHex] = stored.split('$');
  const key = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function createSession(db, userId) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(token, userId, expires);
  return { token, expires };
}

function userFromToken(db, token) {
  if (!token) return null;
  const row = db.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`
  ).get(token, new Date().toISOString());
  return row || null;
}

function deleteSession(db, token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

// Enkel beskyttelse mot gjetting av passord: maks 8 feil per 15 min per e-post/IP.
const attempts = new Map();
function tooManyAttempts(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(key, list);
  return list.length >= 8;
}
function recordFailure(key) {
  const list = attempts.get(key) || [];
  list.push(Date.now());
  attempts.set(key, list);
}
function clearFailures(key) {
  attempts.delete(key);
}

function randomPassword() {
  // Lesbart midlertidig passord, f.eks. "jordbaer-4821"
  const words = ['jordbaer', 'tomat', 'salat', 'agurk', 'ampel', 'tunnel', 'kurv', 'blomst', 'gartner', 'plukk'];
  const w = words[crypto.randomInt(words.length)];
  return `${w}-${crypto.randomInt(1000, 10000)}`;
}

module.exports = {
  hashPassword, verifyPassword, createSession, userFromToken, deleteSession,
  tooManyAttempts, recordFailure, clearFailures, randomPassword, SESSION_DAYS,
};
