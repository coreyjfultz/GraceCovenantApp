# Roles, custom roles and guests

Everyone signed in to the app is one of these:

| | Who | Sees and does |
|---|---|---|
| **Guest** | Someone using the app who isn't a member of the church | The free features: the Bible, audio Bible, library, devotionals, hymnal, sermons, events, calendar, their own notes, studies and prayer closet (synced across their devices). **Not** the directory, messages, the prayer list, sending prayer requests, serving or event sign-ups. |
| **Waiting for approval** | A new account that said it belongs to the church | The same as a guest, until an admin approves it. |
| **Member** | Approved by an admin | Everything for members: directory, messages, groups, prayer requests, serving, sign-ups. Plus whatever their **custom roles** allow. |
| **Deacon** | Given by an admin | The same as an admin. |
| **Admin** | Given by an admin | Every admin job, and approving members and giving roles. |
| **Pastor** | Given by the pastor | Everything an admin does, plus the prayer inbox (every request, including private ones), the Pastor's Desk, Services, the Sermon Workshop and the church's [finances](FINANCES.md). |

**The church's money is separate.** Being an admin or a deacon doesn't show it. Only pastors see it,
and anyone a pastor gives the **Treasurer** role (or another role that shows the money).

## Guests

- **Signing up as a guest:** on **Create account**, choose **I am: A guest**. Guests don't wait
  for approval; the app is theirs to use straight away. With Google, Microsoft or Apple, the same
  choice applies.
- **Already waiting for approval and not a member?** The "Waiting for approval" message has
  **Not a member? Use the app as a guest**.
- **A guest who belongs to the church** taps **Ask to become a member** (on any members-only page,
  or in My Profile). They then wait for approval like any new member, and admins get the usual
  "new member waiting" notification.
- **Admins** see guests in their own list on **Members**, with **Make a member**. A new account
  waiting for approval can be made a guest (**Not a member: guest**), and a member can be made a
  guest (they lose their custom roles).
- **A duplicate or mistaken account** that is waiting for approval has **Delete** beside it on
  **Members**. Check the email and sign-up date first. Only a waiting account can be deleted this
  way; anyone can delete their own in My Profile.

Guests never appear in the directory, can't be messaged, and can't see anyone's prayer requests.
This is enforced by the server's security rules, not only by the app: a guest is never counted as
approved, whatever else changes.

## Custom roles

A custom role lets a member do some admin jobs without being an admin. For example, someone who
uploads the sermon each week, or the sound team running the livestream.

1. **More → Roles** (admins): **New role**, give it a name ("Sermon uploader", "Livestream team")
   and switch on what it allows.
2. **More → Admin dashboard → Members**: under a member, tap the role to give it (tap again to
   take it away). A member can have several roles.

What a role can allow:

| Permission | Lets them |
|---|---|
| **Sermons** | Post and change sermons and outlines, upload sermon audio |
| **Events** | Add and change events, see who signed up |
| **Serving & supplies** | The serving schedule, needs to serve, supply needs |
| **Resources** | The links on the Resources page |
| **Live streaming** | More → Live streaming: OBS settings, the platforms, showing Watch live to everyone |
| **Church directory** | The families: heads of households, wives, children, addresses, birthdays ([DIRECTORY.md](DIRECTORY.md)) |
| **Attendance** | Take attendance at services and see the records; sees the directory's names to do it |
| **Finances (treasurer)** | All of [Finances](FINANCES.md): transactions, invoices, budget and who gave what. Only a pastor can make or give a role with this |
| **See the budget** | Only the budget page, with no transactions or givers. Also only from a pastor |

People with a role see **Your jobs** on the More tab, with a link to each. Nothing else changes for
them: they still can't read private prayer requests, approve members, or give roles. Only approved
members get anything from a role; for a guest, or someone whose approval is removed, it does
nothing. Deleting a role takes it away from everyone who had it.

Changing who is an admin or pastor works as before (Members). Only the pastor can make someone
pastor, and the church always keeps one.

## For whoever maintains it

- `supabase/migrations/20261218000000_roles_and_guests.sql`: the `guest` role; `is_approved()`
  is never true for a guest; `guard_profile_update()` allows only the two changes a person may make
  to themselves (waiting → guest, guest → waiting); `custom_roles` and `member_roles`; `can(permission)`
  (admins, or approved members whose roles allow it) and `my_permissions()`; and the admin-job
  security rules switched from `is_admin()` to `can(…)`.
- Adding a permission: add it to `valid_permissions()` and `my_permissions()` in a new migration,
  to `Permission` in `src/lib/data/types.ts`, and to `PERMISSIONS` in `src/lib/permissions.ts`;
  then use `can('…')` in the security rules and `<Allowed to="…">` / `useSession().can('…')` in
  the app.
- `20261226000000_finances.sql`: the `deacon` role (`is_admin()` includes it); the money permissions,
  which `can()` doesn't give to admins; `guard_money_role` (only a pastor makes, changes, deletes,
  gives or takes a role that shows the money).
- Tests: `npm run test:db` (guests, custom roles).
