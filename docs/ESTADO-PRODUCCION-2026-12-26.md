# UniStyles Curaçao · Integración del 26 de diciembre de 2026

## Qué cubre esta versión

Se integraron las correcciones de la tienda con los cambios de entregas y pagos que ya estaban en producción. Se conservan el panel de entregas, las rutas de reparto y la confirmación administrativa del cobro contra entrega con receptor y código. La gestión visual de Directus queda fuera de esta entrega.

- El carrito valida el precio, la variante y la disponibilidad contra el catálogo publicado en Directus. Redis conserva la cesta. El precio presentado por el navegador no se acepta como precio de venta.
- El inicio de sesión usa un acceso de 15 minutos y una renovación rotativa por sesión durante un máximo de siete días por renovación. El cierre de sesión revoca la sesión en el servidor. Un cambio de contraseña invalida las sesiones anteriores.
- La tienda consulta la disponibilidad de cuentas antes de ofrecer el formulario. Registro y recuperación requieren el servicio de correo. La presencia de las variables de correo no garantiza la entrega.
- El inicio de la API queda separado de la ejecución de migraciones. Las tareas programadas de reparto esperan a que estén disponibles las tablas y la función del calendario.

## Pruebas y alcance

Pasaron 62 pruebas de interfaz y 37 de servidor, la compilación de Vite y la validación de Docker Compose. Las pruebas de cuenta, reservas y pagos usan datos aislados. No se hicieron compras, cobros ni envíos de mensajes reales.

En la tienda pública, con la corrección del carrito de la revisión `8b38ccc`, se añadió una unidad del [011654 C beige, talla 38C](https://unistylescuracao.com/product/3). El subtotal fue de 130 XCG y la cesta conservó la misma variante tras recargar.

## Conexión en Coolify

El 26 de diciembre se comprobó que la API del bloque Docker Compose no encontraba las tablas de comercio. El modelo de datos de Directus sí mostraba `users`, `orders`, `products`, `reviews` y `settings`. La aplicación independiente de [API](https://api.unistylescuracao.com/api/auth/availability) usaba una revisión antigua. Tras actualizarla a `9e0b261`, reconoció la estructura de usuarios. Las peticiones de los dos dominios públicos de la tienda pasan por HTTPS a esa API. Los entornos locales conservan su propio destino.

El cambio puede afectar a las cestas de invitado guardadas en el Redis anterior. Si este navegador conserva una copia asociada al mismo identificador, el panel ofrece recuperar cada artículo individualmente y comprueba su precio y stock vigentes.

## Dependencias que deben comprobarse en producción

1. Confirmar con el responsable de la base comercial a qué base y esquema apunta la API en Coolify. El servidor interno informó que faltaban `orders`, `products` y `settings`. En el independiente falta `delivery_zones`, hay que comprobar la compatibilidad de las claves de reseñas y queda pendiente la configuración de correo. Una conexión funcional a PostgreSQL por sí sola no comprueba que esas tablas estén disponibles.
2. Antes de modificar esquemas, identificar la base existente de clientes y pedidos, revisar las versiones instaladas, respaldar los datos y acordar el plan de migración y reversión con quien gestiona Directus. Esta publicación no modifica las colecciones, los campos, los identificadores ni las relaciones de Directus.
3. Verificar que la base de pedidos y el catálogo de Directus usen los mismos productos, precios y variantes. El carrito por sí solo no reserva stock. Probar la reserva y la devolución por talla y color en un entorno aislado.
4. Comprobar [disponibilidad de cuentas](https://unistylescuracao.com/api/auth/availability) y [política de entregas](https://unistylescuracao.com/api/delivery/zones). Verificar acceso, salida, recuperación y registro con una cuenta autorizada de prueba y un buzón controlado.
5. Con el calendario y las tarifas de la tienda confirmados, probar la selección de entrega o recogida y los estados de pago con datos de prueba. Verificar el retorno de Sentoo y la confirmación del receptor en el panel antes de anunciar la compra en línea como operativa.

La [auditoría inicial por página](REVISION-TIENDA-2026-12-26.md) conserva los resultados de la fase anterior y las referencias de inventario que requieren revisión física.
