# Páginas públicas e indexación

El sitio público está en `https://accionesud.site/`. La aplicación conserva sus servicios y sesión, y se abre en `/app`. La portada utiliza un puente de navegación del mismo origen para los fragmentos de recuperación de contraseña y los retornos de Stripe emitidos anteriormente hacia `/`. Una sesión existente no redirige automáticamente al visitante: se accede a la aplicación mediante su enlace o `/app`, sin leer credenciales desde la portada.

## Construcción y rutas

`npm run build` ejecuta `scripts/public-site.mjs`, `scripts/seo-support.mjs`, TypeScript y Vite. El primer script genera la portada y las tres guías; el segundo genera robots, sitemap, la página 404 y el puente de entrada. Los recursos de la portada están en `public/site/` y se copian a `dist/site/`. El diseño y la tarjeta social son recursos del proyecto.

La plantilla `deploy/nginx.conf.template` es parte del despliegue, no solo los archivos de `dist`. Define estas rutas:

| Dirección pública | Archivo del build | Indexación |
| --- | --- | --- |
| `/` | `site/index.html` | Pública, canónica raíz |
| `/aprender/velas-japonesas` | `site/aprender/velas-japonesas.html` | Pública |
| `/aprender/ordenes-de-mercado-y-limite` | `site/aprender/ordenes-de-mercado-y-limite.html` | Pública |
| `/aprender/trading-con-dinero-virtual` | `site/aprender/trading-con-dinero-virtual.html` | Pública |
| `/app` | `index.html` | `noindex`, autenticación de servicios intacta |
| `/robots.txt` y `/sitemap.xml` | Archivos del mismo nombre | Formatos de rastreo correctos |
| Dirección desconocida | `404.html` | HTTP 404 y `noindex` |

Los alias de guías con extensión o barra final redirigen a la dirección canónica. `/app/` y `/index.html` redirigen a `/app`; `/login` abre el acceso y `/registro` abre `/app?registro=1`. Vite utiliza la base absoluta `/` para que los assets funcionen en esas rutas.

`npm run dev` y `npm run preview` sirven el shell de Vite. Para verificar la portada pública y el comportamiento exacto de sus rutas, usar Nginx con el `dist` compilado y esta plantilla; la vista directa de un HTML bajo `/site/` en Vite sirve únicamente como ayuda de edición. Las pruebas integradas de SEO utilizan Nginx real en Docker y fixtures de sesión/API aislados.

## Mantenimiento de contenido

Editar los textos y metadatos de páginas en `scripts/public-site.mjs`, y los estilos en `public/site/site.css`. Mantener títulos y descripciones específicos, una única canónica por página, navegación real mediante enlaces y datos estructurados que coincidan con el contenido visible. Los artículos explican simulación con fondos virtuales y la cobertura parcial Alpaca IEX; no presentar sus resultados como negociación real ni añadir estadísticas o valoraciones no verificadas.

Si cambia el contenido público, revisar sus fechas de modificación en ambos generadores. No actualizar fechas por una compilación que solo afecte a la aplicación. El sitemap contiene exclusivamente las cuatro URLs públicas. No bloquear `/app` en robots al mismo tiempo que se le aplica `noindex`: Google necesita poder leer la directiva. El control de acceso sigue dependiendo de autenticación, no de robots.

La metaetiqueta `google-site-verification` de la portada se obtuvo de Search Console para la propiedad de prefijo `https://accionesud.site/`. Debe conservarse tras la verificación; no sustituir etiquetas de otros propietarios si se incorporan en el futuro. Verificar el estado y enviar el sitemap desde la cuenta propietaria de Search Console; su confirmación se registra en el informe de despliegue, no se infiere de que exista la etiqueta.

La indexación y el lugar en los resultados los determina Google. Los cambios técnicos y el sitemap no acreditan por sí solos que una URL esté indexada o que ocupe una posición determinada.
