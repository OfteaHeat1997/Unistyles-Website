// One Redis record per browser session, independent of carts. The only persisted
// values are random identifiers. Password changes also invalidate existing sessions.
const { createHmac, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const redis = require('../utils/redis');
const db = require('../utils/db');

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is required.');
const accessLifetime = 15 * 60;
const refreshLifetime = 7 * 24 * 60 * 60;
const options = { issuer: 'unistyles', audience: 'storefront', algorithm: 'HS256' };
const key = ({ id, sid }) => 'store-session:' + id + ':' + sid;
const inactive = () => Object.assign(new Error('Please sign in again.'), { statusCode: 401 });
const unavailable = () => Object.assign(new Error('Account service unavailable. Please try again.'), { statusCode: 503 });

// Never put a password hash in a token or a cache. A new bcrypt salt also
// changes the version after a password reset to the same password.
function version(user, purpose = 'session') {
    if (!user?.password_hash) throw inactive();
    return createHmac('sha256', secret).update(JSON.stringify([purpose, user.id, user.password_hash])).digest('base64url');
}

function verify(raw, purpose, ignoreExpiration = false) {
    if (typeof raw !== 'string' || raw.length > 4096) throw inactive();
    try {
        const payload = jwt.verify(raw, secret, {
            algorithms: [options.algorithm], issuer: options.issuer, audience: options.audience, ignoreExpiration
        });
        if (payload.purpose !== purpose || !payload.id || !payload.jti || !payload.exp ||
            (purpose !== 'password-reset' && !payload.sid)) throw inactive();
        return payload;
    } catch { throw inactive(); }
}

function issue(user, sid = randomUUID()) {
    const base = { id: user.id, sid, version: version(user) };
    const grant = randomUUID();
    const token = jwt.sign({ ...base, purpose: 'access' }, secret,
        { ...options, expiresIn: accessLifetime, jwtid: randomUUID() });
    const refreshToken = jwt.sign({ ...base, purpose: 'refresh' }, secret,
        { ...options, expiresIn: refreshLifetime, jwtid: grant });
    return { cacheKey: key(base), grant, response: { token, refreshToken, expiresIn: accessLifetime } };
}

async function start(user) {
    const active = issue(user);
    if (await redis.set(active.cacheKey, active.grant, 'EX', refreshLifetime, 'NX') !== 'OK') throw unavailable();
    return active.response;
}

async function currentUser(payload) {
    const { rows: [user] } = await db.query(
        'SELECT id, email, password_hash, is_verified, is_admin FROM users WHERE id = $1', [payload.id]
    );
    if (!user?.is_verified || version(user) !== payload.version) throw inactive();
    return user;
}

async function authenticate(raw) {
    const payload = verify(raw, 'access');
    if (!await redis.get(key(payload))) throw inactive();
    const user = await currentUser(payload);
    return { id: user.id, email: user.email, isAdmin: Boolean(user.is_admin) };
}

// Refresh is atomic. A concurrent logout deletes the same key and cannot
// accidentally be undone by an in-flight rotation.
const rotate = `
    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
    redis.call('SETEX', KEYS[1], ARGV[3], ARGV[2])
    return 1`;

async function refresh(raw) {
    const payload = verify(raw, 'refresh');
    const user = await currentUser(payload);
    const next = issue(user, payload.sid);
    const changed = await redis.eval(rotate, 1, next.cacheKey, payload.jti, next.grant, refreshLifetime);
    if (!changed) throw inactive();
    return next.response;
}

async function logout(access, refreshToken) {
    // Deletion is idempotent. Validate signatures even on expired tokens and never
    // use an arbitrary client-supplied key. An expired access token alone cannot
    // close a still valid session belonging to a different supplied refresh token.
    const decoded = [];
    for (const [raw, purpose] of [[access, 'access'], [refreshToken, 'refresh']]) {
        if (!raw) continue;
        try { decoded.push(verify(raw, purpose, true)); } catch { /* an invalid token identifies no session */ }
    }
    const keys = new Set(decoded.map(key));
    if (keys.size > 1) throw inactive();
    if (keys.size === 1) await redis.del([...keys][0]);
}

function resetLinkToken(user) {
    return jwt.sign({ id: user.id, purpose: 'password-reset', version: version(user, 'reset') },
        secret, { ...options, expiresIn: '15m', jwtid: randomUUID() });
}

async function resetAccount(raw) {
    const payload = verify(raw, 'password-reset');
    const { rows: [user] } = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [payload.id]);
    if (!user || version(user, 'reset') !== payload.version) throw inactive();
    return user;
}

module.exports = { start, authenticate, refresh, logout, resetLinkToken, resetAccount };
