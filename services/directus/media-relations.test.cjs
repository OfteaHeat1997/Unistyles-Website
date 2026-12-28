const test = require('node:test')
const assert = require('node:assert/strict')
const { inspect, task } = require('./media-relations.cjs')
const key = 'pages.featured_image'
const field = { collection: 'pages', field: 'featured_image', type: 'uuid', schema: { is_nullable: true }, meta: { special: ['file'] } }

test('default inspection performs reads only', async () => {
  const result = await task(async (path, body) => {
    assert.equal(body, undefined)
    if (path === '/relations') return []
    const [, , collection, name] = path.split('/')
    return { ...field, collection, field: name }
  }, [])
  assert.equal(Object.keys(result).length, 5)
  assert.equal(result[key], 'missing relation')
})

test('incompatible metadata and foreign keys stop the repair', () => {
  assert.match(inspect(key, { ...field, type: 'integer' }, []), /review/)
  assert.match(inspect(key, field, [{...field, related_collection:'other'}]), /review/)
  assert.match(inspect(key, {...field, schema:{is_nullable:true,foreign_key_table:'other'}}, []), /review/)
})

test('only an explicit single allowed field can be linked, verified and rerun', async () => {
  const relations = []
  const api = async (path, body) => {
    if (body) {
      assert.equal(path, '/relations')
      assert.equal(body.related_collection,'directus_files')
      assert.equal(body.field,'featured_image')
      assert.equal(body.schema.on_delete,'NO ACTION')
      relations.push(body)
    }
    return path === '/relations' ? relations.slice() : field
  }
  for (const args of [['--apply'],['--apply=customers.image'],['--apply='+key, '--force']]) await assert.rejects(task(api,args))
  for (let i=0; i<2; i++) assert.equal((await task(api,['--apply='+key]))[key],'linked')
  assert.equal(relations.length,1)
})

test('no write follows a failed schema read', async () => {
  let writes = 0
  await assert.rejects(task(async (path, body) => {
    if (body) writes++
    if (path === '/relations') return []
    throw new Error('Unavailable')
  }, ['--apply='+key]))
  assert.equal(writes,0)
})
