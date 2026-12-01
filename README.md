# Usability Test Dashboard

Aplicación para planificar, ejecutar y analizar pruebas de usabilidad. Reúne en un mismo flujo la gestión de participantes, tareas y sesiones; el registro de observaciones; la priorización de hallazgos y mejoras; y la evaluación y generación asistida de interfaces.

## Funcionalidades

- Crear planes de prueba y organizar sus tareas, participantes, sesiones y guiones para moderadores.
- Ejecutar sesiones y registrar resultados, tiempos, errores y observaciones.
- Consultar indicadores y matrices por plan, y gestionar hallazgos y acciones de mejora.
- Evaluar interfaces con métodos de IHC, incluidas las heurísticas de Nielsen, Gestalt, DCU y SUS.
- Generar y editar un Sprint Backlog, consultar el asistente de IA y crear prototipos iterativos.
- Usar el tema y las herramientas de accesibilidad integradas en la interfaz.
- Generar prototipos con un modo local de respaldo cuando Gemini no está disponible.

## Tecnologías

- **Backend:** .NET 10, ASP.NET Core, Entity Framework Core y Npgsql.
- **Base de datos:** PostgreSQL 16.
- **Frontend:** React 19, TypeScript, Vite 8 y React Router.
- **Despliegue local:** Docker Compose y Nginx.
- **IA generativa:** API de Gemini, llamada desde el backend.

## Inicio rápido con Docker

### Requisitos

- Docker Engine o Docker Desktop.
- Docker Compose v2.

### Configurar Gemini

Desde la raíz del repositorio, crea o edita un archivo llamado `.env` junto a `docker-compose.yml` y agrega:

```dotenv
GEMINI_API_KEY=tu_clave_de_gemini
```

Compose pasa el archivo a la API; el frontend no necesita ni debe contener la clave. `.env` está excluido de Git: no publiques ni compartas tu clave. `GEMINI_MODEL` es opcional; si no se configura, el backend usa su cadena de modelos predeterminada.

### Iniciar los servicios

```bash
docker compose up --build
```

| Servicio | Dirección | Uso |
|---|---|---|
| Aplicación web | `http://localhost:5000` | Interfaz React servida por Nginx |
| API | `http://localhost:5062` | API REST |
| Swagger | `http://localhost:5000/swagger` o `http://localhost:5062/swagger` | Documentación interactiva de la API |
| PostgreSQL | `localhost:5432` | Base de datos |

Compose configura la API para aplicar las migraciones al iniciar. PostgreSQL conserva los datos en un volumen Docker.

Comandos útiles:

```bash
docker compose up -d              # Iniciar en segundo plano
docker compose logs -f api        # Seguir los logs de la API
docker compose down               # Detener los servicios y conservar los datos
docker compose down -v            # Detenerlos y eliminar también los datos persistidos
docker compose build api          # Reconstruir solo la API
docker compose build frontend     # Reconstruir solo el frontend
```

## Desarrollo local

### Requisitos

- .NET SDK 10.
- Node.js 20 o superior y npm.
- PostgreSQL local, o Docker para ejecutar solamente PostgreSQL.

### 1. Configurar la base de datos

Para usar PostgreSQL en Docker sin levantar la aplicación completa:

```bash
docker compose up -d postgres
```

Compose requiere que exista el archivo `.env` en la raíz, incluso si solo vas a iniciar PostgreSQL; sigue los pasos de [Configuración de Gemini](#configurar-gemini) para crearlo.

La configuración local predeterminada está en `UsabilityDashboard_API/appsettings.json` y apunta a una base de datos `UsabilityDashboardDb` en `localhost`. Actualiza `ConnectionStrings:DefaultConnection` allí para usar otra instancia o credenciales.

Desde la raíz del repositorio, restaura y aplica las migraciones:

```powershell
dotnet restore .\UsabilityDashboard_API\UsabilityDashboard_API.csproj
dotnet ef database update --project .\Infrastructure\Infrastructure.csproj --startup-project .\UsabilityDashboard_API\UsabilityDashboard_API.csproj
```

Si `dotnet ef` no está instalado:

```powershell
dotnet tool install --global dotnet-ef
```

También hay scripts de carga de datos de ejemplo en `IngresoDeDatos.sql` y `IngresoDeDatos_postgres.sql`; utiliza el script compatible con tu base de datos.

### 2. Ejecutar el backend

Desde la raíz del repositorio:

```powershell
dotnet run --project .\UsabilityDashboard_API\UsabilityDashboard_API.csproj
```

La API queda disponible en `http://localhost:5062`; Swagger está en `http://localhost:5062/swagger`. El proyecto también define un perfil HTTPS en `https://localhost:7240`.

El backend busca `.env` en el directorio de trabajo actual y en su carpeta padre. Al ejecutar el comando anterior desde la raíz, se carga el `.env` creado en el primer paso. También puedes definir `GEMINI_API_KEY` directamente como variable de entorno.

### 3. Ejecutar el frontend

En otra terminal:

```powershell
Set-Location .\frontend_beta
npm ci
npm run dev
```

Vite sirve la aplicación en `http://localhost:5000` y redirige las solicitudes `/api` a `http://localhost:5062`.

Scripts disponibles dentro de `frontend_beta`:

```bash
npm run dev      # Servidor de desarrollo
npm run build    # Verificación de TypeScript y compilación de producción
npm run lint     # ESLint
npm run preview  # Previsualizar la compilación
```

## Configuración

| Variable | Dónde se usa | Descripción |
|---|---|---|
| `GEMINI_API_KEY` | Backend | Clave para las funciones de IA de Gemini. |
| `GEMINI_MODEL` | Backend, opcional | Modelo preferido; si se omite, el backend prueba su cadena predeterminada. |
| `ConnectionStrings__DefaultConnection` | Backend/Docker | Cadena de conexión de PostgreSQL. En configuración local también puede establecerse como `ConnectionStrings:DefaultConnection` en `appsettings.json`. |
| `AUTO_MIGRATE` | Backend/Docker | Con el valor `true`, aplica las migraciones al iniciar. Compose lo habilita. |
| `ASPNETCORE_ENVIRONMENT` | Backend | Entorno ASP.NET Core; Compose usa `Development`. |
| `ASPNETCORE_URLS` | Backend/Docker | Dirección de escucha; Compose usa `http://+:8080` dentro del contenedor. |

La clave de Gemini se lee en el servidor. Algunas solicitudes de generación del backlog también admiten `userApiKey` para una clave proporcionada por el usuario; para el resto de funciones, configura `GEMINI_API_KEY` en el backend.

## Organización del proyecto

```text
.
├── UsabilityDashboard_API/       # API ASP.NET Core: controladores, middleware y configuración
├── Application/                  # Servicios, interfaces, DTOs, mapeos y validadores
├── Domain/                       # Entidades, enums y contratos del dominio
├── Infrastructure/               # Persistencia PostgreSQL, repositorio y migraciones
├── frontend_beta/                # Aplicación React/TypeScript y configuración de Vite
├── docker-compose.yml            # API, frontend y PostgreSQL
├── Dockerfile.api
├── Dockerfile.frontend
└── nginx.conf                    # Archivos del frontend y proxy de API/Swagger
```

La solución sigue una separación por capas: `Domain` no depende de las demás capas; `Application` depende de `Domain`; `Infrastructure` implementa persistencia; y `UsabilityDashboard_API` configura y expone la aplicación.

## Flujo y pantallas

El flujo de trabajo se organiza alrededor de un plan de prueba. A cada plan se le asocian tareas, participantes, sesiones y guion de moderación. Durante las sesiones se registran observaciones; estas alimentan las métricas, matrices, hallazgos y acciones de mejora. Las evaluaciones de interfaz y las herramientas de IA apoyan el análisis y la propuesta de iteraciones.

Rutas principales de la aplicación:

| Ruta | Pantalla |
|---|---|
| `/` | Dashboard |
| `/planes`, `/tareas`, `/guion` | Planes, tareas y guion de moderación |
| `/participantes`, `/sesiones`, `/sesiones/:sessionId/ejecutar` | Participantes y ejecución de sesiones |
| `/observaciones`, `/hallazgos`, `/mejoras` | Observaciones, hallazgos y acciones |
| `/matrices`, `/evaluacion-metodos`, `/accesibilidad` | Análisis y evaluación de interfaces |
| `/backlog`, `/prototipo-ia` | Backlog y constructor de prototipos con IA |

## Modelo de dominio

Las entidades principales incluyen:

- **Planificación y ejecución:** `TestPlan`, `TestTask`, `Participant`, `TestSession`, `ObservationLog` y `ModeratorScript`.
- **Análisis y seguimiento:** `Finding`, `ImprovementAction` e indicadores y matrices del dashboard.
- **Diseño e IA:** `InterfaceEvaluation`, `GeneratedPrototype` y `SprintBacklog`.

Las entidades persistidas usan identificadores `Guid` y los campos comunes de `BaseEntity` (identificador, fechas de creación y actualización, y estado activo). El dominio define estados de plan, severidad, prioridad y estado de acciones.

## API

Todas las rutas REST comienzan con `/api`. Los endpoints CRUD de planes, tareas, participantes, sesiones, observaciones, hallazgos, acciones de mejora y guiones están agrupados bajo sus controladores homónimos (`/api/TestPlans`, `/api/TestTasks`, `/api/Participants`, `/api/TestSessions`, `/api/ObservationLogs`, `/api/Findings`, `/api/ImprovementActions` y `/api/ModeratorScripts`). En general ofrecen consulta, creación, actualización y eliminación; varios recursos incluyen consultas por plan o por hallazgo.

Endpoints adicionales:

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/Dashboard/stats?testPlanId={id}` | Estadísticas generales o filtradas por plan |
| `GET` | `/api/Dashboard/matrices?testPlanId={id}` | Matrices del plan |
| `GET` | `/api/InterfaceEvaluations/by-plan/{planId}` | Obtener evaluación de interfaz |
| `POST` | `/api/InterfaceEvaluations/save/{planId}` | Guardar evaluación |
| `POST` | `/api/InterfaceEvaluations/analyze/{planId}` | Analizar evaluación con IA |
| `GET` | `/api/Prototypes/by-plan/{planId}` | Listar prototipos del plan |
| `POST` | `/api/Prototypes/generate` | Generar o iterar un prototipo |
| `DELETE` | `/api/Prototypes/{id}` | Eliminar un prototipo |
| `GET` | `/api/SprintBacklog/by-plan/{planId}` | Obtener backlog |
| `POST` | `/api/SprintBacklog/generate` | Generar backlog |
| `POST` | `/api/SprintBacklog/save/{planId}` | Guardar backlog |
| `POST` | `/api/SprintBacklog/chat` | Enviar una solicitud al asistente |

Swagger proporciona el detalle de los DTOs y parámetros en `/swagger`.

## Validación y errores

Los DTOs de creación principales se validan con FluentValidation. La API utiliza un middleware para convertir errores de validación y excepciones conocidas en respuestas HTTP; los endpoints de generación de IA también pueden devolver errores si la clave o el servicio de Gemini no están disponibles. El constructor de prototipos contempla una plantilla local de respaldo.

## Licencia

Consulta `LICENSE.txt`.
