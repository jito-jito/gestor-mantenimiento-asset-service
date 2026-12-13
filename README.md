# Gestor de Mantenimiento — Asset Service

Activos, sitios, documentación técnica y repuestos (RF-01, RF-08, RF-09, RF-10). NestJS 12 + Drizzle ORM sobre PostgreSQL 18. Dueño del esquema `assets`; puerto 3001.

## Uso

```bash
cp .env.example .env    # DATABASE_URL apunta al PostgreSQL de docker compose (repo plataforma)
npm install
npm run start:dev       # aplica las migraciones al iniciar
npm test                # unitarias
npm run test:e2e        # API completa contra PostgreSQL en memoria (PGlite), sin Docker
npm run build
```

Health checks: `GET /health/live` y `GET /health/ready` (verifica la base).

## Estado

| RF | Endpoints |
| --- | --- |
| RF-01 activos | `GET/POST /v1/assets`, `GET/PUT/DELETE /v1/assets/{id}` (DELETE = baja lógica con motivo), `GET /v1/assets/{id}/history` |
| RF-10 sitios | `GET/POST /v1/sites`, `GET/PUT/DELETE /v1/sites/{id}`, `GET/PUT /v1/assets/{id}/sites` (reemplaza los sitios del activo) |
| RF-08 repuestos | `GET/POST /v1/spare-parts` (`?belowMinimum=true` = en o bajo el stock mínimo), `GET/PUT/DELETE /v1/spare-parts/{id}` |
| RF-09 documentos | `GET/POST /v1/assets/{id}/documents` (multipart: `title` + `file`; PDF, PNG, JPG, TXT, DOCX o XLSX hasta 8 MB), `GET/PUT/DELETE /v1/assets/{id}/documents/{docId}`, `GET …/{docId}/content` (descarga) |
| Auditoría | `GET /v1/audit/assets` (`?entity=ASSET|SITE|ASSET_SITES|SPARE_PART|DOCUMENT&entityId=`), ADMIN y AUDITOR |
| Interno | `GET /internal/v1/assets/{id}` para Maintenance, con `X-Internal-Key` |

- Cada cambio escribe su historial en la misma transacción (`asset_history` o `catalog_history`), con bloqueo optimista (`version`) y bajas lógicas con motivo. El historial es de solo inserción y la base lo impone: un trigger rechaza UPDATE, DELETE y TRUNCATE sobre esas tablas, aunque lo intente el propio servicio o una sesión manual.
- Archivos de RF-09: bucket S3 privado con `DOCUMENTS_BUCKET` (credenciales del rol de la instancia); sin esa variable, carpeta local `DOCUMENTS_DIR`. Si el almacenamiento falla, responde 503 y no crea el documento. El tipo que declara el navegador no basta: la extensión debe coincidir y los primeros bytes deben ser los del formato (DOCX y XLSX son ZIP con carpeta `word/` o `xl/`; un TXT debe ser texto UTF-8); si no, 422.

## Seguridad

Con `AUTH_MODE=demo` el servicio confía en los headers `X-Demo-Role` y `X-Demo-User` del ingreso de demostración. **No es seguro**: no se usa con datos reales. Con `AUTH_MODE=entra` valida el access token de Entra ID (`Authorization: Bearer`): firma con las claves del tenant, emisor (`ENTRA_TENANT_ID`), audiencia (`ENTRA_API_AUDIENCE`) y vencimiento; el rol sale del claim `roles` y el usuario de `oid`. Sin token válido responde 401.

## Requisitos

Node.js 24 o superior con **npm 11** (con npm 10 la instalación falla por las dependencias de Vite 8).

Entorno completo, documentos y decisiones del proyecto: repo `plataforma`. Reglas de código para agentes: `CLAUDE.md`.
