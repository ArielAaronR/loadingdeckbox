# Order sheet setup (about 10 minutes, once)

Orders from the site go to a Google Sheet in your own Google account. Each order:

- adds a row to the **Orders** tab, with a **Status** dropdown (New → Paid → Printing → Ready → Done, or Cancelled),
- saves the customer's art as a ZIP in a Drive folder called **Loading Deck orders**, linked from the row,
- emails you `[Loading Deck] Order #1001 · Strap loops · $40.50`. Replying to that email goes to the customer.
- emails the customer a copy of their order and what happens next: you'll confirm the total and arrange pickup, shipping
  only if they ask (from your Gmail, as "Loading Deck", so replies come to you). Note the pickup or address in **Pickup / ship to**.
- when you change **Status** to **Paid**, **Ready** or **Cancelled**, emails the customer a short update (see below).

It's free. Google's daily limit is about 100 notification emails, far more than you'll need.

## 1. Make the sheet and paste the script

1. Go to [sheets.new](https://sheets.new) and name the sheet, for example **Loading Deck Orders**.
2. Open **Extensions → Apps Script**.
3. Delete what's in `Code.gs`, then paste in all of [`apps-script.gs`](apps-script.gs). Press **Save** (the disk icon).

## 2. Run setup once

1. In the function list at the top (next to **Run**), choose **setup**, then press **Run**.
2. Google asks for permission. Choose your account, then **Advanced → Go to … (unsafe) → Allow**.
   The "unsafe" warning appears because you wrote the script yourself and Google hasn't reviewed it.
   It asks for access to this sheet, to create the Drive folder, to send email as you, and to run when you edit the sheet
   (that's what sends the status emails).
3. Back in the sheet there's now an **Orders** tab with headers and the status dropdown.

## 3. Publish it as a web app

1. Press **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. Press **Deploy**, then copy the **Web app URL**. It ends in `/exec`.

"Anyone" means anyone can *send* an order to it. Nobody else can see the sheet, the Drive folder or your email address.

## 4. Switch on the Order button

Send that URL to Claude, or put it in `index.html` yourself:

```js
const ORDER_URL='https://script.google.com/macros/s/…/exec';
```

Push the change. The **Order this case** button then appears under the price panel.

## Later changes to the script

After editing the script, use **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**.
That keeps the same URL. A *New deployment* gives a new URL, which you'd have to put in the site again.

If you change prices, change `PRICING` in both `index.html` and the script. The script works out the total itself,
so a customer can't change the price in their browser. `tests/order_script.js` checks that the two price lists match.

## Updating an existing sheet to a newer script

1. Open the sheet → **Extensions → Apps Script**, replace all of `Code.gs` with the new `apps-script.gs`, and press **Save**.
2. **Deploy → Manage deployments → ✏️ (edit) → Version: New version → Deploy.** The URL stays the same.
3. If Google asks for permission again, allow it.
4. Choose **setup** in the function list and press **Run** once more. It refreshes the headers and the Status dropdown
   (new columns such as **Pickup / ship to**, **Terms agreed** and **Emailed** are added at the end; existing rows don't move).
   It also switches on the status emails.

## Using the sheet

- Change **Status** from the dropdown as each order moves along. The colours follow it.
- Three statuses email the customer automatically, from your Gmail as "Loading Deck":
  - **Paid**: "we have your payment, printing starts now, ready in 5–10 business days".
  - **Ready**: "your case is ready, reply to set a pickup time".
  - **Cancelled**: "your order is cancelled; if you paid, we'll sort out your refund by email".

  New, Printing and Done send nothing. Each status is emailed only once per order, and the **Emailed** column shows
  what went out and when, so picking Ready twice by mistake doesn't send a second email. A message in the corner
  of the sheet confirms each email. Pasting or dragging several cells never sends anything.
  To change the wording, edit `STATUS_EMAILS` near the top of the script, then deploy a new version.
- Use **Data → Create a filter** to show only New or Paid orders.
- Order numbers start at 1001. The Google Sheets phone app works for checking orders on the go.
- Junk orders: delete the row (and its ZIP in Drive). The form has a hidden spam trap that drops most bots.
- Limits: one email address can send at most **3 orders an hour**, and the form takes at most **20 orders a day** in total.
  Over that, the customer sees "please wait a while" or "please try again tomorrow" and nothing is saved or emailed.
  This stops anyone using the form to flood your sheet or send lots of emails from your Gmail. To change the limits,
  edit `MAX_PER_EMAIL_PER_HOUR` and `MAX_PER_DAY` near the top of the script, then deploy a new version.
