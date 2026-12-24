# Secret Hitler Online

A free browser version of the social deduction game Secret Hitler, for 5 to 10 players. You sit at a table in a 1930s parliament, drawn in live 3D, and try to work out who is lying.

![Eight players around the cabinet table](apps/web/public/art/table.webp)

## What it does

- **Rooms by link or code.** No accounts. Refreshing the page puts you back in your seat.
- **The full rules.** Elections, policies, presidential powers, vetoes and the election tracker, for every player count.
- **A live 3D table.** Click a person to nominate, investigate or execute them. Every choice also has an ordinary button.
- **Secrets stay on the server.** Each browser receives only what its player may know, and the 3D scene is fed from public information alone.
- **Practice mode** at `/tutorial`, against the computer.
- **Phones and slower computers** get lighter 3D or still pictures. Players can choose under Graphics at the bottom of the home page.

## How it is built

| Folder | What it holds |
| --- | --- |
| `apps/web` | Next.js site with React Three Fiber, hosted on Vercel |
| `apps/realtime` | Game server on Cloudflare Workers, with one Durable Object per room |
| `packages/game-engine` | The rules, as pure functions |
| `packages/shared-types` | Types and message formats shared by the site and the server |
| `packages/db` | Drizzle schema for match history in Neon Postgres |
| `tools/art` | Scripts that built the 3D models and pictures |

## Run it on your computer

You need Node.js 20 or newer and pnpm 9.

```sh
pnpm install
```

Then start these in two terminals:

```sh
pnpm --filter @secret-hitler/realtime run dev
pnpm --filter @secret-hitler/web run dev
```

Open http://localhost:3000. A match needs five players, and tabs in one browser share a seat, so use separate browsers or profiles. Practice mode needs only you.

The database is optional. Without it, everything works except saved match history.

## Settings

| Name | Where | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_REALTIME_URL` | Vercel | Address of the game server. Defaults to `http://127.0.0.1:8787` |
| `DATABASE_URL` | Cloudflare secret, or `apps/realtime/.dev.vars` | Neon connection string |
| `ALLOWED_ORIGIN` | `apps/realtime/wrangler.toml` | Sites that may call the server, separated by commas |

## Checks

```sh
pnpm test
pnpm typecheck
pnpm build
```

## Credits and licence

Secret Hitler was created by Goat, Wolf, & Cabbage and is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). This is a non-commercial fan version, shared under the same licence.

The 3D characters use CC0 work by [Quaternius](https://quaternius.com/), and the furniture and surfaces use CC0 work by [Poly Haven](https://polyhaven.com/). The full list is on the site's `/credits` page.
