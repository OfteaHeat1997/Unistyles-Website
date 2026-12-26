# UniStyles Curaçao · Revisión de la tienda antes de publicar

**26 de diciembre de 2026 · Primera revisión local de dev.** Este informe documenta las pruebas previas a la integración. Consulta el [estado de la integración](ESTADO-PRODUCCION-2026-12-26.md) para los cambios posteriores de cuentas, pagos y entregas. Los enlaces de productos abren la tienda pública.

## Resultado de las pruebas

- Pasaron 43 pruebas de la interfaz y 28 del servidor. Se compiló la tienda con Vite, se comprobó la sintaxis de 17 archivos JavaScript del servidor y Docker Compose aceptó la configuración. El motor local de Docker no estaba disponible para arrancar los contenedores.
- En navegador, la versión local leyó el catálogo público y utilizó el código real de la ruta del carrito con almacenamiento de prueba. Se verificaron la recarga, dos colores del mismo modelo, la eliminación de un solo color y el subtotal de 240 XCG del [011654 C](https://unistylescuracao.com/product/3) y [Temptation Mujer](https://unistylescuracao.com/product/197).
- Se probaron el cambio de vista y el filtro de talla y color de BH, una talla inválida en un enlace, la navegación con teclado, la búsqueda por referencia, la vista rápida, el cuestionario de perfumes y la carga de más resultados. Se comprobó el ancho de las nueve colecciones y Contacto a 390 px, y el carrusel a 360 px.
- La copia de 285 fichas produjo 329 casos de compra de una unidad al separar 77 variantes. El servidor aceptó los 223 disponibles y rechazó los 106 restantes según las banderas y cantidades de esa copia. Esto comprueba las reglas del programa. La tienda aún debe confirmar las cantidades físicas.
- Las pruebas de cuenta, reservas, pagos y cancelaciones usaron datos simulados. No se creó un pedido real ni se envió dinero, un correo o un mensaje. Queda pendiente repetir la auditoría en la versión publicada.

## Revisión por página

| Página | Cambio incluido | Comprobación antes de publicar |
|---|---|---|
| Inicio, cabecera y pie | Navegación con teclado, pausa de carrusel, marcas y categorías con destino. Sin campañas válidas, se muestran artículos disponibles con foto. | Probar Tab, Enter y Escape, el menú móvil, el logotipo y los enlaces de categorías. |
| BH y detalle | Selección por referencia, talla y color, galería por variante y mensaje cuando falta una combinación. Un enlace con talla inválida ya no elige otra. | Abrir [011473](https://unistylescuracao.com/product/1), comprobar verde y gris agotados, alternar beige y blanco, recargar y verificar la selección. |
| Panties y fajas | Se usan los datos de talla registrados. Se impide vender una prenda sin talla confirmada. | Revisar las 20 panties y 15 fajas sin talla o variantes registradas antes de reponer stock. |
| Perfumes, cremas, bloqueadores, desodorantes, limpieza, accesorios y marcas | Filtros basados en atributos disponibles, resultados reales, vista rápida y favoritos compartidos. | Abrir una ficha desde cada colección y comprobar una búsqueda sin resultados. Revisar las etiquetas del envase antes de completar atributos. |
| Búsqueda, favoritos y carrito | Se distingue cada línea por producto, talla y color. Una respuesta HTML o una caída del servidor muestra un error y conserva la última cesta confirmada. | Añadir dos colores, aumentar solo uno, recargar, eliminar el otro e iniciar sesión con una cuenta de prueba. |
| Envío y checkout | El servidor calcula barrio, entrega, cupón y total. Si las tarifas no se pueden consultar, se bloquea el pedido y se ofrece contacto. La búsqueda de dirección es opcional. | Confirmar los barrios, las tarifas y los mínimos de entrega gratis. Probar importes por debajo, iguales y superiores a cada mínimo. |
| Pago y seguimiento | Se comprueba el estado del proveedor. Una red interrumpida no confirma un pago. Se reservan y restituyen unidades por SKU. | Usar un entorno aislado para confirmar, interrumpir, repetir y cancelar. Verificar el total y que cada unidad se reserve o reponga una sola vez. |
| Registro, cuenta y perfil | Se distinguen sesión de pestaña y sesión recordada. Hay páginas para verificar el correo y restablecer la contraseña. | Verificar enlaces válidos, vencidos e incompletos con un buzón de pruebas. Confirmar que no se creen altas cuando falta la configuración de correo. |
| Administración web | Detalle, paginación y registro manual de fondos ya recibidos. Requiere administrador, referencia, medio e importe exacto. Excluye Sentoo. | Usar pedidos simulados. La misma referencia no debe registrar dos cobros. El registro no transfiere dinero. |
| Contacto, FAQ, información y políticas | El formulario prepara el mensaje de WhatsApp para que el cliente decida enviarlo. Las páginas enlazan los datos de entrega y las condiciones. | Confirmar horarios, teléfonos, enlaces sociales, devoluciones y métodos comerciales con la tienda. |

## Imágenes y datos que requieren confirmación

| Referencia | Dato pendiente |
|---|---|
| [011977](https://unistylescuracao.com/product/14) y [091089](https://unistylescuracao.com/product/24) | Faltan portadas de beige 34B y rojo oscuro 36B. Ambas referencias tienen una unidad según la copia. |
| [CRM-020](https://unistylescuracao.com/product/215) | Falta la portada de Triple Accion Max Collagen Deo Cream. Figura agotada. |
| [71318](https://unistylescuracao.com/product/29) y [71339](https://unistylescuracao.com/product/32) | Faltan fotos de los colores mandarina 38B y estampado rosado 38B. No usar la imagen blanca o negra para estos colores. |
| [CRM-016](https://unistylescuracao.com/product/211) | Foto de Hidra Reparadora 55+, 40 XCG y dos unidades. Confirmar si el nombre comercial debe sustituir a «Max Repair». |
| [New Code](https://unistylescuracao.com/product/163) y [New Code Red](https://unistylescuracao.com/product/164) | La copia tiene imágenes distintas. El original está agotado y Red figura disponible. |
| 49 fichas con cantidad cero y disponibilidad activa | Son 20 panties, 15 fajas y 14 accesorios. La cantidad cero impide comprar. Confirmar existencias por talla y color antes de modificar Directus. |
| 133 fragancias | Revisar el valor general «unisex», la familia y la concentración antes de activar filtros. Confirmar también el FPS y el tipo de piel de los cosméticos sin clasificar. |

## Comprobaciones en Coolify

1. Crear una vista de pruebas de dev con PostgreSQL y Redis aislados. Mantener el despliegue actual de producción mientras se confirma la nueva versión. Evitar cualquier escritura de prueba contra el catálogo o los pedidos reales.
2. En Compose, el frontend usa `UNISTYLES_API_UPSTREAM=http://backend:3000`. En despliegues separados toma `VITE_API_URL` al construir la imagen. Se puede definir `UNISTYLES_API_UPSTREAM` en ejecución con el origen HTTPS de la API, sin barra final ni ruta `/api`. Comprobar `nginx -t` dentro del frontend. Revisar el acceso de red y el certificado del destino.
3. Configurar `VITE_USE_CMS=true` y la URL pública de Directus en `VITE_DIRECTUS_URL`. En el backend configurar `SITE_URL`, `FRONTEND_URL`, `DIRECTUS_URL`, `DATABASE_URL`, `REDIS_URL` y `JWT_SECRET` para ese entorno. Las credenciales pertenecen a los secretos de Coolify.
4. Configurar `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `EMAIL_FROM` en el backend. Confirmar la entrega y los dos enlaces en un buzón de prueba. Verificar el número de WhatsApp y sus avisos antes de habilitarlos.
5. Conservar Sentoo desactivado para clientes hasta validar el comercio, las URLs y la respuesta del proveedor. En producción, el código exige HTTPS, credenciales y modo real explícito. Usar un entorno de prueba independiente para el proveedor.
6. Consultar desde el dominio de prueba `/api/cart`, `/api/delivery/zones` y `/api/reviews/product/1`. Se espera JSON. Un 503 indica que el servicio no está disponible. Debe investigarse antes de dar esa función por operativa. Una página HTML en esas rutas indica un problema de proxy.
7. Repetir las comprobaciones por página y probar un pedido con datos de prueba. Verificar que la reserva, la cancelación, el pago y los correos tengan un único efecto. Guardar la revisión anterior del frontend y del backend para poder restaurar ambos juntos.

## Base de datos y coordinación con Directus

**Cambios de esquema realizados en esta revisión: ninguno.** Se mantienen colecciones, campos, relaciones e identificadores. No se modificó la interfaz administrativa de Directus. Los recibos manuales usan el campo JSON existente `payments.provider_response.manualConfirmation`. La identificación de un intento de checkout se guarda en `orders.shipping_address` junto con la dirección. El registro de una venta conserva el SKU en `order_items.product_sku` y actualiza las cantidades ya existentes en `products.variants` y `products.stock_quantity`.

La siguiente comprobación es de solo lectura y puede ejecutarse en una conexión autorizada a la base de comercio. No contiene datos de clientes.

```sql
BEGIN READ ONLY;
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = current_schema()
  AND (table_name, column_name) IN (
    ('products','id'), ('products','variants'), ('products','gallery'),
    ('products','stock_quantity'), ('products','in_stock'),
    ('reviews','product_id'), ('order_items','product_id'),
    ('orders','delivery_zone_id'), ('orders','delivery_lat'), ('orders','delivery_lng'),
    ('orders','shipping_address'), ('payments','provider_response'),
    ('carts','user_id'), ('carts','items'), ('users','is_verified'), ('users','is_admin')
  )
ORDER BY table_name, column_name;
SELECT to_regclass('delivery_zones') AS zones, to_regclass('settings') AS settings;
SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'carts';
ROLLBACK;
```

- El esquema antiguo declara `reviews.product_id` como UUID. El segundo esquema usa enteros como los de Directus. Si los tipos son incompatibles, primero hay que comprobar las reseñas existentes y acordar una correspondencia de productos. No convertir ni descartar identificadores sin esa revisión.
- La migración existente `database/migrations/002_delivery_zones.sql` añade zonas, coordenadas y valores comerciales de ejemplo. Validar primero qué existe y cuáles son las tarifas autorizadas. Verificar también el índice único de `carts.user_id`.
- Cualquier migración requiere coordinación previa con la persona que mantiene Directus, una copia recuperable y una prueba de restauración. Evitar ejecutar los scripts de inicialización sobre una base existente.

## Cómo repetir las pruebas locales

Desde la raíz del proyecto con las dependencias instaladas, ejecutar `npm --prefix services/frontend test`, `npm --prefix services/backend test`, `npm --prefix services/frontend run build` y `docker compose config --quiet`. Las pruebas automáticas usan servicios simulados y puertos locales efímeros.
