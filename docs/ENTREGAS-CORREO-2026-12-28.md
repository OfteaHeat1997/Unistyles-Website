# UniStyles Curaçao · Entregas y correo

## Estado confirmado en producción el 28 de diciembre de 2026

**Las migraciones 002 a 005 ya se ejecutaron. No repetir la instalación ni inicializar la base.** La API y la tienda se publicaron con [5bed0d4](https://github.com/OfteaHeat1997/Unistyles-Website/commit/5bed0d4886db1ded07a39acb9117c2993a4ef265). La intervención se hizo desde Coolify en la API independiente. Se comprobó el destino, se ejecutó el migrador transaccional y se hizo la comprobación de metadatos. El despliegue finalizó correctamente. Se retiró el comando previo y se confirmó que seguía vacío al recargar el panel. El arranque normal no ejecuta migraciones. Se mantuvieron los permisos existentes y no se añadió SSH.

| Comprobación | Resultado |
|---|---|
| Antes de migrar | La consulta de zonas devolvía 503. El diagnóstico encontró 28 dependencias logísticas pendientes y ninguna diferencia en los campos básicos comprobados. |
| Después de migrar | La [consulta pública de zonas](https://unistylescuracao.com/api/delivery/zones) devolvió la dirección de recogida, tres tarifas y el umbral correcto. Durante la sustitución del contenedor hubo un 503 transitorio que desapareció al completar el despliegue. |
| Compra de prueba | La ficha [011654 C](https://unistylescuracao.com/product/3), beige 38C, llegó a la revisión final con recogida gratuita y total de 130 XCG. Se retiró de la cesta sin confirmar el pedido, cobrar o enviar mensajes. La entrega a domicilio no permitió avanzar sin una ubicación confirmada. |
| Correo | [La API de cuentas](https://unistylescuracao.com/api/auth/availability) permite inicio de sesión. Registro y recuperación permanecen desactivados por falta de SMTP. |
| Copias de PostgreSQL | Coolify informó éxito antes de la migración a las 15:29 y 15:30 UTC, y después a las 15:50 UTC. Copias locales de 412,7 KB y 449,24 KB respectivamente. No se probó la restauración. La programación automática sigue desactivada. |
| Pruebas aisladas | Pasaron 50 pruebas del servidor, 62 del frontend, 14 de integración con PostgreSQL 16 y Redis simulado y 20 comprobaciones adicionales de esquema y reversión en memoria. Los proveedores de pago y mensajería se simularon. |

El panel visual de Directus y los datos del catálogo quedaron intactos. Se conservaron nombres, identificadores y relaciones preexistentes. Para la otra sesión, revisar las nuevas estructuras de logística antes de incorporar cambios al esquema y mantener privados los datos de clientes y pedidos.

## Comprobaciones para futuras intervenciones

1. Abrir la aplicación independiente que sirve api.unistylescuracao.com en Coolify, en Unistyles → production. Confirmar que comparte la base comercial y los identificadores de productos con Directus. No inicializar una base vacía ni ejecutar init.sql en la base existente.
2. Revisar la línea «Checkout schema review» en los registros de arranque cuando el reparto esté pausado. Para repetir la comprobación en el contenedor de la API, ejecutar `node src/services/checkoutSchema.js --check`. Consulta metadatos en una transacción de solo lectura y termina con ROLLBACK. El código de salida 0 indica que encontró las estructuras comprobadas, 1 señala diferencias y 2 indica que no se pudo completar la comprobación.
3. Revisar primero `store`. Si tiene elementos, comparar los campos y tipos con la base existente y coordinar las diferencias antes de aplicar cambios. La lista `logistics` identifica dependencias del reparto. Las dos listas vacías no garantizan tarifas, productos, permisos ni disponibilidad de horarios.
4. Confirmar una copia reciente de la base comercial y probar su restauración en un destino aislado. Una copia local no protege ante la pérdida del servidor. Verificar la política de copias antes de activar ventas.
5. Coordinar con quien gestiona Directus la revisión de los SQL 002 a 005 de services/backend/migrations y la ventana de mantenimiento. Aprobar tarifas, dirección y reglas con la dueña. No habilitar el cambio al iniciar la API.

## Cambios de esquema aplicados

- 002 crea delivery_zones y añade la zona y las coordenadas del pedido. 003 añade zona y coordenadas a addresses.
- 004 desactiva tres zonas históricas, conserva sus identificadores y prepara near y far. Puede cambiar el umbral si no existe dispatch_policy.
- 005 añade campos a users, orders y order_items, configura Bandabou y crea las tablas de rutas, días festivos, avisos, historial y auditoría. Instala la vista run_calendar, funciones y disparadores sobre las tablas comerciales, incluidos users y settings.
- El ejecutor usa una transacción y registra delivery-v5 en shop_migrations. Un fallo previo a COMMIT revierte la transacción. Después de COMMIT, detener las escrituras y coordinar una recuperación validada, conciliando cualquier pedido posterior a la copia. Revertir el código no revierte la base.

Los archivos de referencia son [002](../services/backend/migrations/002_delivery_zones.sql), [003](../services/backend/migrations/003_address_geocoding.sql), [004](../services/backend/migrations/004_delivery_policy.sql) y [005](../services/backend/migrations/005_fulfilment.sql).

## Recogida y reparto

Se aprobó la recogida en Kaya Rakeliou 60, Schelpwijk, Curaçao, el cierre a las 16:00 del día anterior y las tarifas de 10 y 20 XCG. Las dos zonas tienen envío gratuito desde 100 XCG después del descuento. Bandabou cuesta 30 XCG sin envío gratuito.

La recogida queda sujeta a coordinación con la tienda. Para ofrecer reparto automático, la dueña debe confirmar los límites de cada zona, los días, las horas, los días festivos y el número de pedidos por franja. Delimitar las zonas sin solapamientos y crear franjas futuras en el [panel de entregas](https://unistylescuracao.com/admin/delivery). Probar un punto dentro, fuera y en un límite. No se crearon rutas ni horarios ficticios. Falta validar un pedido completo con una cuenta de prueba autorizada.

## Correo de la tienda

1. Confirmar con la dueña el remitente y proveedor. Usar una cuenta de la tienda autorizada para enviar esos mensajes.
2. Configurar SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD y EMAIL_FROM en las variables de ejecución de la API independiente. Confirmar SITE_URL=https://unistylescuracao.com. Guardar credenciales solo en el gestor de secretos. No incluirlas en el repositorio, el chat ni la aplicación pública.
3. Aplicar la configuración y ejecutar `node src/services/mail.js --verify` dentro del contenedor. Comprueba TLS y autenticación sin enviar correos. La entrega real y el permiso para usar el remitente requieren una prueba posterior en un buzón autorizado.
4. Comprobar /api/auth/availability. Verificar registro, enlace de verificación, recuperación, inicio y cierre con una cuenta de prueba. Verificar que un recibo privado llegue únicamente a la dirección del pedido o a la cuenta titular.
