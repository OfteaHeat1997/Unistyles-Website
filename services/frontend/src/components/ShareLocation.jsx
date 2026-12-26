import { useState,useEffect } from 'react'
import { authHeaders } from '../utils/delivery'

export default function ShareLocation({id,seconds=20}) {
  const [sharing,setSharing]=useState(false)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    if(!sharing) return
    let cancelled=false,session,busy=false
    const expires=Date.now()+900000
    function halt(message){
      setNotice(typeof message==='string'?message:'Ubicación pausada.')
      setSharing(false)
    }
    const expired=()=>halt('Pasaron 15 minutos. Vuelve a compartir si sigues en camino.')
    const resume=()=>{if(!document.hidden) update()}
    async function send(body){
      const res=await fetch('/api/admin/orders/'+id+'/location',{method:'PUT',keepalive:true,signal:AbortSignal.timeout(12000),
        headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify(body)})
      if(!cancelled && [401,403,409].includes(res.status)){
        halt('Ubicación detenida. Verifica la fecha de la ruta y la parada activa.')
        return null
      }
      if(!res.ok) throw Error()
      return res.json()
    }
    const stop=()=>{if(session) send({stop:true,session}).catch(()=>{})}
    async function update(){
      if(busy||cancelled) return
      if(Date.now()>=expires) return expired()
      busy=true
      try {
        if(!session){
          const started=await send({start:true})
          if(!started) return
          session=started.session
        }
        if(cancelled){stop();return}
        const {coords,timestamp}=await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,
          {enableHighAccuracy:true,timeout:10000,maximumAge:5000}))
        if(cancelled) return
        const data=await send({lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,timestamp,session})
        if(data && !cancelled) setNotice((data.nearby?'Ya estás cerca. ':'')+'Ubicación compartida a las '+new Date(timestamp).toLocaleTimeString())
      } catch (error) {
        if(cancelled) return
        if(error.code===1) return halt('Permite el acceso al GPS del celular y vuelve a compartir.')
         setNotice('Sin señal. Revisa internet y el permiso de ubicación. Reintentando…')
      } finally {busy=false}
    }
    update()
    const timer=setInterval(update,seconds*1000)
    const limit=setTimeout(expired,900000)
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('stop-sharing',halt)
    window.addEventListener('online',update)
    window.addEventListener('pagehide',halt)
    return ()=>{
      cancelled=true
      clearInterval(timer)
      clearTimeout(limit)
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('stop-sharing',halt)
      window.removeEventListener('online',update)
      window.removeEventListener('pagehide',halt)
      stop()
    }
  },[sharing,id,seconds])
  return <div>
    <p>Solo esta clienta podrá seguirte durante 15 minutos. Mantén esta pantalla abierta.</p>
    <button className="btn-shop" onClick={()=>{
      if(!sharing && (!window.isSecureContext||!navigator.geolocation))
        return setNotice('Abre la tienda con HTTPS en un celular con GPS.')
      if(!sharing) window.dispatchEvent(new Event('stop-sharing'))
      setNotice(sharing?'Ubicación pausada.':'')
      setSharing(!sharing)
    }}>{sharing?'Pausar ubicación':'Compartir mi ubicación'}</button>
    <p role="status">{notice||(sharing?'Buscando señal…':'')}</p>
  </div>
}
