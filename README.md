# HAPPY

HAPPY is a short-video social app with a sunshine-yellow interface.

## Current features

- Short-video feed backed by Supabase Storage
- Google OAuth sign-in flow with a 13+ confirmation screen
- User profiles, usernames, profile photos and private accounts
- Follow requests for private accounts
- Likes, comments, bookmarks and notifications
- Realtime direct messages and unread notification badges
- Report-video and block-creator actions
- Admin-only upload request manager

## Stack

- React 19 + TypeScript
- TanStack Start and React Router
- Tailwind CSS
- Supabase Auth, Postgres, Realtime and Storage
- Bun for dependency installation and scripts

## Development

Requires Bun.

```sh
bun install --frozen-lockfile
bun run dev
```

## Checks

```sh
bun run test
bun run lint
bun run build
```

GitHub Actions runs all three checks on every push and pull request to `main`.

## Supabase configuration

The project is linked to Supabase project `oqhguyxexrvorcncduna`.

Client-side configuration uses:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Never put a Supabase service-role or secret key in browser code.

Required storage buckets:

- `videos`: private, up to 100 MB per video
- `avatars`: public image delivery, uploads restricted to each user's own folder

Google sign-in requires the Google OAuth provider to be configured in Supabase Auth with the correct Google Client ID, Client Secret, and redirect URLs. The UI flow is present, but provider credentials are not stored in this repository.

## Important deployment note

This repository currently builds the web application. A production deployment and Android APK have not yet been created.