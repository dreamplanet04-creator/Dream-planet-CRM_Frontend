# Screenshot to Reality

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/7d47600b-d581-4602-98fd-d5251e1f36e1).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Dream-Planet backend integration

Destinations, Packages and Departure Cities read and write through the Dream-Planet API
(`backend/` in this repo), and sign-in uses Firebase email/password auth with an admin check
against `GET /api/crm/me`. Copy `.env.example` to `.env` and fill it in:

```sh
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
VITE_API_BASE_URL=http://localhost:5000/api
VITE_R2_PUBLIC_BASE_URL=https://pub-4bf089719978483b869dc61d61c00e91.r2.dev
```

- With no `VITE_FIREBASE_*` values the CRM stays in its original **demo mode**: the local
  sign-in (`DEMO_ADMIN`) and browser-storage data are used and no API calls are made.
- The dev server is pinned to port **5174**, so the backend needs
  `CORS_ORIGIN=http://localhost:5173,http://localhost:5174` (see `backend/.env.example`).
- Only Firebase users with an `admins/{uid}` Firestore document can open the CRM.
- API failures are shown as errors with a Retry action; while Firebase is configured the CRM
  never substitutes its local demo data for Destinations, Packages or Departure Cities.
- Every managed image is served from Cloudflare R2 through the backend media API. The CRM keeps
  no local image files and never stores images in Firestore or browser storage; uploads must go
  through the secure backend R2 upload flow. Image fields (destination, package, departure city
  and SEO images, and the package gallery) can upload straight from the device: the file goes to
  R2 under its folder, joins the Media Library, and the record stores only its media key.
- Configure `VITE_R2_PUBLIC_BASE_URL` in the CRM hosting provider as well. Backend-provided URLs
  take precedence; the CRM uses this public bucket base with `objectKey` only for older records
  whose API response has no URL.
