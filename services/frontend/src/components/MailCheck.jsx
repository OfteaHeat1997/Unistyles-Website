import {useQuery} from '@tanstack/react-query'
import {authHeaders} from '../utils/delivery'

const dns = {
  found:'Registro detectado',
  multiple:'Hay registros duplicados. Pide a Paula que los revise.',
  missing:'Pendiente',
  unknown:'No pudimos comprobarlo. Vuelve a intentarlo.'
}
const connection = {
  ready:'La tienda pudo entrar al servicio de correo. Falta confirmar que los mensajes lleguen.',
  configuration:'Falta completar o corregir la configuración de correo de la tienda.',
  authentication:'El servicio rechazó el acceso de la tienda. Pide a Paula que revise la cuenta.',
  TLS:'La conexión segura falló. Pide a Paula que revise el servidor y el puerto.',
  timeout:'El servicio tardó en responder. Prueba de nuevo en un minuto.',
  connection:'La tienda no pudo conectar con el servicio de correo.'
}

export default function MailCheck(){
  const {data,refetch,isFetching,isError}=useQuery({
    queryKey:['owner-mail-check'],enabled:false,gcTime:0,retry:false,
    queryFn:async ({signal})=>{
      const response=await fetch('/api/admin/connections/mail',{signal,headers:authHeaders(),cache:'no-store'})
      if(!response.ok) throw Error()
      return response.json()
    }
  })
  return <section aria-label="Correo de UniStyles">
    <h3>Correo de UniStyles</h3>
    <p>Revisa si la tienda puede conectarse al correo. Esta prueba no envía mensajes ni cambia tu cuenta.</p>
    <button type="button" className="btn-shop" disabled={isFetching} onClick={()=>refetch()}>
      {isFetching?'Comprobando…':'Comprobar correo'}
    </button>
    <div role="status" aria-busy={isFetching}>
      {!isFetching && (isError ? <p>No pudimos revisar el correo. Vuelve a intentarlo.</p> : data && <>
        <p><strong>Envío desde la tienda</strong> · {connection[data.smtp] || dns.unknown}</p>
        <p><strong>Recepción (MX)</strong> · {dns[data.mx] || dns.unknown}</p>
        <p><strong>Remitentes autorizados (SPF)</strong> · {dns[data.spf] || dns.unknown}</p>
        <p><strong>Protección del dominio (DMARC)</strong> · {dns[data.dmarc] || dns.unknown}</p>
        <p>Los registros detectados pueden pertenecer a otro proveedor. Confirma el dominio y la firma DKIM en Zoho.</p>
        <a href="https://mailadmin.zoho.com/" target="_blank" rel="noopener noreferrer">Abrir administración de Zoho ↗</a>
      </>)}
    </div>
  </section>
}
