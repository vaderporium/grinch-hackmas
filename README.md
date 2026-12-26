# Grin:)ch

A gloriously tacky holiday Dungeon Master who turns scam emails into the monsters you fight. A throwaway machine with no internet access takes the email apart, and whatever the scam wanted becomes a villain. Name its tricks to win. Beat three different villains to unlock Scamta Claus.

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## Status

Day 1 (December 26). Working: the email reader, the decoy, the fights and the campaign memory. Not built yet: the web page, the inbox, voice and Claude. No Sprites connector is in use yet.

## Try it

Needs Node 22.13 or later and nothing else.

```sh
npm test
npm run play -- samples/parcel.eml
```

Every email in `samples/` is made up and uses reserved `.example` addresses.

## How the decoy works

1. The main Sprite forks `grinch-decoy-template`. The fork inherits a network policy that denies all outbound traffic.
2. The policy and a live connection test are checked before the decoy gets the email.
3. `decoy/read-email.mjs` reads the email as text. It never follows a link, and it drops attachments and remote images unopened.
4. Only a short report comes back. The main Sprite treats it as untrusted and accepts known values only.
5. The decoy is destroyed, whether or not the reading worked.

`scripts/setup-template.mjs` prepares the template. `scripts/check-decoy.mjs` runs all of this against Fly.io for every sample. Both read a Sprites token from `SPRITES_TOKEN`. The main Sprite's token should be limited to names starting with `grinch-decoy-`.

A Sprite with its network blocked can still reach Fly.io's connector gateway at `sprite.internal`, so every connector must be limited to `grinch-main`.
