# Guía Completa de Variables de Entorno: SaveCloud

Este documento explica las variables de entorno de **SaveCloud** por propósito y uso: **Docker local**, **VPS**, **Cloudflare Tunnel**, **AWS Serverless**, desarrollo y pruebas con k6.

---

## Índice

1. [Archivos de Ejemplo en el Proyecto](#1-archivos-de-ejemplo-en-el-proyecto)
2. [Seguridad y Autenticación](#2-seguridad-y-autenticación)
3. [Red, Dominios y Proxies](#3-red-dominios-y-proxies)
4. [Almacenamiento de Objetos (S3 y MinIO)](#4-almacenamiento-de-objetos-s3-y-minio)
5. [Bases de datos (PostgreSQL y DynamoDB en AWS)](#5-bases-de-datos-postgresql-y-dynamodb-en-aws)
6. [Colas y Procesamiento Asíncrono (SQS y Workers)](#6-colas-y-procesamiento-asíncrono-sqs-y-workers)
7. [Observabilidad y Registro (Logs y Métricas)](#7-observabilidad-y-registro-logs-y-métricas)
8. [Pruebas de Carga y Rendimiento (K6)](#8-pruebas-de-carga-y-rendimiento-k6)
9. [Cliente de Escritorio y Crawler](#9-cliente-de-escritorio-y-crawler)
10. [Tabla Resumen por Entorno](#10-tabla-resumen-por-entorno)

---

## 1. Archivos de Ejemplo en el Proyecto

| Archivo                   | Propósito Principal                                                                                             |
| :------------------------ | :-------------------------------------------------------------------------------------------------------------- |
| **`.env.example`**        | Plantilla para desarrollo, despliegues en AWS y herramientas como la CLI. No es la plantilla de Docker.         |
| **`.env.docker.example`** | Plantilla para los tres modos de autohospedaje: local, VPS y Cloudflare Tunnel. El asistente la copia a `.env`. |
| **`.env.k6`**             | Generado por `bun run load:setup`; contiene identidades de prueba para k6.                                      |
| **`.env`**                | Configuración privada activa. El asistente la crea y guarda allí los secretos; está excluida de Git.            |

Usa el asistente Docker para configurar un servidor. No combines las plantillas: cada archivo corresponde a un uso distinto. Ambas usan nombres y comentarios en español; la plantilla Docker agrupa las variables por credenciales, modo, direcciones, almacenamiento y ajustes opcionales.

---

## 2. Seguridad y Autenticación

### `SYNC_GAMES_API_KEY` / `API_KEY`

- **Requerida en:** Docker, AWS Lambda, CLI y Desktop.
- **Tipo:** String (secreto de alta entropía, p. ej. `sg_live_...` o UUID/hex de 64 caracteres).
- **Descripción:** Clave API maestra del anfitrión (dueño de la nube). Otorga privilegios administrativos absolutos a todos los endpoints de la API. Se envía en el header `x-api-key` o en `Authorization: Bearer <key>`.
- **Generación:** `bun run api-key` (para dev) o `bun run api-key:live` (para producción).

### `ACCESS_TOKEN_SECRET`

- **Requerida en:** Todos los modos Docker y AWS Lambda.
- **Tipo:** String (mínimo 32 caracteres aleatorios en formato Base64URL o hexadecimal).
- **Descripción:** Secreto criptográfico HMAC-SHA256 utilizado exclusivamente para firmar y validar tokens de acceso temporales (`sc2`) de invitados a nubes compartidas.
- **⚠️ Seguridad crítica:** **Debe ser completamente diferente e independiente de `SYNC_GAMES_API_KEY`**. Si se compromete el token secret, solo se comprometen sesiones de invitados, mientras que la API key maestra permanece a salvo.

### `AUTH_LOG_SUCCESS`

- **Requerida en:** Opcional (AWS Lambda Authorizer).
- **Tipo:** Booleano (`true` | `false`, defecto: `false`).
- **Descripción:** Si está en `true`, el autorizador Lambda registra en CloudWatch cada autenticación exitosa. Se mantiene en `false` por rendimiento y reducción de costos de logs.

### `CORS_ALLOWED_ORIGINS`

- **Requerida en:** Recomendada en producción (Docker y AWS Lambda).
- **Tipo:** Lista separada por comas de orígenes permitidos (ejemplo: `https://savecloud.games,http://tauri.localhost,https://tauri.localhost,tauri://localhost`).
- **Defecto:** Si no se define, Fastify solo permite orígenes de Tauri (`http://tauri.localhost`, `https://tauri.localhost`, `tauri://localhost`) y `localhost`/`127.0.0.1` (además de peticiones sin cabecera `Origin` como la CLI o clientes nativos).
- **Descripción:** Lista blanca explícita de orígenes permitidos por `@fastify/cors`. Reemplaza el reflejo abierto de orígenes arbitrarios.

### `ENABLE_LEGACY_SC1_UPGRADE`

- **Requerida en:** Opcional (Docker y AWS Lambda).
- **Tipo:** Booleano (`true` | `false`, defecto: `false`).
- **Descripción:** Habilita el endpoint heredado `POST /auth/upgrade` para migrar tokens antiguos `sc1` sin expiración a sesiones revocables `sc2`. Permanece deshabilitada por defecto para impedir la reutilización indefinida de credenciales legadas; actívala solo de forma temporal si todavía migras instalaciones antiguas.

---

## 3. Red, Dominios y Proxies

### `DEPLOYMENT_MODE`

- **Requerida en:** Opcional para Compose directo; el asistente Docker la guarda automáticamente.
- **Valores:** `local`, `vps` o `cloudflare`.
- **Descripción:** Hace que `docker-up.sh` y `docker-up.ps1` seleccionen el modo correspondiente. `cloudflare` aplica `docker-compose.cloudflare.yml`; `local` y `vps` usan el Compose base. Si no existe, los scripts antiguos infieren `local` cuando `DOMAIN=localhost` y `vps` en los demás casos.

### `DOMAIN`

- **Requerida en:** Docker Compose para VPS y Cloudflare Tunnel.
- **Tipo:** FQDN (ejemplo: `savecloud.tudominio.com`).
- **Defecto en local:** `localhost`.
- **Descripción:** Hostname base de SaveCloud. En el modo tradicional, Caddy obtiene certificados para `DOMAIN` y `s3.DOMAIN`; con Cloudflare Tunnel, Cloudflare termina HTTPS y Caddy enruta internamente esos mismos hostnames.

### `CLOUDFLARE_TUNNEL_TOKEN`

- **Requerida en:** Modo Docker Compose con `docker-compose.cloudflare.yml`.
- **Tipo:** Token secreto de un túnel remoto de Cloudflare.
- **Descripción:** Autentica el contenedor `cloudflared`. Se consume como `TUNNEL_TOKEN` dentro del contenedor. No lo incluyas en el repositorio ni en logs; guárdalo en `.env`, que está ignorado por Git, y restringe el acceso al archivo. Quien tenga este token puede ejecutar una réplica del túnel.

### `S3_PUBLIC_ENDPOINT` / `PUBLIC_S3_ENDPOINT`

- **Requerida en:** Todos los modos Docker; local usa `http://localhost:9000`.
- **Tipo:** URL absoluta con protocolo (ejemplo: `https://s3.savecloud.tudominio.com` en VPS o `http://localhost:9000` en local).
- **Descripción:** URL pública con la que el servidor genera las URLs presignadas (PUT/GET) que entrega a los clientes de escritorio para subir/descargar partidas. Debe ser accesible desde la máquina del usuario final.

### `SYNC_GAMES_API_URL`

- **Requerida en:** CLI, Frontend Web, pruebas y scripts de integración.
- **Tipo:** URL absoluta (ejemplo: `http://localhost:3000` o `https://savecloud.tudominio.com`).
- **Descripción:** Dirección HTTP de la API a la que deben apuntar los clientes cuando no usan el modo autodescubrimiento.

### `SHARE_BASE_URL`

- **Requerida en:** Recomendada en producción (Docker y AWS Lambda).
- **Tipo:** URL pública base sin barra final (ejemplo: `https://savecloud.games`).
- **Descripción:** URL pública canónica usada al generar enlaces compartidos y etiquetas OpenGraph/Twitter en las páginas públicas de clips (`/v/:clipId`, `/clip/:clipId`). Definirla explícitamente evita depender de las cabeceras `Host` o `X-Forwarded-Host` y previene envenenamiento de caché en CDN.

### `API_PORT` / `PORT`

- **Requerida en:** Opcional.
- **Defecto:** `3000`.
- **Descripción:**
  - `PORT`: Puerto interno en el que Fastify escucha dentro del contenedor.
  - `API_PORT`: Puerto expuesto en loopback del host en `docker-compose.yml` (`127.0.0.1:${API_PORT:-3000}:3000`).

### `TRUSTED_PROXY_CIDRS`

- **Requerida en:** Configurada automáticamente por Docker Compose.
- **Defecto:** La IP de Caddy en `proxy_upstreams`, limitada a `/32`.
- **Descripción:** Compose la establece con la IP fija de Caddy. Fastify usa ese proxy para leer `X-Forwarded-For` y calcular la IP del cliente; no confía en todos los rangos privados.

### Redes Docker de proxy

Estas variables solo afectan los Compose de autohospedaje. Los valores predeterminados reservan dos subredes para aislar el proxy de API del proxy S3 y limitar qué proxy puede reenviar la IP del cliente. Si una red existente o una VPN ya usa esos rangos, cambia las subredes y sus IP asociadas en `.env` antes de iniciar los contenedores.

| Variable                | Defecto         | Uso                                                      |
| ----------------------- | --------------- | -------------------------------------------------------- |
| `PROXY_API_SUBNET`      | `172.20.0.0/16` | Subred privada entre Caddy y la API (`proxy_upstreams`). |
| `PROXY_API_CADDY_IP`    | `172.20.0.3`    | IP fija de Caddy; Fastify la confía por defecto.         |
| `TUNNEL_INGRESS_SUBNET` | `172.21.0.0/16` | Subred privada entre Caddy y `cloudflared`.              |
| `TUNNEL_CADDY_IP`       | `172.21.0.2`    | IP fija de Caddy dentro de la red del túnel.             |
| `TUNNEL_CLOUDFLARED_IP` | `172.21.0.3`    | IP fija que Caddy confía para leer `CF-Connecting-IP`.   |

### `WS_BASE_URL` / `WS_ENDPOINT`

- **Requerida en:** AWS Lambda (WebSockets) o pruebas locales de sockets.
- **Tipo:** URL WebSocket (`wss://...` o `ws://...`).
- **Descripción:** Endpoint público del servicio de WebSockets para notificaciones y presencia en tiempo real.

---

## 4. Almacenamiento de Objetos (S3 y MinIO)

### `BUCKET_NAME`

- **Requerida en:** Todas las modalidades de despliegue.
- **Defecto en Docker:** `savecloud-saves`.
- **Descripción:** Nombre del bucket de S3 / MinIO donde se almacenan las partidas guardadas, metadatos empaquetados y capturas de video.

### `AWS_REGION`

- **Requerida en:** AWS Lambda.
- **Defecto:** `us-east-2` (AWS) o `us-east-1` (MinIO Docker).
- **Descripción:** Región geográfica del proveedor AWS para instanciar clientes de S3 y DynamoDB.

### `OBJECT_STORAGE_ACCESS_KEY` & `OBJECT_STORAGE_SECRET_KEY`

- **Requerida en:** Docker Compose (MinIO).
- **Descripción:** Credenciales administrativas para MinIO. El asistente genera valores aleatorios cuando encuentra los valores de ejemplo.

### `MINIO_LICENSE_PATH`

- **Requerida en:** Docker Compose con imagen MinIO AIStor.
- **Tipo:** Ruta de archivo en el host (ejemplo: `./minio.license`).
- **Descripción:** Ruta al archivo de licencia oficial de MinIO AIStor Free (requerido por las versiones recientes de MinIO en contenedor).

### `S3_ENDPOINT`

- **Requerida en:** Docker Compose (interno entre contenedores).
- **Defecto:** `http://minio:9000`.
- **Descripción:** Endpoint interno por el cual la API se comunica directamente con MinIO a través de la red privada de Docker.

### `S3_FORCE_PATH_STYLE`

- **Requerida en:** Docker Compose (MinIO).
- **Defecto:** `true`.
- **Descripción:** Fuerza al SDK de AWS a construir URLs con estilo de ruta (`endpoint/bucket/objeto`) en lugar de subdominio virtual (`bucket.endpoint/objeto`). Es obligatorio para MinIO.

### `USE_ACCELERATE_ENDPOINT`

- **Requerida en:** Opcional (solo AWS S3).
- **Defecto:** `false`.
- **Descripción:** Si se activa (`true`), utiliza S3 Transfer Acceleration para optimizar las velocidades de carga y descarga de partidas entre continentes.

### `STEAM_SEED_PREFIX` & `STEAM_FILTERS`

- **Requerida en:** Opcional (Workers de catálogo de Steam).
- **Defecto:** `steam-seed`.
- **Descripción:** Prefijo de ruta en S3 para almacenar los manifiestos y plantillas de partidas sembradas desde Steam.

---

## 5. Bases de datos (PostgreSQL y DynamoDB en AWS)

### PostgreSQL de la API

Docker Compose usa PostgreSQL para todas las tablas de persistencia de la API: notificaciones, índice de archivos, estadísticas, conexiones, metadatos de clips, invitaciones, membresías, permisos de juegos compartidos, sesiones, inventarios, transferencias y tokens compartidos. Los archivos binarios siguen en S3/MinIO. DynamoDB se conserva para los despliegues AWS Serverless y para entornos de desarrollo que lo configuren explícitamente; Docker Compose no inicia ni se conecta a DynamoDB. El worker de expiración elimina en lotes los datos vencidos. El asistente `scripts/docker-setup` genera `DATABASE_PASSWORD` si falta o conserva el valor de ejemplo.

| Variable                          |  Requerida  | Defecto              | Propósito                                                                             |
| :-------------------------------- | :---------: | :------------------- | :------------------------------------------------------------------------------------ |
| `DATABASE_URL`                    | Alternativa | —                    | URL `postgres://` o `postgresql://`; si se define, reemplaza los campos individuales. |
| `DATABASE_HOST`                   |   Docker    | `postgres`           | Nombre DNS del servicio PostgreSQL.                                                   |
| `DATABASE_PORT`                   |  Opcional   | `5432`               | Puerto TCP PostgreSQL.                                                                |
| `DATABASE_USER`                   |  Opcional   | `savecloud`          | Usuario PostgreSQL.                                                                   |
| `DATABASE_PASSWORD`               |   Docker    | Sin defecto          | Contraseña PostgreSQL.                                                                |
| `DATABASE_NAME`                   |  Opcional   | `savecloud`          | Base de datos PostgreSQL de la aplicación.                                            |
| `DATABASE_POOL_SIZE`              |  Opcional   | `10`                 | Máximo de conexiones por proceso API.                                                 |
| `POSTGRES_EXPIRATION_INTERVAL_MS` |  Opcional   | `21600000` (6 horas) | Intervalo entre ciclos de limpieza de registros PostgreSQL vencidos.                  |
| `MEMBER_PURGE_INTERVAL_MS`        |  Opcional   | `3600000` (1 hora)   | Intervalo entre ciclos de eliminación definitiva de membresías vencidas y sus saves.  |

Las notificaciones expiran a los 30 días. La API deja de devolverlas al vencer y el worker de mantenimiento las elimina por lotes junto con otros registros PostgreSQL vencidos. El mismo proceso purga las membresías cuyo período de gracia terminó, incluyendo sus saves en S3; cada tarea conserva su propio intervalo y manejo de errores.

### DynamoDB para AWS y desarrollo explícito

### `DYNAMODB_ENDPOINT`

- **Requerida en:** Solo en entornos locales que elijan usar DynamoDB Local.
- **Defecto:** Sin valor; Docker Compose no lo define.
- **Descripción:** Si se configura explícitamente, el runtime usa ese endpoint y crea las tablas configuradas. En AWS se omite para usar DynamoDB administrado por IAM.

### `DYNAMODB_ACCESS_KEY_ID` & `DYNAMODB_SECRET_ACCESS_KEY`

- **Requerida en:** Solo al usar DynamoDB Local.
- **Defecto:** `local`.
- **Descripción:** Credenciales ficticias exigidas por el SDK de AWS al interactuar con DynamoDB Local.

### Tablas de DynamoDB (Variables de Nombres)

Estas variables configuran tablas usadas por los adaptadores DynamoDB de AWS Serverless o por entornos de desarrollo configurados explícitamente. Docker Compose no define nombres de tablas DynamoDB y no depende de este servicio. En AWS Serverless los nombres se inyectan desde `serverless.yml`:

| Variable de Entorno          | Valor por Defecto AWS        | Propósito                                                                           |
| :--------------------------- | :--------------------------- | :---------------------------------------------------------------------------------- |
| **`CLOUD_INVITES_TABLE`**    | `savecloud-cloud-invites`    | Invitaciones, membresías de nubes compartidas y sesiones revocables (`sc2`/`scr1`). |
| **`SAVE_FILES_INDEX_TABLE`** | `savecloud-save-files-index` | Índice de archivos de guardado con rutas y metadatos de integridad.                 |
| **`GAME_STATS_TABLE`**       | `savecloud-game-stats`       | Estadísticas de archivos por juego.                                                 |
| **`CONNECTIONS_TABLE`**      | `savecloud-connections`      | IDs de conexión de WebSockets para presencia e invitaciones activas.                |
| **`NOTIFICATIONS_TABLE`**    | `savecloud-notifications`    | Notificaciones de usuarios y expiración TTL.                                        |
| **`SHARE_TOKENS_TABLE`**     | `savecloud-share-tokens`     | Enlaces públicos temporales para compartir saves específicos con amigos.            |
| **`GAME_INVENTORY_TABLE`**   | `savecloud-game-inventory`   | Inventarios de dispositivos y sesiones temporales de transferencia.                 |
| **`CLIPS_TABLE`**            | `savecloud-clips`            | Metadatos de clips de video y capturas vinculadas a saves.                          |

---

## 6. Colas y Procesamiento Asíncrono (SQS y Workers)

### `SQS_ENDPOINT`

- **Requerida en:** Docker Compose.
- **Defecto:** `http://elasticmq:9324`.
- **Descripción:** Endpoint local compatible con Amazon SQS provisto por ElasticMQ para encolar eventos de almacenamiento de S3/MinIO.

### `S3_EVENT_QUEUE_NAME` & `S3_EVENT_QUEUE_URL`

- **Requerida en:** Docker Compose (`s3-events-worker`).
- **Defecto:** `savecloud-s3-events` y `http://elasticmq:9324/000000000000/savecloud-s3-events`.
- **Descripción:** Nombre y URL de la cola donde MinIO emite notificaciones de creación de objetos para que el worker indexe los saves en segundo plano.

### `SEED_DETAILS_INTERVAL_MS` y `SEED_REVIEWS_INTERVAL_MS`

- **Requerida en:** Docker Compose (`steam-seed-worker`).
- **Defectos:** `30000` (30 segundos) para detalles y `120000` (2 minutos) para reseñas.
- **Descripción:** Intervalos independientes en milisegundos. Mantenerlos separados evita que acelerar el catálogo multiplique también las consultas de reseñas.

### `STEAM_MIN_REQUEST_INTERVAL_MS` y `REVIEWS_MIN_REQUEST_INTERVAL_MS`

- **Requerida en:** Docker Compose (`steam-seed-worker`).
- **Defectos:** `4000` ms por solicitud de detalles y `3000` ms por solicitud de reseñas.
- **Descripción:** Espaciamiento mínimo entre inicios de solicitudes al host correspondiente dentro de cada proceso. Ante un HTTP 429, el worker respeta `Retry-After`, aplica backoff y conserva el cursor para reintentar los IDs pendientes.

### `SEED_INTERVAL_MS`

- **Requerida en:** Opcional, para compatibilidad con ejecuciones independientes del worker.
- **Defecto:** Sin definir; se usan los intervalos independientes indicados arriba.
- **Descripción:** Intervalo heredado que se usa como alternativa cuando no se define una de las dos variables de intervalo nuevas.

---

## 7. Observabilidad y Registro (Logs y Métricas)

### `LOG_LEVEL`

- **Requerida en:** Opcional.
- **Valores posibles:** `fatal` | `error` | `warn` | `info` | `debug` | `trace`.
- **Defecto:** `warn` (en producción) o `info` (en desarrollo).
- **Descripción:** Controla el nivel de granularidad del logger Fastify/Pino.

### `HTTP_REQUEST_LOGS`

- **Requerida en:** Opcional.
- **Tipo:** Booleano (`true` | `false`, defecto: `false`).
- **Descripción:** Cuando se establece en `true`, la API imprime en stdout una línea JSON estructurada por cada petición HTTP con método, ruta, status code y tiempo de respuesta en milisegundos (`durationMs`).

### `DYNAMODB_OPERATION_METRICS`

- **Requerida en:** Opcional.
- **Tipo:** Booleano (`true` | `false`, defecto: `false`).
- **Descripción:** Habilita el registro de telemetría y conteo de operaciones ejecutadas contra DynamoDB.

---

## 8. Pruebas de Carga y Rendimiento (K6)

Estas variables se encuentran en `.env.k6` y se utilizan al ejecutar suites de prueba con `bun run load:test`:

### `USER_ID_PREFIX`

- **Tipo:** String.
- **Defecto:** `savecloud-k6-user`.
- **Descripción:** Prefijo común con el que el script de inicialización (`load:setup`) genera identidades de usuarios simulados.

### `USER_IDS`

- **Tipo:** String (lista separada por comas).
- **Descripción:** Lista exhaustiva de identificadores de usuarios sintéticos creados en la base de datos para simular concurrencia masiva en los tests de estrés.

### `USER_ID`

- **Tipo:** String (ejemplo: `LoadTestUser`).
- **Descripción:** ID de usuario estático utilizado para pruebas unitarias puntuales o diagnósticos rápidos de API.

---

## 9. Cliente de Escritorio y Crawler

Estas variables aplican al entorno de ejecución de la aplicación de escritorio (`apps/desktop`) o al motor de extracción web (`packages/crawler`):

### `STEAM_WEB_API_KEY`

- **Requerida en:** Opcional.
- **Descripción:** Clave oficial de la Web API de Steam. Si se configura, permite a la app de escritorio descargar iconos en alta resolución, banners y sinopsis directamente desde los servidores de Valve.

### `PYTHON`

- **Requerida en:** Opcional.
- **Descripción:** Ruta absoluta al ejecutable de Python (ejemplo: `C:\Python311\python.exe` o `/usr/bin/python3`). Se utiliza para el crawler stealth cuando no está en el `PATH` del sistema.

### `SAVECLOUD_SUNSHINE_SHA256`

- **Requerida en:** Opcional (Desktop — Host de Streaming en Windows).
- **Tipo:** Hash hexadecimal SHA-256 de 64 caracteres.
- **Descripción:** Si se define, la app Desktop verifica que el archivo `sunshine-windows-portable.zip` descargado desde GitHub Releases coincida exactamente con este SHA-256 antes de descomprimirlo.

---

## 10. Tabla Resumen por Entorno

| Variable                        | Docker autohospedado | AWS Serverless  |    Dev Local    | Descripción Rápida                                               |
| :------------------------------ | :------------------: | :-------------: | :-------------: | :--------------------------------------------------------------- |
| **`SYNC_GAMES_API_KEY`**        |   **Obligatoria**    | **Obligatoria** | **Obligatoria** | API Key maestra del dueño de la nube.                            |
| **`ACCESS_TOKEN_SECRET`**       |   **Obligatoria**    | **Obligatoria** | **Obligatoria** | Secreto para firmar tokens `sc2` de invitados.                   |
| **`DEPLOYMENT_MODE`**           |       Opcional       |       N/A       |    Opcional     | Modo elegido por el asistente (`local`, `vps`, `cloudflare`).    |
| **`DOMAIN`**                    |   **Obligatoria**    |       N/A       |    Opcional     | Hostname de API; Caddy TLS tradicional o Cloudflare Tunnel.      |
| **`SHARE_BASE_URL`**            |     Recomendada      |   Recomendada   |    Opcional     | URL pública canónica para clips y enlaces compartidos.           |
| **`CORS_ALLOWED_ORIGINS`**      |     Recomendada      |   Recomendada   |    Opcional     | Lista blanca de orígenes CORS separados por comas.               |
| **`ENABLE_LEGACY_SC1_UPGRADE`** |       Opcional       |    Opcional     |    Opcional     | Activa temporalmente `POST /auth/upgrade` (`false` por defecto). |
| **`CLOUDFLARE_TUNNEL_TOKEN`**   |   Solo modo túnel    |       N/A       |       N/A       | Token privado para el contenedor `cloudflared`.                  |
| **`S3_PUBLIC_ENDPOINT`**        |   **Obligatoria**    |       N/A       |    Opcional     | Endpoint S3 público entregado en URLs presignadas.               |
| **`OBJECT_STORAGE_ACCESS_KEY`** |   **Obligatoria**    |       N/A       |    Opcional     | Usuario de MinIO.                                                |
| **`OBJECT_STORAGE_SECRET_KEY`** |   **Obligatoria**    |       N/A       |    Opcional     | Contraseña de MinIO.                                             |
| **`MINIO_LICENSE_PATH`**        |   **Obligatoria**    |       N/A       |    Opcional     | Licencia de MinIO AIStor.                                        |
| **`BUCKET_NAME`**               |      Automática      |   Automática    |   Automática    | Nombre del bucket para partidas y archivos.                      |
| **`DYNAMODB_ENDPOINT`**         |         N/A          |       N/A       |    Opcional     | Endpoint DynamoDB para desarrollo local explícito.               |
| **`DATABASE_PASSWORD`**         |   **Obligatoria**    |       N/A       |    Opcional     | Contraseña PostgreSQL del entorno Docker.                        |
| **`DATABASE_URL`**              |       Opcional       |       N/A       |    Opcional     | URL PostgreSQL alternativa a `DATABASE_*`.                       |
| **`API_PORT`**                  |       Opcional       |       N/A       |    Opcional     | Puerto de loopback; no se publica en modo túnel.                 |
| **`LOG_LEVEL`**                 |       Opcional       |    Opcional     |    Opcional     | Nivel de logs (`warn`, `info`, `debug`).                         |
| **`HTTP_REQUEST_LOGS`**         |       Opcional       |    Opcional     |    Opcional     | Logs de duración y estado de cada solicitud HTTP.                |
