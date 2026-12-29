# Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.7.

## Development server

The app talks to the HMS backend at `http://localhost:8080/api/v1` (`src/environments/environment.ts`). Start it first
(`make run` in the backend repo), and create logins there with `make seed` or `make seed-demo`.

Every page uses the real API; `make seed-demo` also adds a clinic with doctors, patients and medicines to try them on.

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building and deploying

Every build goes to `dist/frontend/browser`, replacing the last one. Railpack reads that path from `angular.json` and
serves the files as a static site, so keep one `outputPath` for all configurations.

| Command | API address |
| --- | --- |
| `npm run build` | `environment.prod.ts`; this is what Railpack runs on deploy |
| `npm run build:prod` | the same production build |
| `npm run build:stg` | `environment.stg.ts` |
| `npm run build:dev` | `environment.ts` (local backend), unminified |

The backend must allow the deployed site's address in its CORS settings.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
