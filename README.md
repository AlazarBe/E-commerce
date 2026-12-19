# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## First-Run Demo Admin Setup

This frontend-only portfolio/demo application stores users and PBKDF2-SHA256 password credentials in browser `localStorage` and does not ship with a hardcoded universal admin password.

To initialize the first Super Admin account on a fresh browser:
1. Navigate to `/login` and click **Initialize first Super Admin →** (or visit `/admin-setup` directly).
2. Enter a name, valid email address, and a password of at least 8 characters.
3. Submit the form to create the primary Super Admin account, then sign in on `/login`.

Once a Super Admin account exists, `/admin-setup` is automatically locked and redirects to `/login`. Public `/register` always creates `customer` accounts only.

## Deployment (Vercel / Netlify)

SPA fallback rewrites are configured in `vercel.json` (Vercel) and `public/_redirects` (Netlify) so direct navigation and browser refreshes on nested routes (such as `/products/1`, `/orders`, or `/admin`) resolve to `index.html`.


If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
