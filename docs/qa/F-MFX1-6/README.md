# F-MFX1-6 · Add client on mobile

A trainer can invite a client from the phone and look after the invite until the client joins, as trainer web does (`AddClientForm`, `InviteShareCard`, `PendingInvitationPage`). Same endpoints, contracts and api-client methods; no API change.

The way through: **Clients** → **Add client** → name, email, WhatsApp, intake form → **Create invite** → **Send on WhatsApp**. An invited client in the list opens their invite: remind, create a new link, revoke. Once they join, the client page takes over (F-MFX1-5).

## Decisions (26 Dec 2026)

The prototype has the "Add client" button on Clients and a small popup with name and email. The rest follows the web's behaviour and the prototype's style (D-MPX1-1), from the shared components. Each can be changed later.

| # | Decision | Why |
|---|---|---|
| 1 | "Add client" opens a page, not the prototype's popup. | It also carries the WhatsApp number and the intake form, as on the web, and a keyboard leaves a popup little room. |
| 2 | The invite is sent from the coach's own WhatsApp, or shared or copied. The web's QR code and separate email button are left out. | The phone's share sheet covers email. A QR code needs a new library, and the coach is already holding the phone. |
| 3 | A number without "+" has to be an Indian one: 10 digits, with or without a leading 0 or 91. | The web shows a fixed +91; here the field is plain, so a mistyped number must not pass as a foreign one. A foreign number with 10 digits in all (Singapore, for example) is refused: the server would store it as an Indian one. |
| 4 | The choice of intake form shows only when the coach has forms of their own. "See the questions" is always there. | Otherwise there is nothing to choose. |
| 5 | If the email already has a waiting invite, or belongs to someone coached before, the page says so and opens that invite or client. | Same rules as the web. Reactivating is already on the client page. |
| 6 | An invite whose last day has passed reads "Link expired" and offers a new link without a question. | The server still lists it as pending, but its link no longer works, so there is nothing to lose. |
| 7 | Before it replaces or revokes a link, the page reads the invite again. | The client may have joined a minute ago. The server doesn't refuse that, and it would mark a used invite as revoked. |
| 8 | Leaving with something typed asks first. | Same as the setup and the plan editor. |

This replaces the "Add client stays on web" part of D-MPX1-15; see D-MFX1-25.

## Captures

Expo web on the local demo seed: copy, structure, states and values, not native layout. No device run, so WhatsApp, the share sheet and the clipboard were not opened for real.

| Step | Files |
|---|---|
| Clients with "Add client" | `1-clients-*` |
| The form, what is wrong next to each field | `2-add-client-*`, `3-field-errors-*` |
| Choosing the intake form, its questions | `4-choose-form-*`, `5-questions-*` |
| The invite is ready to send | `6-invite-ready-*` |
| The email already has an invite | `7-already-invited-*` |
| A waiting invite, and its two questions | `8-invite-*`, `9-new-link-question-*`, `10-revoke-question-*` |

Also checked: an expired link, a client coached before, a 39-letter name on a 320 pt phone, and loading and failure states.
