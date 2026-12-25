# Church directory and attendance

Two tools for the pastor and administrators: a directory of the church's families, and an
attendance tracker that marks people from it.

## Who sees it

- **The pastor and administrators** see and change everything.
- **A member given a role** (More → Roles) with **Church directory** keeps the families; with
  **Attendance** takes attendance, which shows the directory's names (and lets them put visitors
  in it, as visitors only).
- **Other members and guests** see none of it. The server's security rules enforce this, not just
  the app.
- The pastor's **prayer notes stay private** in the Pastor's Desk. The directory holds only the
  family's facts, and its own notes field is seen by everyone who keeps the directory.

## The directory

**More → Church directory** (also on the Admin dashboard and the Pastor's Desk).

- Each **family** has a name ("The Reed family", or "Margaret Ellis" for someone living alone),
  an address, a home phone, an email and notes.
- **In the household**: each person has a place in the family: **Head of household**, **Wife**
  (or **Husband**), **Son**, **Daughter**, **Child**, or **Other** (a grandmother living with
  them, a lodger). Choosing a new head makes the old one "Other".
- For each person: first and last name, **birthday** (shows their age, and puts them in the
  month's birthdays at the top of the directory), whether they are a **member**, a **regular
  attender** or a **visitor**, a mobile number and email, and a link to their app account.
- **Moved out or died** keeps someone with the family's history but off the attendance list.
  **Moved away** does the same for a whole family.
- Press **Save changes** (or **Save** at the top) when you're done; nothing is saved until then.
  Anyone left without a first name is left out.
- The list is in surname order, with a search over names, addresses and phone numbers. Families
  who are all visitors are listed apart.

### From the Pastor's Desk

- **Congregation → Add a family** puts the family in the directory and on the prayer list at once.
- **From the directory** adds families already there.
- On someone already on the list, **Make a family record** turns what was typed
  ("Tom and Anne; Ben, Lucy") into a family to check and save, and links them. **Link to a family
  in the directory** links one that's already there.
- A linked family's names on the prayer list follow the directory, whoever changes it.

## Attendance

**More → Attendance**.

1. **Take attendance**: choose the service (**Lord's Day morning**, **Lord's Day evening**,
   **Wednesday evening**, **Prayer meeting**, or **Other** with a name, like "Christmas Eve") and the day. It guesses
   the service from the time (Sunday before 3 pm is the morning; Wednesday is Wednesday evening).
   Taking attendance again for the same service opens the same record.
2. Tap each name to mark them present, or **All here** for a whole family. Each tap is saved at
   once; the count at the top shows present, visitors and the total.
3. **Visitors**: count visitors not in the directory with − and +, and note names if given.
   **Put visitors in the directory** adds a visiting family as visitors and marks them present.
4. **Counted in the room** (if someone counted heads) and **Notes** save as you type.

The Attendance page also shows:

- **Lord's Day mornings**: the average over the last four weeks, beside the four before.
- **Not seen the last three Lord's Days**: members and regular attenders absent from the last
  three morning services recorded, with the last day they were at any service. A call or a visit
  may be welcome.
- **Recent services**, each with its count.

A family's page in the directory shows how each person has been coming: how many of the last
eight Lord's Day mornings, and when they were last there.

## For whoever maintains it

- `supabase/migrations/20261222000000_directory_and_attendance.sql`: `households`,
  `household_members`, `attendance_services` (one per date, kind and title;
  Wednesday evening is kind `other` with that title), `attendance_marks`
  (who was present), the `directory` and `attendance` permissions, and their security rules.
  Run `deploy/selfhost/install-app.sh` on the server to apply it.
- App: `src/lib/directory.ts` (names, order, ages, the attendance figures), `src/app/directory/`,
  `src/app/attendance/`, and the Pastor's Desk pages in `src/app/pastor/people/`. A prayer-list
  entry links to its family by `household_id` (kept in the pastor's private, synced store).
- Tests: `npm run test:db` (who may see and change families and attendance).
