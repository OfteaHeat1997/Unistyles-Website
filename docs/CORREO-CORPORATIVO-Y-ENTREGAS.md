# UniStyles Curaçao · Correo corporativo y entregas

**Revisión del 28 de diciembre de 2026.** Propuesta pendiente de aprobación comercial. No se contrató ningún servicio, no se cambió el DNS y no se enviaron correos de prueba a terceros. El trabajo de correo queda en desarrollo. No hay migración, tabla o columna nueva. Las migraciones anteriores de entregas y reseñas no se deben repetir.

## Decisión de la empresa

El registrador público es [Dynadot](https://rdap.verisign.com/com/v1/domain/unistylescuracao.com). Los servidores de nombres son de Cloudflare. Hay un aviso de alta en el plan gratuito de Cloudflare. No se encontró comprobante de un plan de correo de pago. La comprobación de DNS no encontró [MX de recepción](https://dns.google/resolve?name=unistylescuracao.com&type=MX), [SPF en la raíz](https://dns.google/resolve?name=unistylescuracao.com&type=TXT) ni [DMARC](https://dns.google/resolve?name=_dmarc.unistylescuracao.com&type=TXT). DKIM se comprueba por selector cuando lo facilite cada proveedor. Falta validar en la cuenta de Dynadot el plan contratado, la fecha de renovación, los usuarios y la firma de salida. El nombre de un correo en el código web no prueba que exista el buzón.

| Opción para el equipo | USD sin impuestos | Uso previsto |
|---|---:|---|
| [Dynadot Free](https://www.dynadot.com/email) | 0 | Probar el buzón de información incluido, 1 GB y 25 envíos diarios. No depender de un único buzón para cinco áreas. |
| [Dynadot Pro](https://www.dynadot.com/email) | 30 al año | Hasta 25 buzones y 500 salidas diarias. Primera opción para las cinco áreas si se confirma firma DKIM alineada, usuarios individuales y permisos de sustitución. |
| [Workspace Business Starter](https://knowledge.workspace.google.com/admin/billing/compare-flexible-and-annual-fixed-term-payment-plans) | 7 al mes por persona con compromiso anual o 8,40 flexible | Dos operadores cuestan 168 al año con compromiso o 201,60 sin compromiso durante 12 meses. Validar tarifa para Curaçao. Conviene si se necesitan Gmail, Drive, grupos y asignación de consultas. |
| [Cloudflare Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/) | 0 por reenvío | Recibir en cuentas verificadas existentes. No proporciona por sí solo un buzón desde el que contestar. Evitar el reenvío indiscriminado a cuentas personales. |

Conservar Cloudflare como DNS. El [reenvío básico del registrador](https://www.dynadot.com/help/question/email-forwarding-limits) exige servidores de nombres de Dynadot. La modalidad de [buzones alojados permite DNS externo](https://www.dynadot.com/help/question/Email-Hosting-using-DNS). No mover la web para aprovechar el correo.

Para la web se propone [Resend](https://resend.com/pricing). El plan gratuito ofrece 3.000 mensajes mensuales y 100 diarios. El Pro cuesta 20 USD por mes para 50.000 mensuales, antes de excedentes. Dynadot Pro más Resend Free suman 30 USD al año. Dynadot Pro más 12 meses de Resend Pro suman 270 USD. Workspace con dos operadores y compromiso anual más Resend Free suma 168 USD al año. No incluyen el dominio, el servidor ni otros servicios existentes. Revisar consumo al superar el 70 % de la cuota diaria o mensual. Ejemplo conservador de 5 envíos por pedido más 10 correos de cuentas al día, con 18 pedidos se llega a 100. No activar pagos automáticos de excedentes sin autorización.

El precio público de Dynadot en dólares es una referencia. La misma página mostró **30,34 EUR al año** en la sesión del navegador local. Antes de decidir, confirmar la moneda de facturación y el precio final al renovar en la cuenta de la empresa. En la revisión del sitio del registrador se ofreció iniciar sesión. No se consultaron productos privados ni se introdujeron credenciales.

## Quién recibe los mensajes

| Dirección en unistylescuracao.com | Responsable y suplente | Función |
|---|---|---|
| info@ | Atención y encargada | Preguntas, cambios y consultas públicas |
| orders@ | Ventas y administración | Compras, confirmaciones de pago y futuras facturas |
| delivery@ | Logística y encargada | Preparación, ruta, recogida, entrega e incidencias |
| accounts@ | Soporte y suplente autorizado | Verificación, recuperación y respuestas sobre cuentas |
| admin@ | Dirección y suplente autorizado | Facturación de proveedores y avisos internos. No se publica ni se usa como remitente de la tienda |

Un alias de [Google Workspace](https://knowledge.workspace.google.com/admin/users/add-or-delete-an-alternate-email-address-email-alias) pertenece a una persona, con hasta 30 alias por usuario sin costo adicional. Si varias personas atienden un área, usar [un grupo con bandeja colaborativa](https://support.google.com/groups/answer/2467048?hl=en) o [buzones con permisos individuales de Dynadot](https://www.dynadot.com/help/question/create-email-user). Probar respuestas internas y externas desde cada dirección. Mantener admin@ separado de atención. No usar una única contraseña compartida ni reenviar a todo el personal. Configurar dos responsables con recuperación independiente de la tienda y del propio dominio. [Buenas prácticas de administración](https://knowledge.workspace.google.com/admin/users/security-best-practices-for-administrator-accounts).

## Activación autorizada

1. Registrar a nombre de la empresa el titular del dominio, la facturación, el administrador principal y el suplente. Revisar en Dynadot los productos vinculados al dominio y su renovación antes de comprar. Confirmar con soporte que los mensajes enviados por personas firman DKIM para el dominio propio. Verificarlo en un mensaje de prueba. Si no se acredita, priorizar Workspace. Aprobar el precio y proveedor antes de activar.
2. Crear los accesos nominales y habilitar segundo factor. Guardar recuperación en una bóveda empresarial con una ruta de emergencia independiente. Documentar permisos, bajas, facturación y suplencia, sin contraseñas. Preparar buzones, alias o grupos antes de dirigir el correo. Confirmar que cada cuenta solo pueda ver las áreas que gestiona.
3. Guardar la configuración DNS anterior y anotar el cambio y su responsable. En Cloudflare agregar los MX de la raíz de un solo proveedor de recepción. Mantener intactos la web, la API, Directus y los registros de otros servicios. No activar simultáneamente Email Routing y los MX del proveedor de buzones en el mismo nombre.
4. Publicar [un solo registro SPF por nombre](https://knowledge.workspace.google.com/admin/security/troubleshoot-spf-issues), combinando los emisores legítimos de ese nombre. Añadir los selectores DKIM exactos de cada proveedor. Verificar en [Resend y Cloudflare](https://resend.com/docs/guides/dns/cloudflare) el dominio que figura en el remitente. Mantener el MX y SPF de rebotes de Resend en el nombre que indique su panel, normalmente send, separados de los MX de la raíz. Usar solo los valores suministrados en el panel para esta cuenta. No activar la recepción de Resend en la raíz.
5. Crear un destino de informes restringido. Empezar [DMARC](https://knowledge.workspace.google.com/admin/security/set-up-dmarc) en observación con `p=none` y `rua` apuntando a ese destino. Revisar encabezados y alineación de los mensajes humanos y automáticos. Tras revisar los informes de todos los flujos, planificar por separado el paso a cuarentena y después rechazo. No cambiar directamente a rechazo.
6. Crear una [clave de solo envío restringida al dominio](https://resend.com/docs/dashboard/api-keys/permissions), diferente para pruebas y producción. No usar una contraseña personal. Desactivar seguimiento de clics y aperturas en los mensajes con enlaces privados. En Coolify, abrir la aplicación independiente que sirve la API y almacenar los secretos solo en el entorno de ejecución del servidor. No incorporarlos al frontend, imágenes, repositorio o registros. No enviar el valor en el chat.
7. Desplegar el backend revisado después de coordinar los cambios paralelos. La rama master contiene un cambio independiente del límite de solicitudes. Verificar con su responsable la versión de la API a desplegar. No reiniciar PostgreSQL ni instalar otra vez las migraciones. No se requiere modificar la interfaz de Directus.

### Parámetros del servidor para la opción Resend

| Variable | Configuración propuesta |
|---|---|
| SITE_URL | https://unistylescuracao.com |
| SMTP_HOST | smtp.resend.com |
| SMTP_PORT | 587 con STARTTLS obligatorio o 465 con TLS implícito |
| SMTP_USER | resend |
| SMTP_PASSWORD | La clave de envío guardada como secreto en Coolify |
| EMAIL_FROM | UniStyles Curaçao <info@unistylescuracao.com> |
| EMAIL_FROM_ACCOUNTS | UniStyles Cuentas <accounts@unistylescuracao.com> |
| EMAIL_FROM_ORDERS | UniStyles Pedidos <orders@unistylescuracao.com> |
| EMAIL_FROM_DELIVERY | UniStyles Entregas <delivery@unistylescuracao.com> |
| DELIVERY_MESSAGES | Mantener desactivado hasta aprobar las pruebas, el calendario y los textos |

Un remitente opcional omitido hereda EMAIL_FROM. Una variable opcional definida pero vacía o inválida bloquea la configuración. Para un piloto sin las demás direcciones, omitir las tres variables opcionales por completo. No activar recuperación para clientes reales como piloto. Probar primero en un entorno separado con destinatarios autorizados. [Configuración SMTP e identificador de reintentos de Resend](https://resend.com/docs/send-with-smtp).

## Controles de aceptación

- Ejecutar `node src/services/mail.js --verify` desde el contenedor. Comprueba conexión, TLS y autenticación sin mandar correos. La disponibilidad de alta y recuperación se activa al verificarse SMTP y la estructura de usuarios. La compra puede generar su confirmación al estar listo el correo, incluso con los avisos de reparto apagados.
- Probar en un entorno de ensayo con buzones aprobados. Comprobar [disponibilidad de cuentas](https://unistylescuracao.com/api/auth/availability), registro, verificación, recuperación, cambio de contraseña, cierre de sesión y reingreso. Verificar SPF, DKIM y DMARC en el mensaje recibido, así como el remitente y la respuesta a cada área. Confirmar que nadie más recibe enlaces privados.
- Verificar pedidos de invitado y usuario registrado, pago rechazado, pago confirmado una vez, preparación, salida, recogida y entrega. No simular un pago real en producción. Los avisos operativos requieren tanto DELIVERY_MESSAGES como el ajuste automático del [panel de entregas](https://unistylescuracao.com/admin/delivery). Al confirmar un pago, el canal prioritario es correo. Para seguimiento se prioriza WhatsApp cuando está configurado. Si el primer canal falla, se intenta el otro. Si un canal acepta el mensaje no se envía por el otro.
- Comprobar la tabla existente shipping_notices por pedido, evento y ruta. El pago se identifica con la ruta 0 para no repetirlo al reprogramar. El resultado email o whatsapp indica aceptación del proveedor, no lectura ni llegada a la bandeja. Revisar incidencias y avisos pendientes en el panel. Las compras y los enlaces de cuenta usan el transporte directo con reintentos. [Resend conserva las claves de reintento durante 24 horas](https://resend.com/changelog/idempotency-keys). No registrar contraseñas, claves, enlaces privados ni cuerpos de correo.
- Falta conectar eventos de rebote, entrega y queja del proveedor con el historial interno y definir retención y acceso. Para un registro persistente adicional se debe acordar el esquema con la otra sesión antes de cualquier migración. Las facturas aún requieren definir numeración, emisor y sistema de emisión. La confirmación de pago no genera factura.
- Para detener los avisos logísticos, desactivar automatización en el panel y DELIVERY_MESSAGES. Para detener todos los correos, retirar la configuración SMTP y reiniciar únicamente la API, verificar que el inicio de sesión sigue disponible y revocar la clave si corresponde. No borrar pedidos ni avisos previos. Ante problemas de recepción, restaurar solamente los registros DNS de correo afectados según la copia previa.

## Datos que debe confirmar logística

Completar con la encargada el perímetro real de cada zona, los días disponibles, hora inicial y final, cupo máximo, días sin servicio y suplente del conductor. La [carpeta de entregas](https://drive.google.com/drive/folders/1MWwvn6TYhYqnFdplvT4a2gejOBOZkP4x) no contenía el plano y los turnos en la revisión. Probar una dirección interior, exterior y de frontera, así como un turno sin cupo y una recogida sin fecha.

| Zona | Tarifa XCG | Envío gratis | Mapa y turnos |
|---|---:|---|---|
| Cercana | 10 | Desde 100 después de descuentos | Pendientes |
| Lejana | 20 | Desde 100 después de descuentos | Pendientes |
| Bandabou | 30 | No se aplica | Pendientes |
| Recogida en Kaya Rakeliou 60, Schelpwijk | 0 | Siempre gratuita | Coordinar con la tienda |

No habilitar una ruta inexistente. En la web, una recogida sin fecha figura como pendiente de coordinación y una recogida preparada se distingue del despacho a domicilio.

## Comprobar el correo con Zoho

En Mis entregas → Más → Configuración, pulsa **Comprobar correo**. Solo la administradora puede acceder. El botón consulta los registros públicos de unistylescuracao.com y verifica la conexión SMTP del servidor sin enviar mensajes. El resultado SMTP puede reutilizarse durante dos minutos si fue positivo y durante treinta segundos si falló. El botón no cambia ninguna cuenta.

- **Pendiente** indica que la consulta no encontró ese tipo de registro. **No pudimos comprobarlo** indica un problema de consulta. No añadas un registro solo por un error de conexión.
- Un registro detectado no acredita que el proveedor sea Zoho. Confirma la propiedad en Domains → General y los valores en Email Configuration. Verifica DKIM con el selector de la cuenta. Nunca dupliques SPF.
- Comprueba que el buzón recibe y responde antes de configurar la tienda. Usa el servidor y puerto que indique Zoho para el plan y región del buzón. Guarda la contraseña de aplicación únicamente en los secretos del backend.
- Empieza con un remitente autorizado en EMAIL_FROM. Omite las variables opcionales de alias hasta confirmar permiso de envío. Verifica por separado la recuperación, el pedido y los avisos en una dirección de prueba autorizada. Comprueba los avisos automáticos en la configuración del panel y en DELIVERY_MESSAGES. No compartas enlaces privados en las capturas.
