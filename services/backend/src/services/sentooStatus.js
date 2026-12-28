// Configuration only. No account identifiers or transaction requests.
function sentooStatus(config, env, configured) {
    if (!configured) return 'credentials';
    if (env.NODE_ENV === 'production' && config.sandbox) return 'sandboxBlocked';
    const origin = env.SITE_URL || env.FRONTEND_URL ||
        (env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
    try {
        const site = new URL(origin);
        const local = env.NODE_ENV !== 'production' && site.protocol === 'http:' &&
            ['localhost','127.0.0.1','[::1]'].includes(site.hostname);
        if ((!local && site.protocol !== 'https:') || site.username || site.password ||
            site.search || site.hash || site.pathname !== '/') return 'site';
    } catch { return 'site'; }
    return config.sandbox ? 'sandbox' : 'live';
}
module.exports = sentooStatus;
