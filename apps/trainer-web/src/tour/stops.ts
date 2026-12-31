/** What a stop lights up and says. The first place that is on the page wins. */
export type TourPlace = { target: string; title: string; text: string };

export type TourStop = { id: string; path: string; places: TourPlace[] };

const HELP_TEXT = "A short handbook, demo videos, and this tour whenever you want it again.";

/**
 * The first look around (D-WEB-52): what each part is for and what happens when it is
 * pressed, on the trainer's own pages. Eight stops; a stop never presses anything.
 */
export const TOUR_STOPS: TourStop[] = [
  {
    id: "counts",
    path: "/",
    places: [
      {
        target: '[data-tour="counts"]',
        title: "Your day in four counts",
        text: "Who needs attention, check-ins to review, renewals due and questions clients asked. Press one to see its full list.",
      },
    ],
  },
  {
    id: "attention",
    path: "/",
    places: [
      {
        target: '[data-tour="first-client"]',
        title: "Start with one client",
        text: "Clients show up here once they join. From then on, anyone who misses, skips or changes something is listed here for you.",
      },
      {
        target: '[data-tour="attention"] [role="row"]:not(.is-skel)',
        title: "Press a name to act",
        text: "Each row is a client with something missed, skipped, changed or late. Press it to see what happened, then resolve it, note it or message them.",
      },
      {
        target: '[data-tour="attention"]:has([data-tour="all-clear"])',
        title: "Nobody is waiting for you",
        text: "When a client misses, skips or changes something, their name shows here. Press it to see what happened, then resolve it, note it or message them.",
      },
      // The list did not load, or is still on its way: say what it is for, not how it stands.
      {
        target: '[data-tour="attention"]:not([aria-busy])',
        title: "Clients who need you",
        text: "When a client misses, skips or changes something, their name shows here. Press it to see what happened, then resolve it, note it or message them.",
      },
    ],
  },
  {
    id: "clients",
    path: "/clients",
    places: [
      {
        target: '[data-tour="add-client"]',
        title: "Invite a client",
        text: "FitBud emails them a link, and you can send it on WhatsApp too. They join in the FitBud app on their phone and fill your intake form.",
      },
    ],
  },
  {
    id: "checkins",
    path: "/checkins",
    places: [
      {
        target: '[data-tour="checkin-list"]',
        title: "Review a check-in",
        text: "Pick one from the list. The answers open next to that week’s workouts and meals, with your reply beside them.",
      },
      {
        target: ".ci-row",
        title: "Review a check-in",
        text: "Press one to read the answers next to that week’s workouts and meals, and reply.",
      },
      {
        target: "#main h1",
        title: "Check-ins wait here",
        text: "When a client sends one, open it to read the answers next to that week’s workouts and meals, and reply.",
      },
    ],
  },
  {
    id: "templates",
    path: "/templates",
    places: [
      {
        target: '[data-tour="new-template"]',
        title: "Build once, use for anyone",
        text: "Workouts, nutrition, intake and check-in forms. FitBud’s are ready to use. “Use for client” opens a draft to change first; nothing reaches the client until you publish.",
      },
    ],
  },
  {
    id: "library",
    path: "/templates/libraries/exercises",
    places: [
      {
        target: '[data-tour="new-library-item"]',
        title: "Something missing? Add it",
        text: "The library holds every exercise and food you can put in a plan. Yours are saved for all your clients.",
      },
    ],
  },
  {
    id: "search",
    path: "/",
    places: [
      {
        target: '[data-tour="search"]',
        title: "Jump to anything",
        text: "Clients, templates and pages. Press / on your keyboard from any page.",
      },
    ],
  },
  {
    id: "help",
    path: "/",
    places: [
      { target: '.shell-side [data-testid="nav-help"]', title: "Stuck? Look in Help", text: HELP_TEXT },
      {
        target: '[data-testid="account-menu-button"]',
        title: "Stuck? Look in Help",
        text: `Help is in this menu. ${HELP_TEXT}`,
      },
    ],
  },
];
