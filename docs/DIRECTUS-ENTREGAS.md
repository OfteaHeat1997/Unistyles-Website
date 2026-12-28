# Mis entregas en Directus 11

En Ajustes del proyecto → Barra de módulos, añade un enlace llamado **Mis entregas**. Elige el icono de camión (local_shipping), pega https://unistylescuracao.com/admin/delivery y guarda. La barra del proyecto es compartida. El enlace abre el panel existente y cada persona debe iniciar sesión con su cuenta de la tienda. Directus y la tienda mantienen sesiones separadas.

La dueña puede abrir **Dibujar límites** o **Revisar horarios y cupos** en cada zona pendiente. Los horarios que ya cerraron, están completos o ya salieron quedan fuera de la disponibilidad. Para pausar zonas usa Más → Configuración. El panel de preparación y el de reparto conservan sus propios accesos.

## Instalación opcional por API

Si ya existe una barra personalizada, se puede instalar desde un entorno autorizado con Node 20 y el secreto DIRECTUS_SETTINGS_TOKEN con acceso a leer y editar module_bar. Ejecuta primero `node services/directus/delivery-link.cjs` para ver el plan. Añade `--apply` para guardar y verificar. Si Directus usa el menú predeterminado, utiliza los pasos de la interfaz para conservar sus valores. Evita editar la barra simultáneamente.

Para revertir elimina solo el enlace en la barra y guarda. No ejecutes bootstrap ni migraciones. Verifica con una sesión cerrada que al entrar como administradora se abra Mis entregas, y que una cuenta de clienta regrese a la tienda sin ver pedidos ajenos.
