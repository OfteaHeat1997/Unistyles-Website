import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import DeliveryMap from './DeliveryMap'
import { authHeaders, mapLink, whatsapp } from '../utils/delivery'

async function request(path,body) {
  const res=await fetch('/api/admin/routes'+path,{
    headers:{...authHeaders(),'Content-Type':'application/json'},cache:'no-store',
    method:body?'PUT':'GET',body:JSON.stringify(body)
  })
  if(!res.ok) throw new Error('Unable to load or save route')
  if(!body) return res.json()
}

export default function RouteReport({refresh,mode,go}) {
  const [id,select]=useState('')
  const [message,setMessage]=useState('')
  const open=true
  const [period,periodSet]=useState('Todo')
  const [day,daySet]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Curacao'}))
  const team=useQuery({queryKey:['team'],gcTime:0,queryFn:async()=> (await fetch('/api/admin/team',{headers:authHeaders()})).json()})
  async function change(path,values={}){
    const res=await fetch('/api/admin/routes/'+id+'/'+path,{method:'PUT',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify(values)})
    setMessage(res.ok?'Guardado':'Revisa las entregas pendientes y el estado de la ruta.')
    report.refetch()
  }
  const report=useQuery({queryKey:['routes',refresh],enabled:open,queryFn:()=>request(''),refetchInterval:60000,gcTime:0})
  const stops=useQuery({queryKey:['stops',id,refresh],enabled:open && !!id,queryFn:()=>request('/'+id),refetchInterval:60000,gcTime:0})
  const estimate=useQuery({queryKey:['estimate',id,refresh],enabled:!!id&&mode==='Rutas',gcTime:0,queryFn:()=>request('/'+id+'/estimate')})
  const list=(report.data || []).filter(r=>period==='Todo'||(period==='Día'?r.day===day:period==='Semana'?r.day>=day&&Date.parse(r.day)<Date.parse(day)+7*86400000:r.day.startsWith(day.slice(0,period==='Mes'?7:4))))
  const areas=[...new Set(list.map(r=>r.area))]
  const expense=r=>Number(r.fuel)+Number(r.expenses)+Number(r.retry_cost)
  const manifest={}
  let distance=0
  stops.data?.forEach((stop,i,all)=>{
    if(i){
      const a=all[i-1].shipping_address,b=stop.shipping_address
      distance+=111.195*Math.hypot(a.lat-b.lat,(a.lng-b.lng)*0.978)
    }
    stop.items?.forEach(item=>{
      const key=[item.sku,item.name,item.color,item.size].filter(Boolean).join(' · ')
      manifest[key]=(manifest[key]||0)+item.qty
    })
  })
  function download(){
    const fields=['day','area','window_label','booked','delivered','failures','free','transported','revenue','km','minutes','fuel','expenses','retry_cost','margin','net']
    const csv=[fields,...list.map(r=>fields.map(k=>k==='net'?(r.fuel==null?'':(r.revenue-expense(r)).toFixed(2)):r[k]))].map(row=>row.join(',')).join('\r\n')
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}))
    link.download='UniStyles-'+day+'.csv'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  const route=list.find(r=>String(r.id)===id)
  const cost=route?.fuel==null?null:expense(route)
  async function save(e) {
    e.preventDefault()
    const values=Object.fromEntries([...new FormData(e.target)].map(([key,v])=>[key,Number(v)]))
    try {
      await request('/'+id,values)
      await report.refetch()
      setMessage('Gastos guardados')
    } catch(err){setMessage(err.message)}
  }
  return <section className="calendar">
    {open && <>
      {mode==='Finanzas'&&<>
        <label>Desde<input type="date" value={day} onChange={e=>daySet(e.target.value)}/></label>
        {['Día','Semana','Mes','Año','Todo'].map(p=><button key={p} aria-pressed={period===p} onClick={()=>periodSet(p)}>{p}</button>)}
        <button onClick={download}>Descargar CSV</button>
        {areas.map(zone=>{
          const rows=list.filter(r=>r.area===zone&&(r.booked||r.failures||r.km!=null))
          const total=k=>rows.reduce((n,r)=>n+Number(r[k]),0)
          const costs=rows.reduce((n,r)=>n+expense(r),0)
          return <div key={zone}><strong>{zone} · {total('delivered')} entregas · {total('free')} gratis</strong>
            <p>Ingresos XCG {total('revenue').toFixed(2)} · {total('km')} km · {total('minutes')} min · {total('failures')} fallidas</p>
            <p>{rows.some(r=>r.fuel==null)?'Faltan gastos por registrar':'Resultado XCG '+(total('revenue')-costs).toFixed(2)}</p></div>
        })}
      </>}
      <label>Ruta<select value={id} onChange={e=>{select(e.target.value);setMessage('')}}>
        <option value="">Elige una ruta</option>
        {[...list].sort((a,b)=>Number(!a.booked&&!a.failures)-Number(!b.booked&&!b.failures)).map(r=>
          <option value={r.id} key={r.id}>{r.day} · {r.area} · {r.window_label} · {r.booked} pedidos</option>)}
      </select></label>
      {(report.isError||stops.isError) && <p role="alert">Could not load route. Refresh to retry.</p>}
      {route && <>
        {mode==='Rutas' && <>
        {!route.departed_at && <label>Repartidora<select value={route.driver_id||''} onChange={e=>change('driver',{driver:e.target.value||null})}>
          <option value="">Yo misma</option>
          {team.data?.filter(t=>t.logistics_role==='driver').map(t=><option key={t.id} value={t.id}>{t.email}</option>)}
        </select></label>}
        <button onClick={()=>go('Pedidos',{run:id})}>Organizar pedidos</button>
        {!route.finished_at && <button onClick={()=>go('Reparto',{run:id})}>{route.departed_at?'Continuar ruta':'Iniciar ruta'}</button>}
        {route.departed_at&&!route.finished_at&&<button onClick={()=>change('finish')}>Finalizar ruta</button>}
        <details><summary>Lista para preparar</summary>{Object.entries(manifest).map(([name,n])=><p key={name}>{n} × {name}</p>)}</details>
        {!!stops.data?.length && <DeliveryMap key={id} stops={stops.data}/>}
        {estimate.data?.minutes && <p>Recorrido restante entre paradas · {estimate.data.km} km · {estimate.data.minutes} min sin contar las entregas</p>}
        <p>{distance.toFixed(1)} km en línea recta entre paradas. Primero la prioridad más alta y después la parada más cercana. Ajusta la prioridad en cada pedido.</p>
        {stops.data?.map(({id,shipping_address:a,order_number,status,appointment},i)=><div key={id} style={{paddingBlock:10}}>
          <strong>{i+1}. {order_number} · {appointment?.slice(0,5)} · {status}</strong>
          <p>{a.name} · {a.street}</p>
          <a target="_blank" rel="noreferrer" href={mapLink(a,true)}>Navegar ↗</a> · <a href={'tel:'+a.phone}>Llamar</a> · <a target="_blank" rel="noreferrer" href={whatsapp('UniStyles · '+order_number,a.whatsapp||a.phone)}>WhatsApp ↗</a>
        </div>)}
        </>}
        <h3>Resultado de la ruta · XCG</h3>
        <p>Margen de productos · {route.margin??'Faltan costos de compra'}</p>
        <p>{route.delivered} entregadas · {route.free} gratis · {route.failures} fallidas</p>
        <p>Mercancía {route.transported} · Ingresos de entrega {route.revenue}</p>
        {cost===null?<p>Registra los gastos para ver el resultado.</p>:<p>Gastos {cost.toFixed(2)} · Por entrega {route.delivered?(cost/route.delivered).toFixed(2):'—'} · Ganancia de envío {(Number(route.revenue)-cost).toFixed(2)}</p>}
        <form key={id} onSubmit={save}>
          {Object.entries({km:'Distancia (km)',minutes:'Duración (min)',fuel:'Combustible',expenses:'Otros gastos',retry_cost:'Gastos de reentrega'}).map(([field,label])=>
            <label key={field}>{label}<input required name={field} type="number" min="0" max="999999" step={field==='minutes'?1:0.01} defaultValue={route[field]??''}/></label>)}
          <button>Guardar gastos</button>
        </form>
        <p role="status">{message}</p>
      </>}
    </>}
  </section>
}
