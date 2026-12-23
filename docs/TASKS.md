# Tasks

**More → Administration → Tasks** (also on the Pastor's Desk and the admin dashboard). To-do lists
for the pastor and admins, who can also give a task to any approved member. Members don't have
to-do lists of their own: they see **Tasks** (under More, and on Home) only once they've been
given one.

## Adding a task

Type it at the top, choose a list and press **Add**. For anything more, press **Date, reminders,
give to someone**:

- **List**: Church, Sermon, Home, or **New list** with a name of your own. A list lasts as long as
  a task is in it.
- **Who it's for**: you, or a member. They're notified, and you're told when they check it off.
- **Due**: a day, or no date.
- **Reminders**: one, several or none (7 days, 3 days, 1 day before, on the day, or any number of
  days), at 8 AM, noon, 5 PM or 7 PM. A task with a date starts with one, that morning.
- **Repeat**: daily, weekly or monthly. Checking it off moves it to its next day.

## The page

- **To do**: yours, and those given to you, sorted into Late, Today, Coming up and No date.
- **For others**: what you've given to others and isn't done.
- **Done**: the last two months. Tap the circle to put one back.

Home shows what's due today or late, and anything someone has given you.

## Who can see what

- A task is private to whoever made it and whoever it was given to. Other admins can't see it.
- The person it was given to can check it off, and nothing else. Only its maker can change or
  delete it.
- Deleting an account deletes the tasks that person made. One given to them goes back to its maker.

## Tasks and the Pastor's Desk reminders

The Pastor's Desk keeps its own **Reminders**: those are for people and prayer requests, and join
the morning note. Tasks are for work to be done, and can be given to others.

## Server

- `supabase/migrations/20261225000000_tasks_and_reminders.sql`: the `tasks` table and its rules,
  and `task_done()`.
- `notify` sends "A task from…" and "… finished a task"; `reminders` sends the reminders
  (docs/SERVING.md).
