import test from 'node:test'
import assert from 'node:assert/strict'
import {setupTasks} from '../src/utils/dispatchSetup.js'

const now = Date.parse('2026-12-28T20:00:00Z')
const zone = {slug:'near', is_active:true, polygon:[[1,2],[3,4],[5,6]]}
const slot = {area:'near', available:1, cutoff:'2026-12-28 16:01'}
test('only active zones with missing setup are listed', () => {
  assert.deepEqual(setupTasks({zones:[zone,{...zone,is_active:false,polygon:null}],runs:[slot]},now),[])
  assert.deepEqual(setupTasks({zones:[{...zone,polygon:[]}],runs:[slot]},now),
    [{name:'Zona cercana',area:'near',hasMap:false,hasSlot:true}])
})
test('other zones, closed, departed, full and cutoff slots are unavailable', () => {
  const runs = [{area:'far'},{closed:true},{departed_at:'today'},{available:0},{cutoff:'2026-12-28 16:00'}]
    .map(change=>({...slot,...change}))
  assert.equal(setupTasks({zones:[zone],runs},now)[0].hasSlot,false)
})
test('use server boundary check and explain what prevents booking', () => {
  const tasks = runs => setupTasks({zones:[{...zone,hasMap:false}],runs},now)[0]
  assert.equal(tasks([slot]).hasMap,false)
  assert.equal(tasks([]).message,'Sin fechas programadas')
  assert.equal(tasks([{...slot,available:0}]).message,'Sin cupos libres')
  assert.equal(tasks([{...slot,closed:true}]).message,'Rutas cerradas o en camino')
  assert.equal(tasks([{...slot,cutoff:'2026-12-28 16:00'}]).message,'Ya pasó la hora de cierre')
})
