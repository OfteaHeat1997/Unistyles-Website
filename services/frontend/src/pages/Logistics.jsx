import {setupTasks} from '../utils/dispatchSetup'
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {Navigate,Link} from 'react-router-dom'
import {useAuth} from '../contexts/AuthContext'
import {authHeaders} from '../utils/delivery'
import Connections from '../components/Connections'
import RouteCalendar,{useCalendar} from '../components/RouteCalendar'
import RouteReport from '../components/RouteReport'
import DispatchCard from '../components/DispatchCard'
import {states} from '../components/DeliveryProgress'
import DeliveryMap from '../components/DeliveryMap'

const cards={today:'Entregas de hoy',tomorrow:'Para mañana',new:'Nuevos',unpaid:'Por cobrar',prepare:'Por preparar',prepared:'Preparados',pickup:'Por recoger',shipped:'En camino',delivered:'Entregados',failed:'Intentos fallidos',bandabou:'Bandabou',revenue:'Ingresos por envío',incidents:'Incidencias',missing:'Faltan productos',late:'Revisar horario',pin:'Sin ubicación',inventory:'Revisar inventario',messages:'Avisos sin enviar',driver:'Modo repartidora'}
const primary=['Inicio','Pedidos','Preparación','Rutas']
const more=['Calendario','Mapa y zonas','Pickup','Incidencias','Finanzas','Configuración']
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Curacao'})
const zoneName=(data,key)=>data?.zones.find(z=>z.slug===key)?.name || key

async function api(path,body) {
  const res=await fetch('/api/admin/'+path,{method:body?'PUT':'GET',headers:{...authHeaders(),'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)})
  const data=await res.json().catch(()=>({}))
  if(!res.ok) throw Error(data.error||'No se pudo guardar. Revisa los datos.')
  return data
}

function Agenda({data,go}){
  const [day,setDay]=useState(today)
  const [span,setSpan]=useState('Semana')
  const start=new Date(day+'T00:00Z')
  if(span==='Mes') start.setUTCDate(1)
  const count=span==='Día'?1:span==='Semana'?7:new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate()
  return <section className="calendar">
    <input type="date" value={day} onChange={e=>e.target.value&&setDay(e.target.value)}/>
    {['Día','Semana','Mes'].map(k=><button key={k} aria-pressed={span===k} onClick={()=>setSpan(k)}>{k}</button>)}
    <div className="agenda">{Array.from({length:count},(_,i)=>{
      const date=new Date(+start+i*86400000).toISOString().slice(0,10)
      const list=data?.runs.filter(r=>r.day===date)||[]
      return <div key={date}><strong>{date.slice(5)}</strong>
        {list.map(r=><button key={r.id} onClick={()=>go('Pedidos',{run:r.id})}>{zoneName(data,r.area)} · {r.window_label} · {r.closed?'Cerrado':r.departed_at?'En ruta':r.available+' libres'}</button>)}
        {!list.length && <p>Sin servicio</p>}
      </div>
    })}</div>
  </section>
}

function Team(){
  const [note,setNote]=useState('')
  return <details className="calendar"><summary>Permisos del equipo</summary>
    <p>Usa el correo verificado de la persona que trabajará contigo.</p>
    <form onSubmit={async e=>{
      e.preventDefault()
      const fields=Object.fromEntries(new FormData(e.target))
      try {await api('team',{...fields,role:fields.role||null});setNote('Permisos guardados')}
      catch{setNote('Verifica el correo y la cuenta.')}
    }}>
      <input type="email" placeholder="Correo del equipo" name="email" required/>
      <select name="role"><option value="pack">Preparación</option><option value="driver">Repartidora</option><option value="">Quitar acceso</option></select>
      <button>Guardar permisos</button>
    </form>{note}
  </details>
}

export default function Logistics(){
  const {user,loading}=useAuth()
  const owner=user?.role==='admin', pack=user?.role==='pack', driver=user?.role==='driver'
  const [screen,setScreen]=useState('Inicio')
  const tab=pack?'Preparación':driver?'Reparto':screen
  const [target,setTarget]=useState(null)
  const [extra,setExtra]=useState(false)
  const [filters,setFilters]=useState({})
  const [page,setPage]=useState(1)
  const calendar=useCalendar(owner)
  const data=calendar.data
  const query=new URLSearchParams({...filters,page})
  const list=useQuery({queryKey:['logistics',user?.id,user?.role,query.toString()],enabled:owner||pack||driver,
    queryFn:()=>api('orders?'+query),refetchInterval:30000,gcTime:0})
  if(loading) return <p>Cargando…</p>
  if(!user) return <Navigate to="/login" state={{from:{pathname:'/admin/delivery'}}} replace/>
  if(!owner&&!pack&&!driver) return <Navigate to="/" replace/>
  const tasks=owner && data && !calendar.isError ? setupTasks(data) : []
  const orders=list.data?.orders||[]
  const summary=list.data?.summary
  function go(to,params={},zone=null){
    setTarget(zone)
    const group={'Preparación':'prepare',Pickup:'pickup',Incidencias:'incidents',Reparto:'driver'}[to]
    setScreen(to);setExtra(false);setPage(1);setFilters({...group&&{group},...params})
  }
  function refresh(){list.refetch();if(owner)calendar.refetch()}
  async function update(id,changes){
    if(changes.cancel){
      const res=await fetch('/api/orders/'+id+'/cancel',{method:'PUT',headers:authHeaders()})
      if(!res.ok) throw Error('Verifica el pago antes de cancelar.')
    } else await api('orders/'+id,changes)
    refresh()
  }
  const route=tab==='Reparto'
  const full=data?.runs.filter(r=>!r.closed&&!r.departed_at&&r.available===0)||[]
  return <main className="logistics">
    <header><small>UNISTYLES · CURAÇAO</small><h1>{tab==='Inicio'?'Mis entregas':tab}</h1>
      <p>{today()} · {list.isFetching?'Actualizando…':'Hora local de Curaçao'}</p><Link style={{color:'#fcead2'}} to={owner?'/admin':'/'}>Volver a {owner?'administración':'la tienda'}</Link></header>
    {owner && <nav>{primary.map(k=><button key={k} aria-pressed={tab===k} onClick={()=>go(k)}>{k}</button>)}
      <button aria-expanded={extra} onClick={()=>setExtra(!extra)}>Más</button>
      {extra && more.map(k=><button key={k} onClick={()=>go(k)}>{k}</button>)}</nav>}
    {(calendar.isError||list.isError) && <button role="alert" onClick={refresh}>Sin sincronizar · Volver a intentar</button>}
    {owner && list.data?.noCatalog && <p role="alert">Falta conectar el catálogo de productos. Aún no se pueden aceptar compras.</p>}
    {tab==='Inicio' && tasks.length>0 && <section className="calendar">
      <h2>Configura el reparto</h2>
      <p>Revisa las zonas que aún necesitan límites o un horario con cupos.</p>
      {tasks.map(task=><div key={task.area} className="setup-zone">
        <div><strong>{task.name}</strong>{task.message && <div>{task.message}</div>}</div>
        {!task.hasMap && <button onClick={()=>go('Mapa y zonas',{},task.area)}>Dibujar límites</button>}
        {!task.hasSlot && <button onClick={()=>go('Calendario',{},task.area)}>Revisar horarios y cupos</button>}
      </div>)}
    </section>}
    {tab==='Inicio'&&summary&&<>
      <button className="btn-shop" onClick={()=>go('Reparto')}>Modo repartidora · {summary.driver}</button>
      <h2>Necesitan atención</h2>
      <div className="metrics">{['prepare','unpaid','incidents','late','missing','inventory','messages','pin','failed','pickup'].filter(k=>summary[k]).map(k=>
        <button key={k} onClick={()=>go('Pedidos',{group:k})}>{cards[k]} · {summary[k]}</button>)}
        <button onClick={()=>go('Calendario')}>Rutas completas · {full.length}</button>
      </div>
      <h2>Resumen</h2>
      <div className="metrics">{Object.keys(cards).slice(0,13).map(k=>
        <button key={k} onClick={()=>go('Pedidos',{group:k})}>
          <strong>{k==='revenue'?'XCG '+summary.amount:summary[k]}</strong>{cards[k]}</button>)}</div>
    </>}
    {tab==='Calendario'&&<Agenda data={data} go={go}/>}
    {tab==='Configuración'&&<Connections/>}
    {['Mapa y zonas','Configuración','Pickup','Calendario'].includes(tab)&&<RouteCalendar key={tab} initialArea={target} section={tab} calendar={calendar} refresh={refresh}/>}
    {tab==='Configuración'&&<Team/>}
    {tab==='Rutas'&&<button className="btn-shop" onClick={()=>go('Reparto')}>Modo repartidora</button>}
    {['Rutas','Finanzas'].includes(tab)&&<RouteReport key={tab} mode={tab} refresh={list.dataUpdatedAt} go={go}/>}
    {['Pedidos','Preparación','Pickup','Incidencias','Reparto'].includes(tab)&&<>
      {owner&&!route&&<>
        {tab==='Pedidos'&&<details className="calendar"><summary>Registrar una venta externa</summary>
          <p>Agrega los productos al carrito de la tienda. En la compra elige el canal y escribe los datos de la clienta.</p>
          <Link to="/">Abrir tienda ↗</Link> · <Link to="/checkout">Abrir carrito ↗</Link>
        </details>}
        {filters.group&&<button onClick={()=>go('Pedidos')}>{cards[filters.group]} ×</button>}
        <form className="calendar" onSubmit={e=>{e.preventDefault();setPage(1);setFilters({...filters,...Object.fromEntries(new FormData(e.target))})}}>
          <input name="q" placeholder="Pedido, nombre o teléfono"/>
          <details><summary>Más filtros</summary>
            <label>Fecha de entrega<input name="day" type="date"/></label>
            <select name="zone"><option value="">Todas las zonas</option>{data?.zones.map(z=><option key={z.slug} value={z.slug}>{z.name}</option>)}</select>
            <select name="run" defaultValue={filters.run}><option value="">Todas las rutas</option>{data?.runs.map(r=><option value={r.id} key={r.id}>{r.day} · {r.window_label} · {zoneName(data,r.area)}</option>)}</select>
            <select name="status"><option value="">Todos los estados</option>{['pending','awaiting_payment','confirmed','processing','shipped','delivered','cancelled'].map(k=><option key={k} value={k}>{states[k]}</option>)}</select>
            <select name="payment"><option value="">Todos los pagos</option><option value="paid">Pagado</option><option value="pending">Pendiente</option><option value="pending_delivery">Al recoger</option><option value="failed">Fallido</option></select>
            <select name="method"><option value="">Ambas modalidades</option><option value="delivery">Entrega</option><option value="pickup">Recogida</option></select>
          </details><button>Buscar</button>
        </form>
      </>}
      {route && orders[0] && <><h2>Próxima entrega</h2><DeliveryMap key={orders[0].id} address={orders[0].shipping_address}/></>}
      {!orders.length&&!list.isFetching&&<p>No hay pedidos en esta lista.</p>}
      {(route?orders.slice(0,1):orders).map(o=><DispatchCard key={o.id} role={route?'driver':user.role} order={o} runs={data?.runs} settings={data||list.data} update={update} refresh={refresh} messaging={data?.messaging}/>)}
      {!route&&list.data?.totalPages>1&&<><button disabled={page<=1} onClick={()=>setPage(page-1)}>Anterior</button> {page} / {list.data.totalPages} <button disabled={page>=list.data.totalPages} onClick={()=>setPage(page+1)}>Siguiente</button></>}
    </>}
  </main>
}
