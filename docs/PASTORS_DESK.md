# Pastor's Desk

A page for the pastor's day: whom to pray for, the prayer requests that have come in, where
the sermon is in the week, and anything to remember. It is under **More → Administration →
Pastor's Desk**, and on the Home tab for pastors. Only members with the **pastor** role can
see it, and everything on it is private to that pastor.

The prayer meeting and Lord's Day plans are under **Services** (docs/SERVICES.md); the Desk shows
the services of the coming week.

## Not a machine

The fear with a tool like this is that prayer and preparation turn into a checklist. So:

- **One note a morning, not a stream of alarms.** The only other notifications are reminders
  you set with a time, and (on a computer) new prayer requests.
- **Suggestions, not deadlines.** Nothing counts missed days, nothing is marked overdue, and
  there are no streaks or scores. Each day only shows that day. If you fall behind the
  sermon week, it says nothing. If you are ahead, it says so, and suggests going deeper or
  resting.
- **Grace when time is short.** Two days before Sunday with less than half the preparation
  done, it offers the Workshop's quick mode: the steps the workbook says never to skip.
- **A day off, and a pause.** Choose a weekday with no nudges at all. Pause everything for a
  holiday, an illness or a week that needs to be different.
- **Every part can be changed or turned off.** You can turn off the sermon week and keep only
  prayer, or the other way round. The subjects and the week are yours to rewrite.
- **Prayer comes first on the page,** with one of Paul's prayers for the churches to pray for
  the congregation.

## What's on it

- **Today.**
  - Paul's prayer for the day.
  - The day's subjects.
  - Anyone on your list every day.
  - The day's families.
  - Prayer requests.
  - The sermon this week.
  - Reminders.
  - On a computer the page has two columns: prayer on the left, the sermon and reminders on the
    right.
- **Congregation.** Your own list of the people you shepherd. They don't need to use the
  app.
  - **Add a family**: the head of the household, his wife and their children (with birthdays),
    in the church directory ([DIRECTORY.md](DIRECTORY.md)) and on your list at once. Or add one
    person, families already in the directory (**From the directory**), paste a whole list
    ("Add several at once", one per line; anything after a colon is kept as the household), or
    add members who use the app.
  - **Spread across the week.** Each person or family is prayed for on one weekday. New
    people go to the day with the fewest. **Spread everyone evenly** divides the whole list
    alphabetically across your prayer days (Monday to Saturday unless you change it).
  - **Their page** has:
    - private notes;
    - **the family**: who is in it, from the church directory, with **Edit the family**. A
      person added with a typed household ("Tom and Anne; Ben, Lucy") has **Make a family record**,
      which fills in the head, wife and children for you to check, or **Link to a family in the
      directory**;
    - their day;
    - **every day for a while** (a week, two weeks, a month or until you stop it), for an
      illness or a loss;
    - reminders to check on them;
    - a link to their app account, so their prayer requests show with them.
  - **The tick** beside a name records that you prayed for them today. It only shows on their
    page as "last prayed for", and nothing counts it.
- **Prayer requests** come in by themselves.
  - Requests from the last two weeks show every day, with **New** on those since your last
    visit.
  - Older open requests come up once a week. That is on the day of the person who asked, if
    they're on your list, or otherwise on a day of their own.
  - From a request you can set a reminder to check on it, mark it answered, or add the person
    to your list.
- **Reminders.** Things to do and people to check on.
  - A reminder with a time sends a notification then. One without a time is mentioned in that
    morning's note.
  - They can repeat every week or month.
  - Ticking a repeating reminder moves it to its next day.
- **The sermon week.** Each weekday suggests part of the workbook. This is the default:

  | Day | Suggestion |
  |---|---|
  | Monday | Pray for the text, settle it and read it (Steps 1–3) |
  | Tuesday | Observation, meaning and thrust (Steps 4–6) |
  | Wednesday | Doctrine (Steps 7–10) |
  | Thursday | Shape (Steps 11–13) |
  | Friday | Application and Christ (Steps 14–17) |
  | Saturday | Introduction and notes (Steps 18–19) |
  | Sunday | Preach (Step 20) |

  - Preparations dated within the coming week are shown with their steps for the day.
  - If none is dated, the page says there's no text yet, and **I have the text** starts a
    preparation dated for Sunday.
- **Rhythm & notifications.** The morning note and its time, the day off, pausing, prayer days,
  each day's subjects, and the sermon week (each day's words and steps).

## Notifications

Each phone or computer chooses for itself (**Send notes to this phone / computer**), so you
can have them on one device and not another.

- **Phones.** The next two weeks of morning notes, and reminders with a time, are scheduled on
  the phone. They arrive with the app closed. They are rescheduled whenever something changes
  and whenever the app opens. New prayer requests come by push from the church server, as
  before.
- **The Windows app.** It checks every half minute and shows Windows notifications for the
  morning note, timed reminders and new prayer requests.
  - Turn on **Keep running in the background** to have them with the window closed. Closing
    the window then leaves the app in the tray by the clock, and it starts (hidden) when you
    sign in to Windows. Right-click the tray icon to quit.
  - Use the installer rather than the portable .exe for this. Windows only shows notifications
    from installed apps.
- **A browser.** Notifications arrive only while the app is open in a tab.

## Privacy and sync

- Everything is in the `pastoral_items` table (`supabase/migrations/…_pastors_desk.sql`): people,
  notes, reminders and the rhythm.
- Row-level security lets only their owner read or change them, and only while the owner is a
  pastor. Admins and other pastors cannot see them.
- Like notes and preparations, they're saved on the device first and synced when online.
  Newest edit wins.
- Prayer requests themselves stay where they were (`prayer_requests`). The Desk only reads
  them.
- On a self-hosted server, run `install-app.sh` again to add the table
  (`docs/SELF_HOSTING.md`).
