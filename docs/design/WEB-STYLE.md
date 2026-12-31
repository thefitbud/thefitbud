# How the trainer web app looks and behaves

**This page is the current style of the trainer web app (`apps/trainer-web`). Read it before you change or add any web screen.** It wins over every older web frame, mock and note in `docs/design/`. The mobile app has its own source ([`mobile-prototype/`](mobile-prototype/README.md)); nothing here applies to it.

- **Values** live in code: `apps/trainer-web/src/styles/tokens.css`. The tables marked "checked" below are compared with that file by `src/styles/web-style.test.ts`, so they can't go stale.
- **Shared parts** live in `components/ui` and `styles/kit.css`. See them all on `/__ds` (local only).
- **Why something is the way it is**: the decision log, `D-WEB-1` onwards, in [`v3-web/DESIGN-SYSTEM-v3-web.md`](v3-web/DESIGN-SYSTEM-v3-web.md) §7.

## The idea

1. Calm: navy-black, white and grey. A trainer should see at a glance what needs them, and nothing else should ask for attention.
2. One main thing to do per page or card. The rest is quieter.
3. White cards on a grey page, no borders. A line only between rows.
4. The same thing looks, is named and behaves the same everywhere. Use the shared part; never draw a second one.
5. Movement shows what changed. It never decorates and never delays.

## Colour (checked)

| Token | Value | Use |
|---|---|---|
| `--brand` | `#17122e` | Navy-black: the main button, what is chosen, links, the menu |
| `--ink` | `#1e1b38` | Titles and values |
| `--ink2` | `#4b4a62` | Text that explains |
| `--ink3` | `#62627a` | Second lines, times, table heads |
| `--canvas` | `#f1f1f4` | The page |
| `--fill` | `#f1f1f4` | Quiet buttons and blocks inside a card |
| `--line` | `#e6e5ea` | Lines between rows |
| `--line2` | `#d5d3dc` | The edge of a field, a switch, a white button |
| `--coral` | `#ff587d` | On navy: counts in the menu |
| `--coral-strong` | `#ef3e68` | On white: a small mark for what is live |
| `--crit` | `#c62839` | Marks for what is wrong |
| `--crit-ink` | `#b01f30` | Words for what is wrong |

- **Coral** means live: still open today, something new, a count in the menu, the stop you are at. Never a button, never a large area.
- **Red** means wrong: critical, missed, pain, expired, deleting. Never for "due".
- **No purple, no gradients, no green or amber.** The only purple on web is inside the phone previews, because they show the client's app as it is.
- A state is a **word** ("Needs attention", "Renewal expired"), not a coloured pill. Colour is never the only sign.
- Never write a literal colour in a screen's CSS. Use a role from `tokens.css`, or add one there.

## Type (checked)

DM Sans; numbers line up (tabular). Eight steps, no others; nothing under 12 px.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `--t-kpi` | 28px/32px | 700 | A number that is the point of its card |
| `--t-title` | 28px/34px | 700 | The page's name, the client's name |
| `--t-modal` | 20px/28px | 700 | The title of a pop-up or side panel |
| `--t-h2` | 17px/24px | 700 | A card's title |
| `--t-h3` | 14px/20px | 600 | The first line of a row, a field's label |
| `--t-body` | 14px/20px | 400 | Everything else |
| `--t-meta` | 13px/18px | 400 | Second lines, help under a field |
| `--t-cap` | 12px/16px | 600 | Table heads, counts, chart axes |

Weight stays the same when something is chosen, so nothing beside it moves. No capitals for labels.

## Space, corners, lift (checked)

| Token | Value | Use |
|---|---|---|
| `--gutter` | 28px | Page edge (24 on tablets, 16 on phones) |
| `--gap` | 14px | Between cards |
| `--card-x` | 24px | Card edge to its words, the same for title, rows and footer (16 on phones) |
| `--r-card` | 24px | A card, a pop-up, the side panel |
| `--r-in` | 16px | A block inside a card |
| `--r-ctl` | 12px | A form field |
| `--r-btn` | 999px | Buttons, switches, filters, searches |

A corner inside another is smaller by the space between them. Cards are flat; only what floats over the page (list, pop-up, panel) has a shadow (`--e2`, `--e3`). The page title, tabs and cards share one left edge. No card inside a card, no large empty half: if a card has one column of words and nothing beside it, give the space to what comes next (see Invite ready) or make the card narrower.

## The frame

- **Menu** (`layout/Sidebar`): navy, fills the left side, 76 px of icons. It opens to 244 px when the pointer rests on it or the keyboard reaches it, and **the page makes room; it is never covered** (D-WEB-47). Templates and Library have places inside them: resting on the row or its arrow opens them, and pressing the arrow keeps them open. Touch screens open it with the button in the top bar; phones have five places along the bottom.
- **Top bar**: one search for clients, templates, pages and the handbook; notifications; the account.
- **Page**: only the page body scrolls. A back link ("‹ Clients") goes where the trainer came from; no breadcrumbs. Nothing sticks except a column beside a long form or list, and the save bar.
- **Columns that are read together scroll on their own** when they are taller than the window (Check-ins: list, check-in, review). At the end of one, the page goes on (D-WEB-50).
- **Save bar**: on the bottom edge, as wide as the page, from the first change until it is saved. Never floating.

## Which part to use

| You need | Use | Not |
|---|---|---|
| An action | `Button`: primary (one per view), secondary, quiet (in rows), ghost, danger only to confirm | A coloured or outlined link |
| One of 2 to 4 values, shown at once | `Seg`: a closed pill; the dark part slides to the choice | Tabs, or words with a moving highlight |
| Sections of a page | `Tabs`: words with one navy line that glides | `Seg` |
| One from a list | `SelectInput` (type to jump; `search` for long lists) | `<select>` |
| A date, a time | `DateInput`, `TimeInput` | `<input type="date">`, `<input type="time">` |
| A filter over a list | `FilterDropdown`, `Chip` | A form field |
| Yes or no | `Toggle` for a setting that acts at once, `Checkbox` in a form | |
| A choice that needs a line of explanation | `RadioCards` | |
| Where something stands | `Steps`: dots joined by a line, upright or along the page | A bar with a percentage |
| A client's days | `day-marks`: dot done, cross missed, dash skipped, coral ring open today, 2/4 part done | Coloured squares |
| One item from a list that stays beside it | The side panel (580 px, never dims the page) | A pop-up |
| One form, one question | `Modal`, `ConfirmDialog` (a sheet from the bottom on phones) | A drawer, `window.confirm` |
| "Saved", "Resolved", with Undo | `Toast`, 5 seconds | A banner that moves the page |
| A word that can be read two ways | `InfoTip`, the "?" beside it: one or two sentences, and a link to the handbook | A paragraph on the page |
| A client's app | `components/phone` | A drawing |

Rules that go with them:
- **The row is the link.** No button that repeats the row's click.
- **No browser look** on any select, checkbox, radio, date, time, number arrows or search mark.
- **Fields are 44 px** on tablets, phones and in every pop-up. Every target is at least 44 px there.
- A form field has a 12 px corner; a search or filter over a list is an oval.
- A pop-up that would lose typed words asks first. Focus goes back to what opened it. Esc closes the top one only.

## Lists

| List | How it goes on |
|---|---|
| One the trainer looks through: exercises, foods, a client's activity and history, updates, reviewed check-ins | `EndlessRows`: the next rows come before the end is reached, "All 412 exercises" at the end, and a way back up after two screens |
| A short list with more of the page below it | "View all", to a page of its own |
| A picker inside a builder | The same endless list inside its own box |

Never a "Load more" button (D-WEB-46). Search and filters act on everything, not only on the rows that are there.

**Clearing many things** (D-WEB-48): no limit on how many. After the last one the way on ("Next client: Deepak Nair") stands beside Undo at once; nobody waits for a countdown.

## Loading, empty, wrong

| Moment | What it looks like |
|---|---|
| Opening the app | The mark: its days fill one after the other (`LogoLoader`) |
| Signing in | The navy half grows, greets the trainer, and becomes the menu, only while the page loads anyway (D-WEB-51) |
| A page or card | Quiet shapes in the size of what comes (`LoadingCards`). Cards of one page appear together, so no tap is lost |
| A pressed button | Keeps its colour and size, says "Saving…" and fills three dots |
| Nothing there | What belongs here, and the one thing to do about it |
| It failed | Plain words, "Try again" only if that can help. Never a code or a server's message |
| It is gone | Says so, with one way back |

## Movement

| What | How long |
|---|---|
| Hover, press, colour | `--fast` (0.16 s) |
| A list, a pop-up, a new row | `--slow` (0.24 s), a small rise or a fade |
| The side panel, the menu | `--panel` (0.32 s), from its own edge |
| What slides between choices (switch, tab line, calendar month) | `--glide`: arrives with a soft stop |

Only after a person's action or when content arrives. Nothing loops except a loading sign. No page-load show, no parallax, no numbers counting up. With "reduce motion" nothing moves. A new kind of movement joins the block at the end of `kit.css`.

## Words

- The names already in the app: Needs attention, Check-ins, Renewals, Asked you, Noted, still open, Remind, Resolve. Don't rename.
- Short, plain, what happens next: "Create invite", "FitBud emailed the link to …". Buttons are verbs, sentence case.
- Say who does what: what FitBud sent, what the trainer can still do, what the client has to do.
- Dates "Wed 21 Oct", times "7:07 pm", counts "3 of 4". No percentages, streaks, scores, ISO dates or codes ([`../spec/banned-strings.json`](../spec/banned-strings.json)).

## Help (D-WEB-52)

- **The tour** (`src/tour`): eight stops on the real app, once per browser, always from Help. A stop names something by its `data-tour` mark; keep the mark when you rebuild that part.
- **The handbook** (`src/help/topics.ts`): one topic per flow, steps first, then the questions a trainer asks. **When you change a screen, change its topic in the same PR**, with the names exactly as on the buttons.
- **Demo videos** (`public/help`): filmed from the real app by `scripts/film-help.mjs`, never by hand. Film a clip again when its screens change. Each step of the topic is a moment in the video.
- **Tips** (`InfoTip`): only where a word can be misread. Never for something the trainer must know to go on; that belongs on the page.

## Clients and the web

Clients use the app on their phone, never the web (D-WEB-49). `/i/<token>` is only a doorway: on a phone it opens FitBud or the right store; on a computer it shows a code to scan. Never offer a client a way to go on in a browser.

## Sizes to check

1440 × 900, 1180 × 820, 1024 × 768, 768 × 1024 and 393 × 852, by touch and by mouse. Under 1280 px controls grow to 44 px; under 768 px there is one column, the menu is along the bottom and pop-ups rise from it. Nothing scrolls sideways except tabs, filters and a plan's week.

## Before you open a PR

1. Every control is a shared part, every colour and size a token.
2. Loading, empty, error, gone and "too long a name" look right.
3. Keyboard: reach it, use it, leave it; focus is visible.
4. Photos at the five sizes, beside a neighbouring page: would a trainer say it is the same app?
5. The handbook topic and, if needed, its video say what the screen says now.
6. A new rule? One line here and one `D-WEB-n` in the log.
