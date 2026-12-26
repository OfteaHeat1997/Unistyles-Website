import {useStoreContact} from '../hooks/useStoreContact'
import { useState,useEffect } from 'react'
import DeliveryMap from './DeliveryMap'
import { whatsapp } from '../utils/delivery'
import './routes.css'

export const states={received:'Pedido recibido',pending:'Pedido recibido',awaiting_payment:'Pendiente de pago',
  confirmed:'Pedido confirmado',processing:'En preparación',prepared:'Pedido preparado',assigned:'Entrega asignada',
  shipped:'En camino',delivered:'Entregado',failed:'Entrega fallida',rescheduled:'Reprogramado',cancelled:'Cancelado'}

export default function DeliveryProgress({order:o,offline}) {
  const {phone,chat}=useStoreContact()
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),3000)
    return ()=>clearInterval(timer)
  },[])
  const driver=o.driver && now-o.driver.at<120000 && o.status==='shipped'?o.driver:null
  const stale=offline || (driver && now-driver.at>40000)
  const pickup=o.fulfilment==='pickup'
  const state=o.status==='processing'?(o.deliveryDate?o.stage||'processing':'failed'):o.status
  const final=['delivered','cancelled'].includes(state)
  const label=pickup && state==='shipped'?'Listo para recoger':pickup && state==='delivered'?'Recogido':
    !final && !o.deliveryDate?(pickup?'Recogida por coordinar':'Vamos a reprogramar'):states[state]
  return <section className="progress-card">
    <small>UNISTYLES · {o.orderNumber}</small>
    <h2>{driver?.nearby&&!stale?'¡Estamos cerca!':label}</h2>
    {!final && o.deliveryDate && <>
      <strong>{new Date(o.deliveryDate+'T12:00:00-04:00').toLocaleDateString('es',{weekday:'long',day:'numeric',month:'long',timeZone:'America/Curacao'})}</strong>
      <p>{o.deliveryTimeSlot} · Curaçao</p>
      <p>{o.appointment?'Hora confirmada · '+o.appointment.slice(0,5):'La tienda confirmará tu horario.'}</p>
    </>}
    {pickup && !final && state!=='shipped' && <p>Espera el aviso antes de ir a recogerlo.</p>}
    {driver && <>
      <DeliveryMap address={o.address} driver={driver}/>
      <p role="status">{stale?'Ubicación desactualizada':'Ubicación de la repartidora'} · {new Date(driver.at).toLocaleTimeString('es',{timeZone:'America/Curacao'})}</p>
      {!stale && driver.minutes && <strong>Llegada estimada en {driver.minutes} min al actualizar</strong>}
    </>}
    {!driver && state==='shipped' && !pickup && <p>La ubicación en vivo no está disponible en este momento.</p>}
    {offline && <p role="alert">Sin conexión. Mostramos la última actualización y volveremos a intentar.</p>}
    <a target="_blank" rel="noreferrer" href={whatsapp('Hola, necesito ayuda con mi pedido '+o.orderNumber,chat)}>Contactar a UniStyles</a>
    <a href={'tel:'+phone}>Llamar a la tienda</a>
  </section>
}
