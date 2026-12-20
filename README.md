# Bay-Buy Web

The web client currently provides public verified-store and product discovery
against the API's public routes. For local development, set
`VITE_API_BASE_URL=/api`; Vite forwards those requests to
`http://127.0.0.1:3000`. Set `VITE_API_BASE_URL` to the deployed API URL for a
remote environment.

```text
npm install
npm run build
```

Authentication, basket submission, and business management should use the
server API rather than duplicating authorization in the browser.
