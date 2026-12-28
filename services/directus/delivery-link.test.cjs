const test = require('node:test')
const assert = require('node:assert/strict')
const {install} = require('./delivery-link.cjs')

test('preview, apply and repeat keep existing modules and links', async () => {
  const original = [{id:'content',type:'module'}, {id:'custom', type:'link', url:'/custom'}]
  let bar = original, writes = 0
  const request = async next => {
    if (next) { writes++; bar = next }
    return bar
  }
  await install(request, false)
  assert.equal(writes, 0)
  await install(request, true)
  await install(request, true)
  assert.equal(writes, 1)
  assert.deepEqual([bar[0],bar[2]], original)
  assert.equal(bar[1].url, 'https://unistylescuracao.com/admin/delivery')
})

test('never overwrite defaults, conflicting links or a concurrently modified menu', async () => {
  for (const bar of [null, [{name:'Mis entregas'}]]) {
    await assert.rejects(install(async () => bar,true), /Menú|Ya existe/)
  }
  let reads = 0
  await assert.rejects(install(async () => [{id:++reads}],true), /cambió/)
  assert.equal(reads, 2)
})
