# Pomerium Quest

<p align="center">
  <img src="app/public/assets/splash.png" width="400" alt="The Pomerium Pomeranian in aviators and a leather jacket">
</p>

A Zelda-style browser game that teaches how [Pomerium](https://www.pomerium.com) works. You play the
Pomerium Pomeranian, and every gate in the kingdom is a real Pomerium route. The guard in front of it
follows the route's real policy, and when a guard turns you away, the game shows you the exact policy rule
that failed.

Chapter one covers the fundamentals.

| In the game                                                   | In Pomerium                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| The Oracle signs you in                                       | Your identity provider (Keycloak, over OIDC)                             |
| Each gate's guard, and the sign beside it                     | A route and its policy                                                   |
| The Oracle makes you a citizen, and the town only admits them | `claim/groups`, set by the IdP, not guessed from your email address      |
| The Captain makes you a knight; the armory checks it          | `claim/groups`, and claims coming from the IdP                           |
| Being knighted doesn't open the armory straight away          | Your session holds the claims from sign-in until Pomerium refreshes it   |
| Citizens may read the books, but not write in them            | Allow rules can check `http_method`                                      |
| Only scribes may enter the scriptorium inside the library     | A longer path can be its own route, with its own policy                  |
| The access log and the denial screen                          | Every request is checked, and denied by default                          |
| The game server knows who you are                             | Pomerium's signed `X-Pomerium-Jwt-Assertion` header, verified by the app |

Then the Oracle makes you a citizen with a house in the Slime Fields, and you write the policy on its door yourself:

| At your house                                                  | In Pomerium                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Slimes walk in, because a new house is left open to everyone   | A public route (`allow_public_unauthenticated_access`), or `accept: true` in a policy |
| You write door rules at the desk                               | Your route's policy: `allow` and `deny`, `and`, `or`, `not`                           |
| You let in yourself or the traveler, and the slimes bounce off | `or`, and a request with no session matches no rule                                   |
| You drop the traveler's line, and they're refused              | No matching allow rule means no entry                                                 |
| Every citizen may visit, except the baker                      | A `deny` rule beats any `allow`                                                       |
| Knights may look in (GET) but not knock (POST)                 | `http_method`                                                                         |
| Saving door rules sends the townsfolk and a slime to your door | Real requests through Pomerium, with real sessions (or none)                          |

Chapter two, beyond the Royal Keep, is about agents. You catch an owl that runs errands on your behalf over
[MCP](https://www.pomerium.com/docs/capabilities/mcp) (the Model Context Protocol, the way AI agents call
tools):

| Beyond the keep                                                    | In Pomerium                                                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| The owl runs errands for you, and the Aviary offers them           | An agent (an MCP client) calling the tools of an MCP server, which sits behind one route                            |
| Each perch in the grounds is one errand                            | Each perch is one of the server's tools; sending the owl there is a `tools/call`                                    |
| The owl has no papers of its own; it carries yours                 | The agent acts on your behalf: its token is tied to your session, and each request is checked against the policy    |
| No wall or gate stands around a perch                              | Policy alone decides whether a tool call is allowed                                                                 |
| The Aviary turns back the owl of anyone who isn't a falconer       | The route's `allow` rule asks for `claim/groups: falconers`, before any tool is looked at                           |
| The errand that opens the cage is refused to your owl              | One `deny` rule matches a call to an `open_` tool from anyone whose groups lack `distinguished-falconers`           |
| The Falconer's owl opens the cage yours couldn't                   | The same tool call, made on another user's behalf: the Falconer is a real account in that group, so no deny matches |
| The owl's letter makes you a keyholder, and the Eyrie's gate opens | A tool call changes a claim at the IdP; your session sees it once Pomerium refreshes it                             |
| Mochi's owl flies for Mochi, not for you                           | Another agent acts on another user's behalf, with that user's claims                                                |

Chapter three, the Knights' Grounds, lies beyond the Eyrie and is about skills. A skill is written guidance an MCP server hands an agent,
and which skills the owl is shown depends on who Pomerium says is asking:

| In the grounds                                                   | In Pomerium                                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| The grounds' gate lets in whoever finished chapter two           | One route, one `and` rule: the Eyrie's five checks, from the keep's three to `falconers` and `keyholders`    |
| Hit each of the five dummies three times and the Captain vouches | The Oracle adds you to `swordsmen`: a claim about who you are, not yet something you can do                  |
| The owl comes back from the Scholar's Tower empty-handed         | The session still holds the old claims, so the server's roll for that token is empty: a refresh, again       |
| The Scholar shows your owl the swordsman's deed, and only that   | The server filters skills by the `groups` claim in the JWT Pomerium signed: the claim is authorization       |
| The Captain checks the deed's seal, and you break it             | The roll lists a SHA-256 digest; the host checks the fetched text against it before trusting the skill       |
| The perch shows what the owl carried and what came back          | The JSON-RPC request, Pomerium's answer (a JSON-RPC error when it refuses), and how the policy was evaluated |
| The Champion's Gate lets in a swordsman who earned everything    | One route, one `and` rule, six checks: the Eyrie's five and `claim/groups: swordsmen`, not the spin attack   |

## How the game works

You wake up in Hearth Village. Walk around, talk to people, read the signs, and try the gates. Every gate
asks Pomerium whether to let you through, so what you can reach depends on who the Oracle says you are.

### Who's who

|                                                                     | Who                   | What they do                                                                                                                                           |
| ------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/images/legend/dog.gif" width="48" alt="">            | **You**               | The Pomerium Pomeranian                                                                                                                                |
| <img src="docs/images/legend/sage.png" width="48" alt="">           | **The sage**          | Starts you on the quest, and once you've signed in, sends you to the Oracle for citizenship                                                            |
| <img src="docs/images/legend/oracle.png" width="48" alt="">         | **The Oracle**        | Your identity provider. He signs you in, in his temple, and grants you a deed to a house                                                               |
| <img src="docs/images/legend/guard.png" width="48" alt="">          | **A guard**           | Stands at every gate and follows that route's policy, to the letter, on every request                                                                  |
| <img src="docs/images/legend/captain.png" width="48" alt="">        | **The Captain**       | Runs the Knights' Guild. Beat three bot slimes and they have the Oracle add you to `knights`                                                           |
| <img src="docs/images/legend/armorer.png" width="48" alt="">        | **The Armorer**       | Keeps the forge. The armory's guard, not the Armorer, decides who gets the steel sword                                                                 |
| <img src="docs/images/legend/librarian.png" width="48" alt="">      | **The Librarian**     | Read every book in the library and they have the Oracle add you to `scholars`                                                                          |
| <img src="docs/images/legend/falconer.png" width="48" alt="">       | **The Falconer**      | Waits beyond the Royal Keep. Catch your owl and they have the Oracle add you to `falconers`. A real account too: `falconer@game.localhost.pomerium.io` |
| <img src="docs/images/legend/owl.png" width="48" alt="">            | **Your owl**          | An agent: it flies on your behalf and carries your papers. You have to catch it first                                                                  |
| <img src="docs/images/legend/perch.png" width="48" alt="">          | **A perch**           | One of the Aviary's tools. Send the owl to it, and it shows what Pomerium answered                                                                     |
| <img src="docs/images/legend/mochi.png" width="48" alt="">          | **Mochi**             | Your friend, waiting in the Eyrie. They lost their owl on the way                                                                                      |
| <img src="docs/images/legend/mochis-owl.png" width="48" alt="">     | **Mochi's owl**       | Another agent, shut in a cage in the Aviary's grounds. It flies on Mochi's behalf                                                                      |
| <img src="docs/images/legend/cage.png" width="48" alt="">           | **The cage**          | Where Mochi's owl is kept. The `open_cage` tool unlocks it, and the Aviary's policy refuses that tool to every owl but a distinguished falconer's      |
| <img src="docs/images/legend/keeper.png" width="48" alt="">         | **The keeper**        | Holds the key to the cage, and opens it only for the owl of a distinguished falconer                                                                   |
| <img src="docs/images/legend/dummy.png" width="48" alt="">          | **A practice dummy**  | Stands in the Captain's yard in the Knights' Grounds. Hit each of the five three times and the Captain vouches for you as a swordsman                  |
| <img src="docs/images/legend/scholar.png" width="48" alt="">        | **The Scholar**       | Writes the deeds in the Scholar's Tower, far across the grounds, and shows your owl only what its papers allow. A person, not the `scholars` group     |
| <img src="docs/images/legend/deed.png" width="48" alt="">           | **The deed**          | A swordsman's deed, tied to your owl's leg by the Scholar. The Captain checks its seal before handing it over, and it teaches you the spin             |
| <img src="docs/images/legend/baker.png" width="48" alt="">          | **The baker**         | `baker@game.localhost.pomerium.io`, in the citizens group, so the town gate lets them in                                                               |
| <img src="docs/images/legend/traveler.png" width="48" alt="">       | **The traveler**      | `wanderer@outlands.net`: signed in, but not a citizen, so the town gate turns them away                                                                |
| <img src="docs/images/legend/phish.png" width="48" alt="">          | **A phish**           | Dresses as the Oracle and offers to sign you in. Hand over your password and you lose                                                                  |
| <img src="docs/images/legend/bot-slime.gif" width="48" alt="">      | **A bot slime**       | Roams the Slime Fields and bites. It never signs in, so it's a request with no session at all                                                          |
| <img src="docs/images/legend/armoured-slime.gif" width="48" alt=""> | **An armoured slime** | Roams the Knights' Grounds once you can spin. A plain blow glances off its armour, and it takes two spins to bring one down                            |
| <img src="docs/images/legend/fish.gif" width="48" alt="">           | **A fish**            | Swims in the ponds. Catch one to get a heart back                                                                                                      |
| <img src="docs/images/legend/steel-sword.png" width="48" alt="">    | **The steel sword**   | Waits in a chest in the armory. It hits harder than your wooden one, and splits cracked rock                                                           |

### What you can do

| To               | Keyboard                                  | Touch              |
| ---------------- | ----------------------------------------- | ------------------ |
| Move             | The arrow keys, or the W, A, S and D keys | The direction pad  |
| Talk and read    | E or Enter, facing someone or something   | A (Talk)           |
| Swing a sword    | Space or J                                | B (Sword)          |
| Spin your sword  | C (once you learn the spin attack)        | C (Spin)           |
| Open the menu    | Esc                                       | The Menu button    |
| Open the journal | I (in a narrow window)                    | The Journal button |

The game takes the keys while its board has focus. Closing a menu, dialog or panel puts focus back on the
board. If the keys stop working, click the board.

The menu saves your game, restarts it (the Oracle takes back your claims and you sign in again), quits to the title screen,
and turns music and sound effects on and off. Beside the board, your identity shows the claims in your
session right now, and the access log lists every request a guard has checked. In a narrow window or on a
phone, those panels move into the journal.

### Sign in with the Oracle

Nobody gets far without papers. The Oracle signs you in through Pomerium without leaving the game: his
temple is a real Keycloak login, and afterwards he shows you the claims Pomerium got for you.

<img src="docs/images/sign-in.png" width="600" alt="The Oracle shows the claims for nick@game.localhost.pomerium.io: an email, and an empty groups list">

### Fight, swim and get your strength back

Bot slimes roam the Slime Fields. They bite for a whole heart, and your wooden sword takes two swings to
pop one. The Captain wants three gone before they'll vouch for you. Run out of hearts and you start over:
the Oracle takes back your citizenship, your deed and your progress, and you start again with no claims.
Catch a fish or drink from the town fountain to heal.

The dog can swim, too: only its head shows above the water, and it shakes itself dry on the bank.

| Fighting a bot slime                                                                                     | Swimming, then shaking dry                                                                                      |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/fight.gif" width="336" alt="The dog swings its wooden sword and pops a bot slime"> | <img src="docs/images/swim-and-shake.gif" width="336" alt="The dog swims across a pond, climbs out and shakes"> |

### Get turned away

When a guard says no, it's because Pomerium said no. The refusal tells the story first. Its second tab
shows the request Pomerium checked, the route's policy with the line that failed, and Pomerium's request
ID.

<img src="docs/images/denied.png" width="600" alt="A 403 from the armory: its policy needs claim/groups: knights, and your groups are empty">

### Earn the steel sword

The Captain knights you, but the armory still says no: your session holds the claims you had when you
signed in. Night falls while Pomerium refreshes your session, which takes about a minute. When
morning comes, the armory's guard lets you through to the chest. The steel sword splits the cracked rocks that block the road to the library.

| Opening the armory's chest                                                                                  | Splitting the rocks                                                                                            |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/steel-sword.gif" width="288" alt="A chest opens and the steel sword rises out of it"> | <img src="docs/images/break-rock.gif" width="336" alt="The dog splits two cracked rocks with the steel sword"> |

From there, the library lets citizens read but only scribes into its scriptorium, the Librarian can make you a scholar,
and the Royal Keep at the end of the road wants a citizen who is a knight and a scholar at once.

### Night: waiting for new claims

When the Oracle awards a claim, your session still holds the old ones until Pomerium refreshes it, so
night falls. The screen dims and the townsfolk go to bed or walk off the map: they are only game data.
The guards stay at their gates, and so does the Oracle, your identity provider, so Pomerium still checks
every gate while you wait. If Pomerium has already refreshed your session, there is no night, only the
good news. The wait is this game's setting (about a minute), and it is configurable.

| The town goes to bed                                                                                              | Morning                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/night/town-goes-to-bed.gif" width="320" alt="The townsfolk walk off and fade at nightfall"> | <img src="docs/images/night/town-wakes-up.gif" width="320" alt="Everyone fades back in at their posts"> |

| A gate still asks Pomerium at night; the policy passes                                                                                                              | Keepers sleep in their own buildings                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/night/gate-opens-at-night.png" width="320" alt="The policy check passes for the signed-in dog, so the fields guard raises the gate at night"> | <img src="docs/images/night/librarian-asleep.png" width="320" alt="The librarian asleep in a bed in the library, with Zs above"> |

### Write the rules on your own door

The Oracle gives you a house in the Slime Fields once you are a citizen. Its door is a real Pomerium route too, and it starts
public, so slimes walk right in. Letters on your desk ask for door rules, one lesson at a time, and the
rules you write become the route's policy. Save them, and the townsfolk and a slime come and knock,
signed in as themselves (or not at all), so you see what Pomerium does with your policy.

| A public door                                                                                                         | Writing the rules                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/house.png" width="300" alt="A slime has got into the house, and another waits on the doorstep"> | <img src="docs/images/door-rules.png" width="420" alt="Door rules that let in nick@game.localhost.pomerium.io or the traveler"> |

### Send the owl

Past the Royal Keep, the Falconer tells you that to become a falconer you must catch your owl. It sits in
the open ground and hops away when you get close, but it tires after a few hops. Then walk up to it and
press E or Enter (or tap the A button) to pick it up. No quick reflexes are needed.

Five perches stand in the grounds, with no walls or gates around them. Each one is an errand. Walk up
beside a perch and your owl hops onto it. Walk into the perch (or face it and press E or Enter, or tap the
A button) and the text box asks whether to send the owl. Every errand is a real MCP request through
Pomerium, so you need no AI agent to play. The owl flies off and comes back to its perch, and the text
box says it has a message. Read it, and two tabs explain the call: what happened in the kingdom, and the
request the owl carried, what came back and how Pomerium decided. Walk away and the owl flies back to
your shoulder.

The first time, Pomerium turns the owl back: the Aviary only lets in a falconer's owl. Tell the Falconer,
who has the Oracle make you a falconer. After that four errands run, and one is refused to your owl: a
rule keeps every errand whose name starts with `open_` for the owl of a distinguished falconer. One errand
carries a letter to the Oracle, who makes you a keyholder. The Eyrie's gate, the last in chapter two, asks for
every group the first two chapters earn.

Your friend Mochi is waiting behind that gate, and has lost their owl. A keeper found it straying and shut
it in a cage in the south-east corner of the grounds. The cage opens for one errand, `open_cage`, and your
owl is refused it. Tell the Falconer, who is a distinguished falconer and sends their own owl: the same
errand, through the same route, and this time Pomerium allows it. The Falconer is a real account at the
Oracle, so that is a real tool call made on someone else's behalf, and the game shows Pomerium's two
decisions side by side. Mochi's owl flies out of the cage and rides with you.

The Eyrie's gate checks your claims, not what you carry, so it lets you in either way, but Mochi will ask
after the owl. Handing it back ends chapter two. The road goes on, through a gate below the Eyrie, to chapter three.

### Learn a skill

Chapter three comes after chapter two. Past a gate below the Eyrie lie the Knights' Grounds (the gate asks
for the Eyrie's five groups: the keep's three, `falconers` and `keyholders`). The Captain runs a training yard there: walk up
to a practice dummy and press Space or J (or tap B) to strike it. Hit each of the five dummies three times.
Then the Captain has the Oracle add you to `swordsmen`, and says so aloud.

<img src="docs/images/training.gif" width="520" alt="The dog hits a practice dummy three times, and a message says the dummy is done and four are left">

That is only a claim. The Captain sends your owl to the Scholar's Tower, which stands far across the grounds,
in the corner opposite the yard. The owl flies there, perches by the Scholar and asks for the roll of deeds
(`skills/list`), then for the swordsman's deed (`skills/get`, and a read of its file). A session that still holds
the old claims gets an empty roll: wait out the night, as in chapter one, and send the owl again. The Scholar
fastens the deed to the owl's leg, and the owl brings it to the Captain, who checks its seal (a SHA-256 digest
from the roll) before handing it over. You read it and break the seal. The tower is a second MCP server on the
Aviary's host, at `/library`, with a route and policy of its own.

<img src="docs/images/owl-errand.gif" width="440" alt="The owl flies to the Scholar's Tower, the Scholar ties the deed to its leg, and the owl brings it to the Captain, who reads it out and hands it over">

Break the seal and the spin attack is yours. The Captain reads the lesson out of the deed, asks you to show
them, and your dog spins on its own.

<img src="docs/images/show-me-spin.gif" width="440" alt="The Captain says 'Now show me' and the dog spins on its own, sweeping its sword all the way round">

From then on, press C (or tap the Spin button) to sweep your sword all the way around you, striking every foe
on the eight tiles beside you. A spin takes a moment to recover from and needs the steel sword. It is the only
thing that hurts the armoured slimes roaming the grounds: a plain blow glances off their armour, and it takes
two spins to bring one down.

<img src="docs/images/armoured-slime-fight.gif" width="440" alt="A plain blow glances off an armoured slime, one spin cracks its armour, and a second defeats it">

In the far corner from the yard stands the Scholar's Tower, with one door and a guard on it. The door is a route
whose only rule is the Captain's email, so no player passes, and the Captain never goes in: the Scholar fastens the
deed to your owl and the owl carries it out. (The tower's MCP route, which the owl does use, is a separate one.)

At the far end of the grounds stands the Champion's Gate, the last in the kingdom. Like the keep and the Eyrie it
has one rule and every check must pass: everything the Eyrie asks, and `swordsmen`. It asks for the claim, not for
the spin attack. Go through and the game ends, with fireworks.

### Bring your own agent

The Aviary is a real MCP server, so an MCP client of your own can use it too, once you've been through the
keep and the Falconer has made you a falconer. Its address is `https://aviary.localhost.pomerium.io/mcp`.
The client registers itself with Pomerium, sends you to the Oracle to sign in, and then gets the same
tools and the same refusals as the owl. The certificate comes
from mkcert, so a client that doesn't use your system's certificates needs mkcert's root. For Claude Code:

```sh
NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" claude mcp add --transport http aviary https://aviary.localhost.pomerium.io/mcp
```

Claude Code has been tried end to end: it signs in and gets the same tools and refusals as the owl.
`./quest test` covers the perch, and checks that the Aviary sends a client without a token to sign in.

## Play it on a real Pomerium (local k3d)

You need Docker, [k3d](https://k3d.io), [kubectl](https://kubernetes.io/docs/tasks/tools/),
[mkcert](https://github.com/FiloSottile/mkcert) and Node. The repo pins the Node version in `mise.toml`, so run
`mise install` with [mise](https://mise.jdx.dev) to get the right version. Any other Node version manager
works too, such as asdf or nvm, as long as it matches the version in `mise.toml`. `./quest` is a Bash script.

### macOS

Use Docker Desktop, OrbStack or Colima for Docker, then:

```sh
brew install k3d kubectl mkcert mise
mise install   # Node, at the version pinned in mise.toml
./quest up
```

### Linux

Install [Docker Engine](https://docs.docker.com/engine/install/) (or Docker Desktop), and make sure you can
run `docker` without `sudo`. Then install the rest. With [Homebrew on Linux](https://docs.brew.sh/Homebrew-on-Linux),
the macOS commands above work as is (use `mise` there too, or your own Node manager). Without it:

```sh
curl -s https://raw.githubusercontent.com/k3d-io/k3d/main/install.sh | bash   # k3d
sudo apt install libnss3-tools   # lets mkcert add its certificate to Chrome and Firefox (Debian, Ubuntu)
```

Then install kubectl ([instructions](https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/)), mkcert
([instructions](https://github.com/FiloSottile/mkcert#linux)) and Node (`mise install`), and run
`./quest up`. Rootless Docker can't listen on port 443, so with it, run `QUEST_PORT=8443 ./quest up`.

### Windows

Run `./quest` inside [WSL 2](https://learn.microsoft.com/windows/wsl/install), and play in your usual
Windows browser. (It may also run in Git Bash, but that hasn't been tried.)

1. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) with the WSL 2
   backend, and turn on WSL integration for your distribution (Settings → Resources → WSL integration).
2. In PowerShell, install mkcert on Windows and trust its certificate authority, so Windows browsers
   trust the game's certificate:

   ```powershell
   choco install mkcert   # or: scoop bucket add extras; scoop install mkcert
   mkcert -install
   ```

3. In your WSL distribution, follow the Linux steps above (skip Docker Engine: Docker Desktop provides
   `docker`). Before the first `./quest up`, point WSL's mkcert at the Windows certificate authority, so
   the certificate it makes is one Windows trusts:

   ```sh
   export CAROOT="/mnt/c/Users/<your Windows user name>/AppData/Local/mkcert"
   ./quest up
   ```

   Clone the repo inside WSL (say, `~/pomerium-quest`), not under `/mnt/c`: builds are much faster, and
   `./quest dev` can see file changes. If you already ran `./quest up` without `CAROOT`, delete
   `.quest/certs` and run it again.

### Then

Open **https://game.localhost.pomerium.io**. Move with the arrow keys or the W, A, S and D keys, talk with E or Enter,
swing with Space or J (and spin with C once you learn how), and press Esc for the menu (save, restart, quit to title, and turn music or sound effects on and off). `*.localhost.pomerium.io` resolves to `127.0.0.1`, so you
don't need to edit `/etc/hosts`. mkcert creates a locally trusted certificate, and may ask for your
password the first time.

| Command                 | What it does                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `./quest up`            | Create the cluster if needed, build the images, deploy, and wait until the game answers            |
| `./quest dev`           | Same as `up`, but the game runs its Vite dev server and hot-reloads `app/src`                      |
| `./quest deploy`        | Rebuild and redeploy into the existing cluster                                                     |
| `./quest test`          | Sign players in through Pomerium (Vitest, in `integration/`) and check every zone policy and house |
| `npm test`              | Run the unit tests for the policy evaluator, house rules, statecharts and MCP tools                |
| `./quest status`        | Show the pods, services and Ingresses                                                              |
| `./quest logs pomerium` | Follow logs (`pomerium`, `quest`, `mcp` or `keycloak`)                                             |
| `./quest admin`         | Open Keycloak's admin console on http://localhost:8080 and print its password                      |
| `./quest reset-oracle`  | Forget every player and re-import the Keycloak realm                                               |
| `./quest down`          | Delete the cluster                                                                                 |

`./quest dev` (and `./quest up`) take a minute or two to start the cluster, build the images and bring up Keycloak. Wait
for the `Ready:` line before you open the game.

Port 443 already in use? Run `QUEST_PORT=8443 ./quest up` and open `https://game.localhost.pomerium.io:8443`.

### Settings

`./quest` reads these environment variables. Set them the same way for every command, since each deploy
renders the config again:

| Variable       | Default                 | What it sets                                                      |
| -------------- | ----------------------- | ----------------------------------------------------------------- |
| `QUEST_PORT`   | `443`                   | The port Pomerium listens on                                      |
| `QUEST_DOMAIN` | `localhost.pomerium.io` | The domain the game, the Oracle and Pomerium's sign-in live under |

Keycloak only imports its realm on first start, so after changing either of these on an existing cluster,
run `./quest reset-oracle` too. After changing `QUEST_DOMAIN`, also delete `.quest/certs` so mkcert makes a
certificate for the new domain.

The game only plays behind Pomerium. Opened directly (say, `npm run dev -w app` on
http://localhost:3000), it says so and won't start: use `./quest dev` for hot reload behind
Pomerium and Keycloak.

## Architecture

Four services run in a local k3d cluster: Pomerium, the game (`quest`), the owl's MCP server (`mcp`), and
Keycloak (the Oracle).
Every request from the browser goes through Pomerium first, including the game itself:

```mermaid
flowchart LR
  browser([Browser])

  subgraph k3d["k3d cluster"]
    subgraph pomerium["Pomerium Ingress Controller"]
      direction TB
      oracleRoute["/zones/oracle/* · authenticated_user"]
      fields["/zones/fields/* · authenticated_user"]
      town["/zones/town/* · claim/groups: citizens"]
      guild["/zones/guild/* · claim/groups: citizens"]
      armory["/zones/armory/* · claim/groups: knights"]
      scriptorium["/zones/library/scriptorium/* · citizen, scribes"]
      library["/zones/library/* · citizen, GET only"]
      keep["/zones/keep/* · citizen, knights and scholars"]
      builder["/zones/builder/* · claim/groups: citizens"]
      home["/zones/home/{id}/ · the rules each player wrote"]
      perch["/zones/perch/* · MCP client · the keep's rule"]
      eyrie["/zones/eyrie/* · the keep's rule, falconers and keyholders"]
      grounds["/zones/grounds/* · the Eyrie's rule"]
      champion["/zones/champion/* · the Eyrie's rule, and swordsmen"]
      aviary["aviary.localhost.pomerium.io · MCP server · claim/groups: falconers, deny mcp_tool starts_with open_ unless a distinguished falconer"]
      shell["/* game shell · public"]
      idpRoute["oracle.localhost.pomerium.io"]
    end

    quest["quest<br/>TanStack Start + Effect<br/>verifies Pomerium's JWT"]
    mcp["mcp<br/>the owl's MCP server<br/>verifies Pomerium's JWT"]
    keycloak[("Keycloak<br/>the Oracle, realm kingdom")]
    kube["Kubernetes API<br/>quest-houses namespace"]
  end

  browser --> pomerium
  oracleRoute & fields & town & guild & armory & scriptorium & library & keep & builder & home & shell --> quest
  perch & eyrie & grounds & champion --> quest
  aviary --> mcp
  quest -. "the owl's MCP requests, with the player's token" .-> pomerium
  mcp -- "adds you to keyholders" --> keycloak
  idpRoute --> keycloak
  pomerium -. "OIDC sign-in" .-> keycloak
  quest -- "adds you to knights or scholars" --> keycloak
  quest -- "writes house Ingresses" --> kube
  kube -. "new routes" .-> pomerium
```

### What happens at a gate

The game never decides who gets in. When the dog walks into a gate:

```mermaid
sequenceDiagram
  participant Game as Game (browser)
  participant Pomerium
  participant Quest as quest server

  Game->>Pomerium: GET /zones/armory/enter (session cookie)
  Pomerium->>Pomerium: check the route's policy against the session's claims
  alt policy allows
    Pomerium->>Quest: forward, with X-Pomerium-Jwt-Assertion
    Quest->>Quest: verify the JWT against Pomerium's JWKS
    Quest-->>Game: 200, the guard steps aside
  else policy denies
    Pomerium-->>Game: 403 and a request ID (401 with no session)
    Game->>Game: show the story, then the failed policy line
  end
```

1. The scene ([`scene.ts`](app/src/game/scene.ts)) hands the gate to [`story.ts`](app/src/game/story.ts),
   which asks [`access.ts`](app/src/game/access.ts) to make a real request through Pomerium:
   `fetch('/zones/armory/enter')`, as a GET.
2. Pomerium checks the request against that route's policy, using the claims in the player's session.
3. If the policy allows it, Pomerium forwards the request to the game server with a signed
   `X-Pomerium-Jwt-Assertion` header. The server checks the signature against Pomerium's JWKS, and the
   guard steps aside. If it doesn't, Pomerium answers 403 (or 401 with no session), and the gate stays
   shut.
4. On a refusal, the game shows the route's rules and marks which line failed and why. That
   explanation comes from a small PPL evaluator ([`ppl.ts`](app/src/game/ppl.ts)) running the same
   rules from `zones.ts` against your claims. It only explains the answer; the answer is Pomerium's.

Every check also lands in the access log beside the board, and a denial screen shows Pomerium's request
ID.

### What happens when the owl flies

Sending the owl to a perch is a tool call. The game sends it from an MCP client route, and the game still
never decides what the owl may do:

```mermaid
sequenceDiagram
  participant Game as Game (browser)
  participant Pomerium
  participant Quest as quest server
  participant Mcp as mcp server

  Game->>Pomerium: POST /zones/perch/aviary (session cookie)
  Pomerium->>Quest: forward, with Authorization: Bearer (a token for the player)
  Quest->>Pomerium: POST aviary…/mcp tools/call (that token)
  Pomerium->>Pomerium: check the Aviary's policy, mcp_tool included, as the player
  alt policy allows
    Pomerium->>Mcp: forward, with X-Pomerium-Jwt-Assertion
    Mcp->>Mcp: verify the JWT, run the tool for that player
    Mcp-->>Game: the tool's result
  else policy denies
    Pomerium-->>Game: a JSON-RPC error with a request ID
  end
```

1. `/zones/perch` is an MCP client route (`mcp: client`), so Pomerium adds an `Authorization` header
   carrying a token for the signed-in player's session.
2. The game server ([`perch.ts`](app/src/server/perch.ts)) sends the MCP request to the Aviary with that
   token. The Aviary is an MCP server route (`mcp: server`): it takes a token, never a browser's session
   cookie.
3. Pomerium finds the player's session behind the token and checks the route's policy with it. On a
   `tools/call`, the `mcp_tool` criterion sees the tool's name.
4. The MCP server ([`mcp/`](mcp)) verifies Pomerium's JWT and acts for the player in it. One of its tools
   asks the Oracle to add a group, as the Captain does.

### One source of truth for policy

[`app/src/game/zones.ts`](app/src/game/zones.ts) defines every zone and its rules.
[`scripts/render.ts`](scripts/render.ts) turns that list into an Ingress per zone, the Keycloak realm and
the other Kubernetes manifests (`deploy/.generated/`), and the game's signs and denial screens show the
same rules. So what a sign says, what a guard does and what Pomerium enforces can't drift apart.
Players' houses are the one exception: their policy comes from the player.

### The pieces

- **Pomerium is the [Pomerium Ingress Controller](https://www.pomerium.com/docs/deploy/k8s/ingress)**
  (branch 0-33-0, which embeds Pomerium v0.33.4), in the `pomerium` namespace. Its global settings are
  a `Pomerium` resource, and every route is an Ingress. The install is vendored in
  [`deploy/pomerium/ingress-controller.yaml`](deploy/pomerium/ingress-controller.yaml).
- **Players' houses** ([docs/prd/your-house.md](docs/prd/your-house.md)) are Ingresses the game server
  writes into the `quest-houses` namespace, the only one its ServiceAccount may change. The owner
  always comes from Pomerium's verified JWT, and door rules are checked against a strict schema before
  the server renders them as PPL. A house starts public, comes down after 30 minutes without a visit,
  and is rebuilt from the rules it keeps in a ConfigMap beside the Ingress, so they follow the player to any
  browser. At most 100 stand at once: past a few hundred, the Ingress Controller slows down, and at 1,000 it
  can't start (see the load test in the plan, and `scripts/house-load-test.sh`).
- **The owl's MCP server** ([`mcp/`](mcp)) is a second npm workspace, built from
  [nickytonline/mcp-typescript-template](https://github.com/nickytonline/mcp-typescript-template) with the
  MCP TypeScript SDK. Pomerium serves it at a host of its own, the Aviary's, since an MCP server route
  needs one. Every request gets tools bound to the player in Pomerium's JWT.
- **The townsfolk** (the baker, the traveler, the Captain and the Librarian) have real Oracle
  accounts, which `./quest` imports at every deploy. The game server signs them in through Pomerium and
  knocks on houses as them; a slime is a knock with no session at all. The Falconer has an account too
  (`falconer@game.localhost.pomerium.io`, in every group the Aviary asks for and in
  `distinguished-falconers`), and the server sends their owl from the perch as them.
- **The game** ([`app/`](app)) is a TanStack Start app in SPA mode with a Phaser overworld and a React
  UI around it. Its `/zones/*` server routes use Effect 4 to verify Pomerium's signed JWT against
  Pomerium's JWKS and to call the Oracle.
- **The Oracle** is [Keycloak](https://www.keycloak.org). `scripts/render.ts` writes its `kingdom`
  realm: open sign-up, the `knights` and `scholars` groups, a mapper that puts them in a `groups`
  claim, Pomerium's client, and a `quest-admin` client whose service account lets the game add a
  player to a group. Its login theme lives in [`deploy/keycloak/theme`](deploy/keycloak/theme) and
  matches the game. Only `/realms/kingdom/` and `/resources/` are routed through Pomerium; the admin
  console stays inside the cluster (`./quest admin`).
- **Kubernetes:** NetworkPolicies allow only Pomerium to reach the game, and only Pomerium and the game
  to reach the Oracle. A CoreDNS rewrite sends in-cluster requests for `*.localhost.pomerium.io` to
  Pomerium, so the game can fetch Pomerium's JWKS and knock on houses.

### Inside the browser

The board is a [Phaser](https://phaser.io) scene; everything around it (dialogs, the sign-in frame,
denial screens, the identity panel, the access log, the door-rules editor and the menu) is React. The
two share one small store ([`store.ts`](app/src/game/store.ts)): Phaser writes the player's position,
health and region to it, and React writes the controls, so the touch buttons drive the same code as the
keyboard.

Progress lives in four [XState](https://stately.ai/docs/xstate) statecharts, saved to local storage:

| Machine                                               | Tracks                                                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`quest-machine.ts`](app/src/game/quest-machine.ts)   | Chapter one: anonymous → newcomer → invited → granted → citizen → proven → knighted → knight → armed                 |
| [`house-machine.ts`](app/src/game/house-machine.ts)   | Your house: one stage per letter on the desk, solved by real visits                                                  |
| [`player-machine.ts`](app/src/game/player-machine.ts) | The dog: walking, waiting on a gate, swinging, and a moment's safety after a hit                                     |
| [`owl-machine.ts`](app/src/game/owl-machine.ts)       | Chapter two: afar → arrived → seeking → fledged → turned → vouched → falconer → entrusted → keyholder → reunited     |
| [`skills-machine.ts`](app/src/game/skills-machine.ts) | Chapter three: afar → arrived → drilling → vouched → swordsman → deedBrought → spinning                              |
| [`night-machine.ts`](app/src/game/night-machine.ts)   | The night while a session refreshes: day → dusk → dark (awake or asleep), the morning letter, and the Oracle's visit |

`knighted` is the stage the chapter turns on: the Oracle lists you in `knights`, but your Pomerium
session still holds the claims from when you signed in, so the armory says no until Pomerium refreshes the session (about a minute).

The art and sound are code too. The sprites and tiles are pixel grids in [`art/`](art) that
`node art/sprites.mjs` draws into sprite sheets, and there are no audio files: every note of music and
every sound effect is synthesized at runtime with the Web Audio API ([`sound.ts`](app/src/game/sound.ts)).

### On the server

The server is a handful of [Effect](https://effect.website) services behind one catch-all route,
[`routes/zones/$.ts`](app/src/routes/zones/$.ts). By the time a request reaches it, Pomerium has already
allowed it.

| Service                                          | Job                                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| [`PomeriumIdentity`](app/src/server/identity.ts) | Verifies `X-Pomerium-Jwt-Assertion` against Pomerium's JWKS: who is asking                   |
| [`OracleAdmin`](app/src/server/oracle-admin.ts)  | Adds a player to `knights` or `scholars` in Keycloak, as the Captain or the Librarian        |
| [`Houses`](app/src/server/houses.ts)             | Renders a player's door rules as PPL, writes their house's Ingress and keeps the rules       |
| [`Visitors`](app/src/server/visitors.ts)         | Signs the townsfolk in through Pomerium, knocks on a house as them, sends the Falconer's owl |
| [`Kube`](app/src/server/kube.ts)                 | Talks to the Kubernetes API with the pod's ServiceAccount                                    |

The owl's perch ([`perch.ts`](app/src/server/perch.ts)) is a plain function beside them: it sends one MCP
request with the token Pomerium put on the perch's request.

### Where things live

| Path                      | What it is                                                                       |
| ------------------------- | -------------------------------------------------------------------------------- |
| `app/src/game/zones.ts`   | Every zone and its policy                                                        |
| `scripts/render.ts`       | Turns `zones.ts` into the Pomerium config, Keycloak realm and Kubernetes files   |
| `app/src/game/scene.ts`   | The Phaser overworld: movement, sword, monsters, drawing                         |
| `app/src/game/story.ts`   | Talking, reading and gates: everything that asks Pomerium a question             |
| `app/src/game/content.ts` | What characters say, what signs show, and the docs each lesson links to          |
| `app/src/game/house*.ts`  | The player's house: its visitors, its statechart, and its letters and bell       |
| `app/src/game/owl*.ts`    | Chapter two's owl: its tools' names, its statechart and its story                |
| `app/src/game/skills*.ts` | Chapter three: the statechart, the Captain's and Scholar's story, the seal check |
| `mcp/`                    | The owl's MCP servers: the Aviary's tools and the Scholar's Tower's skills       |
| `app/src/components/`     | The React UI around the game                                                     |
| `app/src/server/`         | The server's Effect services                                                     |
| `deploy/`                 | The vendored Pomerium Ingress Controller install and the Oracle's login theme    |
| `art/`                    | Pixel art as code                                                                |
| `docs/prd/`               | Plans for work not yet built                                                     |

### Things worth knowing

- **Anyone can sign up, and the game makes them a citizen.** The realm takes any email without verifying it.
  Being a citizen is the `citizen` group, and owning a house is a `deed` claim. The Oracle grants both in the game
  (see `POST /zones/oracle/citizen`); no address proves either. That's fine for a learning game. Never reuse the realm, or this
  Pomerium, for anything real.
- **Keycloak runs in dev mode** (`start-dev`) with its H2 database on a volume, so players survive a
  redeploy. It imports the realm on first start only: after changing the realm in `render.ts`, or
  `QUEST_DOMAIN`/`QUEST_PORT`, run `./quest reset-oracle`. (`./quest dev` and `./quest deploy` do create any group the townsfolk need, such as `citizen`, if an older realm lacks it, so a new group alone needs no reset.) A public deployment should run
  `start` with a real database.
- **New claims take a moment.** After the Oracle changes a claim, Pomerium takes about a minute to refresh
  the session and use it. That minute is this game's setting (the 30-second access token below), not a Pomerium
  default, and it is configurable; the Oracle says so in the game and links to the docs. Until then the armory still answers 403. In the game, night falls when a claim is awarded and the screen
  dims while the game polls. Sleep in any guest bed (the sage's, the town inn's, the falconer's hut, or your own house) or
  wander until morning (the townsfolk go to bed or walk off (and if Pomerium has already refreshed your session, night is skipped), but the guards and the Oracle (your identity provider) stay awake, so Pomerium still checks every gate). Once Pomerium's refreshed token carries the claims, day fades back in with the Oracle's letter
  ("You are now a knight"). A bed with no news waiting is only a bed. A restart signs you out, so you log in again with no claims.
- **`groups` vs `claim/groups`.** The `groups` PPL criterion is Pomerium Enterprise only (it needs
  directory sync). Open-source Pomerium checks the IdP's claim with `claim/groups`.
- **The game never signs out to refresh claims.** A sign-out that lands back in the game needs Pomerium's
  `allow_any_sign_out_redirect_uri` flag (the Ingress Controller has no fixed `signout_redirect_url`), and
  that flag is an open redirect, so the game leaves it off. Instead Pomerium refreshes the session as the
  Oracle's access token nears expiry, and the game polls (through the night) until the new claims arrive. The realm sets a
  30-second access token (`accessTokenLifespan` in `render.ts`) so that takes about a minute; with
  Keycloak's default of five minutes it took about four. An existing cluster needs `./quest reset-oracle`
  to pick that up. A hidden iframe can't do the sign-out instead: Pomerium's sign-out pages send
  `X-Frame-Options: SAMEORIGIN`, and the second hop is on the `authenticate` origin.
- **MCP routes take a token, not a cookie.** An MCP server route answers 401 to a browser session. MCP
  clients sign in through Pomerium's own OAuth flow, and the game's perch gets its token from being an
  MCP client route.
- **A refused tool call isn't a 403.** Pomerium answers a refused MCP request with HTTP 200 and a JSON-RPC
  error that names its request ID, so an MCP client can read it. The game's refusal screen shows that.
- **`mcp_tool` only matches tool calls.** It's false for every other MCP request, a `tools/list` included,
  so it belongs under `deny`. Under `allow` it would refuse the client's handshake.
- **"This tool, unless you're in that group" is one deny rule.** `mcp_tool` takes a string matcher (`is`,
  `starts_with` and so on), so one `deny` rule can cover a class of tools. A second `allow` rule can't make
  the exception, because a deny always beats an allow. The exception goes inside the deny instead: under
  `and`, next to the tool check, `claim/groups: { exclude: distinguished-falconers }` matches anyone whose
  groups lack that one. `exclude` is the string list matcher's opposite of `has`. It is in Pomerium's
  source (`pkg/policy/criteria/matchers.go`) but not yet in the PPL docs, which list `has` only.
- **Two operators in one rule are joined with "or".** `and` and `not` side by side in one rule don't mean
  "all of these and none of those", so the game's rules each use a single operator.
- **Hosted MCP clients are allowed by name.** Pomerium needs `mcpAllowedClientIdDomains` whenever MCP is on.
  It lists the domains whose client ID metadata documents Pomerium will fetch, so clients such as VS Code,
  Claude (including Claude Code), ChatGPT, Cursor, GitHub, Zed, Antigravity, Grok, OpenCode, Goose and
  MCPJam can sign in to the Aviary without registering first. `scripts/render.ts` keeps the list.
- **PPL operators don't nest.** `and`/`or` hold criteria, not other operators. "Citizen and (GET or
  scribe)" is written as two allow rules, and a request is allowed when any rule matches.

## Development

```sh
npm install
npx vp check      # oxfmt + oxlint (with the vendored anti-slop rules) + type checks
node art/sprites.mjs   # regenerate sprite sheets from the pixel grids in art/
node art/og.ts         # redraw the repo's social preview (needs Chrome); upload it in Settings
```

Node is pinned with [mise](https://mise.jdx.dev) (`mise.toml`). Lint and format run through
[Vite+](https://viteplus.dev). The anti-slop rules are vendored from
[dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) in `tools/oxlint/anti-slop`.

## License

[Apache License 2.0](LICENSE). The vendored anti-slop lint rules in `tools/oxlint/anti-slop` keep their
own MIT license.
