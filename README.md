# Mafia Night

A cartoon Mafia party game for the team. The fun happens **in person** (shouting, arguing, convincing). The app only does three jobs:

1. Deals a **secret role** to each phone.
2. Lets the **host** switch between Night and Day.
3. Shows **who is still alive and who is out**. The team decides out loud, and the host taps who is out.

Built with **Expo (React Native + TypeScript)**, so the same code runs on Android, iPhone and the web. **Supabase** is the online backend, and there is a **local demo mode** that needs no backend at all.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npx expo start
```

Then:

- Press **w** to open it in your browser.
- Or scan the QR code with the **Expo Go** app on your phone (same Wi-Fi).

Other useful commands:

```bash
npm run typecheck     # TypeScript check
npm run test:rules    # checks the game rules (role dealing, win check, setup checks)
npm run export:web    # builds a static website into dist/
```

## Local demo mode (no backend)

With no Supabase keys, the app runs in **local demo mode** and shows a yellow "Local demo mode" badge on the home screen.

- Everything is saved in this browser only.
- Open the app in **two or more browser tabs**: tab 1 taps **Create room** (host), the other tabs tap **Join room** (players). Tabs stay in sync.
- On the host's Setup tab, **+ Add demo players** fills the lobby with pretend players.
- On the Live tab, **Demo: peek at a phone** shows what any player's phone shows.

On a real phone, demo mode only works on that one phone. For real games across phones, connect Supabase.

## How a game goes

1. Host: **Create room**. A 4-letter code appears (no O/0 or I/1 look-alikes).
2. Players: scan the **QR code** on the host's screen with the phone camera (the code is filled in for them), or tap **Join room** and type the code. Then type their name.
3. Host sets **Players today**, the Mafia count, Doctor and Police on/off, and optional timers (off by default), then taps **Deal roles**. The app blocks this if the numbers don't work.
4. Roles are dealt: each player sees their own card, the host sees everyone's. Before starting, the host can tap **Reshuffle** as many times as they like, or tap a player and **pick their role** by hand. Then **Start night 1** (it refuses if there's no Mafia, or too many).
5. Each player **holds** their card to see their role, and lets go to hide it.
6. **Night**: the host reads the "Say next" lines (Mafia, Doctor, Police wake up and point). Then **Start day**.
7. **Day**: the host announces what happened and taps the player who was knocked out, then **Mark out**. The team argues and votes out loud; the host taps the chosen player, then **Voted out**. Tapped the wrong one? Tap again and **Bring back**.
8. The app checks for a winner after every change: **Village wins** when no Mafia is left, **Mafia wins** when Mafia are as many as everyone else.

## Use it as a web app on phones

The app is built to run in a phone's browser, so nobody needs to install anything:

- Host a web build (see **Deploy to Vercel** below) and share the link with the team.
- Everyone opens the link on their phone. Optional: browser menu -> **Add to Home screen**, and it opens full screen with the Mafia Night icon like a real app.
- Long-pressing the role card won't pop up the browser's copy menu.

To try the web version on your laptop: `npx expo start --web`.

## Deploy to Vercel

`vercel.json` already has the settings:

| Setting | Value |
| --- | --- |
| Build command | `npx expo export -p web` |
| Output directory | `dist` |
| Install command | default (`npm install`) |
| Rewrites | every address -> `/index.html` (so `/host/KQ7M` works on refresh) |

Before the first deploy, add these **Environment Variables** in Vercel (Project -> Settings -> Environment Variables). They are read at build time:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the publishable key)

Without them the build still works but runs in local demo mode. After changing them, redeploy.

## Project structure

```
src/
  app/                    <- SCREENS (Expo Router: file name = URL)
    _layout.tsx           loads fonts, wraps every screen
    index.tsx             home: Create room / Join room
    join/index.tsx        /join: player types code + name
    join/[code].tsx       /join/KQ7M: opened from the QR code, code filled in
    host/[code].tsx       host dashboard (Setup tab / Live tab)
    play/[code].tsx       player's phone (lobby, role card, who is in, game over)
    +not-found.tsx        unknown address -> home
  screens/JoinScreen.tsx  the join form (used by both join routes)
  screens/host/           bigger pieces of the host dashboard
    SetupTab.tsx          room code, lobby, rules, Start game
    LiveTab.tsx           night/day, player cards, mark out, story log, game over
    narration.ts          the "Say next" lines for each phase
  game/                   <- GAME LOGIC (no UI)
    types.ts              data shapes (RoomState, Player, GameSettings, Role...)
    rules.ts              pure rules: room code, deal roles, setup checks, win check
    useRoom.ts            React hooks: live room data, my role, countdown
    identity.ts           this phone's identity (demo: per tab; online: secret in localStorage)
    backend/
      GameBackend.ts      the interface every backend implements
      localBackend.ts     demo mode: data in localStorage
      supabaseBackend.ts  online mode: Supabase SQL functions + polling every 2 s
      index.ts            picks one: Supabase keys present? -> online, else demo
  ui/                     <- LOOK AND FEEL
    theme.ts              colours, fonts, role names and missions
    components.tsx        Screen, Title, Card, CartoonButton, Stepper, Toggle, PhaseBanner...
    RoleArt.tsx           the cartoon characters, moon, sun and "poof" cloud (SVG)
    RoleCard.tsx          the hold-to-reveal flip card
    QrCode.tsx            draws the join QR code (uses the "qrcode" library)
public/                   index.html (phone settings), manifest.json and icons for "Add to Home screen"
supabase/schema.sql       tables, locks and server functions (fresh install)
supabase/migrations/      001 = first version, 002 = no sign-in, 003 = deal/reshuffle/set role
vercel.json               build settings for Vercel
scripts/check-rules.ts    quick tests for rules.ts
```

**The one idea to remember:** screens never talk to a database directly. They call `backend.something()` from `src/game/backend`. `GameBackend.ts` is like a Java interface, and `localBackend` and `supabaseBackend` are its two implementations. That's why demo mode and online mode share every screen.

## Connect Supabase (online multiplayer)

No sign-in is needed: players just scan the QR code (or type the code) and their name.

1. Create a free project at supabase.com.
2. **SQL Editor -> New query**: paste all of `supabase/schema.sql` and press **Run**. (Upgrading a project that ran the first version? Run `supabase/migrations/002_no_auth.sql` instead.)
3. Copy `.env.example` to `.env` and fill in the **Project URL** and the **publishable (anon) key** (Project Settings -> API).
4. Restart `npx expo start`. The home screen badge now says **Online**.

### How it works without accounts

- The first time a phone opens the app, it makes a long random **secret** and keeps it in the browser (`localStorage`). That secret is the phone's identity, so closing and reopening the browser puts you back in your room.
- The database never stores the secret itself, only its SHA-256 hash.
- Phones **cannot read or write any table**. Every action is a SQL function (`get_room`, `join_room`, `start_game`, `set_alive`...) that receives the secret and checks "are you the host?" or "are you a player here?" first.
- Live updates: each phone asks `get_room` every 2 seconds, and straight away after it changes something.

### How the roles stay secret

- Roles live in their own `roles` table, never in `players`.
- Roles are dealt with `deal_roles` (again for a reshuffle), and the host can change one with `set_role`, only before the game starts.
- `my_role` returns only **your own** role (plus your fellow Mafia's names if you are Mafia); `host_roles` returns all roles, but only to the host's secret.
- `get_room` shows a role only for players who are out (if the host allows it) or when the game is over.
- Roles are shuffled and dealt **on the server** inside `start_game`.

Testing online mode on one computer: each phone's secret lives in that browser, so use different browsers or private windows to be different players.

If you change a rule in `src/game/rules.ts`, change the matching SQL function too (demo mode uses the TypeScript, online mode uses the SQL).

## What's next (from the plan)

- In-app voting as an option (the Voting row already shows where it goes).
- Optional in-app night actions for Mafia, Doctor and Police.
- Phone vibration, more animations.
