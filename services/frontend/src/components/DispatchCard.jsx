import { useState } from 'react'
import StopControls from './StopControls'
import ShareLocation from './ShareLocation'
import {states} from './DeliveryProgress'
import {authHeaders,mapLink,whatsapp} from '../utils/delivery'

export default function DispatchCard({order:o,update,runs=[],refresh,messaging,settings,role='admin'}) {
  const {shipping_address:a,order_number:number,status,payment_method:method,payment_status:payment}=o
  const [run,setRun]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [packed,setPacked]=useState(false)
  const [code,setCode]=useState('')
  const [recipient,setRecipient]=useState('')
  const [failure,setFailure]=useState('absent')
  const [retryFee,setRetryFee]=useState(settings?.tracking?.retry||0)
  const done=['delivered','cancelled'].includes(status)
  const paid=payment==='paid', pickup=o.fulfilment==='pickup', shipped=status==='shipped'
  const collect=shipped && !paid && method==='cod'
  const owner=role==='admin', driver=role==='driver'
  const preparing=status==='processing' && !o.packing_stage
  const checked=o.items?.length && o.items.every(i=>i.verified&&!i.missing)
  const ready=o.run_id && !o.closed
  const title=status==='delivered' && pickup?'Recogido':shipped && pickup?'Listo para recoger':status==='processing' && o.packing_stage?states[o.packing_stage]:states[status]
  async function submit(changes,item) {
    if(changes.received && !window.confirm('¿Recibiste XCG '+o.total+' por '+number+'?')) return
    setBusy(true)
    setError('')
    try {
      if(item){
        const res=await fetch('/api/admin/orders/'+o.id+'/items/'+item,{method:'PUT',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify(changes)})
        if(!res.ok) throw Error('Verifica el pedido y vuelve a intentar.')
        setPacked(false)
        refresh()
      } else {
        await update(o.id,{status,...changes})
        setRun('')
      }
    } catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  return <article className="dispatch">
    <strong>{number} · {title}</strong>
    {!done && <p>{ready?o.delivery_date+' · '+o.delivery_time_slot:'Necesita un nuevo horario'} {o.appointment?.slice(0,5)}</p>}
    {a && <>
      <h3>{a.name} · {pickup?'Recogida':'Entrega'}</h3>
      <p>{a.street} · {a.area} {a.landmark}</p><p>{o.notes}</p>
      <div className="actions">
        {!pickup && <a href={mapLink(a,true)} target="_blank" rel="noreferrer">Navegar ↗</a>}
        <a href={'tel:'+a.phone}>Llamar</a>
        <a href={whatsapp('Hola, te escribimos de UniStyles por tu pedido '+number,a.whatsapp||a.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
      </div>
      <p>{paid?'Pago confirmado':method==='cod'?'Cobrar al recoger':'Pago pendiente'} {owner && ' · XCG '+o.total}</p>
    </>}
    {owner && <details><summary>Importes y origen</summary>
      <p>{o.channel} · {method} · Productos XCG {o.subtotal} · Descuento {o.discount} · Envío {o.delivery_fee} · Pagado {paid?o.total:0}</p>
    </details>}
    {o.customer_issue && <p className="alert">Reporte de la clienta · {o.customer_issue}</p>}
    {o.failed_messages && <p className="alert">Mensaje sin enviar · {o.failed_messages}</p>}
    {o.recipient && <p>Recibido por {o.recipient}</p>}
    <fieldset disabled={busy}>
      {o.items?.map(item=><div key={item.id}>
        <p>{item.quantity} × {item.brand} {item.name} · {item.ref} {item.size} {item.color}</p>
        {preparing && <>
          <button onClick={()=>submit({action:item.verified?'reset':'checked'},item.id)}>{item.verified?'✓ Verificado':'Verificar talla, color y cantidad'}</button>
          <button onClick={()=>submit({action:item.missing?'reset':'missing'},item.id)}>{item.missing?'Falta · corregir':'Falta producto'}</button>
        </>}
      </div>)}
      {!done && <>
        {owner && !paid && ['bank_transfer','whatsapp'].includes(method) &&
          <button className="btn-shop" onClick={()=>submit({received:true,status:'confirmed'})}>Confirmar pago</button>}
        {owner && (paid || method==='cod') && ['pending','awaiting_payment'].includes(status) &&
          <button className="btn-shop" onClick={()=>submit({status:'confirmed'})}>Confirmar pedido</button>}
        {ready && status==='confirmed' && <button className="btn-shop" onClick={()=>submit({status:'processing'})}>Empezar a preparar</button>}
        {ready && preparing && <>
          <label><input disabled={!checked} type="checkbox" checked={packed} onChange={e=>setPacked(e.target.checked)}/> Paquete cerrado</label>
          <button className="btn-shop" disabled={!checked||!packed} onClick={()=>submit({stage:'prepared'})}>Pedido preparado</button>
        </>}
        {ready && status==='processing' && o.dispatch_decision==='accepted' && !preparing &&
          (o.packing_stage==='prepared'&&!pickup?
            <button className="btn-shop" onClick={()=>submit({stage:'assigned'})}>Asignar a ruta</button>:
            <button className="btn-shop" onClick={()=>submit({status:'shipped'})}>{pickup?'Listo para recoger':'Empezar entrega'}</button>)}
        {shipped && <>
          {driver && settings?.live && <ShareLocation id={o.id} seconds={settings.tracking?.seconds}/>}
          <input placeholder="Quién recibe" value={recipient} onChange={e=>setRecipient(e.target.value)}/>
          {o.needs_code && <input inputMode="numeric" placeholder="Código de la clienta" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>}
          <button className="btn-shop" onClick={()=>submit({status:'delivered',...(collect?{received:true}:{}),code,recipient})}>{collect?'Cobrado y recogido':pickup?'Recogido':'Confirmar entrega'}</button>
          <details><summary>No se pudo entregar</summary>
            <select aria-label="Motivo" value={failure} onChange={e=>setFailure(e.target.value)}>
              <option value="absent">Clienta ausente</option><option value="unsafe">Parada insegura</option><option value="address">Dirección incorrecta</option>
            </select>
            {owner && !pickup && <label>Proponer cargo de reentrega (XCG)<input type="number" step=".01" min="0" value={retryFee} onChange={e=>setRetryFee(e.target.value)}/></label>}
            <button onClick={()=>submit({status:'processing',failed:failure,retryFee:owner&&!pickup?Number(retryFee):undefined})}>Registrar y reprogramar</button>
          </details>
        </>}
        {owner && o.retry_state && <div>Reentrega · XCG {o.retry_fee} · {o.retry_state}
          {o.retry_state==='accepted' && <button onClick={()=>window.confirm('¿Recibiste el pago adicional?') && submit({settleRetry:'paid'})}>Registrar cobro</button>}
          {['declined','accepted','proposed'].includes(o.retry_state) && <button onClick={()=>submit({settleRetry:'waived'})}>Quitar cargo</button>}
        </div>}
        {owner && !shipped && <details open={!ready}><summary>Reprogramar</summary>
          <select aria-label="Nuevo horario" value={run} onChange={e=>setRun(e.target.value)}>
            <option value="">Elegir horario</option>
            {runs.filter(r=>r.area===o.area && !r.closed && !r.departed_at && r.available>0 && r.id!==o.run_id &&
              Date.parse(r.cutoff.replace(' ','T')+'-04:00')>Date.now()).map(r=>
              <option key={r.id} value={r.id}>{r.day} · {r.window_label} {r.pickup_point}</option>)}
          </select>
          <button disabled={!run} onClick={()=>submit({runId:Number(run)})}>Guardar horario</button>
        </details>}
      </>}
    </fieldset>
    {owner && <StopControls order={o} messaging={messaging} settings={settings} refresh={refresh}/>}
    {error && <p role="alert">{error}</p>}
    {owner && <details><summary>Historial y opciones</summary>
      {o.history?.map(h=><p key={h.id}>{new Date(h.recorded_at).toLocaleString('es',{timeZone:'America/Curacao'})} · {states[h.stage||h.status]} · {h.payment} {h.retry_state} {h.retry_fee} {h.decision} {h.appointment} {h.scheduled} {h.slot} {h.exception} {h.issue} {h.recipient}</p>)}
      {['pending','confirmed','awaiting_payment'].includes(status) && !paid &&
        <button onClick={()=>window.confirm('¿Cancelar y devolver los artículos al inventario?') && submit({cancel:true})}>Cancelar pedido</button>}
    </details>}
  </article>
}
