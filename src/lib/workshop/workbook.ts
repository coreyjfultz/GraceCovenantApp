/**
 * The 20 steps of the Reformed Sermon Preparation Workbook (docs/sermon-workbook/workbook.html),
 * as the Sermon Workshop shows them: each step's guidance, the prompts of its worksheet, the
 * research tools that suit it, and whether it is one of the steps never to skip.
 *
 * Guidance is taken from the workbook (its Romans 8:28 worked examples are in examples.ts); the prompts
 * combine each step's "Your work" with the fuller worksheets (Sheets 1–11).
 */
export type PhaseId = 'text' | 'doctrine' | 'shape' | 'application' | 'pulpit';
export type ToolId = 'text' | 'context' | 'words' | 'xrefs' | 'doctrines' | 'confessions' | 'commentary' | 'sermons' | 'library' | 'devotionals' | 'claude' | 'notes';
export type StepField = { id: string; label: string; lines: number };
export type StepDef = {
  n: number;
  phase: PhaseId;
  title: string;
  sources: string;
  badges: string[];
  guide: { h: string; t: string[] }[];
  fields: StepField[];
  /** One of the steps the workbook says never to skip when time collapses (Appendix D). */
  quick: boolean;
  /** Research tools to open first on this step. */
  tools: ToolId[];
};

export const PHASES: { id: PhaseId; title: string; steps: string }[] = [
  { id: 'text', title: 'Text', steps: 'Steps 1–6: preacher, text, context, observation, meaning, thrust' },
  { id: 'doctrine', title: 'Doctrine', steps: 'Steps 7–10: doctrine, testing, meditation, burden' },
  { id: 'shape', title: 'Shape', steps: 'Steps 11–13: questions, divisions, development' },
  { id: 'application', title: 'Application', steps: 'Steps 14–18: uses, hearers, Christ, illustration, introduction and climax' },
  { id: 'pulpit', title: 'Pulpit', steps: 'Steps 19–20: notes and review' },
];

export const FLOW = 'Meaning → thrust → doctrine → confession → meditation → burden → shape → explanation → uses → discrimination → Christ → delivery';
export const WHEN_TIME_COLLAPSES =
  'Keep the order even if you must shorten the stages: context → thrust → doctrine → burden → natural divisions → explanation and uses → who it is for → Christ → notes. Do not save time by skipping meaning and jumping straight to an outline. Every other step may be done briefly, on paper, or skipped.';

export const STEPS: StepDef[] = [
 {
  "n": 1,
  "phase": "text",
  "title": "Prepare the Preacher",
  "sources": "Spurgeon: \"The Minister's Self-Watch\"; \"The Preacher's Private Prayer.\" Lloyd-Jones: \"The Preparation of the Preacher.\" Beeke: Reformed Preaching, ch. 21, \"Application Starts with the Preacher.\" Baxter, The Reformed Pastor.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Sermon preparation is not merely producing correct material. The man who will address consciences must first stand under the Word himself. All these writers resist a professionalized preaching in which technique outruns holiness, prayer and personal submission to the truth. Baxter's charge to \"take heed to yourselves\" (Acts 20:28) is the Puritan form of the same conviction."
    ]
   },
   {
    "h": "Detailed procedure",
    "t": [
     "• Confess known sin and remove obvious obstacles of the heart: resentment, vanity, fear of man, self-pity, spiritual laziness.",
     "• Ask what the passage exposes in you before deciding what it exposes in the congregation.",
     "• Name your present pastoral temptation: to impress, to avoid offense, to overcorrect, to sound learned, to rush because you are tired.",
     "• Ask what tone the text itself requires: awe, tenderness, warning, consolation, urgency, patience, joy.",
     "• Pray for a heart that matches the doctrine. A preacher can state God's sovereignty accurately while sounding cold to sufferers."
    ]
   }
  ],
  "fields": [
   {
    "id": "self",
    "label": "What is the text saying to me before I preach it to anyone else?",
    "lines": 3
   },
   {
    "id": "tone",
    "label": "What pastoral tone must I carry into this sermon?",
    "lines": 3
   }
  ],
  "quick": false,
  "tools": [
   "text"
  ]
 },
 {
  "n": 2,
  "phase": "text",
  "title": "Pray and Settle the Text",
  "sources": "Spurgeon: \"On the Choice of a Text.\" Lloyd-Jones: \"The Preparation of the Sermon.\"",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Choosing a text is neither random nor mystical. Pray, know your flock, respect the course of your series, and settle on the passage that supplies the truth needed. Once it is settled, stop shopping for a more impressive sermon."
    ]
   },
   {
    "h": "Detailed procedure",
    "t": [
     "• If preaching consecutively, receive the next unit rather than hunting for a favourite theme.",
     "• If choosing freely, ask what portion of Scripture has taken hold of your mind and fits your people's present need.",
     "• Decide the preaching unit. A memorable verse may need its surrounding paragraph to control its meaning.",
     "• State in one sentence why this text, this week, for these people.",
     "• Ask whether the text has enough matter for the length you intend. Do not make a small phrase carry a theology lecture unrelated to its context."
    ]
   }
  ],
  "fields": [
   {
    "id": "why",
    "label": "Why this text now? (Pastoral reason)",
    "lines": 3
   },
   {
    "id": "unit",
    "label": "What is the true preaching unit, and which surrounding verses must govern it?",
    "lines": 3
   }
  ],
  "quick": false,
  "tools": [
   "text",
   "sermons"
  ]
 },
 {
  "n": 3,
  "phase": "text",
  "title": "Read Repeatedly and Establish the Passage Boundaries",
  "sources": "Lloyd-Jones stresses finding the message of the text in its setting. Spurgeon repeatedly warns that the sermon's matter must fit the text.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Before taking the verse apart, hear it as part of a living argument. Repeated reading protects against making one phrase carry a meaning the apostle is not giving it."
    ]
   },
   {
    "h": "A disciplined reading cycle",
    "t": [
     "• Read the verse aloud several times without notes.",
     "• Read the paragraph before and after it.",
     "• Read the whole chapter in one sitting.",
     "• Summarize the argument in your own words without commentary.",
     "• Only then begin marking repeated words, connectives, actors, reasons, promises, qualifications and contrasts."
    ]
   }
  ],
  "fields": [
   {
    "id": "before",
    "label": "Summarize the paragraph before your text.",
    "lines": 2
   },
   {
    "id": "after",
    "label": "Summarize the paragraph after your text.",
    "lines": 2
   },
   {
    "id": "controls",
    "label": "How does the chapter or book control the meaning of your verse?",
    "lines": 3
   }
  ],
  "quick": true,
  "tools": [
   "text",
   "context"
  ]
 },
 {
  "n": 4,
  "phase": "text",
  "title": "Observe Before You Outline",
  "sources": "The observation grid is a workbook tool. Its spirit reflects Spurgeon's insistence on turning the text over carefully before borrowing anyone's arrangement.",
  "badges": [
   "Spurgeon",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Observation collects what is there. Interpretation explains what it means. An outline arranges what you will preach. Mixing up those stages makes a preacher see only what fits the outline he already wants."
    ]
   },
   {
    "h": "Six observation lenses",
    "t": [
     "· Lens — What to mark",
     "· Grammar — Subjects, verbs, objects, modifiers, tense, voice, relationships.",
     "· Logic — Therefore, for, because, but, so that, if, then; grounds and results.",
     "· Theology — What is asserted about God, man, salvation, sin, faith, hope, duty?",
     "· Pastoral — What fear, sin, confusion, wound, hope or temptation is being addressed?",
     "· Rhetoric — Repetition, contrast, climax, certainty, limitation, emphasis.",
     "· Context — How do nearby verses define ambiguous words or rule out possible meanings?"
    ]
   }
  ],
  "fields": [
   {
    "id": "observations",
    "label": "List ten observations without turning them into sermon points yet.",
    "lines": 8
   },
   {
    "id": "keywords",
    "label": "Key words (word, original, Strong's no., note)",
    "lines": 4
   }
  ],
  "quick": false,
  "tools": [
   "words",
   "text"
  ]
 },
 {
  "n": 5,
  "phase": "text",
  "title": "Establish the Original Meaning",
  "sources": "Lloyd-Jones: find what the passage is actually saying in its setting before preaching it. Spurgeon: do not put the text on the rack to make it say your idea. Perkins: give the sense of the text from the text itself, by its context and by comparing Scripture with Scripture (Art of Prophesying, chs. IV–V).",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Ask first: what is the inspired author doing here? A sermon is not faithful merely because every sentence in it is orthodox. The orthodoxy must come from what the passage actually asserts and why."
    ]
   },
   {
    "h": "Procedure",
    "t": [
     "• Write the sentence in plain prose: subject, action, recipients, result, reason.",
     "• Define key terms from the immediate context before reaching for a systematic theology.",
     "• Identify the situation addressed. Is the author correcting, comforting, warning, explaining, commanding, promising?",
     "• Distinguish what the text explicitly says from what it legitimately implies.",
     "• Write a one- or two-sentence \"original meaning\" statement before asking how to preach it today."
    ]
   }
  ],
  "fields": [
   {
    "id": "meaning",
    "label": "Write the original meaning of your text in one or two sentences.",
    "lines": 3
   },
   {
    "id": "rulesOut",
    "label": "What popular or easy interpretation does the context rule out?",
    "lines": 3
   }
  ],
  "quick": true,
  "tools": [
   "words",
   "commentary"
  ]
 },
 {
  "n": 6,
  "phase": "text",
  "title": "Discover the Main Message or Thrust",
  "sources": "Lloyd-Jones insists that a sermon has one message drawn from the text, which governs everything else. The \"thrust sentence\" exercise is a workbook way of practising that discipline.",
  "badges": [
   "Lloyd-Jones",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Why this step matters",
    "t": [
     "A passage can contain many true doctrines, but a sermon needs to know what this passage is principally doing. The main thrust is not merely a topic (\"providence\") but the dominant assertion, made with pastoral force."
    ]
   },
   {
    "h": "How to find it",
    "t": [
     "• Ask: if the first hearers remembered only one assertion, what did the author mean to lodge in their minds?",
     "• Identify the dominant verb or claim, and why it appears at this point in the argument.",
     "• Include the pastoral situation where needed. \"God is sovereign\" may be true but too broad for a text spoken into suffering.",
     "• Remove secondary implications until one controlling assertion remains.",
     "• Test it: does every major clause of the verse support, qualify, explain or apply that assertion?"
    ]
   }
  ],
  "fields": [
   {
    "id": "candidates",
    "label": "Write three candidate thrust sentences.",
    "lines": 4
   },
   {
    "id": "thrust",
    "label": "Final main thrust: which one best explains why the text is here?",
    "lines": 2
   }
  ],
  "quick": true,
  "tools": [
   "text",
   "claude"
  ]
 },
 {
  "n": 7,
  "phase": "doctrine",
  "title": "State the Doctrine of the Text",
  "sources": "Spurgeon demands substantial doctrine that fits the text. Lloyd-Jones insists preaching be theological: find the doctrine and preach it as a message. Beeke insists preaching be doctrinal without stopping at information. Perkins: \"rightly collect\" the doctrines from the text before applying them.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Thrust and doctrine are related but not identical",
    "t": [
     "The thrust states what the author is doing in this passage. The doctrine states the enduring theological truth in that message. It should be broad enough to remain true beyond the first audience, but narrow enough to remain recognizably this text."
    ]
   },
   {
    "h": "Doctrine-collection sequence",
    "t": [
     "• List the explicit theological assertions in the text.",
     "• Use the context to define their scope and purpose.",
     "• Name the theological category only after you have the assertion: providence, calling, sanctification, perseverance, assurance.",
     "• Write a broad, a narrow and a precise candidate.",
     "• Test every major word: can you point back to the text or its controlling context?",
     "• Keep the doctrine in proportion. Do not make a secondary doctrine the headline because it is your favourite."
    ]
   }
  ],
  "fields": [
   {
    "id": "assertions",
    "label": "List the explicit theological assertions.",
    "lines": 3
   },
   {
    "id": "terms",
    "label": "Contextual definition of key terms",
    "lines": 3
   },
   {
    "id": "candidates",
    "label": "Candidate doctrine sentences (broad / narrow / precise)",
    "lines": 3
   },
   {
    "id": "doctrine",
    "label": "Write your doctrine sentence.",
    "lines": 2
   },
   {
    "id": "secondary",
    "label": "Which secondary doctrines must remain secondary?",
    "lines": 2
   }
  ],
  "quick": true,
  "tools": [
   "doctrines",
   "claude"
  ]
 },
 {
  "n": 8,
  "phase": "doctrine",
  "title": "Test the Doctrine by Scripture, Theology and the Confession",
  "sources": "Lloyd-Jones insists theological preaching needs biblical and systematic theology. Spurgeon warns about proportion. Beeke's Reformed framework is explicitly confessional.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Confessional",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "The doctrine must survive seven tests",
    "t": [
     "· 1. Text — Can every major word be shown from the passage?",
     "· 2. Context — Do nearby verses sharpen it rather than contradict it?",
     "· 3. Whole Bible — Does clear Scripture confirm the doctrine?",
     "· 4. Proportion — Have I made an implication more central than the author does?",
     "· 5. Confession — How do our confessional standards state this doctrine? Does my wording agree, and does their precision guard me from an error I had not seen?",
     "· 6. Pastoral — Can this truth actually instruct, warn, comfort or correct?",
     "· 7. Christ and gospel — Does it belong coherently within God's saving work in Christ?"
    ]
   }
  ],
  "fields": [
   {
    "id": "tests",
    "label": "The seven tests: notes on each",
    "lines": 4
   },
   {
    "id": "scripture",
    "label": "Which Scriptures reinforce the doctrine?",
    "lines": 3
   },
   {
    "id": "confession",
    "label": "Where do the confession and catechisms state it (1689 LBCF ch./para. · WCF · Heidelberg / Belgic / Dort)? What precision do they add?",
    "lines": 3
   },
   {
    "id": "guard",
    "label": "What theological error or imbalance must you guard against?",
    "lines": 2
   }
  ],
  "quick": false,
  "tools": [
   "xrefs",
   "confessions",
   "doctrines"
  ]
 },
 {
  "n": 9,
  "phase": "doctrine",
  "title": "Meditate Until the Truth Reaches the Preacher",
  "sources": "Beeke's distinctive emphasis is preaching from heart to heart; application begins with the preacher. Spurgeon and Lloyd-Jones likewise resist detached professionalism. Flavel urges the saints to meditate on God's providences in their own lives (Mystery of Providence, third and fourth heads).",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Exegesis asks, \"What does this mean?\" Meditation asks, \"What does this truth do to a believing, fearing, sinning, suffering human heart, beginning with mine?\" This does not add subjectivity to Scripture; it brings the objective truth into lived spiritual experience."
    ]
   },
   {
    "h": "Meditate in six directions",
    "t": [
     "• Adoration: What does this reveal in God that is worthy of worship?",
     "• Repentance: What unbelief, idolatry or disordered affection does it expose?",
     "• Comfort: What fear or wound does the truth answer?",
     "• Obedience: What changes in conduct if I truly believe it?",
     "• Experience: What does believing or disbelieving this doctrine feel like in an ordinary week?",
     "• Remembrance (Flavel; Ps 77:11–12): Where has God already worked \"all things together\" in my own history, though I could not see it at the time?"
    ]
   }
  ],
  "fields": [
   {
    "id": "adoration",
    "label": "Adoration: what does this truth show me of God?",
    "lines": 2
   },
   {
    "id": "repentance",
    "label": "Repentance: where does this doctrine correct me?",
    "lines": 2
   },
   {
    "id": "comfort",
    "label": "Comfort: where does it comfort me?",
    "lines": 2
   },
   {
    "id": "obedience",
    "label": "Obedience: what should it produce in me before I call for it in others?",
    "lines": 2
   },
   {
    "id": "experience",
    "label": "Experience: how does it reach my heart?",
    "lines": 2
   },
   {
    "id": "remembrance",
    "label": "Remembrance: where has God already done this in my life?",
    "lines": 2
   }
  ],
  "quick": false,
  "tools": [
   "devotionals",
   "text"
  ]
 },
 {
  "n": 10,
  "phase": "doctrine",
  "title": "State the Pastoral Burden, Proposition and Aim",
  "sources": "The exact three-part framework is a workbook synthesis. It joins Spurgeon's pastoral directness, Lloyd-Jones's controlling message and Beeke's concern for a response of heart and life.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Keep these three distinct",
    "t": [
     "· Term — Function",
     "· Pastoral burden — The human problem or need that makes this truth urgent.",
     "· Proposition — The controlling claim you will establish from the text.",
     "· Aim — The response you seek in the hearer through that truth."
    ]
   },
   {
    "h": "Aim test",
    "t": [
     "• Can I tell whether the sermon succeeded without asking whether people liked it?",
     "• Does the aim require the doctrine, rather than generic encouragement?",
     "• Does it address mind, affections, conscience and conduct?",
     "• Does it leave room for both comfort and searching application?",
     "• Does it give each kind of hearer his portion (Step 15)?"
    ]
   }
  ],
  "fields": [
   {
    "id": "burden",
    "label": "Pastoral burden",
    "lines": 2
   },
   {
    "id": "proposition",
    "label": "Proposition",
    "lines": 2
   },
   {
    "id": "aim",
    "label": "Aim",
    "lines": 2
   }
  ],
  "quick": true,
  "tools": [
   "claude"
  ]
 },
 {
  "n": 11,
  "phase": "shape",
  "title": "Interrogate the Text Deeply",
  "sources": "Spurgeon's strength here is turning a text over from many angles. Lloyd-Jones adds logical and theological control. Watson shows how the Puritans answered the hard questions this verse raises. The question grid is a workbook tool.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Puritan",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Ask questions before hunting for answers in commentaries",
    "t": [
     "· Question type — Ask",
     "· Definition — What exactly does each key term mean here?",
     "· Reason — Why does the author say this now? Why this word?",
     "· Extent — How far does the statement go? Where are its limits?",
     "· Objection — What would a thoughtful hearer resist or misunderstand?",
     "· Contrast — What rival belief does the text displace?",
     "· Implication — If this is true, what else necessarily follows?",
     "· Experience — How is this doctrine tested in actual Christian life?",
     "· Gospel — How does this truth depend on, or lead into, God's saving work in Christ?"
    ]
   }
  ],
  "fields": [
   {
    "id": "questions",
    "label": "Write at least eight questions the text raises before consulting secondary sources.",
    "lines": 6
   },
   {
    "id": "hardest",
    "label": "Which question is hardest? How does the confession or a Puritan treatment answer it?",
    "lines": 3
   }
  ],
  "quick": false,
  "tools": [
   "claude",
   "commentary"
  ]
 },
 {
  "n": 12,
  "phase": "shape",
  "title": "Form Natural Sermon Divisions",
  "sources": "Lloyd-Jones (\"The Shape of the Sermon\"): headings must arise from the message, not from cleverness. Spurgeon: arrangement serves substantial matter and helps hearers follow.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones"
  ],
  "guide": [
   {
    "h": "Rules for sermon shape",
    "t": [
     "• Divisions must arise from the text's logic or from the controlling proposition.",
     "• Each division must do distinct work. Avoid three headings that restate the same truth.",
     "• The sermon should progress. Later points should deepen, qualify or press what came before.",
     "• Prefer language people can hear over literary cleverness. Alliteration is optional; inevitability is not.",
     "• Do not force three points. Use the number the material actually needs.",
     "• Word headings so they hold true in the translations your hearers have open."
    ]
   },
   {
    "h": "Why this is not copied from Spurgeon",
    "t": [
     "It was built from the grammar, context, proposition and pastoral burden before reading his sermon. Spurgeon's own arrangement (Appendix B) is quite different: (I) a description of the true Christian, then (II) the words of the promise, taken one by one. Comparing the two is instructive."
    ]
   }
  ],
  "fields": [
   {
    "id": "movements",
    "label": "List the natural movements (joints) of your text.",
    "lines": 2
   },
   {
    "id": "divisions",
    "label": "Write tentative divisions.",
    "lines": 3
   },
   {
    "id": "progression",
    "label": "For each division, explain how it advances the proposition.",
    "lines": 3
   }
  ],
  "quick": true,
  "tools": [
   "text",
   "sermons"
  ]
 },
 {
  "n": 13,
  "phase": "shape",
  "title": "Develop Every Division: Biblical → Doctrinal → Experiential → Practical",
  "sources": "Beeke's \"biblical, doctrinal, experiential, practical\" balance supplies the four-direction development. Spurgeon and Lloyd-Jones reinforce explanation, doctrine and direct address. Watson supplies the marks of love to God.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "The engine of the workbook",
    "t": [
     "For every significant point, resist stopping after exegesis or doctrine. Move the truth through the whole person. \"Experiential\" does not mean telling stories about yourself. It means showing how biblical truth is known, felt, tested, resisted, enjoyed and lived in the soul: in Beeke's terms, how matters ought to go in the Christian life and how they do go.",
     "· Biblical — What does the text say, and how do its words and logic prove this point?",
     "· Doctrinal — What truth about God, man, salvation, providence or faith is being taught?",
     "· Experiential — What does believing, or disbelieving, this truth look and feel like in the heart? How does a true believer differ here from a mere professor?",
     "· Practical — What must the hearer do, stop, trust, confess, seek, endure or change?",
     "How to use the marks without crushing the weak (Sibbes, The Bruised Reed; 1689 LBCF 18.3–4):",
     "• Ask about the truth of grace, not its measure. \"God requires the truth of Grace, not any certaine measure, and a sparke of fire is fire\" (Sibbes).",
     "• Ask about the direction of the heart, not perfection of performance. Does he want God, grieve over his coldness, and turn again?",
     "• Send those who find the marks faint back to Christ, not into themselves. Marks are evidence to be found, not a price to be paid.",
     "• Say plainly what it means to find no marks at all: the promise is not yet yours, but Christ is offered to you today (Step 16)."
    ]
   }
  ],
  "fields": [
   {
    "id": "d1h",
    "label": "Division 1: heading",
    "lines": 2
   },
   {
    "id": "d1b",
    "label": "Biblical: what does the text say, and how do its words and logic prove this point?",
    "lines": 2
   },
   {
    "id": "d1d",
    "label": "Doctrinal: what truth is being taught?",
    "lines": 2
   },
   {
    "id": "d1e",
    "label": "Experiential: what does believing or disbelieving it look like in the heart? How do true and false profession differ here?",
    "lines": 2
   },
   {
    "id": "d1p",
    "label": "Practical: what must the hearer do, stop, trust, confess, seek, endure or change?",
    "lines": 2
   },
   {
    "id": "d2h",
    "label": "Division 2: heading",
    "lines": 2
   },
   {
    "id": "d2b",
    "label": "Biblical: what does the text say, and how do its words and logic prove this point?",
    "lines": 2
   },
   {
    "id": "d2d",
    "label": "Doctrinal: what truth is being taught?",
    "lines": 2
   },
   {
    "id": "d2e",
    "label": "Experiential: what does believing or disbelieving it look like in the heart? How do true and false profession differ here?",
    "lines": 2
   },
   {
    "id": "d2p",
    "label": "Practical: what must the hearer do, stop, trust, confess, seek, endure or change?",
    "lines": 2
   },
   {
    "id": "d3h",
    "label": "Division 3: heading",
    "lines": 2
   },
   {
    "id": "d3b",
    "label": "Biblical: what does the text say, and how do its words and logic prove this point?",
    "lines": 2
   },
   {
    "id": "d3d",
    "label": "Doctrinal: what truth is being taught?",
    "lines": 2
   },
   {
    "id": "d3e",
    "label": "Experiential: what does believing or disbelieving it look like in the heart? How do true and false profession differ here?",
    "lines": 2
   },
   {
    "id": "d3p",
    "label": "Practical: what must the hearer do, stop, trust, confess, seek, endure or change?",
    "lines": 2
   },
   {
    "id": "d4h",
    "label": "Division 4: heading",
    "lines": 2
   },
   {
    "id": "d4b",
    "label": "Biblical: what does the text say, and how do its words and logic prove this point?",
    "lines": 2
   },
   {
    "id": "d4d",
    "label": "Doctrinal: what truth is being taught?",
    "lines": 2
   },
   {
    "id": "d4e",
    "label": "Experiential: what does believing or disbelieving it look like in the heart? How do true and false profession differ here?",
    "lines": 2
   },
   {
    "id": "d4p",
    "label": "Practical: what must the hearer do, stop, trust, confess, seek, endure or change?",
    "lines": 2
   }
  ],
  "quick": true,
  "tools": [
   "library",
   "xrefs",
   "doctrines"
  ]
 },
 {
  "n": 14,
  "phase": "application",
  "title": "Apply as You Expound: The Uses",
  "sources": "Beeke urges application after each significant doctrinal point rather than saving it all for the end. Lloyd-Jones warns against imbalance between exposition and exhortation. Spurgeon habitually turns explanation directly on his hearers. The Westminster Directory (1645) and Perkins supply the \"uses.\"",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Application should grow directly out of the truth just explained. The rhythm is not \"thirty minutes of lecture, five minutes of use,\" but explanation and address woven together, so the sermon lives in the hearer as it goes. The Westminster Directory puts it this way: the preacher \"is not to rest in general doctrine, although never so much cleared and confirmed, but to bring it home to special use, by application to his hearers.\""
    ]
   },
   {
    "h": "The six uses (Westminster Directory, “Of the Preaching of the Word”)",
    "t": [
     "· Instruction — Draws a further truth from the doctrine, to inform the mind.",
     "· Confutation — Refutes the errors that trouble this church (Perkins: only those).",
     "· Exhortation — Presses duties, with the means to perform them.",
     "· Dehortation / reproof — Exposes and forbids particular sins.",
     "· Comfort — Applies the consolation to those it belongs to, answering their objections.",
     "· Trial — Gives “notes of trial” by which hearers can examine whether they have the grace described."
    ]
   },
   {
    "h": "An application ladder (for each use you choose)",
    "t": [
     "• Restate the truth personally: \"This means …\"",
     "• Expose the rival belief: \"We are tempted to think …\"",
     "• Locate it in life: grief, family, money, work, secret thoughts, success, delay, temptation.",
     "• Call for a response: believe, repent, wait, obey, pray, confess, come to Christ.",
     "• Supply gospel strength: show why grace, not bare willpower, makes the response possible."
    ]
   }
  ],
  "fields": [
   {
    "id": "instruction",
    "label": "Instruction: under which point, and what application?",
    "lines": 2
   },
   {
    "id": "confutation",
    "label": "Confutation",
    "lines": 2
   },
   {
    "id": "exhortation",
    "label": "Exhortation",
    "lines": 2
   },
   {
    "id": "dehortation",
    "label": "Dehortation / reproof",
    "lines": 2
   },
   {
    "id": "comfort",
    "label": "Comfort",
    "lines": 2
   },
   {
    "id": "trial",
    "label": "Trial",
    "lines": 2
   },
   {
    "id": "trialNotes",
    "label": "Notes of trial: what marks of grace does the text describe? How will you keep them from crushing the weak (truth, not measure; Christ first)?",
    "lines": 4
   }
  ],
  "quick": true,
  "tools": [
   "claude",
   "library"
  ]
 },
 {
  "n": 15,
  "phase": "application",
  "title": "Discriminate Among Hearers",
  "sources": "Beeke: discriminating application, addressed to different spiritual conditions. Perkins: \"The waies of Application are chieflie seven, according to the divers condition of men and people\" (Art of Prophesying, ch. VII). Lloyd-Jones: \"The Congregation.\" Spurgeon frequently addresses distinct classes of hearers.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Why discriminating application matters",
    "t": [
     "The same doctrine lands differently on the careless, the anxious, the mature, the grieving, the hypocritical, the prosperous, the tempted and the unbelieving. \"Everyone should trust God more\" is true but pastorally thin. Worse, a promise given to everyone indiscriminately is a promise misapplied. Reformed experiential preaching \"puts a difference\" (Jude 22–23), so that each hearer receives his own portion."
    ]
   },
   {
    "h": "First layer: spiritual condition (after Perkins, Art of Prophesying ch. VII)",
    "t": [
     "· Ignorant and careless (Perkins I–II) — teach plainly; do not assume they know whom the promise is for.",
     "· Informed but unhumbled: the moral, the formal, the nominal (Perkins III) — law first.",
     "· Awakened and seeking (Perkins IV) — do not send them to God’s secret purpose; press His revealed call.",
     "· Believers growing in grace (Perkins V) — full comfort, then the law as a rule without its curse.",
     "· The weak believer, little faith — look first to God’s call and Christ’s work, then for the truth, not the measure, of the marks.",
     "· The darkened or “deserted” believer (Isa. 50:10; 1689 LBCF 18.4) — trust in the name of the LORD.",
     "· The fallen and backsliding (Perkins VI) — law mixed with gospel; return now.",
     "· The mixed congregation (Perkins VII) — say clearly whom each word is for."
    ]
   },
   {
    "h": "Second layer: circumstance (within each condition above)",
    "t": [
     "· Hearer — Targeted address",
     "· Grieving believer — Do not call the loss itself good. Say instead that the loss does not rule, and God's saving purpose has not been defeated.",
     "· Anxious planner — Your inability to control the next event does not mean the next event is out of control.",
     "· Bitter Christian — You may confess providence in your creed while accusing God of mismanagement in your heart.",
     "· Prosperous Christian — Ease also must serve likeness to Christ. Be \"thankful in prosperity\" (Heidelberg Q28), and beware of letting comfort become your definition of good.",
     "· Wronged / sinned against — God's overruling does not make the wrong right or excuse the wrongdoer. You may seek justice and lament, and still trust Him."
    ]
   },
   {
    "h": "Four faculties to address",
    "t": [
     "• Mind: what must be understood?",
     "• Affections: what should be loved, feared, desired, hated or hoped for?",
     "• Conscience: what sin, unbelief, presumption or duty must be exposed?",
     "• Conduct: what concrete obedience should follow?"
    ]
   }
  ],
  "fields": [
   {
    "id": "ignorant",
    "label": "Ignorant / careless",
    "lines": 2
   },
   {
    "id": "unhumbled",
    "label": "Informed but unhumbled",
    "lines": 2
   },
   {
    "id": "seeking",
    "label": "Awakened / seeking",
    "lines": 2
   },
   {
    "id": "growing",
    "label": "Believer growing in grace",
    "lines": 2
   },
   {
    "id": "weak",
    "label": "Weak believer / little faith",
    "lines": 2
   },
   {
    "id": "darkened",
    "label": "Darkened believer",
    "lines": 2
   },
   {
    "id": "fallen",
    "label": "Fallen / backsliding",
    "lines": 2
   },
   {
    "id": "circumstances",
    "label": "Circumstances to address (grief, anxiety, bitterness, prosperity, being wronged …)",
    "lines": 3
   },
   {
    "id": "faculties",
    "label": "Mind / affections / conscience / conduct",
    "lines": 3
   }
  ],
  "quick": true,
  "tools": [
   "claude"
  ]
 },
 {
  "n": 16,
  "phase": "application",
  "title": "Carry the Truth to Christ: Law and Gospel",
  "sources": "Spurgeon: \"On Conversion as Our Aim.\" Beeke: \"Preaching the Gospel to the Heart.\" Lloyd-Jones: \"The Character of the Message\"; \"Calling for Decisions.\" Perkins: \"The foundation of Application is to know whether the place propounded be a sentence of the Law, or of the Gospell.\"",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Puritan",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Avoid two errors",
    "t": [
     "• Christless moralism: \"Try harder to trust providence.\"",
     "• Artificial Christ insertion: attaching Jesus by a cross-reference that does not arise from the text's redemptive setting."
    ]
   },
   {
    "h": "Four honest paths to Christ",
    "t": [
     "• Text path: Is Christ explicit in the immediate context?",
     "• Doctrinal path: Is this promise true for believers because of union with Christ and saving grace?",
     "• Canonical path: Where does this doctrine sit in the Bible's story of redemption?",
     "• Hearer path: What must the unbeliever hear, so that application becomes a gospel invitation rather than self-help?"
    ]
   }
  ],
  "fields": [
   {
    "id": "path",
    "label": "Path to Christ (text / doctrine / canon / hearer): how does your text honestly lead to Christ?",
    "lines": 3
   },
   {
    "id": "law",
    "label": "Law word, and to whom",
    "lines": 2
   },
   {
    "id": "gospel",
    "label": "Gospel word, and how it is offered",
    "lines": 2
   }
  ],
  "quick": true,
  "tools": [
   "xrefs",
   "claude"
  ]
 },
 {
  "n": 17,
  "phase": "application",
  "title": "Add Illustrations That Give Light",
  "sources": "Spurgeon (The Art of Illustration): illustrations are windows that let in light. Lloyd-Jones (\"Illustrations, Eloquence and Humour\"): illustration must stay subordinate to truth. Flavel: providences are to be meditated on, but are \"no stable rule of duty.\"",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Puritan"
  ],
  "guide": [
   {
    "h": "Four tests",
    "t": [
     "• Does it clarify something genuinely difficult?",
     "• Is it brief enough to stay subordinate?",
     "• Is the comparison accurate at the exact point being illustrated?",
     "• Does it send the mind back to Scripture, rather than becoming the thing remembered?"
    ]
   },
   {
    "h": "Flavel’s caution",
    "t": [
     "Do not teach people to read God’s will from their circumstances (“the door closed, so God must mean …”). Providences are to be remembered and meditated on, but in themselves are “no stable rule of duty.”"
    ]
   }
  ],
  "fields": [
   {
    "id": "truth",
    "label": "What truth needs a window?",
    "lines": 2
   },
   {
    "id": "illustration",
    "label": "Write one brief illustration (consider a biblical one first).",
    "lines": 3
   },
   {
    "id": "breakdown",
    "label": "Where could the analogy break down, and how will you avoid claiming too much?",
    "lines": 2
   }
  ],
  "quick": false,
  "tools": [
   "library"
  ]
 },
 {
  "n": 18,
  "phase": "application",
  "title": "Build the Introduction, Progression and Climax",
  "sources": "Lloyd-Jones gives special attention to \"The Form of the Sermon\" and \"The Shape of the Sermon.\" Spurgeon (\"Attention!\") stresses holding attention and clear arrangement.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Introduction: enter the actual problem",
    "t": [
     "Do not begin with a dictionary definition. Begin where your hearers live: name the actual problem, the moment in which they struggle to believe what this text says."
    ]
   },
   {
    "h": "Progression: make every point advance",
    "t": [
     "Each point should advance on the last, not merely sit beside it. In the workbook's Romans 8:28: problem (we cannot see how this can be good) → certainty (“we know”) → providence (one event is not the whole work) → purpose (good defined by likeness to Christ) → people (do you love Him?)."
    ]
   }
  ],
  "fields": [
   {
    "id": "intro",
    "label": "What concrete problem will your introduction expose?",
    "lines": 2
   },
   {
    "id": "progression",
    "label": "What is the sermon's logical progression?",
    "lines": 3
   },
   {
    "id": "climax",
    "label": "Climax / final landing: what truth should the conclusion leave ringing in the hearer?",
    "lines": 3
   }
  ],
  "quick": false,
  "tools": [
   "sermons"
  ]
 },
 {
  "n": 19,
  "phase": "pulpit",
  "title": "Reduce the Sermon to Preaching Notes",
  "sources": "Spurgeon valued a full mind and freer speech (\"The Faculty of Impromptu Speech\"). Lloyd-Jones favoured a prepared outline over bondage to a manuscript or unprepared rambling. Perkins: \"Of Memorie in Preaching.\" The one-page skeleton is a workbook tool.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Puritan",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Principle",
    "t": [
     "Preparation should make you freer, not more dependent on pages. Reduce only after the argument is clear enough that brief cues can recover it."
    ]
   },
   {
    "h": "Reduction procedure",
    "t": [
     "• Keep the text, proposition and aim at the top.",
     "• For each heading keep: the textual phrase, a doctrinal sentence, one key explanation, one illustration if needed, and one or two targeted applications (noting the use and the hearer).",
     "• Write out only sentences that need precision: delicate theological distinctions, quotations, and the final appeal.",
     "• Practise aloud. If a cue cannot recover the argument, you do not yet own that section.",
     "• Remove material that is true but does not advance the proposition."
    ]
   }
  ],
  "fields": [
   {
    "id": "notes",
    "label": "One page of preaching notes: text, proposition, aim; each point with heading · phrase · doctrine · use · hearer; climax / appeal written out.",
    "lines": 14
   }
  ],
  "quick": true,
  "tools": [
   "notes"
  ]
 },
 {
  "n": 20,
  "phase": "pulpit",
  "title": "Pray, Preach and Review",
  "sources": "All insist that preaching cannot be reduced to method. Lloyd-Jones: \"Demonstration of the Spirit and of the Power.\" Spurgeon: \"The Holy Spirit in Connection with Our Ministry.\" Beeke: preaching from heart to heart in dependence on the Spirit.",
  "badges": [
   "Spurgeon",
   "Lloyd-Jones",
   "Beeke",
   "Workbook synthesis"
  ],
  "guide": [
   {
    "h": "Before preaching",
    "t": [
     "• Pray over actual kinds of hearers: the suffering, careless, awakened, doubting, darkened, fallen, mature, young and unbelieving.",
     "• Ask for clarity, affection, authority without harshness, tenderness without vagueness, and freedom from self-conscious performance.",
     "• Read the text aloud again. Let Scripture, not the outline, have the last word in the study.",
     "• Review the proposition and aim, not every detail. Avoid last-minute stuffing.",
     "• Ask specifically for the Holy Spirit to make the truth living in both preacher and hearers."
    ]
   },
   {
    "h": "After preaching: review for growth, not self-torment",
    "t": [
     "· Area — Review question",
     "· Text — Did the sermon stay visibly tied to the passage?",
     "· Thrust — Could a hearer state the main message?",
     "· Doctrine — Was it accurate, substantial, proportionate and confessionally sound?",
     "· Experience — Did truth reach the heart rather than stay abstract?",
     "· Application — Was application woven throughout? Which uses did I make?",
     "· Discrimination — Did each kind of hearer receive his portion? Did I comfort anyone the text does not comfort, or wound anyone it does not wound?",
     "· Christ — Was the connection to Christ and the gospel natural and necessary? Was the call plain?",
     "· Shape — Did the sermon progress and reach a climax, or merely end?",
     "· Delivery — Did my notes serve address, or did I read at people?",
     "· Dependence — Did I pray and preach as one dependent, rather than self-sufficient?"
    ]
   }
  ],
  "fields": [
   {
    "id": "clearest",
    "label": "What was clearest and most useful?",
    "lines": 2
   },
   {
    "id": "lost",
    "label": "Where did hearers seem to lose the thread?",
    "lines": 2
   },
   {
    "id": "tied",
    "label": "Did the sermon stay visibly tied to the text? Could a hearer state the main message?",
    "lines": 2
   },
   {
    "id": "doctrine",
    "label": "Was the doctrine substantial, proportionate and confessionally sound?",
    "lines": 2
   },
   {
    "id": "heart",
    "label": "Where did truth reach heart and experience? Which uses did I make?",
    "lines": 2
   },
   {
    "id": "christ",
    "label": "Was the connection to Christ natural, and the call plain? Did it have movement and climax?",
    "lines": 2
   },
   {
    "id": "change",
    "label": "What one change will improve next week's preparation?",
    "lines": 2
   }
  ],
  "quick": false,
  "tools": [
   "notes"
  ]
 }
];

export const getStep = (n: number) => STEPS.find((s) => s.n === n) ?? null;
