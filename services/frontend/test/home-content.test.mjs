import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fileURL, slidesFrom, selection, inOrder, localLink, promoFrom} from '../src/services/homeContent.js'
const image='fb08b42a-18f5-46cf-889a-cf18670a1abb'
const video='eb0d542a-18f5-46cf-889a-cf18670a1abc'
test('UUID from the current schema or expanded file',()=>{
  assert.equal(fileURL({id:image}),fileURL(image))
  assert.equal(fileURL('broken'),null)
  assert.equal(fileURL('https://outside.test/'),null)
})
test('unpublished, broken and empty slides do not become empty media',()=>{
  const slides = slidesFrom([null,{image,visible:false},{image:'name'},{image,title:'Photo'},{video:null,type:'video'}])
  assert.equal(slides.length,1)
  assert.equal(slides[0].type,'image')
  assert.deepEqual(slidesFrom({}),[])
})
test('a later video can use a cover and an explicit order',()=>{
  const result=slidesFrom([{image,sort_order:2},{video,poster:image,sort_order:1}])
  assert.deepEqual(result.map(s=>s.type),['video','image'])
  assert.equal(result[0].poster,fileURL(image))
  assert.equal(result[0].image,fileURL(video))
})
test('CTA accepts internal routes only',()=>{
  for (const bad of ['//bad','/\\bad','javascript:alert(1)','https://example.com']) assert.equal(localLink(bad),'/')
  assert.equal(localLink('/bras?x=1'),'/bras?x=1')
})
test('product references use current data without duplicating products or reordering',()=>{
  const ids = selection([{product:7},{id:5,price:9},7,0,500])
  assert.deepEqual(inOrder([{id:5,price:25},{id:7,price:10}],ids),[{id:7,price:10},{id:5,price:25}])
  assert.deepEqual(selection([{category:1},2],'category'),['1','2'])
})
test('promo accepts both JSON and one-item Directus repeaters',()=>{
  const data = {image,enabled:false,brands_title:'Brands'}
  assert.deepEqual(promoFrom(data),promoFrom([data]))
  assert.equal(promoFrom([data]).brandsTitle,'Brands')
  assert.equal(promoFrom(data).enabled,false)
})
test('native Directus collection item picker uses key, accepts only the expected collection',()=>{
  const selected = [{key:29,collection:'products'}, {key:3,collection:'categories'}, {key:7,collection:'products'}, {collection:'products',key:29}]
  assert.deepEqual(selection(selected), ['29','7'])
  assert.deepEqual(selection(selected,'category'), ['3'])
  assert.deepEqual(selection([{key:'',collection:'products'},{key:'17,42',collection:'products'}]),[])
})
test('content from the photo picker stays in manual order',()=>{
  const rows = [{title:'Uno',title_line_2:'A',image,button_link:'/bras'}, {title:'Dos',image:video,button_link:'/accesorios'}]
  assert.deepEqual(slidesFrom(rows).map(s=>s.title),['Uno','Dos'])
  assert.deepEqual(slidesFrom(rows.reverse()).map(s=>s.title),['Dos','Uno'])
  assert.equal(slidesFrom([{image,button_link:'//external.example'}])[0].buttonLink,null)
})
