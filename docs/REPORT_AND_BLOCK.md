# Report and block

Members can report a message to the pastor and block anyone who troubles them. Apple requires
both in an app where people post things others see (App Store guideline 1.2), and the church's
terms of use (`deploy/website/terms/`) promise them. Nothing about this is in the menus: it shows
only where it's used.

## For members

**Press and hold a message** (in a private chat or a group) for:
- **Copy**.
- **Report message**: choose a reason (unkind or abusive; sexual or inappropriate; spam, selling or
  a scam; something else). The pastor and administrators are told. Afterwards the app offers to
  block the sender too.
- **Block [name]**.

Your own messages offer only Copy.

**In a private chat**, the **⋯** button at the top right also blocks or unblocks the other person.

**Blocking someone:**
- You don't see what they write, in any chat, and their messages don't notify you.
- Neither of you can write in your private chat.
- In a group you both stay members; only their messages are hidden from you.
- They aren't told.

**Unblock** in the private chat (the bar at the bottom, or **⋯**), or on **My Profile**. The
**Blocked** list appears there only when you've blocked someone.

## For the pastor and administrators

A report sends a notification: "A message was reported". Tapping it opens **Reported Messages**.
While a report is open, a **"1 reported message"** row also shows at the top of **More**, with a
badge on the tab. Both disappear once every report is settled. There's no menu entry for this
page.

Each report shows the message (a copy, kept even if the message is later deleted), who sent it,
where and when, and who reported it and why. For each one:
- **Remove the message**: deletes it for everyone, private chats included, and closes the report.
- **Leave it**: closes the report and keeps the message.
- **Remove [name]'s access**: takes away their approval, as in Members. They no longer see
  messages, the directory or the prayer list. Approve them again in Members if needed.

The sender isn't told about the report. The terms promise that the church looks at each report
within a day.

## On the server

`supabase/migrations/20261215000000_report_and_block.sql` adds:
- the blocks and reports tables;
- the reading rule that hides blocked people's messages;
- the check that stops private messages between blocked people;
- the functions `report_message`, `open_reports` and `settle_report`.

`deploy/selfhost/install-app.sh` adds the notification hook for reports. Update the server the
usual way (`git pull`, then `install-app.sh`) **before** members get the app version that has
this, or reporting will say it failed.
