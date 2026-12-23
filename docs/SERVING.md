# Serving and supplies

**More → Serve** (also on Home's shortcuts). It has three tabs:

- **Serve**: the needs, grouped by week, with a filter for each ministry. A member taps
  **I'll serve** to sign up, or **Cancel** to take their name off. Each need shows how many
  people it still needs and who has signed up.
- **My schedule**: everything the member is on.
  - Requests from an admin come first, with **Yes, I'll be there** and **I can't make it**.
  - Then what's coming up.
  - Then the supplies they've promised to bring.
  - The tab shows the number of requests still waiting for an answer.
- **Supplies**: things the church needs given, like paper towels, coffee or communion cups.
  - Each shows how many are promised and how many are still needed.
  - A member taps **I'll bring some**, picks how many, and can add a note. They can change or
    cancel it until it's marked received.
  - There's also a **Give online** link for people who'd rather give money.

Home shows a card when someone has been asked to serve, or is serving in the next week. On a
phone, they're also reminded before each date, at the times chosen for it (see **Reminders**).
**My schedule** lists the reminders still to come.

## For admins and pastors

### Serving schedule (Admin → Serving schedule)

The dashboard shows:

- the next 2, 4 or 8 weeks, or everything, with a filter for each ministry;
- counts of needs, open spots, people who haven't answered, and people who can't make it;
- **Needs attention**: anything in the next 7 days that isn't filled, and everyone who said
  they can't make it;
- each day's needs, with who is serving. The icons mean:
  - ✓ serving
  - ? asked, no answer yet
  - ✗ can't make it
- **Copy the schedule**: puts the schedule into text you can paste into the bulletin, an email
  or a group message.

Tap a need to manage it.

### Adding a need

Fill in:

- the name, ministry, place, number of people needed and details;
- the first date and the time;
- **Repeat**: Once, Weekly, Every 2 weeks or Monthly, and how many times (up to 52). For
  example, "Nursery, weekly, 26 times" adds six months of Sundays in one step. To go further
  later, add more the same way.

### Reminders

Each need has its own reminders. Choose one, several or none: **2 weeks**, **7 days**,
**3 days**, **1 day** or **2 hours** before, or **Other** for any number of days (up to eight
reminders). The "days before" ones go out at the time you pick (8 AM, noon, 5 PM or 7 PM). A new
need starts with one reminder, 1 day before at 7 PM. Needs added before version 0.6.38 have the
same.

- Everyone serving gets them: "You're serving in 3 days".
- Someone who was asked and hasn't answered gets "Can you serve in 3 days?".
- Someone who said they can't make it gets nothing, nor do names written in.
- A person who signs up late gets only the reminders still to come.
- If you move the date, the reminders follow it.

Events with sign-ups have the same choices (**Admin → Add an event**), for everyone signed up.

Reminders are phone notifications. On the web and Windows there's no pop-up: the date shows on
Home and under **My schedule**.

### Managing a need

- **Put someone on**: pick a member. They're *asked*: the request shows on their schedule and
  on Home until they answer. If they say they can't make it, the need shows as open again and
  you'll see it under **Needs attention**.
- **Write in a name**: for someone without the app. They count toward the spots.
- **Take someone off** with ✕.
- **Also change the later dates**: for a repeating need. It applies the name, ministry, place,
  details, number of people and reminders to this date and every later one. Each date keeps its own
  people.
- **Delete this date**, or **Delete this and later dates**.

### Supply needs (Admin → Add a supply need)

Fill in:

- what's needed;
- how many and of what (optional);
- needed by (optional);
- ministry and details.

The need's page lists who is bringing what.

- Tap the circle when something comes in, to mark it received.
- Take a promise off with ✕.
- Turn on **Closed** to take the need off the members' list while keeping its history. Closed
  needs are listed under **Add a supply need**.

## Who can see what

- Approved members see the needs and who is serving, so people know who they're serving with.
- They see the supply needs and who is bringing what.
- Only admins and pastors can add, change or delete needs, put people on, or mark supplies
  received.
- Members change only their own sign-ups and promises.

## Notifications

When an admin puts someone on, the server's `notify` function also sends a push notification
("You're on the serving schedule"). This needs push notifications to be set up, which needs an
Expo (EAS) project ID in `app.json`. Until then, the request shows in the app: the
**My schedule** count and the Home card.

Reminders are sent by the server's `reminders` function, which runs every ten minutes, so they
arrive even if the app hasn't been opened. A phone the server can't notify sets the same reminders
itself the next time the app is opened (`src/lib/serveAlerts.tsx`). If the server is off at the
time, a reminder still goes out up to three hours late; after that it's left out.

The time in these notifications uses `CHURCH_TIMEZONE` from the functions' environment. If it
isn't set, it uses America/Indiana/Indianapolis.

## Server

- The migration is `supabase/migrations/20261212000000_serving_and_supplies.sql`. It adds:
  - series, location and written-in names on needs;
  - a status on sign-ups;
  - `answer_serving()`;
  - the `supply_needs` and `supply_pledges` tables.
- Reminders: `supabase/migrations/20261225000000_tasks_and_reminders.sql` (`reminders` and
  `remind_time` on needs and events, `take_due_reminders()`, and `reminder_sends`, which keeps
  each from going out twice).
- `deploy/selfhost/install-app.sh` applies the migrations, adds the notification trigger and
  schedules the reminders.
