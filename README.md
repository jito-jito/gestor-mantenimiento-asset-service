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

- RF-01 activos: `GET/POST /v1/assets`, `GET/PUT/DELETE /v1/assets/{id}` (DELETE = baja lógica con motivo), `GET /v1/assets/{id}/history`.
- Historial en la misma transacción, bloqueo optimista con `version`, permisos por rol.
- RF-08, RF-09 y RF-10: pendientes.

## Seguridad

Con `AUTH_MODE=demo` el servicio confía en los headers `X-Demo-Role` y `X-Demo-User` del ingreso de demostración. **No es seguro**: no se usa con datos reales. Con `AUTH_MODE=entra` valida el access token de Entra ID (`Authorization: Bearer`): firma con las claves del tenant, emisor (`ENTRA_TENANT_ID`), audiencia (`ENTRA_API_AUDIENCE`) y vencimiento; el rol sale del claim `roles` y el usuario de `oid`. Sin token válido responde 401.

## Requisitos

Node.js 24 o superior con **npm 11** (con npm 10 la instalación falla por las dependencias de Vite 8).

Entorno completo, documentos y decisiones del proyecto: repo `plataforma`. Reglas de código para agentes: `CLAUDE.md`.
