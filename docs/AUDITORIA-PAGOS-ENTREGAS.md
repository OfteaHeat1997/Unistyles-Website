# UniStyles Curaçao · Revisión de pagos y entregas

**Prototipo local para revisión. Sin autorización de lanzamiento.** El último documento del panel reserva a dirección la decisión de ofrecer envío gratuito en Bandabou. Por eso está desactivado inicialmente para esa zona. Se utilizaron datos de prueba en una base local separada del catálogo comercial.

[Inicio del panel](prototipo/inicio.png) · [Seguimiento en el celular](prototipo/seguimiento.png) · [Guía visual en PDF](prototipo/guia.pdf)

## Guía para la propietaria

1. Abre **Mis entregas** desde la administración. En **Más → Configuración**, revisa la dirección de recogida, las tarifas y los días de preparación. Usa **Mapa y zonas** para dibujar los límites aprobados tocando el borde en orden. Una zona nueva comienza inactiva. Guárdala, revisa su tarifa y actívala.
2. En **Calendario**, escoge la zona o Pickup. Publica un día o una repetición semanal, una franja y el cupo. Los botones de mañana y tarde proponen 09–12 y 14–17. Para Bandabou hay una sola ruta los viernes de 14 a 17. El sábado y domingo requieren publicación expresa. Para vacaciones, bloquea desde el primer día hasta el último y revisa los pedidos afectados.
3. En **Inicio**, toca el número que quieras revisar. **Pedidos** permite buscar por nombre, teléfono o número. Para una venta por redes usa el carrito de la tienda con tu cuenta de propietaria. Selecciona el origen de la venta al completar los datos reales de la clienta. El pedido queda a nombre de la clienta. Confirma la recepción bancaria solo después de comprobar el abono.
4. Escoge la hora dentro de la franja solicitada. Para modificarla pulsa **Cambiar de día** y después **Reprogramar**. En **Preparación** revisa cada línea, talla, color y cantidad. Si falta algo, márcalo y resuélvelo antes de cerrar el paquete. **Pedido preparado** requiere verificar todos los artículos y confirmar el empaque.
5. Para pickup pulsa **Listo para recoger** y avisa a la clienta. Para reparto, asigna el pedido y revisa el mapa en **Rutas**. La lista consolidada ayuda a reunir la mercancía. La prioridad mayor va primero. A igual prioridad el mapa propone el siguiente pin cercano. Ajusta la prioridad para fijar el orden de visita. El modo repartidora ordena por fecha, prioridad y hora, y conserva primero una entrega ya iniciada.
6. **Iniciar ruta** abre el modo repartidora. **Empezar entrega** en la primera parada cierra la ruta a reservas nuevas. Comparte ubicación solo para esa clienta si está habilitada la función. Detente antes de usar el teléfono. Al recibir el paquete pide nombre y código. En caso de ausencia registra el motivo, coordina y reprograma. Un cargo de reentrega requiere aceptación y comprobación de pago por separado o exoneración. En **Rutas**, finaliza cuando no queden pedidos abiertos.
7. En **Finanzas**, registra km, minutos, combustible, reentregas y otros gastos. El resultado resta esos costos a los envíos entregados y recargos cobrados. El promedio divide los gastos entre entregas completadas. La mercancía representa el subtotal menos descuentos de los pedidos actualmente asociados. El margen comercial requiere costos unitarios en el catálogo. Las semanas abarcan siete días desde la fecha elegida. Exporta el CSV para comprobarlo en una hoja de cálculo.

## Decisiones de operación y auditoría

| Área | Hallazgo y control aplicado |
| --- | --- |
| Compra | Precios, cupón, variante, inventario, pin, cobertura, cupo y total se vuelven a verificar en el servidor. Un identificador por intento evita duplicar el pedido al reintentar el mismo envío. La reserva de inventario se revierte al cancelar un pedido elegible. |
| Tarifas | Recogida gratis en Kaya Rakeliou 60, Schelpwijk, Curaçao, previa coordinación. Cercana XCG 10, lejana XCG 20 y Bandabou XCG 30. A partir de XCG 100 después de descuentos se aplica gratuidad solo en zonas habilitadas. No se asigna tarifa por un nombre de barrio. Bordes y solapamientos requieren revisión. |
| Agenda | Corte a las 16:00 de Curaçao o la hora especial de la zona. Se usa un día de preparación inicial editable. Con esa opción el corte del jueves rige para el viernes. No se ofrece el mismo día. Las rutas semanales se generan para los próximos 90 días. Se conservan precios y dirección del pedido al editar la configuración. Revisar reservas anteriores al cerrar o pausar una ruta. |
| Cobro | El efectivo se limita a pickup. Transferencia y coordinación por WhatsApp requieren verificación de la propietaria. El retorno de Sentoo consulta al proveedor. Los intentos repetidos y callbacks antiguos no acreditan dos veces. La reserva inicial de pago dura hasta 30 minutos o el corte, lo primero que ocurra. Se conserva el inventario mientras exista un intento de Sentoo pendiente de conciliación. Revisar manualmente las transferencias tardías y los reembolsos. |
| Historial | Los eventos registran hora, estado, cobro, cita, incidencias y recepción. La auditoría SQL registra actor y cambios de campos operativos. Las operaciones automáticas se identifican como sistema. No guarda coordenadas GPS ni códigos en la auditoría. El comprobante consiste en código, receptor y hora. |
| Permisos | La propietaria administra el equipo con cuentas verificadas. Preparación accede a las líneas pendientes, sin dirección ni importes. La repartidora accede a sus entregas asignadas, sin ingresos ni configuración. La primera versión permite un único tramo GPS simultáneo por tienda. |
| Interfaz | El panel principal está en `/admin/delivery`. Las alertas incluyen falta de artículos, catálogo ausente, pagos pendientes, fechas próximas, rutas completas, ubicación faltante, incidencias y avisos fallidos. Quedan textos heredados de la tienda en inglés. |

## Seguimiento y privacidad

Se reutilizan React, React Leaflet, Express, PostgreSQL, Redis y WhatsApp Cloud API. Nginx envía `/api/` al backend y permite geolocalización del mismo origen. Las ubicaciones no se guardan en la ficha comercial. La página privada `/track-order` exige cuenta, comprobante de invitada o enlace firmado. El número solo no concede acceso. Los enlaces de consulta caducan en siete días y ocultan el código. El comprobante de invitada dura hasta 30 días y permite gestionar ese pedido. No reenviar comprobantes. Se elimina el fragmento de acceso de la barra del navegador tras validarlo.

La Geolocation API toma una muestra cada 20 segundos por defecto, ajustable entre 15 y 30. Hace falta HTTPS, permiso y pantalla activa. El servidor admite solo entregas pagadas, en camino, en la fecha local y con la ruta activa. Una sesión de hasta 15 minutos sustituye a la anterior. Redis verifica su identificador antes de escribir. Al pausar, fallar o entregar se retira la posición. La clienta consulta cada 20 segundos y reintenta tras 10 segundos si falla la red. Una última posición se marca desactualizada tras 40 segundos o pérdida de conexión y desaparece a los dos minutos. Redis elimina la sesión a los 15 minutos. El aviso de proximidad usa 200 metros incluyendo el margen de precisión como criterio técnico inicial. No equivale a una llegada.

Se eligieron consultas periódicas en vez de abrir una sala Socket.IO accesible por número de pedido. Cada consulta valida permisos. Hay hasta 180 consultas de lectura por hora por página activa. Si aumenta el volumen, evaluar canales autenticados y límites por sesión. Una PWA instalada tampoco garantiza GPS en segundo plano. Si la prueba física falla, evaluar una aplicación nativa con consentimiento para ubicación en segundo plano.

El contorno de referencia procede de [@geo-maps/countries-coastline-1km 0.6.0](https://www.npmjs.com/package/@geo-maps/countries-coastline-1km), datos de [OpenStreetMap](https://www.openstreetmap.org/copyright) bajo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1.0/). Solo orienta el mapa. No garantiza calles, accesibilidad ni límites comerciales. El cálculo aproximado entre paradas usa línea recta. Con un servidor OSRM autorizado pueden estimarse tiempos de conducción entre paradas y hasta la clienta. Sin ruta o precisión suficientes se omite la estimación. No incluye tráfico en vivo. Verificar los pines sobre el terreno.

## Costos y activación pendiente

| Componente | Impacto esperado |
| --- | --- |
| React Leaflet, geolocalización y consultas | Sin licencia adicional por uso de estas herramientas. Consumen batería, datos móviles, servidor y Redis. |
| Mapas y búsqueda | Prototipo con teselas públicas y búsqueda manual. Antes de tráfico comercial elegir proveedor y atribución conforme a sus términos. Revisar [política de mapas](https://operations.osmfoundation.org/policies/tiles/) y [búsqueda](https://operations.osmfoundation.org/policies/nominatim/). El costo depende del volumen y plan. |
| Rutas | OSRM propio requiere máquina y mantenimiento. Servicio administrado sujeto a cotización. Confirmar privacidad antes de enviar coordenadas. |
| WhatsApp y correo | Enlace manual sin contratación nueva. Cloud API depende de categoría, país, plantillas aprobadas y ventana de conversación. Confirmar la [tarifa de Meta](https://developers.facebook.com/docs/whatsapp/pricing/). El correo depende del SMTP. Se registra aceptación del proveedor o fallo, sin afirmar lectura. |
| Pagos | Solicitar al comercio el contrato de Sentoo y verificar comisiones. No hubo cobros, envíos reales ni suscripciones contratadas. |

No se dispone de precios verificados para el volumen de la tienda. Los costos variables requieren una cotización. No se ha habilitado GPS ni mensajería automática de etapas en producción. `LIVE_TRACKING` y `DELIVERY_MESSAGES` se mantienen desactivados por defecto. Los mensajes de etapas requieren además habilitarlos en Configuración. El recibo inicial y la cancelación siguen los canales existentes si están configurados. `VITE_MAP_TILES` permite elegir la URL de teselas al compilar. `TRACKING_OSRM_URL` es opcional y debe apuntar a un servicio de confianza.

## Resultados reproducibles

| Prueba | Resultado local |
| --- | --- |
| Compra como invitada, recogida, pago al recoger y código | Pasó en API y Chromium de 390 px |
| Entrega cercana, transferencia, cita, empaque y recepción | Pasó en API y Chromium de 390 px |
| Lejana, Bandabou, viernes, cambio de corte y reprogramación | Pasó en API |
| XCG 90 tras cupón, XCG 100 exactos, gratuidad deshabilitada y fuera de cobertura | Pasó en API |
| Antes y después de las 16:00, festivo, último cupo concurrente, cierre y ruta salida | Pasó en API con reloj de consulta simulado |
| Pago sin confirmar, inventario de talla y color, cancelación, intento duplicado, venta externa | Pasó en API |
| Sentoo, reintento, webhook duplicado y callback anterior | Pasó con proveedor simulado |
| Ausencia, recargo aceptado, reprogramación y registro de gastos | Pasó en API |
| Ajustes y horario, mapa de ruta, registro de gastos, descarga CSV | Pasó en Chromium local y API |
| Dos pedidos simultáneos, relevo de posición, rechazo de otra repartidora, parada fallida, pausa, fin y aviso de cercanía único | Pasó en API con GPS y WhatsApp simulados |
| Pérdida de internet y recuperación | Pasó en Chromium con desconexión simulada. La prueba bloqueó recursos externos. La captura muestra el mapa de respaldo. |
| Teléfono real con pantalla activa, bloqueada, Google Maps o WhatsApp abiertos, permisos revocados, GPS sin señal, varias paradas y pérdida de datos | Pendiente. Repetir con teléfono físico y HTTPS en Curaçao antes de publicar. |
| Directus real, pagos de prueba del comercio, mensajería real y proveedores de mapas y rutas | Pendiente de conexión y validación. |

Se ejecutaron `node --test services/backend/test/*.test.js services/frontend/src/pages/*.test.js` con 10 pruebas y `node --test services/backend/integration/delivery.js` con 12 casos más el grupo principal. La integración usa PostgreSQL local con `DATABASE_URL` terminado en `_test` y Redis local. Crea y elimina un esquema independiente. Vite compiló correctamente. Las capturas son de datos ficticios. El ejercicio de GPS ajustó la fecha de la ruta de prueba para simular su día de servicio.

La integración se comprobó con PostgreSQL 16 y Redis locales. El catálogo real de Directus no está cargado. En una base existente hacer respaldo y aplicar en orden 002, 003, 004 y 005 dentro de transacciones. El inicio de Compose para un volumen vacío y el borrador de arranque de la nube incluyen estas migraciones. Verificar la compatibilidad con los datos anteriores, HTTPS, el origen de la tienda, los permisos, la caducidad de enlaces y la conciliación bancaria antes de aprobar la publicación.

## Contactos de la tienda

En Más → Configuración → Teléfono y WhatsApp se pueden guardar por separado los números públicos para llamadas y consultas. Al vaciar un campo se vuelve al contacto del catálogo o, si falta, al número predeterminado de UniStyles. El número emisor de WhatsApp Business se configura aparte en el servidor. El panel permite probar el GPS sin transmitir la ubicación. Si se agotan los 15 minutos de seguimiento, la repartidora debe volver a autorizarlo.
