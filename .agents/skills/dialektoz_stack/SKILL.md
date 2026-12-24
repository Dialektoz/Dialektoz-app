---
name: Dialektoz Architecture Guidelines
description: Especificaciones técnicas del stack tecnológico real de Dialektoz (Next.js, Supabase, Cloudflare R2, Vercel).
---

# Dialektoz - Guía de Arquitectura y Desarrollo

Esta skill (guía técnica) sirve como la fuente de la verdad para el stack tecnológico y las
decisiones arquitectónicas de Dialektoz, una plataforma de aprendizaje de inglés dividida en
niveles (A1-C1), lecciones por skill (listening, reading, writing, speaking) y ejercicios
interactivos.

## 1. Arquitectura de Alto Nivel: aplicación única

Dialektoz **no** es un monorepo. Es una única aplicación Next.js que vive en `apps/web` dentro
de este repositorio, gestionada con npm plano (sin Turborepo, sin pnpm workspaces, sin
`packages/` compartidos). No existe una app móvil nativa ni código React Native/Expo en este
repo — cualquier soporte móvil se resuelve con diseño web responsivo (mobile-first), no con una
app separada.

## 2. Stack Tecnológico (lo que realmente está instalado en `apps/web/package.json`)

*   **Framework:** Next.js 16 (App Router, React Server Components, build con Turbopack).
*   **Lenguaje:** TypeScript, React 19.
*   **Estilos:** Tailwind CSS v4 (`@tailwindcss/postcss`, `@tailwindcss/typography`).
*   **Componentes UI:** Estilo shadcn sobre primitivas de Radix UI (`radix-ui`,
    `class-variance-authority`, `tailwind-merge`, `tw-animate-css`) para accesibilidad y un
    diseño premium.
*   **Animaciones:** Framer Motion (transiciones de módulos, feedback visual al responder).
*   **Iconografía:** `lucide-react`.
*   **Editor de texto enriquecido:** Tiptap (`@tiptap/core`, `@tiptap/react`, `@tiptap/pm`,
    `@tiptap/starter-kit`, extensiones de color y text-style) — usado en el editor de contenido
    de lecciones dentro de `/admin`.
*   **Backend y Base de Datos:** Supabase (PostgreSQL + Auth + Row Level Security), consumido vía
    `@supabase/ssr` y `@supabase/supabase-js`. Los helpers de cliente/servidor/middleware viven
    en `src/utils/supabase/` (`client.ts`, `server.ts`, `middleware.ts`, `session.ts`, `admin.ts`).
*   **Almacenamiento de medios:** Cloudflare R2, con subidas vía PUT presignado firmado con
    `aws4fetch` (ver `src/lib/r2.ts`, `api/uploads/*`) — no Supabase Storage.
*   **Hosting/Deploy:** Vercel. Una sola rama (`main`); cada push a `main` dispara un deploy
    automático. No hay CI configurado aparte de eso.

## 3. Estado y Data Fetching

*   **No hay una librería de estado global ni de data-fetching** (no TanStack Query, no Zustand).
*   Los Server Components hacen fetch directo a Supabase; las páginas comparten sesión/perfil vía
    los helpers cacheados de `src/utils/supabase/session.ts` (`getCurrentUser()`,
    `getCurrentProfile()`), no vía un store de cliente.
*   Preferencias puramente de UI en el cliente (ej. si el sidebar está colapsado) se resuelven con
    un store mínimo hecho a mano sobre `useSyncExternalStore` + `localStorage`
    (`src/lib/sidebarStore.ts`), no con una librería de estado.

## 4. Estructura de Datos Base (mental model de la BD)

La arquitectura de la base de datos refleja la progresión holística real del producto:
1.  **Niveles (`levels`):** A1 a C1.
2.  **Lecciones (`lessons`):** contenido atómico por nivel, con bloques de contenido (JSON) por
    skill (listening, reading, writing, speaking) y tipo de ejercicio.
3.  **Progreso (`user_progress`, `user_activity`):** por usuario y lección, con cascada al borrar
    nivel/lección.
4.  **Certificación (`exams`, `exam_attempts`, `certificates`):** examen por nivel, verificación
    pública vía `/verify` y `/certificate/[serial]`.
5.  **Perfiles y roles (`profiles`):** `student`, `teacher`, `admin`, `superadmin` — ver
    `perf-security` SKILL.md para las reglas de RLS y gating por rol en el middleware.
    La clasificación (`get_leaderboard`) solo lista estudiantes (`free`, `premium`, `student_premium`):
    staff y cuentas de prueba de staff no aparecen. El panel `/admin` cuenta "Estudiantes" por rol.
6.  **Códigos de nivel:** texto libre y único (`levels.code`; el admin los guarda en MAYÚSCULAS). Un nivel dividido
    puede llamarse `A1.1`/`A1.2` (se crea con "Otro" en el admin; el importador usa `"level": "a1.1"`).
    `cefrLabel` (`src/lib/learning.ts`) usa el prefijo antes de `.`, `-` o espacio para la etiqueta CEFR.
    Cada nivel tiene su examen: un trigger crea la fila de `exams` al insertar el nivel.
    **Nunca borres un nivel con certificados emitidos** (la cascada borra lecciones, exámenes y certificados). Para
    mover lecciones entre niveles antes del lanzamiento se usa un SQL de una sola operación (cambia `level_id`,
    pone el orden al final del destino y renumera ambos niveles); con alumnos reales haría falta una operación
    segura con aviso del efecto en progreso y elegibilidad (aún no existe).

## 5. Editor de Contenido: Arquitectura de Bloques

Las lecciones (`lessons.content` y `lessons.quiz`, ambos JSON) se arman como una lista de
bloques. La arquitectura vive en `src/components/editor/blocks/`:

*   **Contrato único** (`blocks/types.ts`): cada bloque exporta un `BlockDefinition` con
    `type`, `label`, `category`, `createDefault()`, un componente `Editor` (UI en `/admin`) y
    un componente `Renderer` (vista del alumno). El host (`BlockList.tsx`, `LessonBuilder.tsx`)
    nunca importa un bloque concreto — todo se resuelve vía `registry.ts`.
*   **Agregar un bloque nuevo** = crear un archivo en `blocks/<categoria>/` + una línea de
    import y una entrada en el array `BLOCKS` de `registry.ts`. Nada más del editor/renderer
    necesita cambiar. ~33 bloques ya registrados (texto, media, layout, actividades).
*   **El registro también lo importan las páginas del alumno** (lección, examen). Por eso un `Editor` pesado no
    se importa de forma estática en el módulo del bloque: `RichTextEditor` (TipTap/ProseMirror, ~120 KB gzip) se carga
    con `next/dynamic` en `RichTextBlock` y `FlashcardsBlock`. Si añades un editor con una librería grande, haz lo mismo
    y comprueba que ninguna ruta del alumno la lista en `.next/server/app/**/page_client-reference-manifest.js`.
*   **Rendimiento de las páginas del alumno:** la base (us-east-1) y las funciones de Vercel (iad1) están en la misma
    región. Lo que cuenta es el número de viajes a Supabase encadenados: paralelizar lo independiente con `Promise.all`
    (ej. `getDashboardData`, `getRoadmap`, la página de lección: 2 etapas) y no volver a hacer `await` en serie.
*   **Compatibilidad hacia atrás sin migraciones**: cuando cambia la forma de los datos de un
    bloque (ej. agregar un modo nuevo), el bloque normaliza los datos viejos él mismo al
    leerlos — no hay migraciones de base de datos para el contenido JSON de las lecciones. Ver
    `FlashcardsBlock.tsx` (`normalizeCard`) como ejemplo: soporta en el mismo archivo varios
    formatos históricos de una carta, del más viejo al actual.
*   **Color de texto — dos sistemas, a propósito, no los mezcles**:
    *   La mayoría de los bloques usan `CText` (`src/lib/ctext.ts`): texto plano + un color
        opcional para *todo el campo*. Es el sistema por defecto — liviano, sin dependencias,
        seguro de importar en el servidor (lo usa el motor de calificación de exámenes).
    *   Cuando hace falta colorear *fragmentos* de un mismo campo (ej. una palabra en rojo y
        otra en verde dentro de la misma flashcard), se usa el editor Tiptap real
        (`RichTextEditor.tsx`, contenido `JSONContent`), con su variante `compact` (sin
        encabezados/listas, pensada para campos cortos). Ver `FlashcardsBlock.tsx` para el
        caso de uso real y su normalización desde `CText` viejo hacia `JSONContent`.
*   **Actividades calificables**: un bloque marca `isGradable: true` y su `Renderer` llama a
    `useGradedActivity(blockId)` (`src/components/learn/LessonAttempt.tsx`), que devuelve
    `report(correct: boolean)`. El sistema de puntaje de la lección es **todo-o-nada por
    bloque** — no hay crédito parcial (ej. `ClassificationBlock`/`SwipeBlock` solo reportan
    `true` si el alumno acertó el 100% del bloque). Si una actividad futura necesita crédito
    parcial, eso requiere extender `LessonAttempt.tsx`; hoy no lo soporta.
*   **Speaking** (`interactive/SpeakingBlock.tsx`, tipo `speaking`): "grabar y comparar". La grabación
    (`MediaRecorder`) vive solo en memoria del navegador: **no se sube ni se guarda**. No puntúa. El modelo es el
    audio del profesor o, sin él, `speechSynthesis`. Necesita `microphone=(self)` en `Permissions-Policy`
    (`next.config.ts`). Una calificación automática futura recibiría el mismo `Blob`; si el audio sale del
    dispositivo, hay que actualizar antes la política de privacidad. Página de prueba: `/demo/speaking`
    (no existe en producción).
*   **Media**: subida de imágenes/archivos vía `UploadDropzone.tsx` + `useR2Upload.ts` (R2
    presignado). El patrón estándar de un campo de imagen es dropzone **o** URL pegada a
    mano — ver `ImageBlock.tsx`.

## 6. Autoguardado del editor de lecciones

El editor de lecciones (`src/app/admin/content/lessons/[id]/edit/page.tsx`) autoguarda con
debounce (1.5s tras dejar de escribir) y:

*   Reintenta hasta 3 veces con backoff (1s/3s/7s) si falla el guardado.
*   Si todos los reintentos fallan, guarda una copia local en `localStorage` y muestra un
    banner de error con botón "Reintentar"; al volver a abrir la lección, ofrece restaurar
    esa copia.
*   Advierte antes de cerrar la pestaña/navegar si hay cambios sin confirmar (`beforeunload`),
    y fuerza un guardado antes de que el botón "Atrás" navegue.

## 7. Recuperación de acceso por un admin

Si el correo de recuperación no llega (o cae en spam), un admin/superadmin puede generar un
enlace de un solo uso desde `/admin/users` o `/admin/teachers` (botón "Generar enlace",
`GenerateRecoveryLinkButton` + server action `generateRecoveryLink` en `admin/actions.ts`).

*   El admin nunca ve ni fija la contraseña: el enlace solo deja a la persona crear la suya.
*   El enlace apunta a `/auth/recover`, que canjea el token **solo al pulsar "Continuar"**
    (nunca en el GET), para que las vistas previas de WhatsApp/correo no lo consuman.
*   La jerarquía vive en `canResetPasswordFor` (`admin/roles.ts`) y se valida en el servidor:
    un admin no puede generar enlaces para admins/superadmins; nadie para un superadmin.
*   El vencimiento es el ajuste global de Supabase (Authentication → Email → OTP expiration).

## 8. Autoría por lección

Cada lección guarda su autor en `lessons.author_name` (texto que ven los estudiantes) y
`lessons.author_id` (cuenta que la creó; queda en nulo si se borra). El trigger
`set_lesson_author` los llena al crear la lección con el usuario que la crea.

*   Solo superadmin y teacher pueden cambiarlo (ya lo impone la RLS de `lessons`, `is_staff()`),
    desde el campo "Autor" del editor. El editor solo envía `author_name` cuando alguien lo edita,
    para no pisar el valor que puso el trigger.
*   Se muestra en la lección ("Por X"), en el nivel ("Autores: …", `lib/authors.ts`) y en la
    tarjeta del nivel (autor con más lecciones, o el creador del nivel como respaldo).
*   Las lecciones anteriores a la migración no tienen autor y no muestran nada; se asignan a mano
    con un `update` (ejemplo comentado en la migración).
*   **Orden de despliegue:** aplicar `20261108180000_lesson_author.sql` en producción **antes** de
    desplegar el código que lee `author_name`.

## 9. Importar lecciones desde JSON (opcional)

Hay dos vías, ambas extras: el editor de bloques sigue siendo la vía principal y ninguna cambia
esquema, RLS ni tipos de bloque. Las dos comparten el validador `src/lib/lessonImport.ts`, que cubre
**los 33 tipos de bloque**, las preguntas de Evaluación (`quiz`) y archivos de imagen, audio, video y
documentos.

*   **Flujo pensado:** planear y corregir la lección en un chat al que se le pega
    `apps/web/scripts/import-lesson/PROMPT.md`; el chat entrega el JSON y la lista de archivos; se
    importa y solo se verifica en la página.
*   **En el editor:** botón "Importar desde JSON" fijo en el pie del menú "+" de la pestaña
    Contenido (`AddBlockMenu` → `ImportLessonDialog`). Se pega la respuesta del chat (tolera vallas
    ```json y texto alrededor), se eligen o arrastran los archivos, y el diálogo valida en vivo, ofrece
    "Copiar errores para el chat", sube los archivos con `useR2Upload`, **inserta** los bloques en la
    lección abierta, **agrega** el `quiz` a la pestaña Evaluación y completa los campos vacíos (título,
    descripción, skills, duración, autor), nunca los pisa. Corre con la sesión del usuario (solo
    superadmin/teacher llegan al editor); el autoguardado normal lo persiste. No aparece en Evaluación
    ni dentro de columnas/contenedores.
*   **Comando local** `apps/web/scripts/import-lesson/` (`npm run import:lesson -- <carpeta>
    [--apply]`; simulación por defecto): crea o actualiza una lección completa por (nivel, orden), con
    ids de bloque estables al reimportar. Usa el service role (se salta RLS) y las llaves de R2 desde
    `apps/web/.env.local`, que no se commitea.
*   **Seguridad:** los renderers no sanitizan URLs. El importador solo acepta `https://`, y para
    `<iframe>` (embed y video no directo) solo los hosts de `IFRAME_HOSTS`; los enlaces de texto
    Tiptap deben ser http(s)/mailto/relativos.
*   **Puntaje:** solo puntúa lo que va en `quiz` (Evaluación, tipos de `QUIZ_EDITOR_TYPES` en
    `src/lib/exam/grading.ts`); las actividades de `content` son práctica libre. Cada bloque calificado vale
    **1 punto, todo o nada**.
*   **Qué admite la Evaluación:** `heading`, `text`, los de solo mostrar (`image`, `audio`, `callout`) y los
    calificados (`quiz`, `multi-choice`, `true-false`, `fill-blank`, `short-answer`, `matching`, `ordering`,
    `classification`, `image-labeling`, `image-hotspot` con `correctSpot`). Hay **dos** consumidores: la
    Evaluación dentro de la lección (`EvaluationSlides`, usa los Renderer de siempre: con feedback y
    "Reintentar") y el **examen de certificación** (`ExamRunner` + `/api/exam/*`: sin feedback, se califica
    en el servidor con `gradeBlock`; las preguntas llegan sin respuestas vía `toPublicQuestion`). Un tipo
    nuevo de pregunta hay que añadirlo en ambos y en `QUIZ_TYPES` de `lessonImport.ts` (una prueba comprueba
    que las dos listas coincidan). `image`/`audio`/`callout` viajan con la pregunta que les sigue
    (`collectExamQuestions`), para que el barajado del examen no los separe.
*   **Importar desde la pestaña Evaluación:** el menú "+" de Evaluación también tiene "Importar desde JSON" (mismo
    diálogo y validador). Desde ahí el `quiz` entra en la posición pulsada y una lista simple de bloques se lee
    como preguntas (`bareArrayTarget: 'quiz'` en `validateLesson`); desde Contenido todo sigue igual
    (`content` en la posición, `quiz` al final). Ejemplo: `scripts/import-lesson/examples/evaluation-only/`.
*   **Orden de las lecciones:** cada lección tiene `lessons."order"` (se asigna sola al crear: máximo del nivel + 1).
    En `/admin/content/levels/[id]` (`LessonList.tsx`) se reordena arrastrando o con flechas y **Guardar orden**
    llama al RPC `reorder_lessons(p_level_id, p_lesson_ids)`, que renumera todo el nivel 1…n en una sola
    operación (SECURITY INVOKER: manda la RLS de staff; rechaza listas que no sean exactamente las lecciones
    del nivel). Todo lo del estudiante se ordena por `order` y el desbloqueo secuencial de `record_progress`
    exige completar las lecciones publicadas con `order` menor. **El importador por terminal identifica la
    lección por (nivel + `order`)**: tras reordenar, "orden 5" es otra lección.
*   **Pruebas:** `npm test` en `apps/web` (Node, sin dependencias): importador y calificación del examen en
    `src/lib/__tests__/`.

Los validadores **replican a mano** las formas de `createDefault` de cada bloque; si cambia el formato
de un bloque, hay que actualizar `src/lib/lessonImport.ts` y `PROMPT.md`. El módulo no tiene imports a
propósito (corre en el navegador y en Node): quien lo llama le pasa la lista de skills.

## 10. Navegación y roles

Hay **un solo menú** para toda la app: `SidebarClient` (escritorio) y `MobileBottomNavClient`
(celular), alimentados por `src/components/layout/navItems.ts`, que concentra qué ve cada rol. El
panel `/admin` usa el mismo sidebar (`admin/layout.tsx`); no hay un segundo menú.

*   Grupos: **Administración** (primero, solo para el personal) y **Aprender**. El estudiante no ve
    rótulos de grupo.
*   Matriz: superadmin ve todo; admin ve Resumen, Profesores y Usuarios (no
    Contenido); teacher ve solo Contenido; el resto no ve Administración. Es **solo presentación**:
    el acceso lo imponen el middleware y RLS. Si cambias la matriz en el middleware, cámbiala también
    en `navItems.ts`.
*   No hay página de ajustes de sistema (se quitó "Configuración del sistema" del menú). Si algún día
    hace falta, crear `/admin/settings` y volver a añadir su entrada en `navItems.ts`.
*   Móvil: en rutas de estudiante, las 5 pestañas + "Admin" para el personal; dentro de `/admin`,
    las pestañas de administración del rol + "Plataforma".
*   `MobileBottomNav` es un wrapper de servidor (lee el rol de `getCurrentProfile`, cacheado), así
    que las páginas siguen importándolo sin props.

## 11. Cuenta del usuario (/settings)

`/settings` permite cambiar nombre, correo y contraseña, cerrar sesión, descargar los propios datos y
eliminar la cuenta.

*   **Correo y contraseña** piden la contraseña actual (re-autenticación con `signInWithPassword`).
    Al cambiar la contraseña se cierran las otras sesiones. Las cuentas que solo usan
    Google/Facebook/Apple (sin identidad `email`) no pueden cambiar el correo (lo administra el
    proveedor) y ven "Crear contraseña". El cambio de correo envía el enlace de confirmación de Supabase
    (depende del correo y de su ajuste "secure email change", que viven solo en el panel);
    `/auth/callback` maneja `type=email_change` y `profiles.email` se sincroniza con un trigger.
*   **Correos de autenticación (recuperar, invitar, cambiar correo):** salen de `noreply@dialektoz.com` por Zoho SMTP
    (SPF/DKIM/DMARC en PASS). Las plantillas viven en el **panel de Supabase** (Authentication → Emails → Templates)
    y hay una copia en `apps/web/supabase/email-templates/` (ES + EN apilados). El botón apunta a **nuestro dominio**
    (`/auth/recover` o `/auth/confirm?token_hash=…&type=…`, `src/components/auth/ConfirmLink.tsx`), nunca al
    `supabase.co`: un enlace a otro dominio hacía que Gmail los marcara como phishing. El token se gasta solo al
    pulsar **Continuar**. Si cambias una plantilla, pégala también en Supabase.
*   **Descargar mis datos:** `GET /api/account/export`, con la sesión del usuario (RLS), sin service
    role ni claves de examen.
*   **Eliminar cuenta** (`app/settings/actions.ts`, `deleteMyAccount`): aviso permanente con casilla
    obligatoria → escribir `ELIMINAR` + contraseña (o inicio de sesión reciente en cuentas OAuth). El
    servidor re-valida todo, toma el id de la sesión, bloquea a los superadmin y llama a
    `auth.admin.deleteUser`; la **base de datos** hace la limpieza (migración
    `20261115000000_account_deletion_support.sql`): el perfil, el progreso, la actividad y los
    intentos se borran en cascada; `levels.created_by` queda en nulo (el `creator_name` y el
    `author_name` de lecciones se conservan como crédito); los certificados se conservan con
    `holder_name = 'Titular eliminado'` y `user_id` nulo (un trigger BEFORE DELETE en `auth.users`).
    Solo las fotos de R2 (`avatars/<uid>/`, `deletePrefix`) se borran desde el código.
*   **Presentación:** Perfil siempre abierto; Correo, Contraseña y Eliminar cuenta son desplegables
    (`Collapsible` en `components/settings/ui.tsx`, `<details>` nativo; Correo se abre solo con
    `?email=` o un cambio pendiente). Descargar datos y Cerrar sesión van juntos en una tarjeta simple.
*   La eliminación es **definitiva**: no hay periodo de gracia ni se atienden recuperaciones. La
    política de privacidad lo describe.
*   **Orden de despliegue:** aplicar la migración en producción **antes** de desplegar "Eliminar
    cuenta"; sin ella, `deleteUser` falla (y no se borra nada).
*   **Eliminar usuarios desde `/admin/users`** (`deleteUser` en `app/admin/actions.ts`, botón/modal en
    `admin/users/DeleteUserButton.tsx`): solo `admin` y `superadmin`; nadie elimina a un `superadmin`, a un `admin`
    solo lo elimina un `superadmin` y nadie se elimina a sí mismo ahí (`canDeleteUser` en `admin/roles.ts`, validado
    en el servidor). Exige casilla de aceptación y escribir el correo exacto. Usa el mismo helper que "Eliminar mi
    cuenta" (`src/lib/deleteAccount.ts`, una sola definición de "eliminar una cuenta"): cascada de perfil, progreso,
    XP, intentos y foto de R2. Los certificados quedan como "Titular eliminado" salvo que se marque la casilla
    "También eliminar sus certificados". Lo subido a R2 por un profesor para sus lecciones no se borra.

## 12. Development Language Guidelines

*   **Code and Documentation:** All code (variables, functions, components), commits, comments,
    and internal documentation **MUST be written in English**.
*   **User-Facing Content:** The default language for the user interface texts, instructions, and
    learning materials will be **Spanish** by default (since it is an English learning app for
    Spanish speakers).
*   **Responsive Design (Mobile First):** All web UI components **MUST** be fully responsive.
    Always start styling for mobile (`w-full`, `flex-col`, `p-4`) and use Tailwind breakpoints
    (`sm:`, `md:`, `lg:`, `xl:`) to adapt the layout for larger screens.

*NOTA PARA EL AGENTE DE IA: Durante el desarrollo de Dialektoz, DEBES consultar e internalizar
esta skill junto con `perf-security` (apps/web/.claude/skills/perf-security/SKILL.md) para todo lo
relacionado con auth, RLS y performance. No asumas monorepo, app móvil, ni librerías que no estén
en `apps/web/package.json` — si una funcionalidad futura los necesita, esa es una decisión nueva a
tomar explícitamente, no algo ya decidido por este documento.*
