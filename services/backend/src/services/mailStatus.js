const { Resolver } = require('node:dns').promises;
const mail = require('./mail');

// Only probe the store's domain. Never return DNS contents or provider replies.
const domain = 'unistylescuracao.com';
async function records(lookup, select) {
    try {
        const matches = (await lookup()).filter(select);
        return matches.length === 0 ? 'missing' : matches.length === 1 ? 'found' : 'multiple';
    } catch (error) {
        return ['ENODATA', 'ENOTFOUND'].includes(error.code) ? 'missing' : 'unknown';
    }
}

async function diagnose(resolver = new Resolver({timeout: 3000, tries: 1}), smtp = mail) {
    const [mx, spf, dmarc, ready] = await Promise.all([
        records(() => resolver.resolveMx(domain), row => !!row.exchange && row.exchange !== '.'),
        records(() => resolver.resolveTxt(domain), row => /^v=spf1(\s|$)/i.test(row.join('').trim())),
        records(() => resolver.resolveTxt('_dmarc.' + domain), row => /^v=DMARC1\s*;/i.test(row.join('').trim())),
        smtp.available()
    ]);
    const failure = smtp.failure();
    const reason = ['configuration','authentication','timeout','TLS','connection'].includes(failure)
        ? failure : 'unknown';
    return {mx: mx === 'multiple' ? 'found' : mx, spf, dmarc, smtp: ready ? 'ready' : reason};
}

module.exports = { diagnose };
