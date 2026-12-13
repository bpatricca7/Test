import { FREE_CREDITS, PACKS, TIERS, dollars } from "../config";

/** Shown on the home page and repeated as FAQPage structured data. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "How close will my build look to the photo?",
    a: "Close in proportion, lines and finish, built from boards and hardware a home centre sells. It will not reproduce custom castings, veneers or proprietary hardware. Every booklet has a section that lists what makes the original recognisable, how each detail is matched, and where the build honestly differs.",
  },
  {
    q: "Do I need a photo?",
    a: "No. In the studio you can describe the piece in words instead: what it is, roughly how big, and the wood, colour or style you want. The designer fills in what you leave open and the booklet says where it chose for you.",
  },
  {
    q: "Can I change a plan after it is made?",
    a: `Yes. Open the plan and say what to change: make it longer, use oak, add a shelf, paint it white. The designer reworks that design, the engine tests it again, and you get a new booklet with its own cut list and shopping list. A change costs about half of a new plan (${TIERS.standard.changeCredits} credits at Standard), and the plan you started from is kept. Free library plans can be changed the same way.`,
  },
  {
    q: "Is this a copy of the store's design?",
    a: "No. Hewn writes an original look-alike plan for you to build for personal use, with its own dimensions and joinery worked out for off-the-shelf lumber. It does not reproduce a brand's drawings, product names or logos.",
  },
  {
    q: "How does the structural check actually work?",
    a: "The designer has to describe every board and every joint in 3D. An engine then assembles that model and runs beam, column and fastener calculations with published strength values for each species: shelf sag with long-term creep, leg buckling, joint capacity, wobble under a sideways push, tip-over angle and seasonal wood movement. Anything that fails goes back to the designer with the numbers, and it redesigns until the piece passes.",
  },
  {
    q: "Do the store links show live prices and stock?",
    a: "Each line on the shopping list opens a search for that exact item on homedepot.com or lowes.com, so you see today's price and what your local store has. Prices printed in the booklet are estimates. Hewn is independent and is not affiliated with either retailer.",
  },
  {
    q: "What tools do I need?",
    a: "Most plans need a saw, a drill/driver, a pocket-hole jig, clamps and a sander. The designer favours joints a home shop can make, and every booklet lists its tools on the first sheet. If you only own certain tools, say so in the notes when you upload, or in your description.",
  },
  {
    q: "What does a plan cost?",
    a: `Plans are paid for with credits. A Standard plan is ${TIERS.standard.credits} credits, Pro is ${TIERS.pro.credits} and Max is ${TIERS.max.credits}; the higher tiers let the designer reason for longer and take more attempts. Credit packs start at ${dollars(PACKS[0].price)} for ${PACKS[0].credits} credits and never expire.${FREE_CREDITS > 0 ? ` A new workshop starts with ${FREE_CREDITS} free credits.` : ""}`,
  },
  {
    q: "What if the design cannot pass the checks?",
    a: "You get every credit back automatically. The same goes for a photo or description that turns out not to be furniture, a piece that cannot sensibly be built from lumber, and a change that cannot be made to work.",
  },
  {
    q: "Do I need an account?",
    a: "No. Your browser gets a private workshop that holds your credits and plans. A recovery key lets you open the same workshop on another device.",
  },
  {
    q: "Can I trust the numbers with my family's safety?",
    a: "Treat them as a careful engineering estimate for sound, dry lumber, not a certification. Check your boards for big knots and splits, follow your tools' manuals, and anchor tall furniture to the wall. The booklet adds an anti-tip strap whenever a piece needs one.",
  },
];
