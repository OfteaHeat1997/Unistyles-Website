import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import DeliveryMap from './DeliveryMap'
import { authHeaders } from '../utils/delivery'
import './routes.css'

export function useCalendar(enabled) {
  return useQuery({
    queryKey: ['dispatch-calendar'], enabled, staleTime:0, gcTime:0,
    queryFn: async () => {
      const res = await fetch('/api/admin/calendar',{headers:authHeaders(),cache:'no-store'})
      if (!res.ok) throw new Error('Calendar unavailable')
      return res.json()
    }
  })
}

export default function RouteCalendar({calendar, refresh,section,initialArea}) {
  const cache=useQueryClient()
  const [weekly,setWeekly]=useState(true)
  const [draw,setDraw]=useState(!!initialArea && section==='Mapa y zonas')
  const days=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado']
  const [area,setArea]=useState(initialArea || (section==='Mapa y zonas'?'near':'pickup'))
  const [ring,setRing]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const data=calendar.data
  const zone=data?.zones.find(z=>z.slug===area)
  const boundary=ring ?? zone?.polygon ?? []

  async function save(path,body) {
    setBusy(true)
    setMessage('')
    try {
      const res=await fetch('/api/admin/calendar'+path,{
        method:path?'PUT':'POST',headers:{...authHeaders(),'Content-Type':'application/json'},
        body:JSON.stringify(body)
      })
      if (!res.ok) throw new Error((await res.json()).error || 'Check this window.')
      await calendar.refetch()
      setMessage('Guardado')
      cache.invalidateQueries({queryKey:['delivery','zones']})
      refresh()
    } catch (err) {setMessage(err.message)}
    finally {setBusy(false)}
  }

  return <details className="calendar" open={!!section}>
    <summary>Organizar horarios y zonas</summary>
    {calendar.isError && <p role="alert">No pudimos cargar el calendario. Vuelve a intentarlo.</p>}
    <fieldset disabled={busy}>
      {data && <>
        {section==='Configuración' && <details open>
          <summary>Teléfono y WhatsApp de la tienda</summary>
          <p>Escribe 7 dígitos de Curaçao o el número internacional. Deja un campo vacío para usar el contacto del catálogo.</p>
          <form key={JSON.stringify([data.policy.storePhone,data.policy.storeChat])} onSubmit={e=>{
            e.preventDefault()
            save('/contact',Object.fromEntries(new FormData(e.target)))
          }}>
            <label>Teléfono fijo o móvil<input type="tel" name="storePhone" maxLength={30} defaultValue={data.policy.storePhone}/></label>
            <label>WhatsApp para consultas<input type="tel" name="storeChat" maxLength={30} defaultValue={data.policy.storeChat}/></label>
            <button className="btn-shop">Guardar contactos</button>
          </form>
          <p>Los avisos automáticos salen de la cuenta de WhatsApp Business conectada.</p>
        </details>}
        {section==='Configuración' && <details><summary>Mensajes y reentrega</summary>
          <form onSubmit={e=>{
            e.preventDefault()
            const f=Object.fromEntries(new FormData(e.target))
            save('/settings/tracking',{seconds:Number(f.seconds),retry:Number(f.retry),auto:!!f.auto,
              messages:Object.fromEntries(Object.keys(data.tracking.messages).map(k=>[k,f[k]]))})
          }}>
            <label>Proponer por reentrega (XCG)<input type="number" step=".01" min="0" required name="retry" defaultValue={data.tracking.retry}/></label>
            <label>Actualizar ubicación cada<select name="seconds" defaultValue={data.tracking.seconds}>{[15,20,25,30].map(n=><option key={n} value={n}>{n} segundos</option>)}</select></label>
            <label><input type="checkbox" name="auto" disabled={!data.automatic} defaultChecked={data.tracking.auto}/> Avisos automáticos {data.automatic?'':'· en prueba'}</label>
            {Object.entries(data.tracking.messages).map(([k,v])=><label key={k}>{{confirmed:'Confirmado',prepared:'Preparado',shipped:'En camino',nearby:'Cerca',delivered:'Entregado',pickup:'Listo para recoger',scheduled:'Horario',incident:'Problema',rescheduled:'Cambio de horario'}[k]}
              <textarea name={k} required maxLength={500} defaultValue={v}/></label>)}
            <button>Guardar avisos</button>
          </form>
        </details>}
        {section==='Mapa y zonas' && <details><summary>Crear zona</summary>
          <form onSubmit={e=>{e.preventDefault();save('/settings/new-zone',{name:e.target.elements.zoneName.value,fee:Number(e.target.elements.fee.value)})}}>
            <input name="zoneName" placeholder="Nombre de la zona" required/><input name="fee" placeholder="Tarifa XCG" type="number" step=".01" min="0" required/>
            <button>Crear zona inactiva</button>
          </form>
        </details>}
        <details open={section==='Configuración'}>
          <summary>Dirección, tarifas y preparación</summary>
          <form key={JSON.stringify([data.policy,data.zones])} onSubmit={e=>{
            e.preventDefault()
            const values=Object.fromEntries(new FormData(e.target))
            for(const k of ['leadDays','threshold','near','far','bandabou']) values[k]=Number(values[k])
            values.options=Object.fromEntries(data.zones.map(z=>[z.slug,{fee:Number(values[z.slug]),active:!!values[z.slug+'Active'],free:!!values[z.slug+'Free'],cutoff:values[z.slug+'Cut']}]))
            save('/policy',values)
          }}>
            <label style={{gridColumn:'1/-1'}}>Dirección de recogida<input required name="address" defaultValue={data.policy.address}/></label>
            <label>Hora de corte<input required type="time" name="cutoff" defaultValue={data.policy.cutoff}/></label>
            <label>Días de preparación<input required type="number" min="1" max="7" name="leadDays" defaultValue={data.policy.leadDays}/></label>
            <label>Gratis desde XCG<input type="number" required min="0" step=".01" name="threshold" defaultValue={data.policy.threshold}/></label>
            {data.zones.map(z=><div key={z.slug}><label>{z.name} · XCG<input type="number" min="0" step=".01" required name={z.slug} defaultValue={z.fee}/></label>
              <label><input type="checkbox" name={z.slug+'Active'} defaultChecked={z.is_active}/> Zona activa</label>
              <label>Corte especial (opcional)<input type="time" name={z.slug+'Cut'} defaultValue={z.route_cutoff?.slice(0,5)}/></label>
              <label><input type="checkbox" name={z.slug+'Free'} defaultChecked={z.free_enabled}/> Permitir envío gratis {z.slug==='bandabou'&&'solo con aprobación'}</label>
            </div>)}
            <button className="btn-shop">Guardar ajustes</button>
          </form>
        </details>
        <details>
          <summary>Festivos y vacaciones</summary>
          <form onSubmit={e=>{e.preventDefault();save('/holiday',{day:e.target.elements.day.value,until:e.target.elements.until.value||undefined,closed:true})}}>
            <label>Desde<input type="date" name="day" required/></label>
            <label>Hasta (opcional)<input type="date" name="until"/></label><button>Bloquear</button>
          </form>
          {data.holidays.map(day=><button key={day} onClick={()=>save('/holiday',{day,closed:false})}>Reabrir {day}</button>)}
          <p>Revisa y reprograma los pedidos afectados.</p>
        </details>
      </>}
      <label>Servicio
        <select value={area} onChange={e=>{setArea(e.target.value); setDraw(false); setRing(null); setMessage('')}}>
          <option value="pickup">Pickup</option>
          {data?.zones.map(z=><option key={z.slug} value={z.slug}>{z.name}</option>)}
        </select>
      </label>
      {zone && <details key={area} open={draw} onToggle={e=>setDraw(e.currentTarget.open)}>
        <summary>Límites · {boundary.length} puntos</summary>
        <p>Toca el contorno en orden. Guarda solo límites aprobados. Si se cruzan dos zonas se pedirá confirmación.</p>
        {draw && <DeliveryMap key={area} boundary={boundary} onPick={(lat,lng)=>setRing([...boundary,[lat,lng]])}/>}
        <button type="button" onClick={()=>setRing(boundary.slice(0,-1))}>Deshacer</button>
        <button type="button" onClick={()=>setRing([])}>Borrar dibujo</button>
        <button type="button" disabled={!ring} onClick={()=>window.confirm('¿Guardar estos límites?') && save('/zone/'+area,{polygon:ring})}>Guardar límites</button>
      </details>}
      {area==='bandabou' && <p>Bandabou · Solo viernes, 14:00–17:00</p>}
      <label>Frecuencia<select value={weekly?'weekly':'once'} onChange={e=>setWeekly(e.target.value==='weekly')}>
        <option value="weekly">Cada semana</option><option value="once">Una fecha</option>
      </select></label>
      <form key={area} onSubmit={e=>{
        e.preventDefault()
        const values=Object.fromEntries(new FormData(e.target))
        save('',{...values,area,weekly,weekday:Number(values.weekday),capacity:Number(values.capacity)})
      }}>
        {weekly?<label>Día<select name="weekday" defaultValue={area==="bandabou"?5:1}>
          {days.map((d,i)=>(area!=='bandabou'||i===5)&&<option key={d} value={i}>{d}</option>)}
        </select></label>:<label>Fecha<input required type="date" name="day"/></label>}
         {area!=='bandabou' && ['09:00–12:00','14:00–17:00'].map(slot=><button type="button" key={slot} onClick={e=>{
          const fields=e.currentTarget.form.elements
          fields.start.value=slot.slice(0,5)
          fields.end.value=slot.slice(-5)
        }}>{slot}</button>)}
        <label>Inicio<input required type="time" name="start" readOnly={area==='bandabou'} defaultValue={area==='bandabou'?'14:00':'09:00'}/></label>
        <label>Fin<input required type="time" name="end" readOnly={area==='bandabou'} defaultValue={area==='bandabou'?'17:00':'12:00'}/></label>
        <label>Cupos<input required type="number" min="1" max="100" name="capacity"/></label>
        <button className="btn-shop">Publicar horario</button>
      </form>
      {data?.weekly.filter(w=>w.area===area).map(w=><form key={w.id} onSubmit={e=>{
        e.preventDefault()
        save('/weekly/'+w.id,{active:w.active,capacity:Number(e.target.elements.capacity.value)})
      }}>
        <label>{days[w.weekday]} · {w.window_label}
          <input required name="capacity" type="number" min="1" max="100" defaultValue={w.capacity}/>
        </label>
        <button>Guardar cupos</button>
        <button type="button" onClick={()=>save('/weekly/'+w.id,{active:!w.active,capacity:w.capacity})}>{w.active?'Pausar ruta':'Activar ruta'}</button>
      </form>)}
      <p>Para cambiar el horario, pausa la ruta, publica el nuevo horario y revisa las reservas.</p>
      <details>
        <summary>Fechas y reservas</summary>
        {data?.runs.filter(r=>r.area===area).map(r=><form key={r.id+'-'+r.capacity} onSubmit={e=>{
          e.preventDefault()
          save('/'+r.id,{closed:r.paused,capacity:Number(e.target.elements.capacity.value)})
        }}>
          <label>{r.day} · {r.window_label} · {r.capacity-r.available} reservas {r.departed_at && " · Departed"}
            <input type="number" min="1" max="100" name="capacity" defaultValue={r.capacity} required/>
          </label>
          <button>Guardar cupos</button>
          {r.holiday || r.recurring_active===false ? <p>Cerrado por festivo o pausa</p> :
          <button type="button" onClick={()=>save('/'+r.id,{closed:!r.paused})}>{r.paused?'Reabrir':'Cerrar reservas'}</button>}
        </form>)}
      </details>
      <p role="status">{message}</p>
    </fieldset>
  </details>
}
