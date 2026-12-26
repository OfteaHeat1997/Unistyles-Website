import { useEffect, useState } from 'react'
import { authHeaders, whatsapp } from '../utils/delivery'

import ShareLocation from './ShareLocation'
export default function StopControls({order,refresh,messaging,settings}) {
  const {id, order_number:number,shipping_address:address,delivery_date:day,delivery_time_slot:slot,
    status,appointment,priority,closed,fulfilment}=order
  const [time,setTime]=useState(appointment?.slice(0,5)||slot?.slice(0,5)||'')
  const [message,setMessage]=useState('')
  const [payment,setPayment]=useState('')
  async function preparePayment(){
    if(order.payment_method==='whatsapp' && !window.confirm('¿Cambiar este pedido a Sentoo? El banco deberá confirmar el pago. No podrás marcarlo como pagado manualmente.')) return
    setBusy(true)
    try{
      const res=await fetch('/api/admin/orders/'+id+'/payment-link',{method:'PUT',headers:authHeaders()})
      const data=await res.json()
      if(!res.ok || !data.paymentUrl) throw Error()
      setPayment('UniStyles · '+number+' · '+(settings.sandbox?'PRUEBA · ':'')+'Paga XCG '+Number(data.amount).toFixed(2)+' con Sentoo. '+data.paymentUrl)
      refresh()
    } catch {setNotice('No se pudo preparar el pago. Revisa la reserva y la conexión con Sentoo.')}
    finally{setBusy(false)}
  }
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const enRoute=status==='shipped' && fulfilment==='delivery'
  const done=['delivered','cancelled'].includes(status)
  useEffect(()=>setMessage(''),[status,slot,day,appointment,order.retry_state,order.payment_status])
  useEffect(()=>setTime(appointment?.slice(0,5)||slot?.slice(0,5)||''),[appointment,slot])
  const text='UniStyles · '+number+' · '+(done?(status==='delivered'?'¡Pedido entregado! Gracias por tu compra.':'Pedido cancelado.'):
    order.retry_state==='proposed'?'No pudimos entregar. Revisa la propuesta de XCG '+order.retry_fee+' para reentrega en tu seguimiento.':
    closed||!day?'Vamos a reprogramar tu pedido.':
    enRoute?'¡Tu pedido está en camino!':
    status==='shipped'?'¡Listo para recoger!':
    appointment?'Hora confirmada · '+day+' '+appointment.slice(0,5):'Horario solicitado · '+day+' '+slot)
  const [privatePath,setPath]=useState('')
  async function loadLink(e){
    if(!e.currentTarget.open || privatePath) return
    try {
      const res=await fetch('/api/admin/orders/'+id+'/link',{headers:authHeaders(),cache:'no-store'})
      if(!res.ok) throw Error()
      setPath((await res.json()).link)
    } catch {setNotice('No se pudo crear el enlace privado. Intenta de nuevo.')}
  }
  const link=privatePath?' '+location.origin+privatePath:''
  const draft=message || text+link

  async function send(action,body){
    const res=await fetch('/api/admin/orders/'+id+'/'+action,{
      method:'PUT',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    if(!res.ok) throw new Error((await res.json()).error || 'Request failed')
  }

  async function decide(body,action='decision'){
    setBusy(true)
    try{
      await send(action,body)
      setNotice(action==='message'?'Aceptado por WhatsApp':'Guardado')
      if(action==='decision'){setMessage('');refresh()}
    }catch(err){setNotice(err.message)}
    finally{setBusy(false)}
  }

  return <section>
    {!done && <fieldset disabled={busy} style={{border:0,minWidth:0}}>
      <p>{{requested:'Por confirmar',accepted:'Confirmada',declined:'Por reprogramar'}[order.dispatch_decision]} · {appointment?.slice(0,5)} · Prioridad {priority}</p>
      {status!=='shipped' && !closed && day && <>
        <input aria-label="Hora elegida" type="time" value={time} onChange={e=>setTime(e.target.value)}/>
        <button onClick={()=>decide({decision:'accept',appointment:time})}>Confirmar hora</button>
        <button onClick={()=>window.confirm('¿Liberar el horario y conservar el pedido para reprogramar?') && decide({decision:'decline'})}>Cambiar de día</button>
      </>}
      <button onClick={()=>decide({priority:priority?0:1})}>{priority?'Quitar prioridad':'Entregar primero'}</button>
      <details><summary>Ajustar orden de visitas</summary><form onSubmit={e=>{e.preventDefault();decide({priority:Number(e.target.elements.rank.value)})}}>
        <label>Prioridad · el número mayor va primero <input name="rank" type="number" min="0" max="9999" required defaultValue={priority} key={priority}/></label>
        <button>Guardar prioridad</button>
      </form></details>
      {enRoute && settings?.live && navigator.geolocation && <ShareLocation id={id} seconds={settings.tracking.seconds}/>}
    </fieldset>}
    {settings?.sentoo && ['pending','awaiting_payment'].includes(status) && ['whatsapp','sentoo'].includes(order.payment_method) &&
      order.payment_status!=='paid' && <section>
        <button disabled={busy} onClick={preparePayment}>Preparar enlace de pago {settings.sandbox?'de prueba':''}</button>
        {payment && <>
          <p>Revisa el importe y el WhatsApp de la clienta antes de enviar.</p>
          <p>{address.whatsapp||address.phone} · XCG {order.total}</p>
          <a target="_blank" rel="noreferrer" href={whatsapp(payment,address.whatsapp||address.phone)}>Abrir WhatsApp con el enlace ↗</a>
          {messaging&&<button disabled={busy} onClick={()=>decide({text:payment},'message')}>Enviar enlace por WhatsApp</button>}
        </>}
      </section>}
    {order.wa_status && <p>Último WhatsApp · {{failed:'No se pudo entregar',sent:'Enviado',delivered:'Entregado',read:'Leído'}[order.wa_status]}</p>}
    <details onToggle={loadLink}>
      <summary>WhatsApp · Revisar mensaje</summary>
       {!privatePath?<p>Preparando enlace privado…</p>:<>
      <button onClick={()=>setMessage('UniStyles · '+number+' · Tenemos un retraso. Te confirmaremos el nuevo horario.'+link)}>Retraso</button>
      {order.payment_status==='paid' && <button onClick={()=>setMessage('UniStyles · '+number+' · Pago confirmado. ¡Gracias!'+link)}>Pago confirmado</button>}
      {day && !done && <button onClick={()=>setMessage('UniStyles · '+number+' · '+(appointment?'Horario confirmado':'Horario propuesto')+' · '+day+' '+slot+link)}>Horario</button>}
      <textarea style={{width:'100%',padding:10}} rows={5} value={draft} onChange={e=>setMessage(e.target.value)}/>
      <button onClick={()=>setMessage('')}>Restablecer</button>
      {messaging && <button disabled={busy} onClick={()=>decide({text:draft},'message')}>Enviar por WhatsApp</button>}
      <a target="_blank" rel="noreferrer" href={whatsapp(draft,address.whatsapp || address.phone)}>Abrir WhatsApp ↗</a></>}
    </details>
    <p role="status">{notice}</p>
  </section>
}
