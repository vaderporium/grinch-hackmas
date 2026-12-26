# Grin:)ch

A gloriously tacky holiday Dungeon Master who turns scam emails into the monsters you fight. A throwaway machine with no internet access takes the email apart, and whatever the scam wanted becomes a villain. Name its tricks to win. Beat three different villains to unlock Scamta Claus.

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## Status

December 26. Working: the game page, the inbox (AgentMail connector), the decoy, the fights, the campaign memory, Grin:)ch's voice and hearing (Deepgram connector), and villain lines written by Claude (Anthropic connector) with prewritten ones as backup.

## Try it

Needs Node 22.13 or later.

```sh
npm ci
npm test
npm run play -- samples/parcel.eml
```

Every email in `samples/` is made up and uses reserved `.example` addresses.

## From inbox to monster

`node scripts/watch-inbox.mjs 10` checks the inbox every 15 seconds for 10 minutes. It only opens mail from the owner's address, reads each email once, and stops at 20 emails a day. `npm run play -- next` fights the oldest waiting monster.

Claude gets the decoy's report, never the email itself, and has no tools. It writes the words only: the villain's name, health and tricks come from the game's rules.

The game never sends mail. For each email it saves a text-only case file: the original words with links made unclickable, the scam signs, and the game text. With `GRINCH_DELETE_MAIL=yes` it then deletes the original for good, but only once the whole email is in the case file.

## The game page

`node bin/serve.mjs` serves the page on port 8080. It is for one player and has no login of its own, so keep the Sprite's URL private. The page checks the inbox only while it is open and in use, so the Sprite can sleep.

## Guest mode

Set `GRINCH_GUEST_PASSCODE` and a second game for guests runs on port 8081. Register that port as its own Sprite service, so it can be opened to the public while the owner's page stays private.

Each guest who knows the passcode gets a fresh game with the made-up samples only. The guest game is never given the owner's inbox, case files or progress. Guests share a daily limit on decoys, Claude's lines and speech (`LIMITS` in `src/guests.mjs`). After that the game goes on with prewritten lines, and says when it skips the decoy.

## How the decoy works

1. The main Sprite forks `grinch-decoy-template`. The fork inherits a network policy that denies all outbound traffic.
2. The policy and a live connection test are checked before the decoy gets the email.
3. `decoy/read-email.mjs` reads the email as text. It never follows a link, and it drops attachments and remote images unopened.
4. A short report and the email's plain words come back. The main Sprite treats both as untrusted: the report may hold known values only, and the words are only ever shown as text.
5. The decoy is destroyed, whether or not the reading worked.

`scripts/setup-template.mjs` prepares the template. `scripts/check-decoy.mjs` runs all of this against Fly.io for every sample. Both read a Sprites token from `SPRITES_TOKEN`. The main Sprite's token should be limited to names starting with `grinch-decoy-`.

A Sprite with its network blocked can still reach Fly.io's connector gateway at `sprite.internal`, so every connector must be limited to `grinch-main`.
