# Hewn

**See it. Build it.** Upload a photo of furniture you like, or describe it in words, and get back a plan you can build: a look-alike design sized for lumber sold at Home Depot and Lowe's, a shopping list linked to both stores, a cut list, and a step-by-step booklet with a drawing for every step.

The part that makes it more than a chatbot: every design is assembled as a 3D model and run through a structural engine before anyone sees it. If a shelf would sag, a frame would wobble or a solid top would crack with the seasons, the design goes back to the model with the numbers, and it tries again.

## How a plan is made

```
photo ─► screening ─► designer model ─► structural engine ─► booklet
                           ▲                    │
                           └── what failed ─────┘
```

1. **Screening.** A quick, cheap look at the photo confirms it shows furniture that can be built in wood.
2. **Design.** OpenAI's `gpt-6.3-astra` (Responses API, background mode) describes the piece as parts, joints and build steps by calling one strict function tool, `submit_design`.
3. **Engineering.** `lib/physics` checks the design and returns `ACCEPTED`, or `REJECTED` with a report of what to change.
4. **Revision.** The report goes back to the model as the tool result. This repeats up to the number of rounds the tier allows.
5. **Booklet.** An accepted design becomes a plan: cut list with board layouts, shopping list, steps and drawings. If no design passes, the credits are refunded automatically.

The job is a small state machine stored with the plan, so it survives restarts and closed tabs.

## Three ways to start

The studio follows the same three ways in as Brickoodle's builder.

| Way | What the person gives | What happens |
| --- | --- | --- |
| From a photo | One photo, optional notes | Screening, then the design loop above |
| From words | A description, 12 to 1,200 characters | The description is screened as text, then the same design loop |
| Change a plan | One sentence about a finished plan, or a library plan | No screening. The designer gets the accepted design and the change, and the engine tests the result |

A change never alters the plan it was asked of. It arrives as a new plan with its own booklet and a before-and-after summary, and it can be changed again. A "change" that hands back the same parts, joints and finish is sent back to the designer as not done. If the change cannot be built or never passes, the credits are refunded.

## What the engine checks

| Check | What it catches |
| --- | --- |
| Sag and strength | Shelves, tops, seats and slats under their real load, with long-term creep |
| Legs | Buckling of slender legs under the piece's rated load |
| Joints | Shear on each joint, screw length against the real thickness |
| Wobble | Racking: whether a sideways push can fold the frame |
| Tip-over | Centre of gravity against the footprint; tall storage gets a wall anchor |
| Wood movement | Solid panels fixed so they cannot swell and shrink |
| Fit | Parts that overlap, joints whose parts do not touch, parts with no joint |
| Buildability | Sizes that match stock the stores carry, and a build order that works |

The numbers are engineering estimates from standard beam, column and fastener formulas with published design values. They are not a certification.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no settings at all the site runs in **demo mode**: the library plans stand in for the model (including a flawed first draft that the engine sends back), and credit packs add free play credits. Nothing is charged and nothing leaves the machine. Demo mode does not read the photo or the description, and it does not apply a change: a change run replays the same plan and says so.

## Settings

Copy `.env.example` to `.env.local`.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Turns on the real designer. Without it the site stays in demo mode. |
| `HEWN_MODEL` | Model id. Default `gpt-6.3-astra`. |
| `HEWN_SECRET` | Signs recovery keys. Required in production once a live key is set. |
| `DATABASE_URL` | Postgres. Without it an embedded database is kept in `HEWN_DATA_DIR` (default `.data`). |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Card payments for credit packs. |
| `NEXT_PUBLIC_SITE_URL` | Public address. Read at **build** time for canonical links, the sitemap and share cards. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Shown on the Terms and Privacy pages. |
| `HEWN_FREE_CREDITS` | Credits a new workshop starts with. Default 10; 0 turns the free plan off. |
| `HEWN_DEMO`, `HEWN_DEMO_DELAY_MS` | Force demo mode, and set its pacing. |
| `HEWN_NOINDEX` | Set to `1` on a preview or demo deployment to keep it out of search engines. Read at **build** time. |
| `HEWN_SWEEPER` | Set to `0` to stop the background pass that keeps unfinished plans moving. |

## Going live

1. Set `OPENAI_API_KEY`, `HEWN_SECRET` and `DATABASE_URL`.
2. Set `NEXT_PUBLIC_SITE_URL` before building. On Railway and Vercel the platform's own domain is used when it is unset; set it yourself once a custom domain is attached.
3. In Stripe, add a webhook endpoint at `/api/stripe/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and set both Stripe variables. Credits are granted by the webhook, never by the redirect back to the site.
4. Read `app/terms` and `app/privacy`. They describe what the code does, in plain language, but they are starter text and need a legal review.
5. Run one plan and one change on each tier. Adjust the "typical wait" figures in `lib/config.ts` to what you measure, and check the model cost in the server log (`[hewn] plan … done … $x.xx`) against what the credits bring in.

Photos, descriptions, requested changes and design conversations are sent to OpenAI and stored there (`store: true`), which is what lets a design be revised across rounds.

## Credits and pricing

Everything is in `lib/config.ts`.

| Tier | Reasoning effort | New plan | Design rounds | Change a plan | Change rounds |
| --- | --- | --- | --- | --- | --- |
| Standard | `high` | 10 credits | up to 3 | 5 credits | up to 3 |
| Pro | `xhigh` | 20 credits | up to 4 | 10 credits | up to 3 |
| Max | `max` | 45 credits | up to 5 | 20 credits | up to 3 |

Credits are taken when a run starts and returned in full if it ends without a plan. A change is priced at about half of a new plan; that ratio is a product choice, not a measured cost, since a change round costs about as much to run as a design round.

Packs: 30 credits for $12, 80 for $29, 200 for $64. A workshop is an anonymous account kept in a cookie; its recovery key opens it on another device. Free starting credits are limited per network address, and every free plan costs real model spend.

## Store links

Neither retailer offers a public product API, so each shopping line opens that store's own search for the exact item, size and species. The shopper sees live local stock and price there. `StoreProvider` in `lib/plan/shopping.ts` is the place to plug in a licensed product feed. Prices shown in a plan are estimates from `lib/plan/catalog.ts`.

Hewn is not affiliated with The Home Depot or Lowe's.

## Layout

```
app/                 pages and API routes
components/          interface: studio, change box, booklet, 3D viewer, playground
lib/ai/              prompt, model client, generation job
lib/physics/         the structural engine
lib/plan/            design schema, cut list, shopping list, booklet builder
lib/render/          the drawing renderer (SVG, no 3D library)
lib/samples/         the six library plans
lib/server/, lib/db/ accounts, credits, plans, storage
lib/billing/         Stripe checkout and webhook
proxy.ts             real 404s for unknown library plans
```

## Checks

```bash
npm test            # engine and generation-job tests
npm run typecheck
npm run lint
npm run build
```

The tests cover the engine, the booklet builder and the whole generation job (photo, words and change runs; rounds, refunds, retries, leases) with a stand-in for the model. The call to the live model is not exercised by the tests.

```bash
npx tsx scripts/check.ts [slug]   # print the full engineering report for a library plan
npx tsx scripts/plan.ts  [slug]   # print its cut list and shopping list
npx tsx scripts/render.ts [dir]   # write its drawings as SVG
```
