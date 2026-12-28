import {test} from 'node:test'
import assert from 'node:assert/strict'
import {profileContent} from '../src/services/profileContent.js'
const fallback = {name:'Shop',location:'Island',social:{instagram:'https://instagram.com/shop'},hours:{weekdays:'9-5'}}
test('business profile reads CMS and validates external URL',()=>{
 const result=profileContent({storeName:'UniStyles',address:'Curaçao',businessHours:{weekdays:'10-6'},socialLinks:{instagram:'https://www.instagram.com/new'}},fallback)
 assert.equal(result.hours.weekdays,'10-6');assert.equal(result.social.instagram,'https://www.instagram.com/new');assert.equal(result.location,'Curaçao')
})
test('invalid CMS fields fall back without exposing arbitrary links',()=>{
 const result=profileContent({address:{x:1},socialLinks:{instagram:'https://instagram.com.evil.example'},businessHours:{weekdays:null}},fallback)
 assert.equal(result.location,'Island');assert.equal(result.social.instagram,fallback.social.instagram);assert.equal(result.hours.weekdays,'9-5')
})
