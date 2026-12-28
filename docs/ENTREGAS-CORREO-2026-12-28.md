# UniStyles Curaçao · Entregas y correo

## Alcance del cambio del 28 de diciembre

Esta versión no ejecuta migraciones al arrancar. No cambia colecciones, identificadores, relaciones ni el panel de Directus. El inicio de sesión de clientes verificados funciona independientemente del correo. La aplicación comprueba la conexión SMTP antes de ofrecer registro, recuperación o reenvío. Los pedidos confirmados conservan su estado si el correo falla.

## Comprobaciones antes de activar la compra

1. Abrir la aplicación independiente que sirve api.unistylescuracao.com en Coolify, en Unistyles → production. Confirmar que comparte la base comercial y los identificadores de productos con Directus. No inicializar una base vacía ni ejecutar init.sql en la base existente.
2. Revisar la línea «Checkout schema review» en los registros de arranque cuando el reparto esté pausado. Para repetir la comprobación en el contenedor de la API, ejecutar `node src/services/checkoutSchema.js --check`. Consulta metadatos en una transacción de solo lectura y termina con ROLLBACK. El código de salida 0 indica que encontró las estructuras comprobadas, 1 señala diferencias y 2 indica que no se pudo completar la comprobación.
3. Revisar primero `store`. Si tiene elementos, comparar los campos y tipos con la base existente y coordinar las diferencias antes de aplicar cambios. La lista `logistics` identifica dependencias del reparto. Las dos listas vacías no garantizan tarifas, productos, permisos ni disponibilidad de horarios.
4. Confirmar una copia reciente de la base comercial y probar su restauración en un destino aislado. Una copia local no protege ante la pérdida del servidor. Verificar la política de copias antes de activar ventas.
5. Coordinar con quien gestiona Directus la revisión de los SQL 002 a 005 de services/backend/migrations y la ventana de mantenimiento. Aprobar tarifas, dirección y reglas con la dueña. No habilitar el cambio al iniciar la API.

## Qué modificaría la migración pendiente

- 002 crea delivery_zones y añade la zona y las coordenadas del pedido. 003 añade zona y coordenadas a addresses.
- 004 desactiva tres zonas históricas, conserva sus identificadores y prepara near y far. Puede cambiar el umbral si no existe dispatch_policy.
- 005 añade campos a users, orders y order_items, configura Bandabou y crea las tablas de rutas, días festivos, avisos, historial y auditoría. Instala la vista run_calendar, funciones y disparadores sobre las tablas comerciales, incluidos users y settings.
- El ejecutor usa una transacción y registra delivery-v5 en shop_migrations. Un fallo previo a COMMIT revierte la transacción. Después de COMMIT, detener las escrituras y coordinar una recuperación validada, conciliando cualquier pedido posterior a la copia. Revertir el código no revierte la base.

## Validación comercial pendiente

Confirmar si sigue vigente la recogida en Kaya Rakeliou 60, Schelpwijk, Curaçao, el cierre a las 16:00 del día anterior, las tarifas de 10 y 20 XCG, el envío gratuito desde 100 XCG después del descuento y Bandabou a 30 XCG sin envío gratuito. Son los valores de los scripts. No se publican rutas ni polígonos automáticamente.

Tras la aprobación y la migración coordinada, volver a comprobar el esquema y reiniciar la API para activar las tareas de calendario. Verificar /api/delivery/zones y /api/delivery/quote. Probar primero recogida coordinada sin horarios previos. Para reparto, delimitar zonas sin solapamientos, crear franjas futuras con cupo y probar un punto dentro, fuera y en un límite. Validar la reserva y la devolución de una variante en pruebas antes de habilitar pedidos reales.

## Correo de la tienda

1. Confirmar con la dueña el remitente y proveedor. Usar una cuenta de la tienda autorizada para enviar esos mensajes.
2. Configurar SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD y EMAIL_FROM en las variables de ejecución de la API independiente. Confirmar SITE_URL=https://unistylescuracao.com. Guardar credenciales solo en el gestor de secretos. No incluirlas en el repositorio, el chat ni la aplicación pública.
3. Aplicar la configuración y ejecutar `node src/services/mail.js --verify` dentro del contenedor. Comprueba TLS y autenticación sin enviar correos. La entrega real y el permiso para usar el remitente requieren una prueba posterior en un buzón autorizado.
4. Comprobar /api/auth/availability. Verificar registro, enlace de verificación, recuperación, inicio y cierre con una cuenta de prueba. Verificar que un recibo privado llegue únicamente a la dirección del pedido o a la cuenta titular.
