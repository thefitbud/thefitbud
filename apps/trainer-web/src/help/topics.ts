import type { ClipId } from "./clips";

/**
 * The handbook (D-WEB-52). Written for a trainer in the middle of their day: the answer
 * first, in the words that are on the screens. `**Name**` is a name on a button or page.
 * When a screen changes its words or its rules, its topic here changes with it.
 */
export type HelpAnswer = {
  id: string;
  q: string;
  a: string[];
  /** Words a trainer may type that are not in the text. */
  also?: string;
};

export type HelpTopic = {
  id: string;
  title: string;
  /** One line: what this page answers. */
  summary: string;
  /** The page this topic is about. */
  open?: { label: string; to: string };
  clip?: ClipId;
  steps?: string[];
  answers: HelpAnswer[];
  /** Words a trainer may type that are not in the text. */
  also?: string;
};

export type HelpGroup = { id: string; title: string; topics: HelpTopic[] };

export const HELP_GROUPS: HelpGroup[] = [
  {
    id: "start",
    title: "Getting started",
    topics: [
      {
        id: "first-day",
        title: "Your first day on FitBud",
        summary: "From an empty account to a client who is training.",
        open: { label: "Add client", to: "/clients/add" },
        steps: [
          "Add your photo, name and WhatsApp number in **Settings**, **Profile**. Clients see them in their app.",
          "Look through **Templates**. The ones marked FitBud are ready to use.",
          "Press **Add client**. FitBud emails them a link; send it on WhatsApp too.",
          "They join on their phone and fill your intake form.",
          "Read the intake, then set up coaching: goal, workouts, meals and check-ins.",
          "Publish a plan. Reminders start with it.",
        ],
        answers: [
          {
            id: "what-is-it-for",
            q: "What does FitBud do for me?",
            a: [
              "You write the plan and the client logs it on their phone. FitBud reminds them, and shows you the clients who missed, skipped or changed something, so you know who to talk to today.",
              "It never decides for you. Nothing is marked as resolved, sent or changed on its own.",
            ],
          },
          {
            id: "phone",
            q: "Can I use FitBud on my phone?",
            a: [
              "Yes. Sign in to the FitBud app with the same account. This website also works on a tablet or a phone browser.",
            ],
          },
        ],
        also: "begin onboarding setup new account basics",
      },
      {
        id: "client-app",
        title: "What your clients see",
        summary: "The FitBud app on their phone, and what they can do in it.",
        answers: [
          {
            id: "in-the-app",
            q: "What can a client do in the app?",
            a: [
              "See today’s workout and meals, log them, send check-ins, log body weight and photos, and ask you a question.",
              "They also set their own workout time, meal times and quiet hours. Reminders follow those.",
            ],
          },
          {
            id: "web-for-clients",
            q: "Can a client use FitBud on a computer?",
            a: [
              "No. Clients use the FitBud app on Android or iPhone. An invite link opened on a computer tells them to open it on their phone.",
            ],
          },
          {
            id: "what-is-private",
            q: "What can a client not see?",
            a: [
              "Private notes, your detailed goal, the reason for a pause or an ending, payment records, and what is in Needs attention.",
              "A note is private unless you choose to show it to the client.",
            ],
          },
          {
            id: "previews",
            q: "How do I see what they will see?",
            a: [
              "Templates and forms have a phone preview beside them. It behaves like the client’s app, and nothing you tap in it is saved.",
            ],
          },
        ],
        also: "mobile phone android iphone private",
      },
    ],
  },
  {
    id: "clients",
    title: "Clients",
    topics: [
      {
        id: "invite",
        title: "Add a client",
        summary: "Invite someone, and what to do when they haven’t joined.",
        open: { label: "Add client", to: "/clients/add" },
        clip: "invite",
        steps: [
          "Press **Add client** on the Clients page.",
          "Enter their name, email and WhatsApp number.",
          "Pick the intake form. It shows on the phone beside it.",
          "Press **Create invite**. FitBud emails them the link.",
          "Send the same link on WhatsApp. You press Send there.",
        ],
        answers: [
          {
            id: "link-opens",
            q: "What happens when they tap the link?",
            a: [
              "It opens the FitBud app if they have it, or the app store for their phone if they don’t. After installing, they tap the link again to join.",
            ],
          },
          {
            id: "expiry",
            q: "Does the link expire?",
            a: [
              "Yes, after 14 days, and it works once. Open the invited client from **Clients** and press **Create new link**. The old link stops working. FitBud doesn’t email the new one, so send it yourself.",
            ],
            also: "resend invite again",
          },
          {
            id: "wrong-email",
            q: "I typed the wrong email. What now?",
            a: [
              "Open the invited client and use the menu to **Revoke invite**. The old link stops working. Then add them again with the right email.",
            ],
          },
          {
            id: "where-are-they",
            q: "Where do I see who hasn’t joined?",
            a: [
              "On Home, in **Getting started**. It lists everyone who is not ready to coach yet and the next step for each.",
            ],
          },
        ],
        also: "invitation onboarding link resend expired revoke",
      },
      {
        id: "set-up",
        title: "Intake and coaching setup",
        summary: "From a filled intake form to a client who is ready to coach.",
        steps: [
          "Open the client. **Review intake** shows their answers.",
          "Go to **Coaching setup** and set the goal.",
          "Set what you expect: workouts a week, meals a day, check-ins and steps.",
          "Choose what to track: body weight, progress photos, effort.",
          "Press **Activate coaching**, then publish a plan.",
        ],
        answers: [
          {
            id: "expectations",
            q: "What are expectations used for?",
            a: [
              "They are what reminders and Needs attention go by: how many workouts and meals you expect, and how long the client has to log them.",
              "If the plan and the setup don’t agree, the plan page says so and lets you change either one.",
            ],
          },
          {
            id: "change-setup",
            q: "Can I change the setup later?",
            a: [
              "Yes, in the client’s **Settings**, **Coaching setup**. New targets start from tomorrow, and the days before keep the old ones.",
            ],
          },
          {
            id: "rpe",
            q: "What is Session RPE?",
            a: [
              "How hard the workout felt, from 1 (very easy) to 10 (all they had). Turn it on and the app asks after each workout.",
            ],
          },
          {
            id: "steps",
            q: "Where do steps come from?",
            a: [
              "From Apple Health or Health Connect, once the client connects it in their app. Until then no steps are shown.",
            ],
          },
          {
            id: "reminders",
            q: "When does FitBud remind a client?",
            a: [
              "Only when something is not logged, around their own meal and workout times, and never in their quiet hours.",
              "You can turn workout, meal or check-in reminders off for one client in their **Settings**, **Reminders**.",
            ],
          },
        ],
        also: "configure onboarding review targets rpe effort steps reminder push",
      },
      {
        id: "pause-end",
        title: "Pause, end or restart coaching",
        summary: "What stops, what stays and who can see it.",
        answers: [
          {
            id: "pause",
            q: "What happens when I pause a client?",
            a: [
              "Reminders stop and nothing new is added to Needs attention until you resume. They keep the plan, the history and the app.",
              "Pause and resume in the client’s **Settings**.",
            ],
          },
          {
            id: "end",
            q: "What happens when I end coaching?",
            a: [
              "Plans and reminders stop the same day. You and the client keep the history, and neither of you can change it.",
              "They move to **Ended** on the Clients page.",
            ],
          },
          {
            id: "reactivate",
            q: "Can I start again with someone?",
            a: [
              "Yes. Open them from **Settings**, **Ended clients** and press **Reactivate**. The client confirms it in their app, and coaching goes on with the same history.",
            ],
          },
        ],
        also: "holiday break stop leave cancel delete remove client resume reactivate",
      },
    ],
  },
  {
    id: "plans",
    title: "Plans and templates",
    topics: [
      {
        id: "publish",
        title: "Write and publish a plan",
        summary: "Start from a template or from scratch. The client sees it when you publish.",
        clip: "publish",
        steps: [
          "Find a template and press **Use for client**.",
          "Choose the client and press **Open draft**.",
          "Change what this client needs. The draft saves as you go.",
          "Press **Publish & schedule** and choose when it starts.",
          "The client is told, and reminders follow the new plan.",
        ],
        answers: [
          {
            id: "draft",
            q: "What is the difference between a draft and a published plan?",
            a: [
              "Only you see a draft. A published plan is what the client trains with. While you edit, they keep the plan they have.",
            ],
          },
          {
            id: "start",
            q: "When does a new plan start?",
            a: [
              "You choose: next Monday, today, or a date up to 4 weeks ahead. A change to meals only can also be for today only.",
            ],
          },
          {
            id: "change",
            q: "How do I change a plan that is running?",
            a: [
              "Open the client’s **Plan** and press **Adjust plan**. You edit a copy, and publishing it makes the next version.",
              "Past days keep the version the client followed that day. Older versions are at the bottom of the page.",
            ],
          },
          {
            id: "save-template",
            q: "Can I reuse a client’s plan?",
            a: ["Yes. On their **Plan** page, press **Save as template**."],
          },
        ],
        also: "assign program workout diet schedule version adjust update",
      },
      {
        id: "templates",
        title: "Templates",
        summary: "Workouts, nutrition, intake forms and check-in forms you can reuse.",
        open: { label: "Templates", to: "/templates" },
        clip: "template",
        steps: [
          "Press **New template** and choose the kind.",
          "Give it a name.",
          "Add exercises from the library.",
          "Set the sets, reps and rest.",
          "Press **Save template**.",
        ],
        answers: [
          {
            id: "fitbud-templates",
            q: "Can I change a FitBud template?",
            a: ["Press **Make a copy**. The copy is yours to change; the original stays as it is."],
          },
          {
            id: "edit-later",
            q: "If I edit a template, do my clients’ plans change?",
            a: ["No. A plan is a copy. Clients keep what you published until you publish again."],
          },
          {
            id: "forms",
            q: "If I edit an intake form, what about invites already sent?",
            a: ["They keep the form they were sent with. New invites use the new one."],
          },
        ],
        also: "copy duplicate fork form questionnaire program",
      },
      {
        id: "library",
        title: "Exercises and foods",
        summary: "What you can put in a plan, and how to add your own.",
        open: { label: "Library", to: "/templates/libraries/exercises" },
        answers: [
          {
            id: "add-own",
            q: "How do I add my own?",
            a: [
              "Open **Library**, choose Foods or Exercises, and press **New food** or **New exercise**. It is saved for all your plans, and only you and your clients see it.",
            ],
          },
          {
            id: "servings",
            q: "How do food servings work?",
            a: [
              "Add the servings your clients use, such as 1 katori or 1 roti, with the grams for each. Energy and protein are worked out from them.",
            ],
          },
          {
            id: "find",
            q: "How do I find only mine?",
            a: ["Set the **Source** filter to You."],
          },
        ],
        also: "custom recipe calories macros protein video movement",
      },
    ],
  },
  {
    id: "day",
    title: "Your day",
    topics: [
      {
        id: "needs-attention",
        title: "Needs attention",
        summary: "Who is on the list, what the marks mean and how to clear it.",
        open: { label: "Needs attention", to: "/home/attention" },
        clip: "resolve",
        steps: [
          "Press a client in **Needs attention**. What happened opens beside the list.",
          "Read what was planned and what was logged.",
          "Talk to them if you need to: **WhatsApp**, or **Remind**.",
          "Press **Resolve…** and say what you did.",
          "Go on with **Next client**.",
        ],
        answers: [
          {
            id: "critical",
            q: "What is Critical and what is Attention?",
            a: [
              "**Critical**: a required workout was missed, or a required meal was skipped or never logged.",
              "**Attention**: a workout was skipped on purpose, a meal was changed or logged late, or a check-in is overdue.",
            ],
          },
          {
            id: "marks",
            q: "What do the marks in the week mean?",
            a: [
              "A filled dot is done, a half dot is started, a cross is missed and a dash is skipped. A ring is today and still open. A tiny dot means nothing was planned.",
              "In Nutrition, 2/4 means two of four meals were logged.",
            ],
          },
          {
            id: "open-for",
            q: "What does “Open for” mean?",
            a: ["How long the oldest item of that client has been waiting for you."],
          },
          {
            id: "noted",
            q: "What is the difference between Noted and Resolve?",
            a: [
              "**Resolve** closes it, with what you did: talked, adjusted the plan, no action, or something else.",
              "**Noted, keep open** means you have seen it and will come back. It leaves the list and waits in **Noted, still open**.",
            ],
          },
          {
            id: "many",
            q: "Can I clear many at once?",
            a: [
              "Yes, for one client at a time: press **Resolve several…** in their panel. There is no limit, and you can undo for a few seconds.",
              "Changed meals are resolved one by one, because each one needs a look.",
            ],
          },
          {
            id: "logged-late",
            q: "They logged it after all. Why is it still here?",
            a: [
              "It is shown as logged late and stays until you close it. FitBud never clears something for you.",
            ],
          },
          {
            id: "remind",
            q: "What does Remind do?",
            a: [
              "It sends a push to the client’s phone with your name on it, at most twice a day for one client. In their quiet hours it waits until those are over.",
            ],
          },
          {
            id: "re-engage",
            q: "Who shows up in Re-engage on WhatsApp?",
            a: [
              "Clients who have logged nothing for two days or more and didn’t answer their reminders. The button opens WhatsApp with a message you can change before sending.",
            ],
          },
        ],
        also: "exception missed skipped resolve bulk undo home today nudge reminder silent",
      },
      {
        id: "questions",
        title: "Questions from clients",
        summary: "What clients ask in the app, and how to answer.",
        open: { label: "Asked you", to: "/home/asks" },
        answers: [
          {
            id: "how",
            q: "How do clients ask me something?",
            a: [
              "They press Ask coach on a meal, a workout or a check-in. WhatsApp opens on their phone with the question written for them, and it also shows on your Home in **Asked you** until you mark it done. Pain is always on top.",
            ],
          },
          {
            id: "answer",
            q: "How do I answer?",
            a: [
              "Open the question to see what it is about, reply on WhatsApp, then press **Mark done**. The client sees in the app that you answered.",
            ],
          },
          {
            id: "sent",
            q: "Does FitBud send WhatsApp messages for me?",
            a: [
              "No, never. It opens WhatsApp with the words filled in, and you send them from your own number.",
            ],
          },
        ],
        also: "chat message whatsapp ask reply pain",
      },
      {
        id: "check-ins",
        title: "Check-ins",
        summary: "Review what clients send, and set how often they do.",
        open: { label: "Check-ins", to: "/checkins" },
        clip: "checkin",
        steps: [
          "Pick a check-in from **To review**.",
          "Read the answers next to that week’s workouts and meals.",
          "Choose the outcome.",
          "Write a note, and tick the box if the client may see it.",
          "Press **Save review**. The next one opens.",
        ],
        answers: [
          {
            id: "outcomes",
            q: "Which outcome do I choose?",
            a: [
              "**Acknowledged**: read, all fine. **Needs follow-up**: you want to talk to them. **Adjust coaching**: the plan or the setup has to change.",
              "The outcome is for your own record. It doesn’t change the plan.",
            ],
          },
          {
            id: "seen",
            q: "Does the client see my review?",
            a: [
              "They are told that you reviewed it. They can read your note only when you tick that they can.",
            ],
          },
          {
            id: "schedule",
            q: "How do I change how often they check in?",
            a: [
              "In the client’s **Check-ins** tab, press **Change schedule**. To ask for one extra, press **Schedule check-in**.",
            ],
          },
          {
            id: "overdue",
            q: "When is a check-in overdue?",
            a: [
              "When the time you gave them has passed. It is set for each client in **Coaching setup**, and 48 hours unless you change it. An overdue check-in goes to Needs attention.",
            ],
          },
        ],
        also: "review weekly form questions due window feedback",
      },
      {
        id: "progress",
        title: "Activity and progress",
        summary: "Read a client’s logs and numbers, or log something for them.",
        answers: [
          {
            id: "status",
            q: "What do On track, Needs attention and No recent data mean?",
            a: [
              "**Needs attention**: something is open for you, also when you have noted it. **No recent data**: nothing was logged for 14 days. **On track**: neither of these.",
            ],
          },
          {
            id: "log-for",
            q: "Can I log a workout or a meal for a client?",
            a: [
              "Yes, for today and the last 7 days. Open the client’s **Activity**, choose the day and press **Log workout** or **Log meal**. It shows as logged by you.",
            ],
          },
          {
            id: "wrong-log",
            q: "A client logged something wrong. Can they fix it?",
            a: [
              "They can change their own meal logs for 24 hours. You are told when they do, and what was there before stays in the record.",
            ],
          },
          {
            id: "weight",
            q: "Where does the weight chart come from?",
            a: [
              "From check-ins and from measurements you or the client log. Each entry says which one it was. Press **Log measurement** in **Progress** to add one.",
            ],
          },
          {
            id: "history",
            q: "Where do I see what I decided before?",
            a: [
              "In the client’s **History**: plan changes, reviews, setup, package and your notes. Everything there has a date.",
            ],
          },
        ],
        also: "chart graph measurement waist photos edit history notes",
      },
    ],
  },
  {
    id: "account",
    title: "Business and account",
    topics: [
      {
        id: "payments",
        title: "Packages and renewals",
        summary: "Keep track of who paid and who is about to end.",
        open: { label: "Renewals due", to: "/home/renewals" },
        answers: [
          {
            id: "collect",
            q: "Can clients pay me through FitBud?",
            a: [
              "No. FitBud only keeps the record. They pay you in cash, by UPI or bank as they do now, and you note it here.",
            ],
          },
          {
            id: "add-package",
            q: "How do I add a package or a payment?",
            a: [
              "In the client’s **Settings**, **Package and payments**. **Edit** sets the package and its renewal date, and **Add payment record** notes a payment.",
            ],
          },
          {
            id: "renewal",
            q: "When does a renewal show up?",
            a: [
              "On Home 7 days before the package ends, and it stays there once it has expired. An expired package doesn’t stop the client’s plan.",
            ],
          },
        ],
        also: "money invoice fee subscription upi cash paid unpaid billing",
      },
      {
        id: "notifications",
        title: "Notifications and quiet hours",
        summary: "What FitBud tells you, and when it stays silent.",
        open: { label: "Notifications", to: "/settings/notifications" },
        answers: [
          {
            id: "what",
            q: "What will I be told about?",
            a: [
              "One summary of clients who need you at 9:00 am, and again when something turns critical. New check-ins, intakes and changed logs as they arrive. Renewals 3 days before and on the day.",
              "Each one can be turned off in **Settings**, **Notifications**.",
            ],
          },
          {
            id: "quiet",
            q: "What are quiet hours?",
            a: [
              "The hours in which neither you nor your clients get a push. Clients can also set their own in the app.",
            ],
          },
          {
            id: "email",
            q: "Can I get this by email?",
            a: ["Yes, a weekly summary on Mondays at 8:00 am. Turn it on in the same place."],
          },
        ],
        also: "push alert email mute silent",
      },
      {
        id: "shortcuts",
        title: "Search and keyboard",
        summary: "Move around without the mouse.",
        answers: [
          {
            id: "search",
            q: "How do I find a client fast?",
            a: [
              "Press / on any page and type a name. Search finds clients, people you invited, templates, pages and answers in this handbook.",
            ],
          },
          {
            id: "keys",
            q: "Which keys work?",
            a: [
              "Press G and then H for Home, C for Clients, K for Check-ins, T for Templates, L for Library or S for Settings. Press ? to see them all.",
            ],
          },
          {
            id: "menu",
            q: "How does the side menu open?",
            a: [
              "It opens when the pointer is on it and folds away when you leave, so the page keeps the room. The lists under Check-ins, Templates and Library open the same way, or with the small arrow.",
            ],
          },
        ],
        also: "hotkey palette sidebar navigation",
      },
      {
        id: "ai",
        title: "AI connections",
        summary: "Let an AI app you already use read your FitBud, within limits you set.",
        open: { label: "AI connections", to: "/settings/ai" },
        answers: [
          {
            id: "what-for",
            q: "What is it for?",
            a: [
              "Asking your own AI app about your clients, or having it prepare drafts. FitBud doesn’t run the app or any model.",
            ],
          },
          {
            id: "limits",
            q: "What can it do?",
            a: [
              "Only what you allow for that connection: read, draft or write. A plan draft stays unpublished until the app is told to publish it. FitBud never sends WhatsApp for you.",
            ],
          },
          {
            id: "stop",
            q: "How do I stop it?",
            a: [
              "Disconnect it on the same page. New access stops at once. What the app already received is not deleted there.",
            ],
          },
        ],
        also: "chatgpt claude mcp assistant robot",
      },
      {
        id: "privacy",
        title: "Privacy and your data",
        summary: "Who sees what, and how to leave.",
        open: { label: "Privacy and data", to: "/settings/privacy" },
        answers: [
          {
            id: "who",
            q: "Can other trainers see my clients?",
            a: ["No. A client’s records are open to that client and the trainer who coaches them."],
          },
          {
            id: "copy",
            q: "Can I get a copy of my data?",
            a: ["Yes. Email us from **Settings**, **Privacy and data**."],
          },
          {
            id: "delete",
            q: "How do I delete my account?",
            a: [
              "In **Settings**, **Privacy and data**. It is archived for 6 months and then deleted for good.",
            ],
          },
        ],
        also: "gdpr export delete account security password",
      },
    ],
  },
];

export const HELP_TOPICS: HelpTopic[] = HELP_GROUPS.flatMap((group) => group.topics);

export function helpTopic(id: string | undefined): HelpTopic | undefined {
  return HELP_TOPICS.find((topic) => topic.id === id);
}

export const plain = (text: string) => text.replaceAll("**", "");

export type HelpHit = { topic: HelpTopic; answer?: HelpAnswer };

/** Every word typed must be there: titles and questions first, then the answers. */
export function searchHelp(query: string, limit = 12): HelpHit[] {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1 && !SMALL_WORDS.has(word));
  if (words.length === 0) return [];
  const has = (text: string) => {
    const low = text.toLowerCase();
    return words.every((word) => low.includes(word));
  };
  const first: HelpHit[] = [];
  const then: HelpHit[] = [];
  for (const topic of HELP_TOPICS) {
    if (has(`${topic.title} ${topic.summary}`)) first.push({ topic });
    for (const answer of topic.answers) {
      if (has(`${answer.q} ${answer.also ?? ""}`)) first.push({ topic, answer });
      else if (has(`${topic.title} ${answer.q} ${plain(answer.a.join(" "))}`)) then.push({ topic, answer });
    }
    if (!first.concat(then).some((hit) => hit.topic === topic)) {
      if (has(`${topic.title} ${topic.also ?? ""} ${plain((topic.steps ?? []).join(" "))}`)) then.push({ topic });
    }
  }
  return [...first, ...then].slice(0, limit);
}

const SMALL_WORDS = new Set(
  "the an is are do does did how what when where why who can could my me to of in on for it its and or if with i a be get".split(" "),
);

export const helpHref = (topic: HelpTopic, answer?: HelpAnswer) =>
  `/settings/help/${topic.id}${answer ? `#${answer.id}` : ""}`;
