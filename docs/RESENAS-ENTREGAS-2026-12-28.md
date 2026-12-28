# Reseñas y disponibilidad de reparto · 28 de diciembre de 2026

## Alcance del cambio de datos

La tienda usa identificadores enteros de Directus en `products.id`. En el esquema anterior, `reviews.product_id` es UUID y la API responde con 503 para impedir que se mezclen identificadores. El archivo `services/backend/src/migrateReviews.js` permite corregir una tabla vacía mediante una operación puntual. El arranque del servidor nunca la ejecuta.

| Objeto | Cambio autorizado |
| --- | --- |
| `public.reviews.product_id` | De UUID a integer, únicamente si toda la tabla está vacía |
| `idx_reviews_one_per_user` | Índice único en `(product_id, user_id)` para usuarios identificados |

Se conservan los nombres, las claves de los registros y las relaciones existentes. No se escriben metadatos de Directus ni se modifican productos, usuarios, pedidos o precios.

## Aplicación puntual desde la API

1. Coordinar con quien administra Directus y confirmar que no hay otra migración. Verificar el respaldo previo de `unistyles-postgres` en Coolify. Un respaldo local no acredita una restauración probada.
2. Confirmar que la API usa el código de esta versión. La consulta opcional `node src/migrateReviews.js --check` solo lee y puede devolver `empty-uuid` con salida 1 porque el esquema todavía no está listo.
3. Solo durante la ventana autorizada, ejecutar una vez `node src/migrateReviews.js --apply-empty` en el contenedor nuevo de la API. El script valida `unistyles_db`, limita la búsqueda a `public`, comprueba bloqueos y adquiere los bloqueos de entregas y reseñas. Si otra sesión está escribiendo en la tabla o los metadatos se detiene. Comprueba el tipo, las relaciones y la ausencia de filas dentro de la misma transacción.
4. Quitar el comando temporal de Coolify incluso ante un fallo y comprobar que el campo quedó vacío. `converted-empty-table` confirma conversión e índice. `already-integer` no aplica cambios ni certifica que exista el índice. Ante otro resultado, parar y revisar la causa. Nunca vaciar reseñas para forzar el cambio.
5. Revisar `/api/reviews/product/3` y `/api/reviews/product/145` en la tienda, abrir ambas fichas y comprobar el acceso a iniciar sesión. Evitar opiniones ficticias y compras reales en producción. Tras una conversión, guardar otro respaldo.

Si una comprobación falla antes de confirmar la transacción, PostgreSQL revierte tanto la conversión como el índice. Tras confirmar, una vuelta atrás del código no cambia la base. Si hiciera falta revertir el esquema, coordinar otra ventana autorizada y revisar primero si hay opiniones nuevas. Con opiniones presentes se necesita un plan de preservación y correspondencia de claves.

## Pruebas y operación de la tienda

La prueba de integración usa datos ficticios. Comprueba que se rechazan cambios con filas existentes, relaciones de Directus, claves foráneas o cambios simultáneos. Prueba también el fallo del índice y el envío duplicado simultáneo. Una compra solo se muestra como verificada si el pedido entregado pertenece a la cuenta e incluye el producto reseñado.

El reparto solo se ofrece para zonas activas con un perímetro utilizable y un turno futuro con cupo. Las tarifas se conservan. La recogida coordinada y la consulta por WhatsApp siguen disponibles cuando no hay reparto. La tienda debe confirmar los límites de las zonas, los días, horarios y cupos antes de abrir reservas. El correo de alta y recuperación requiere un remitente y un proveedor SMTP configurados por separado.
