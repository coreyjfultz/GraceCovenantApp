# The prayer closet

> "But thou, when thou prayest, enter into thy closet, and when thou hast shut thy door, pray to
> thy Father which is in secret; and thy Father which seeth in secret shall reward thee openly."
> Matthew 6:6

Every member's own private place to pray: **More → Prayer closet**, the **Prayer closet** card on
Home, or **My prayer closet** on the Prayer Requests page. It is for members what the Pastor's
Desk is for the pastor.

## Private

Only the member can read what is in their prayer closet: not the pastor, not the admins. It is
saved on the device first, so it works offline, and synced to the member's own account, so it is
on their other devices too (`prayer_items`, protected like personal notes and Bible studies).

Someone who hasn't signed in can still use it. It stays on that device, and joins their account
when they sign in.

## Today

- **Today's prayer list**: everyone and everything on the list for today. Tap the circle when you
  have prayed; the list counts down, and says *Amen* when it is done.
- **Reminders** due today.
- **A way to pray** (can be turned off in Settings): adoration, confession, thanksgiving and
  supplication, each with a verse, and a psalm to pray each day, going through all 150 in turn.
- **Add** someone or something straight from Today, and **Write in my journal**.

## My prayer list

Each entry has:

- **Who or what**: "Mom's surgery", "Uncle Jim's salvation", "Missionaries in Peru".
- **Kind**: Family, Friends, The church, The lost, Missions, Our nation, Myself, Work, Other.
- **Days**: every day, certain weekdays, or not on a day. With a long list, put each name on one or
  two days so the whole list is prayed through each week.
- **What to pray for**: what is going on, what to ask, a verse to pray.
- **Reminders** for a day that matters (a surgery, an interview), at a time if wanted.
- **God answered**: write how, if you like, and it moves to **Answered prayers**, a record of His
  faithfulness. You can also write it in the journal at the same time.

The list can be seen by day or by kind, and searched.

### A suggested week

An empty list (and Today, when nothing is on the list) offers **Start with a suggested week**:
eleven subjects, one or two for each weekday, in the same rhythm as the pastor's week on the
Pastor's Desk. Monday: my own soul and household, the pastor, elders and deacons. Tuesday:
missionaries. Wednesday: the sick, the grieving and the shut-in. Thursday: those in authority.
Friday: other churches nearby, the persecuted church. Saturday: the children and young people,
tomorrow's worship and the preacher. Sunday: those who will hear the Word, visitors and seekers.
Each comes with a verse to pray. They are ordinary entries: change a day, add to the note, or
remove any. Once the list has things on it, **Add the suggested week** at the bottom adds whichever
of them aren't on it yet. The subjects are `SUGGESTED_WEEK` in `src/lib/closet/types.ts`.

### From the church prayer list, and requests kept to yourself

- On the church prayer list (and **My requests**), **Add to my prayer list** puts a request on
  your own list, with its words and who asked. You can then give it days and notes.
- When writing a prayer request, **Only me** keeps it in your prayer closet. It isn't sent to
  anyone, not even the pastor.

## Journal

Date, an optional title, the entry and an optional passage (with **Open** to read it in the
Bible). Entries are listed by month and can be searched. They save as you write. An entry left
empty is removed.

## Reminders

**Reminders** on Today: once, daily, weekly or monthly. With a time, a notification comes then;
without one, it shows on Today that day. Reminders made from an entry open that entry.

## Settings

- **Remind me to pray**: a notification at the time set aside each day, on the days chosen.
- **Name who is on today's list**: off by default, so the notification shows only how many
  ("5 on today's prayer list"). Nothing private shows on a locked phone unless you choose.
- **Show a way to pray** on Today.

On a phone the notifications are scheduled on the phone itself, two weeks ahead, and nothing about
them goes to the church's server. In a browser or the Windows app they come while the app is open.
Each device has its own notifications.

## Setting it up on the server

Update the server as usual. It adds the table (`20261211000000_prayer_closet.sql`):

```bash
cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project
```

Until then the prayer closet works and is kept on each device; it syncs once the server is updated.
