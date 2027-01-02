# Finances: budget, cards, invoices and giving

**More → Finances** (and the wallet on the Pastor's Desk). It brings together the church's bank
account, its credit cards and its online gifts, and shows them against a budget.

It only ever *looks*. Nothing in the app can move money, charge a card or pay a bill, and gifts are
still given through ChurchTrac.

## Who can see it

| | |
|---|---|
| **Pastor** | Everything |
| **Deacon** | Every admin job. **Not** the money, unless given a money role |
| **Admin** | Same as a deacon: not the money, unless given a money role |
| Anyone with the **Treasurer** role | Everything in Finances, including who gave what |
| Anyone with a role that has **See the budget** | Only the budget page: categories, budgeted and spent. Not transactions, invoices or givers |

Give it in **Admin dashboard → Members**: tap **Treasurer** under the person's name. Only a pastor
can make, change or give a role that shows the money; admins and deacons can't give it to
themselves. The church server enforces all of this, not only the app.

## Day to day

- **Finances** (the first page): what came in, went out and is left, for a month or a year, and
  each category against its budget. Tap a category to see what is in it.
- **Transactions → To sort**: what has no category yet. On a computer, drag each one onto its
  category. On a phone, tap **Choose**. Then the app offers "Always put STAPLES in Office &
  supplies?", and from then on it's done by itself. **Sorting rules** lists these.
- **Card payments**: paying the card from the bank would count the spending twice, so when both
  sides are here the two are matched and not counted. You can also mark one yourself: **Not
  counted: between our accounts**.
- **Invoices & receipts**: upload a PDF or picture (or photograph it on a phone), and put in the
  amount and category. When one payment of that amount comes through, the two are put together and
  the payment takes the invoice's category. If several could fit, you choose.
- **Set the budget**: an amount for each category, and how often it comes: every week, every 2 weeks,
  monthly, quarterly, twice a year, annual, or one time. Quarterly and longer amounts are measured
  over their own quarter, half or year, not split by month. Also here: add, rename or put away
  categories; start a year from the one before.
- **Export (CSV)**: at the bottom of the first page. For the year on the page, each category and
  subcategory with how often, its budget, what was really spent, what is left for the rest of the
  year, and totals. It opens in Excel or Google Sheets. Anyone who can see the budget can export it.
- **Subcategories**: under **Set the budget**, **+ Subcategory** divides a category, such as
  Utilities into Electric, Gas and Water. Each part can have its own amount. The category shows the
  total of its parts, and its budget is what they add up to, unless you give it one amount for all
  of them. To move a category you already have into another, tap its pencil and choose **Part of**;
  its transactions and rules go with it. One level only.
- **Giving**: each gift with who gave it, for what, and the card fee; by person, fund or month.
  Cash and checks can be added by hand. This is a record beside ChurchTrac, which is still where
  tax statements come from. The budget counts gifts when they reach the bank as deposits.
- **My alerts**: each person chooses their own: a new gift, a purchase or payment (all, or only
  over an amount), a deposit, a category going over budget. They come to phones, not to the website
  or the Windows app. A giver's name is never in an alert.

## Setting it up

First update the server (`docs/SELF_HOSTING.md`). The three parts below are separate; do any of them.

### 1. Without connecting anything: the bank's file

Works straight away. **Accounts & connections → Add** the bank account and each card, then **Read a
bank file**: the CSV you download from the bank's or American Express's website. Overlapping dates
are fine; nothing is added twice.

### 2. Online gifts, from Stripe

ChurchTrac's online giving is paid through the church's own Stripe account, so the app reads it there.

1. Sign in at dashboard.stripe.com, out of test mode. Open **Developers → API keys** and press
   **Create secret key** (in some accounts, **Create restricted key**).
2. Name it "Church app" and choose **custom permissions**, never full access. Set **Charges**,
   **Customers** and **Balance transactions** (also shown as "Balance transaction sources") to
   **Read**. Leave everything else at **None**.
3. The key starts with `rk_live_`, and Stripe shows it only once. On the server:

   ```bash
   cd /opt/GraceCovenantApp && sudo bash deploy/selfhost/set-secret.sh /opt/supabase-project STRIPE_RESTRICTED_KEY
   ```

   and paste the key when it asks. Ordinary `sk_` keys are refused, since those can move money.

Past gifts come in first, without alerts, over the next runs (every ten minutes). After that, new
ones come within ten minutes. If there's no button to create a restricted key, the Stripe account is
probably managed by ChurchTrac: ask them, or put gifts in by hand.

### 3. The bank and cards by themselves, through Plaid

[Plaid](https://plaid.com) is the service most budgeting apps use to connect to banks and American
Express. You sign in on Plaid's or the bank's own page; the app never sees the password.

1. Make an account at dashboard.plaid.com for the church. Teams made since April 15, 2026 can use the
   free **Trial plan**: real banks, **Transactions** included, up to 10 linked sign-ins ever
   (unlinking doesn't give one back). Beyond that it needs paid Production access, with a monthly
   charge for each linked sign-in; the dashboard shows the price before you agree.
2. Copy the client ID and the secret. On the server, run the same command three times, ending in
   `PLAID_CLIENT_ID`, then `PLAID_SECRET`, then `PLAID_ENV` (type `production`).
3. In the app: **Accounts & connections → Link a bank or card → Open the sign-in page**. When the
   page says you're done, come back and press **I've finished**.

To try it first with a pretend bank, use the *Sandbox* secret and `PLAID_ENV` = `sandbox` (sign in
as `user_good` / `pass_good`). Unlink the pretend bank, and delete its account in the app, before
changing to production.

An account added by hand joins its linked one if the last four digits match, so nothing is doubled.
Banks sometimes ask to sign in again; the page then shows **Sign in**.

## For whoever maintains it

- `supabase/migrations/20261226000000_finances.sql`: the `deacon` role; the `finance` and `budget`
  permissions, which `can()` gives to the pastor and to roles only; `guard_money_role`; the
  `finance_*` tables; the private storage bucket `finance`; matching (`finance_match`), totals
  (`finance_summary`) and alerts (`take_finance_alerts`).
- `supabase/functions/finance`: the only code that talks to Stripe and Plaid. Runs every ten
  minutes; the bank is checked hourly. Plaid's access tokens are encrypted with `FINANCE_KEY`
  (made by `install-app.sh`, kept in `.env.functions`); if that key is lost, link the banks again.
- `src/lib/finance`, `src/components/finance`, `src/app/finance`.
- `finance_transactions.amount`: positive is money in, negative is money out, for cards too.
- Tests: `npm run test:db` (finances).
- Backups include the tables. Invoice files are in storage, with the photos and recordings.
