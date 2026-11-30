# Acciones UD · Frontend

Interfaz de Soltech para practicar operaciones sobre acciones NYSE y NASDAQ con React, TypeScript y Vite. El sitio público ofrece una portada y tres guías; `/app` abre el espacio conectado. El entorno publicado en [accionesud.site](https://accionesud.site) utiliza fondos virtuales, Alpaca Paper y Stripe de prueba.

## Desarrollo

Con Node.js 22.18 o superior y el gateway ejecutándose en el puerto 8080, inicia el frontend con estos comandos.

```bash
npm ci
npm run dev
```

Abre la dirección que muestra Vite. Las solicitudes del navegador a `/api/v1` pasan por el proxy de desarrollo hacia `http://127.0.0.1:8080`. Para usar otro destino, copia `.env.example` a `.env.local`, cambia `API_PROXY_TARGET` y reinicia Vite.

| Variable | Uso |
| --- | --- |
| `API_PROXY_TARGET` | Origen del gateway para el proxy de desarrollo y `npm run preview`. |
| `VITE_API_BASE_URL` | Base REST incluida en la compilación. Por defecto, `/api/v1`. Para un gateway en otro origen, incluye el prefijo, por ejemplo `https://gateway.ejemplo.edu/api/v1`. |
| `VITE_IDENTITY_CONTRACT` | Por defecto usa el registro v1.1 con `telefono` y `solicitaReporteMensual`. Usa `main` para el registro de M1 en la revisión `8ece707`, que recibe `celular`. |
| `VITE_QUOTES_WS_URL` | Opcional. Por defecto el cliente se conecta a `<VITE_API_BASE_URL>/market/ws/quotes/websocket`, que el gateway entrega a M4. Indica otra URL para cambiarla o `off` para no abrir el WebSocket. Sin conexión, las vistas consultan las cotizaciones REST cada 15 segundos. |
| `VITE_DEMO_MODE` | Con `true`, activa el prototipo local con sus datos de práctica. |

## Acceso y servicios

El registro envía los datos a Identidad. El inicio de sesión abre el desafío MFA y la pantalla solicita el código enviado por el backend. El cliente admite tanto los tokens que llegan al verificar el código como la variante de M1 que entrega tokens preliminares al iniciar sesión y devuelve `verified` en la verificación. En este último caso los tokens preliminares se mantienen solo en memoria hasta recibir la confirmación.

La sesión se conserva en `sessionStorage` por pestaña y gateway y vence tras treinta minutos de inactividad humana. Polling y sockets no prolongan esa ventana. Las peticiones protegidas llevan JWT y todas incluyen `X-Correlation-ID`; las mutaciones utilizan claves de idempotencia. Las solicitudes concurrentes comparten una renovación de sesión ante un 401. Al cerrar sesión se solicita la revocación del refresh token.

| Pantalla | Datos y operaciones |
| --- | --- |
| Resumen, mercado y favoritos | Catálogo completo paginado, búsqueda parcial por símbolo o empresa, filtros de mercado/sector y orden por precio/variación/volumen. Histórico OHLC, volumen, media móvil de veinte barras, inspector y tabla; sesiones NYSE/NASDAQ en horarios de Colombia y Nueva York. Sin WebSocket, sondeo REST cada 15 segundos. Favoritos sincronizados requieren Premium activo; no hay alternativa local para eludirlo. |
| Órdenes | Mercado, límite, stop loss y take profit; vigencias día o hasta cancelación. Previsualización del servidor, segundo OTP por umbral, búsqueda parcial, filtros por estado/mercado/fechas, ejecuciones, costos y cronología. Cancelar se ofrece para Pendiente/Enviada sin ejecuciones; la cola exige confirmación cuando corresponda. |
| Mis fondos | Efectivo disponible, reservado y total, movimientos paginados, depósitos de hasta USD 1.000.000 cada uno y retiros hasta el saldo disponible. Los montos se validan antes de enviarse a M2. |
| Portafolio | Posiciones, valoración y P&L absoluto/porcentual. Una orden aceptada conserva el estado informado por M5 y no equivale a una ejecución. |
| Notificaciones y perfil | M9 permite editar datos, nivel, solicitud de reporte mensual, intereses, tipo de orden predeterminado, zona de reportes, límite diario y umbral de segundo OTP. M1 cambia contraseña. M8 presenta avisos y preferencias por evento/canal; alertas de precio requieren Premium activo. |
| Premium | Planes de M10 con pago mensual/anual en Stripe Checkout de prueba, cambio de intervalo, cancelación al final del periodo y recibos. Al regresar, la vista espera confirmación del webhook. |
| Reportes | M11 entrega transacciones y P&L por fechas, símbolo, mercado, sector y zona; descargas autenticadas PDF/CSV. La valoración actual se distingue del resultado del periodo. |
| Administración | M13 permite gestionar usuarios/estados, tasas de comisión, mercados/acciones y restricciones temporales. |
| Indicadores del negocio | Administrador y Directivo consultan KPI y desgloses por nivel, mercado y sector. |

### Previsualización y permisos

`POST /orders/preview` devuelve importes calculados por M5, tasa vigente y fuente, instante y antigüedad de la referencia. No crea una orden, no reserva fondos y no envía OTP. Los cambios de intención invalidan la estimación anterior. Los importes de mercado pueden diferir de la ejecución; un precio de activación tampoco garantiza un precio ejecutado. La autorización adicional conserva la misma intención y clave de idempotencia.

Los menús y la pantalla inicial dependen del rol. Los gestores utilizan su espacio de gestión y conservan perfil, notificaciones y ayuda. El backend verifica permisos y propiedad. Las referencias financieras públicas son opacas; no deben construirse a partir de identificadores internos. [Repositorio del backend](https://github.com/Team3DS/acciones-ud-backend)

## Idioma

El selector de idioma está junto al de apariencia en el acceso, en la barra del espacio de trabajo y en el registro del prototipo. La elección se conserva en `acciones-ud.language`, se sincroniza entre pestañas y actualiza el atributo `lang` del documento. En la primera visita se usa el idioma del navegador: inglés si el navegador está en inglés y español en cualquier otro caso.

El selector muestra banderas SVG de Colombia y Estados Unidos, con nombres accesibles en cada botón. El tema claro usa azules y grises; sus colores, incluidos el logo y la gráfica de la portada, se definen en `src/styles/identity.css`. El tema oscuro conserva sus acentos dorados.

Los textos están en `src/i18n/es.json` y `src/i18n/en.json`, con las mismas claves en ambos archivos. Los componentes los leen con `useI18n()`:

```tsx
const { t, money, percent, date } = useI18n()
t('stats.portfolioValue')            // Valor de tu portafolio · Portfolio value
t('dash.tradeDone', { side, quantity, symbol })
money(97021.85)                      // USD 97.021,85 · USD 97,021.85
```

Para agregar un texto, crea la misma clave en los dos archivos. Los montos se muestran siempre en USD; solo cambia el formato de números y fechas. Los símbolos y nombres de las empresas no se traducen. Los archivos CSV conservan sus encabezados en español para mantener un formato estable.

## Pruebas y publicación

```bash
npm test
npm run build
npm run preview
```

Para generar cobertura real de las utilidades y los recorridos de navegador:

```bash
npm exec -- playwright install --with-deps chromium
npm run test:coverage
```

La suite utiliza API de prueba locales, valida los recorridos y combina cobertura V8 de Node y Chromium mediante mapas de fuentes. Escribe `coverage/lcov.info` con rutas del repositorio; no contacta servicios de producción. `coverage/` contiene resultados locales y queda fuera de Git. La configuración de Sonar distingue el árbol `tests/` del código de la aplicación sin excluir su análisis.

Las pruebas cubren cliente HTTP, MFA/recuperación, inactividad, idempotencia, filtros, fondos, previsualización y costos, histórico y navegación pública. La suite conserva los cálculos y reportes del prototipo y comprueba la paridad de ambos idiomas. El build genera portada y guías mediante `scripts/`, valida TypeScript y produce `dist/`. Los archivos públicos generados se conservan junto con sus fuentes; el build debe reproducirlos.

SonarQube Cloud analiza el proyecto [Team3DS_acciones-ud-frontend](https://sonarcloud.io/dashboard?id=Team3DS_acciones-ud-frontend) mediante análisis automático. Un resultado de `main` no acredita los cambios de otra revisión: comprobar el SHA analizado y su Quality Gate.

Publica el contenido de `dist/`. Para mantener la configuración predeterminada en producción, configura el servidor web para reenviar `/api/v1/**` al gateway antes de servir archivos estáticos. Si compilas con una URL absoluta, habilita en el gateway el origen del frontend y las cabeceras `Authorization`, `Content-Type`, `Idempotency-Key` y `X-Correlation-ID`. Las variables `VITE_*` se incorporan al cliente y deben contener únicamente configuración pública.

## Despliegue con Docker

La imagen compila la app y la sirve con Nginx. Nginx también reenvía `/api/**` y el WebSocket de cotizaciones (`/api/v1/market/ws/**`) al gateway, así el navegador trabaja con un solo dominio y no hace falta CORS.

```bash
docker build -t acciones-ud-frontend .
docker run -d --name frontend -p 80:8080 -e GATEWAY_URL=http://gateway:8080 acciones-ud-frontend
```

| Variable | Momento | Valor por defecto | Uso |
| --- | --- | --- | --- |
| `GATEWAY_URL` | Arranque | `http://gateway:8080` | Dirección del gateway vista desde el contenedor, sin `/` final. |
| `VITE_API_BASE_URL` | Compilación (`--build-arg`) | vacío → `/api/v1` | Solo si el gateway está en otro dominio. |
| `VITE_QUOTES_WS_URL` | Compilación (`--build-arg`) | vacío → se deriva de la base | `off` desactiva el WebSocket. |

El grupo upstream usa `least_conn` y resolución DNS de Docker. Varias réplicas pueden compartir el alias `gateway`; una sola réplica funciona como proxy inverso. `deploy/19-gateway-upstream.envsh` valida `GATEWAY_URL` y deriva host y esquema. La URL debe contener esquema, host y puerto opcional. Las mutaciones ya enviadas no se reintentan en otro gateway.

Para el servidor, agrega el servicio al `docker-compose.yml` del backend, en la misma red del gateway:

```yaml
  frontend:
    build: ../acciones-ud-frontend   # o la imagen ya construida
    environment:
      GATEWAY_URL: http://gateway:8080
    depends_on:
      - gateway
    ports:
      - "80:8080"
```

`/healthz` responde `200`. Nginx distingue portada, guías y `/app`, además de reenviar API y WebSocket; las rutas privadas llevan directivas de no indexación. Los activos con hash admiten caché prolongada. [SEO.md](SEO.md) documenta el sitio público y su sitemap. Conservar la configuración operacional y los secretos del servidor por separado; no publicar `.env`, claves ni datos de cuentas.

Para HTTPS, pon delante un proxy de entrada (Caddy, Traefik o Nginx con Let's Encrypt) que termine TLS y reenvíe al puerto 8080 de este contenedor (Nginx corre sin root, por eso no usa el 80). Este Nginx conserva la cabecera `X-Forwarded-Proto` que le envíe ese proxy. En Oracle Cloud abre los puertos 80 y 443 en la lista de seguridad de la VCN y en el firewall de la instancia (`iptables`/`firewalld`), y apunta el registro A del dominio a la IP pública.

El flujo `ci-frontend.yml` ejecuta pruebas y compilación, construye la imagen, valida la configuración con `nginx -t` y prueba el contenedor.

## Demostración local

Para recorrer el prototipo anterior activa `VITE_DEMO_MODE=true` en `.env.local` y reinicia Vite. Conserva sus saldos, operaciones y recorrido de registro en `localStorage` bajo `soltech.account`. El modo conectado utiliza exclusivamente la sesión de Identidad y los datos de los servicios para la cuenta. El tema claro, oscuro o del sistema se conserva en ambos modos.

## Contenido del repositorio

```text
public/             Logo y archivos públicos
src/components/     Componentes compartidos y selectores de tema
src/features/       Pantallas del modo conectado (account/) y del prototipo
src/hooks/          Consultas a servicios y cotizaciones en tiempo real
src/i18n/           Textos en español e inglés y selector de idioma
src/pages/          Acceso, espacio de trabajo y prototipo
src/services/       Cliente del gateway y datos del prototipo
src/store/          Estado local del prototipo
src/styles/         Estilos responsivos y temas
src/types/          Tipos del frontend
src/utils/          Cálculos y exportación de reportes
tests/              Pruebas del cliente HTTP y de utilidades
```

`dist/` se genera al compilar y no se sube al repositorio. `package-lock.json` sí se conserva para reproducir la instalación.
