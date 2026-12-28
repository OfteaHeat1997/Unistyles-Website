const test = require('node:test');
const assert = require('node:assert/strict');
const status = require('../src/services/sentooStatus');
const production = {NODE_ENV:'production',SITE_URL:'https://unistylescuracao.com'};
test('diagnoses incomplete setup without enabling sandbox in production', () => {
    assert.equal(status({sandbox:false},production,false),'credentials');
    assert.equal(status({sandbox:true},production,true),'sandboxBlocked');
    assert.equal(status({sandbox:false},production,true),'live');
    assert.equal(status({sandbox:true},{NODE_ENV:'test'},true),'sandbox');
});
test('payment redirects require a valid site origin', () => {
    for(const SITE_URL of ['', 'bad', 'http://example.org','https://example.org/path','https://user@example.org']) {
        assert.equal(status({sandbox:false},{...production,SITE_URL},true),'site');
    }
    assert.equal(status({sandbox:false},{NODE_ENV:'production',FRONTEND_URL:production.SITE_URL},true),'live');
});
