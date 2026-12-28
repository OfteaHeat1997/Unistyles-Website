const {test} = require('node:test');
const assert = require('node:assert/strict');
const {diagnose} = require('../src/services/mailStatus');

test('distinguish missing MX from DNS failure and do not expose secrets', async () => {
    const report = await diagnose({
        resolveMx: async () => [{exchange:'.'}],
        resolveTxt: async key => { throw Object.assign(Error('private'), {
            code: key.startsWith('_') ? 'ETIMEOUT' : 'ENODATA'
        }); }
    }, {available: async () => false, failure: () => 'private'});
    assert.deepEqual(report,{mx:'missing',spf:'missing',dmarc:'unknown',smtp:'unknown'});
});

test('accept multiple MX, detect split TXT and duplicate SPF without sending', async () => {
    const report = await diagnose({
        resolveMx: async () => [{exchange:'one.test'},{exchange:'two.test'}],
        resolveTxt: async key => key.startsWith('_') ? [['v=DM','ARC1; p=none']] :
            [['verification=private'],['v=sp','f1 -all'],['v=spf1 ~all']]
    }, {available: async () => true, failure: () => null});
    assert.deepEqual(report,{mx:'found',spf:'multiple',dmarc:'found',smtp:'ready'});
});
