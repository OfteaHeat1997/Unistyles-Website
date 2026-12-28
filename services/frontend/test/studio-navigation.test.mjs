import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pages, previewPage, studioTarget } from '../src/services/studioNavigation.js'
import { storeCategories, storeBrands } from '../src/components/storeNavigation.js'
import { studio } from '../src/services/homeContent.js'

test('the Spanish selector allows exactly the seven public preview screens', () => {
  for (const key of ['home','about','contact','faq','shipping','privacy','terms']) {
    assert.ok(pages[key])
    assert.equal(previewPage(key), key)
  }
  for (const other of ['constructor','__proto__','checkout','account',null]) assert.equal(previewPage(other),'home')
})
test('singleton links do not append an item number', () => {
  assert.deepEqual(studioTarget({collection:'homepage', item:1, fields:['hero_slides']}),
    {path:'/admin/content/homepage',label:'Fotos principales'})
  assert.equal(studioTarget({collection:'business_settings',item:null}).path,'/admin/content/business_settings')
})
test('record links require a valid key and known public content collection', () => {
  for (const collection of ['pages','categories','brands','products']) {
    assert.equal(studioTarget({collection,item:43}).path,'/admin/content/'+collection+'/43')
    for (const item of [undefined, '../wrong', '1?user=2', '', '/users']) assert.equal(studioTarget({collection,item}), null)
  }
  assert.equal(studioTarget({collection:'directus_users',item:2}), null)
})
test('the ordinary storefront and records with missing IDs never emit edit targets', () => {
  assert.deepEqual(studio('pages',10,'title'),{})
  globalThis.document = {documentElement:{hasAttribute: key => key === 'data-us-studio'}}
  try {
    assert.deepEqual(studio('pages',null,'content'),{})
    assert.equal(JSON.parse(studio('homepage',null,'hero_slides')['data-us-edit']).fields[0],'hero_slides')
    assert.equal(JSON.parse(studio('products',59,'price')['data-us-edit']).item,59)
  } finally {delete globalThis.document}
})
test('the chosen Directus label reaches the existing fragrance route and hidden categories stay hidden', () => {
  const links=storeCategories([{id:1,name:'Aromas',slug:'colonias'},{id:2,name:'Hidden',slug:'bras',showInMenu:false}])
  assert.equal(links.length,1)
  assert.equal(links[0].name,'Aromas')
  assert.equal(links[0].link,'/perfume')
  assert.equal(storeCategories([]).find(c=>c.slug==='perfume').name,'Fragrances')
})
test('brand names, logos and new, featured brands come from the CMS', () => {
  const brands=storeBrands([{id:7,slug:'esika',name:'Ésika Curaçao',logo:'/assets/1'},
    {id:25,slug:'new-brand',name:'New brand',featured:true},{id:5,slug:'leonisa',featured:false},
    {id:2,name:'Bad',slug:'//external'}])
  assert.deepEqual(brands.map(b=>b.link),['/brand/esika','/brand/new-brand'])
  assert.equal(brands[0].name,'Ésika Curaçao')
  assert.equal(brands[0].image,'/assets/1')
  assert.equal(brands[1].recordId,25)
  assert.ok(storeBrands([]).every(b=>!b.recordId))
})

import { pageImage } from '../src/services/pageMedia.js'
import { faqEntries } from '../src/services/faqContent.js'

test('rich-text photos are rebuilt from CMS asset keys without HTML or query credentials', () => {
  const id = 'fb08b42a-18f5-46cf-889a-cf18670a1abb'
  const cms = 'https://cms.example'
  const path = '/assets/' + id
  assert.equal(pageImage(cms + path + '/photo.webp?width=320', cms), cms + path)
  assert.equal(pageImage(path + '?key=small', cms), cms + path)
  assert.equal(pageImage(path), path)
  // Directus Add/Edit Image can append the original extension to the UUID.
  assert.equal(pageImage(cms + path + '.png', cms), cms + path)
  assert.equal(pageImage(path + '.JPG?fit=cover', cms), cms + path)
  assert.equal(pageImage(path + '.html', cms), null)
  for (const src of ['https://outside.test'+path, cms+'.external.test'+path, 'data:image/png;base64,test', '//evil'+path, path+'x', '/assets/name.png', null]) {
    assert.equal(pageImage(src,cms), null)
  }
})
test('FAQ photos stay with their own answer and an image alone never replaces default copy', () => {
  const heading = {type:'heading',text:'Question'}
  const image = {type:'image',src:'/assets/test',alt:'Sizes'}
  assert.deepEqual(faqEntries([heading,image]),[])
  assert.deepEqual(faqEntries([heading,{type:'paragraph',text:'Answer'},image]),[{question:'Question',answers:['Answer',image]}])
})

import { catalogUrl } from '../src/services/catalogUrl.js'
test('only numbered UniStyles previews use the read-only public catalog gateway', () => {
  const cms = 'https://cms.unistylescuracao.com'
  const preview = 'https://3.unistylescuracao.com'
  assert.equal(catalogUrl('/brands',cms,preview).href, preview+'/store-catalog/brands')
  for (const host of ['https://unistylescuracao.com', 'https://www.unistylescuracao.com',
    preview+'.invalid', 'https://3xunistylescuracao.com', 'http://localhost:5173']) {
    assert.equal(catalogUrl('/brands',cms,host).href, cms+'/items/brands')
  }
  assert.equal(catalogUrl('/pages','',preview).href, preview+'/items/pages')
  assert.equal(catalogUrl('/products/20','https://other.example',preview).href, 'https://other.example/items/products/20')
})
