// SMTP belongs to the store API. The CLI verifies TLS and authentication only.
// Run inside the configured backend container: node src/services/mail.js --verify
const nodemailer = require('nodemailer');

const senderKeys = {
    accounts: 'EMAIL_FROM_ACCOUNTS',
    orders: 'EMAIL_FROM_ORDERS',
    delivery: 'EMAIL_FROM_DELIVERY'
};

// Transactional messages contain private links. Never expand a list of recipients.
function singleMailbox(address) {
    return typeof address === 'string' && address.length <= 254 &&
        !/[\r\n]/.test(address) && /^[^\s@,;<>()"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address);
}

function originFor(env) {
    try {
        const url = new URL(env.SITE_URL?.trim() || env.FRONTEND_URL?.trim());
        const local = ['development', 'test'].includes(env.NODE_ENV) &&
            ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
        if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
        return url.origin;
    } catch { return null; }
}

// One explicit sender, either a bare address or a display name and address.
function sender(value) {
    if (typeof value !== 'string' || /[\r\n]/.test(value)) return null;
    const match = /^(?:([^<>,;]+)\s*<([^<>]+)>|([^<>]+))$/.exec(value.trim());
    const address = match?.[2] || match?.[3];
    if (!singleMailbox(address)) return null;
    return { name: match[1]?.trim() || '', address };
}

function configuration(env) {
    const host = env.SMTP_HOST?.trim();
    const portText = env.SMTP_PORT?.trim();
    const port = Number(portText);
    const user = env.SMTP_USER?.trim();
    const pass = env.SMTP_PASSWORD;
    const from = sender(env.EMAIL_FROM);
    const origin = originFor(env);
    if (!origin || !host || !/^[a-z0-9][a-z0-9.-]*$/i.test(host) ||
        !/^\d{1,5}$/.test(portText) || port < 1 || port > 65535 ||
        !user || !pass?.trim() || !from) return null;

    // Only missing settings inherit the default. Reject explicit malformed overrides.
    const senders = {};
    for (const [channel, key] of Object.entries(senderKeys)) {
        senders[channel] = env[key] === undefined ? from : sender(env[key]);
        if (!senders[channel]) return null;
    }
    return {
        from, senders,
        options: {
            host, port, secure: port === 465, requireTLS: port !== 465,
            auth: { user, pass }, forceAuth: true,
            tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2', servername: host },
            dnsTimeout: 4000, connectionTimeout: 5000, greetingTimeout: 4000, socketTimeout: 10000,
            disableFileAccess: true, disableUrlAccess: true
        }
    };
}

function createMailer({ env = process.env, transport = opts => nodemailer.createTransport(opts), now = Date.now } = {}) {
    let cachedUntil = 0;
    let ready = false;
    let pending;
    let client;
    let config;
    let reason = 'configuration';

    async function check() {
        let deadline;
        try {
            config = configuration(env);
            if (!config) {
                reason = 'configuration';
                return false;
            }
            client = transport(config.options);
            const verified = await Promise.race([
                client.verify(),
                new Promise((_, reject) => {
                    deadline = setTimeout(() => reject(Object.assign(new Error(), { code: 'ETIMEDOUT' })), 8000);
                })
            ]);
            if (verified !== true) throw new Error('Unconfirmed SMTP authentication');
            reason = null;
            return true;
        } catch (error) {
            // Provider replies can contain mailbox addresses. Expose categories only.
            reason = error.code === 'EAUTH' ? 'authentication' :
                error.code === 'ETIMEDOUT' ? 'timeout' :
                error.code === 'ETLS' ? 'TLS' : 'connection';
            return false;
        } finally {
            clearTimeout(deadline);
        }
    }

    async function available() {
        if (now() < cachedUntil) return ready;
        if (!pending) {
            pending = check().then(ok => {
                ready = ok;
                cachedUntil = now() + (ok ? 120000 : 30000);
                return ok;
            }).finally(() => { pending = undefined; });
        }
        return pending;
    }

    async function send({ channel, to, subject, text, html, attemptId }) {
        if (channel !== undefined && (typeof channel !== 'string' || !Object.hasOwn(senderKeys, channel))) {
            throw new Error('Invalid email channel.');
        }
        if (!singleMailbox(to)) throw new Error('A single recipient address is required.');
        if (!await available()) throw new Error('Email service unavailable.');
        try {
            const from = channel === undefined ? config.from : config.senders[channel];
            // Only reuse a server-generated identifier for retries of the same
            // message. Neither the user's address nor a private link belongs here.
            const message = { from, to, subject, text, html };
            if (config.options.host.toLowerCase() === 'smtp.resend.com' &&
                typeof attemptId === 'string' && /^[a-f0-9-]{36}$/i.test(attemptId)) {
                message.headers = { 'Resend-Idempotency-Key': attemptId };
            }
            const result = await client.sendMail(message);
            if (!result?.accepted?.length) throw new Error('Rejected');
        } catch (error) {
            // A rejected recipient does not imply a global outage.
            if (['EAUTH', 'ETLS', 'ESOCKET', 'ECONNECTION', 'ETIMEDOUT'].includes(error.code)) cachedUntil = 0;
            throw new Error('Email delivery was not confirmed.');
        }
    }

    return { available, send, publicOrigin: () => originFor(env), failure: () => reason };
}

const mail = createMailer();
module.exports = { ...mail, createMailer };

if (require.main === module) {
    if (process.argv[2] !== '--verify') {
        console.error('Usage: node src/services/mail.js --verify');
        process.exitCode = 2;
    } else {
        mail.available().then(ok => {
            if (ok) console.log('SMTP TLS and authentication verified. No message was sent.');
            else {
                console.error('SMTP verification failed (' + mail.failure() + '). No message was sent.');
                process.exitCode = 1;
            }
        });
    }
}
