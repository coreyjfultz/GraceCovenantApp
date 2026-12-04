# Sermon Workshop: plan for a sermon preparation tool in the app

A draft for review, not yet built. It turns the 20 steps of the *Reformed Sermon Preparation
Workbook* (`workbook.pdf` in this folder) into a pastor's tool inside the Grace Covenant app.

## Why build it inside this app

Most of the research tools a preparation needs are already here and work offline:

| Already in the app | Used by step |
|---|---|
| KJV Bible reader; NASB 1995 once licensed | 2–5 |
| **Study → Commentary**: Henry, Poole, Calvin, Gill, verse by verse, side by side | 5, 11 |
| **Study → Words**: Strong's Hebrew/Greek, definitions, every occurrence | 4, 5 |
| **Study → Cross-refs**: *Treasury of Scripture Knowledge* | 8 |
| **Study → More**: where the 1689, Westminster, Heidelberg and catechisms cite a verse | 8 |
| Nave's topical index | 7, 8 |
| Library of 300+ books: Spurgeon's sermons and *Lectures*, Watson, Flavel, Manton, Owen, Perkins, Sibbes, Berkhof, Hodge, Dagg, Boyce… | 8, 11, App. B |
| Devotionals indexed by verse (Spurgeon, Jay, Hawker) | 9 |
| Notes that sync, work offline and link to verses and book paragraphs | all |
| Sermon outlines the pastor posts for members to take notes under | 19 |
| Pastor and admin roles | access |

The Workshop is mostly a **guided notebook** that sits on top of these tools and keeps one
sermon's work together.

## How it would work

**One "preparation" per sermon.** Start one from a passage (e.g. Romans 8:28, unit 8:14–39).
It holds 20 steps in 5 phases:

1. **Text**: Steps 1–6 (preacher, text, context, observation, meaning, thrust)
2. **Doctrine**: Steps 7–10 (doctrine, testing, meditation, burden/proposition/aim)
3. **Shape**: Steps 11–13 (questions, divisions, four-direction development)
4. **Application**: Steps 14–18 (uses, hearers, Christ, illustration, introduction and climax)
5. **Pulpit**: Steps 19–20 (notes, review)

**Each step screen has three parts:**
- *Guidance*: the workbook's principle and procedure, folded away once you know it.
- *Your work*: the same prompts as the printed worksheet, as text fields.
- *Tools*: the research panel suited to that step (see below), opened beside your notes on a tablet or computer, or as a sheet on a phone.

**Paper first, as you work now.** Each step can be marked:
**Not started · In progress · Done · Done on paper · Skipped.**
- *Done on paper*: optionally photograph the notebook page and attach it to the step. The photo is kept with the sermon. Turning handwriting into searchable text could come later.
- *Quick mode* shows only the steps the workbook says never to skip (Appendix D, "When time collapses"). The rest stay one tap away.

**Clip anything into the sermon.** While reading a commentary, a library book, a confession or a
sermon, tap a paragraph → **Add to sermon prep** → choose the step. The quote keeps its source and
a link back to the exact paragraph. This extends the paragraph notes the app already has.

**Compile.** One button builds the whole preparation into a single document: your notes,
clips and photos, in step order. You can print it, export it as a PDF, or send the outline
straight to the existing **Sermons → Outline** so members can follow along and take notes.

## Tools by step

| Step | Tool panel |
|---|---|
| 3 Context | Read the whole chapter; mark the preaching unit; a context-sweep table (verses → function) |
| 4 Observe | The verse word by word with Strong's; tap words to add observations; the six lenses as tags |
| 5–6 Meaning, thrust | "Rules out" list; three candidate thrusts with a pick |
| 7 Doctrine | Broad / narrow / precise candidates; doctrinal categories |
| 8 Testing | The seven tests as a checklist. **Confession panel**: every 1689, Westminster, Heidelberg and catechism paragraph that cites the text, plus topical search of Berkhof, Hodge, Dagg and Boyce. **Cross-refs** from the TSK |
| 9 Meditation | The six directions; devotionals written on the verse |
| 10 Burden, proposition, aim | Three fields and the aim test |
| 11 Interrogate | Question list by type. **Commentaries** side by side, optionally hidden until you've written your own questions (the workbook's discipline, as a setting) |
| 12–13 Divisions | Outline builder; each point gets Biblical / Doctrinal / Experiential / Practical boxes |
| 14 Uses | The six-use grid (instruction … trial) under each point |
| 15 Hearers | The Perkins conditions matrix, with circumstances as a second layer |
| 16 Christ | The four paths; a law word and a gospel word |
| 17 Illustration | The four tests; your saved illustrations from past sermons, searchable |
| 19 Notes | Auto-built one-page skeleton you can edit; **post as the Sunday outline** |
| 20 Review | Review questions, kept with the sermon so later preparations can see them |
| App. B | **Sermons on this text**: Spurgeon, Manton, Owen, Whitefield, Davies, Edwards and others from the library. Optionally hidden until your outline exists |

## What is new work

1. **A sermons-by-text index.** The library has the sermons but no index of which verse each one preaches. A content script, like the existing citation index, would read each sermon's text line ("Romans 8:28") and record it. This makes "Sermons on this text" possible across Spurgeon's six volumes, Manton, Owen and the rest.
2. **The Workshop screens and data.** A preparation record with each step's status, fields, clips and photos. It would sync like notes do, with photos in storage, and be private to the pastor (and any other preacher you allow).
3. **Compile and export**: print and PDF, plus handing off to the existing outline feature.
4. **Optional later**: turning handwriting in photos into text; a "series" view; reusing past illustrations and reviews.

## Limits to know about

- Lloyd-Jones and Beeke are under copyright. The app can cite them and show the workbook's paraphrases, but not reproduce their books. The public-domain authors (Spurgeon, Perkins, Watson, Flavel, the confessions) can be quoted in full.
- NASB 1995 needs the Lockman licence already described in `docs/NASB.md`. Until then, the Workshop uses the KJV and shows the textual notes from the workbook.
- Modern commentaries (beyond the public-domain ones above) would need licences.

## Questions to settle before building

1. Who will use it: only you, or also elders and other men who preach?
2. Where will you mostly prepare: phone, tablet or computer? (This decides whether tools open side by side.)
3. For handwritten pages, is a photo attached to the step enough, or do you want the handwriting turned into text?
4. Should the commentary and sermon "lock" (hidden until you've done your own work) be on by default?
