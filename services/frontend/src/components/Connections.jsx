import {useQuery} from '@tanstack/react-query'
import {useState} from 'react'
import {authHeaders,whatsapp} from '../utils/delivery'
import {useStoreContact} from '../hooks/useStoreContact'

const paymentStatus = {
  credentials:'Falta conectar la cuenta de comercio de Sentoo con la tienda.',
  sandboxBlocked:'La tienda está en modo de prueba. Los cobros de Sentoo están bloqueados en producción.',
  site:'Revisa la dirección HTTPS de la tienda antes de aceptar pagos.',
  sandbox:'Solo pruebas. No se realizan cobros reales.',
  live:'Opción habilitada en la tienda. Falta comprobar el cobro con el banco.',
  off:'La tienda no ofrece este método de pago.'
}

export default function Connections(){
  const {phone,chat}=useStoreContact()
  const [gps,setGps]=useState('')
  const {data:state,refetch,isFetching,isError}=useQuery({queryKey:['logistics-connections'],gcTime:0,retry:false,
    queryFn:async()=>{
      const res=await fetch('/api/admin/connections',{headers:authHeaders(),cache:'no-store'})
      if(!res.ok) throw Error()
      return res.json()
    }
  })
  function checkGPS(){
    if(!window.isSecureContext||!navigator.geolocation) return setGps('Abre la tienda con HTTPS en tu celular.')
    setGps('Buscando señal…')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      const local=coords.latitude>=12&&coords.latitude<=12.45&&coords.longitude>=-69.25&&coords.longitude<=-68.7
      setGps(!local?'Señal recibida fuera de Curaçao.':coords.accuracy>150?'Señal débil. Prueba al aire libre.':
        'GPS disponible. Precisión aproximada de '+Math.ceil(coords.accuracy)+' m.')
    },e=>setGps(e.code===1?'Permite el acceso a la ubicación en tu navegador.':'Sin señal. Intenta de nuevo al aire libre.'),
    {enableHighAccuracy:true,maximumAge:0,timeout:12000})
  }
  return <section className="calendar">
    <h2>Conexiones de la tienda</h2>
    <p>Estos datos indican la configuración. Para comprobar un cobro o un envío hace falta una prueba con el proveedor.</p>
    {isError&&<p>No se pudo consultar la tienda.</p>}
    {state && <>
      <p><strong>Catálogo</strong> · {state.hasProducts?'Productos disponibles':'Sin productos'} {state.directus?'· Directus instalado':''}</p>
      <p><strong>Sentoo</strong> · {paymentStatus[state.sentooStatus || state.payments] || 'Sin información'}</p>
      <p><strong>WhatsApp</strong> · {!state.whatsapp?'Envío manual':state.signed?'API y verificación configuradas':'Falta verificar los avisos de entrega'}</p>
      <p><strong>Seguimiento</strong> · {state.gps?'Disponible durante una entrega':'No habilitado en este servidor'}</p>
    </>}
    <div className="actions"><a href={'tel:'+phone}>Llamar {phone}</a>
      <a target="_blank" rel="noreferrer" href={whatsapp('Hola, UniStyles.',chat)}>WhatsApp +{chat}</a></div>
    <button disabled={isFetching} onClick={()=>refetch()}>Actualizar</button>
    <button onClick={checkGPS}>Probar GPS de este celular</button>
    <p>La prueba no comparte ni guarda tu ubicación.</p>
    <p role="status">{gps}</p>
  </section>
}
