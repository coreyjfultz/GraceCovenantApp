# The same on every device

A member who signs in on the phone, the Windows app and the web app finds the same things on
each:

| Kept in step | How |
|---|---|
| Notes, Bible studies, the prayer closet | Their own sync (docs/NOTES.md, docs/STUDY.md, docs/PRAYER_CLOSET.md) |
| The reading plan's check marks | This page |
| Bible highlights and bookmarks, and words highlighted in books and devotionals | This page |
| Where they were reading in the Bible | This page |
| How far they are in each library book | This page |
| Translation, the devotional on Home, verse numbers, paragraphs, the hymnal's accompaniment | This page |
| Messages, prayer requests, events, serving | Kept on the server already |

Text size, colours and the daily reminder stay with each device. A phone and a computer want
different sizes, and a reminder belongs on the device that rings.

## How it works

Everything is saved on the device first, as before, so the app works offline. When signed in, the
app sends each change to the member's account in the background (the `member_state` table, one row
per thing, readable only by that member). It brings in changes from their other devices:

- when the app opens or someone signs in;
- when the app comes back to the front (or the browser window or Windows app is clicked back into);
- every five minutes while it stays open.

The first time an account is used on a device, whatever is already on the device (for example
readings ticked before signing in) is combined with what the account has.

When the same thing changed on two devices before either could sync, each device's own changes are
kept: a reading ticked on the phone and another unticked on the computer both stand. For a library
book read on both, the later place wins. Where they were reading in the Bible follows the device in
hand.

Deleting the account deletes all of it.

## On the server

The table comes with the usual server update (`20261216000000_member_state.sql`):

```bash
cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project
```

Until the server is updated, the app keeps everything on each device, as before, and syncs once it
is.
