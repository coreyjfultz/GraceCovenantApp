#!/usr/bin/env node
/**
 * build-library-watson-owen-jay.mjs — build the Library books by Thomas Watson, John Owen and
 * William Jay that are not part of the starter library.
 *
 *   node scripts/content/build-library-watson-owen-jay.mjs [rawDir] [--only <id,id>]
 *
 * Every source is listed in BOOKS below. Downloads go to <rawDir> (default .cache/library-raw)
 * and are reused when present; output is content/library/<id>.book. Three kinds of source:
 *
 *  • kind 'ccel' — a CCEL ThML file, converted with ccel-to-library.mjs (Owen; Watson's
 *    Beatitudes and Lord's Prayer).
 *  • kind 'tcp'  — an EEBO-TCP transcription of the FIRST EDITION (1660s–1680s), keyed by the
 *    Text Creation Partnership and released into the public domain (CC0). The TEI file is
 *    turned into a minimal ThML file (tcpToThml below) and then converted with
 *    ccel-to-library.mjs. Spelling is the original's (e.g. "shew", "sinne"); only the printer's
 *    "VV" for W and "V" for initial U are normalised. Marginal notes are dropped. The TCP marks
 *    letters it could not read on the microfilm; repairGaps() restores each one from the
 *    words around it when only one word fits (e.g. "pier•…d" → "pierced"), and the rest are
 *    filled from the per-book `gaps` table (checked against the page images) or, failing that,
 *    shown as "…". Greek and Hebrew words, which the TCP does not transcribe, become "[Greek]".
 *  • kind 'ocr'  — archive.org scans of early-1800s printings (William Jay). The OCR text is
 *    cleaned with text-to-library.mjs --ocr, after crossCheck() has compared it with a second,
 *    independent scan of the same book and taken the other scan's reading wherever this
 *    one's word is not a real word and the other one's is.
 *
 * Grace Gems is deliberately NOT used: its own editor's note says its texts are revised,
 * re-written and adapted (sometimes with AI) and quote modern Bible versions.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXml, find } from './ccel-to-library.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LIB = join(ROOT, 'content', 'library');
const CCEL = join(HERE, 'ccel-to-library.mjs');
const TEXT = join(HERE, 'text-to-library.mjs');
const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args.splice(onlyIdx, 2)[1].split(',') : null;
const RAW = resolve(args[0] || join(ROOT, '.cache', 'library-raw'));

// ════════════════════════════════ the books ════════════════════════════════
const OWEN_SKIP = '^(prefatory note|analysis|imprimatur|title)';
const BOOKS = [
  // ───────────── Thomas Watson ─────────────
  {
    kind: 'ccel', work: 'watson/beatitudes', id: 'watson-beatitudes', title: 'The Beatitudes', author: 'Thomas Watson', year: 1660, category: 'puritan',
    description: 'Watson’s exposition of the Beatitudes of Matthew 5:1–12, “a spiritual needlework” of poverty of spirit, holy mourning, meekness, hunger for righteousness, mercy, purity of heart, peacemaking and suffering for Christ, with an appendix on 1 John 5:3.',
    flags: ['--strip-numbers'],
    fix: (b) => { verseRefToSig(b); dropTitleEcho(b); capitalizeTitles(b); },
  },
  {
    kind: 'ccel', work: 'watson/prayer', id: 'watson-lords-prayer', title: 'The Lord’s Prayer', author: 'Thomas Watson', year: 1692, category: 'puritan',
    description: 'The third part of Watson’s Body of Practical Divinity: a warm, searching exposition of the Lord’s Prayer, from “Our Father which art in heaven” to “Deliver us from evil,” full of pastoral application.',
    flags: ['--chunk', '30000', '--rename', [
      'iii=The Preface: “Our Father Which Art in Heaven”', 'iv=The First Petition: “Hallowed Be Thy Name”',
      'v=The Second Petition: “Thy Kingdom Come”', 'vi=The Third Petition: “Thy Will Be Done”',
      'vii=The Fourth Petition: “Give Us This Day Our Daily Bread”', 'viii=The Fifth Petition: “Forgive Us Our Debts”',
      'ix=The Sixth Petition: “Lead Us Not into Temptation”',
    ].join('|')],
    fix: (b) => {
      for (const c of b.chapters) if (c.blocks[0] && c.blocks[0].t === 'h' && /Lord.s Prayer$/.test(c.blocks[0].text)) c.blocks.shift();
      verseRefToSig(b);
    },
  },
  {
    kind: 'tcp', tcp: 'A65293', id: 'watson-doctrine-of-repentance', title: 'The Doctrine of Repentance', author: 'Thomas Watson', year: 1668, category: 'puritan',
    flags: ['--split-chars', '100000'],
    description: 'Watson’s searching treatise on Acts 26:20 — how repentance is wrought, its counterfeits, its six ingredients, motives to it, and comfort for the repenting sinner. The text of the first edition of 1668, in its original spelling.',
    skipFront: ['errata'],
    gaps: {
      "in ⟦WORD⟧ De⟦?+⟧k, but ⟦WORD⟧ ⟦WORD⟧ to be": "in my Desk, but considering them to be",
      "in thi⟦?+⟧ ⟦WORD⟧ of time": "in this juncture of time",
      "resolution, ⟦WORD⟧ have exposed": "resolution, and have exposed",
      "deserve ⟦WORD⟧.": "deserve labour.",
      "Gold in the ⟦WORD⟧,": "Gold in the Oar,",
      "makes him swea⟦?+⟧.": "makes him sweat.",
      "with ⟦?+⟧ase to Hell": "with ease to Hell",
      "would the ⟦WORD⟧ give": "would the damned give",
      "an H⟦?+⟧ rauld": "an Herauld",
      "sackcloth ⟦WORD⟧ hope": "sackcloth in hope",
      "God hath ⟦?+⟧ed thee": "God hath fed thee",
      "in fe⟦?+⟧ simple": "in fee simple",
      "another enter⟦?+⟧ they": "another enters; they",
      "should there ⟦?+⟧e between": "should there be between",
      "When ⟦?+⟧e put water": "When we put water",
      "Behold I ⟦?+⟧nd you": "Behold I send you",
      "drew blood fro⟦?+⟧. Christ?": "drew blood from Christ?",
      "restore him ⟦?+⟧our-sold": "restore him four-fold",
      "breast, L⟦?+⟧k. 18": "breast, Luk. 18",
      "Sin leaves a⟦?+⟧ain": "Sin leaves a stain",
      "the de⟦?+⟧ and": "the debt, and",
      "There is ⟦WORD⟧ deadly": "There is a deadly",
      "with a ⟦?+⟧ry,": "with a cry,",
      "Thraci⟦?+⟧ns": "Thracians",
      "my ⟦?+⟧eeping": "my weeping",
      "Nilus, ⟦?+⟧ourishing": "Nilus, flourishing",
      "the ⟦?+⟧owers of grace": "the flowers of grace",
      "Ioel 2. ⟦?+⟧2, 19": "Ioel 2. 12, 19",
      "Elizi⟦?+⟧m": "Elizium",
      "Pearls b⟦?+⟧ed": "Pearls bred",
      "Arts, o⟦?+⟧ Magick": "Arts, of Magick",
      "Psal. 1⟦?+⟧3. 4.": "Psal. 103. 4.",
      "sin, ⟦?+⟧ Thes. 2. 12": "sin, 2 Thes. 2. 12",
      "I will be ⟦?+⟧gulled": "I will be gulled",
      "armour, ⟦?+⟧ Sam. 17": "armour, 1 Sam. 17",
    },
  },
  {
    kind: 'tcp', tcp: 'A65299', id: 'watson-heaven-taken-by-storm', title: 'Heaven Taken by Storm', author: 'Thomas Watson', year: 1669, category: 'puritan',
    fix: (b) => { b.chapters[0].title = 'The Epistle Dedicatory'; splitAt(b, /^Heaven taken by Storm/i, 'The Text Opened', [
      [/^1\. What violence is not meant here/, 'What This Holy Violence Is'],
      [/^4\. The fourth thing is, how many ways/, 'Violence Offered to Ourselves: Mortification of Sin'],
      [/^2\. The second thing wherein offering/, 'Provoking Ourselves to Duty: Reading and Hearing the Word'],
      [/^The third Duty wherein/, 'Holy Violence in Prayer'],
      [/^The fourth Duty wherein/, 'Holy Violence in Meditation'],
      [/^5\. The fifth Duty wherein/, 'Holy Violence in Self-Examination'],
      [/^The sixth duty wherein/, 'Sanctifying the Lord’s Day, and Holy Conference'],
      [/^2\. We must offer violence to Satan\. Satan opposeth/, 'Violence Offered to Satan and to the World'],
      [/^Fourthly, We must offer violence to Heaven/, 'Violence Offered to Heaven, and Why'],
      [/^If there must be this offering violence; it shews us/, 'Use 1: Information'],
      [/^Use 2\. Reproof/, 'Use 2: Reproof'],
      [/^3\. Let us then examine whether we put forth/, 'Use 3: Examination'],
      [/^4\. It exhorts all Christians to this holy violence/, 'Use 4: Exhortation, and Objections Answered'],
      [/^I shall in the next place lay down some Rules or Directions/, 'Directions for Getting This Holy Violence'],
    ]); },
    description: 'Watson on Matthew 11:12, “the violent take it by force”: the holy violence a Christian must put forth for heaven, against himself, Satan and the world (later reprinted as “The Christian Soldier”). With the sermon “The Happiness of Drawing Near to God.” Original spelling (1670 printing).',
    gaps: {
      "dayes of J⟦?+⟧ the Baptist": "dayes of John the Baptist",
      "settled on their l⟦?+⟧es": "settled on their lees",
      "not idle; ⟦?+⟧o h⟦?+⟧ will": "not idle; so he will",
      "getting up the ⟦?+⟧ill of God": "getting up the hill of God",
      "running a⟦?+⟧ heavenly": "running an heavenly",
      "will sti⟦?+⟧ them up": "will stir them up",
      "the more whe⟦?+⟧ and sharpen": "the more whet and sharpen",
      "earth, ⟦?+⟧as it is done": "earth, as it is done",
      "make a ⟦?+⟧ew of devotion": "make a shew of devotion",
      "Ishmael-spirit! ⟦?+⟧t is": "Ishmael-spirit! It is",
      "every ⟦?+⟧it of bread": "every bit of bread",
      "Ca⟦?+⟧t. 1. 4.": "Cant. 1. 4.",
      "he was ⟦?+⟧st to light": "he was … to light",
      "the ⟦?+⟧terrour of evil do⟦?+⟧rs": "the terrour of evil doers",
      "Pila⟦?+⟧e": "Pilate",
      "Original; a⟦?+⟧,": "Original; as,",
      "God⟦?+⟧ Amanuenses": "Gods Amanuenses",
      "1 Jo⟦?+⟧. 3. 24": "1 Joh. 3. 24",
      "Christ: ⟦?+⟧t sets": "Christ: it sets",
      "ro⟦?+⟧ ed of the Sermon": "robbed of the Sermon",
      "1 Pet. 2. 5⟦?+⟧ Spiritual": "1 Pet. 2. 5. Spiritual",
      "friends, ⟦?+⟧cimus": "friends, Vicimus",
      "obso⟦?+⟧ved, there came out a Pro⟦?+⟧lamal ⟦?+⟧ion": "observed, there came out a Proclamation",
      "Isa⟦?+⟧ ⟦WORD⟧. 5.": "Isa. 53. 5.",
      "Nonfertur⟦?+⟧ad": "Non fertur ad",
      "Souls ⟦WORD⟧ they do": "Souls how they do",
      "sieve run⟦?+⟧ out": "sieve runs out",
      "self-love, i⟦?+⟧ hides": "self-love, it hides",
      "great pri⟦?+⟧e?": "great price?",
      "ant⟦?+⟧tly called": "antiently called",
      "Regind di⟦?+⟧rum": "Regina dierum",
      "Nobles of Juda⟦?+⟧,": "Nobles of Judah,",
      "Country, He⟦?+⟧. 11. 16": "Country, Heb. 11. 16",
      "Agrip⟦?+⟧a": "Agrippina",
      "Heroick ⟦?+⟧ce;": "Heroick grace;",
      "for a ⟦?+⟧are.": "for a snare.",
      "keep up men⟦?+⟧ credit": "keep up mens credit",
      "subbu⟦?+⟧bs": "suburbs",
      "Ordina⟦?+⟧nes?": "Ordinances?",
      "se⟦?+⟧t a watch": "set a watch",
      "in fetter ⟦?+⟧to walk": "in fetters to walk",
      "grace: N⟦?+⟧y,": "grace: Nay,",
      "for⟦?+⟧tast": "foretast",
      "pray ⟦WORD⟧ hope": "pray in hope",
      "much ⟦WORD⟧ be blamed": "much to be blamed",
      "of B⟦?+⟧al": "of Baal",
      "labour and pal⟦?+⟧ns": "labour and pains",
      "the Stars, ⟦WORD⟧ ⟦WORD⟧. Now one sta⟦?+⟧ differeth": "the Stars, Dan. 12. 3. Now one star differeth",
      "the next is ⟦WORD⟧ day of wrath": "the next is a day of wrath",
      "Luke ⟦WORD⟧. 37": "Luke 2. 37",
      "find me ⟦WORD⟧ when he comes": "find me idle when he comes",
      "holy violence⟦?+⟧ It is": "holy violence? It is",
      "hopes ⟦?+⟧shall": "hopes shall",
      "how ⟦WORD⟧ God's will done in Heaven ⟦WORD⟧ are not": "how is God's will done in Heaven? are not",
      "say, ⟦WORD⟧ dissol⟦?+⟧, I desire": "say, Cupio dissolvi, I desire",
      "⟦?+⟧7. If for all": "27. If for all",
      "sickness s⟦?+⟧izeth": "sickness seizeth",
      "the Rock⟦?+⟧rent": "the Rocks rent",
      "donative, ⟦?+⟧uke 12": "donative, Luke 12",
      "raiseth⟦?+⟧ cloud": "raiseth a cloud",
      "as ⟦WORD⟧ and To⟦?+⟧iah did to the Jews, Nehe⟦?+⟧. 6. 9.": "as Sanballat and Tobiah did to the Jews, Nehem. 6. 9.",
      "so inc⟦?+⟧ant": "so incant",
      "assert non⟦?+⟧ection": "assert non-election",
      "be he⟦?+⟧vn down": "be hewn down",
      "Job. 2⟦?+⟧9.": "Job. 2. 9.",
      "J⟦?+⟧r. 23. 29": "Jer. 23. 29",
      "gloria ⟦?+⟧alcar": "gloria calcar",
      "Priest s⟦?+⟧ed his blood": "Priest shed his blood",
      "1 Sam. 2⟦?+⟧. 2.": "1 Sam. 22. 2.",
      "Castle, Ha⟦?+⟧. 3. 4.": "Castle, Hab. 3. 4.",
      "The ⟦?+⟧orns coming": "The horns coming",
      "We are Lord⟦?+⟧,": "We are Lords,",
      "Heaven will b⟦?+⟧ when": "Heaven will be when",
    },
  },
  {
    kind: 'tcp', tcp: 'A65296', id: 'watson-godly-mans-picture', title: 'The Godly Man’s Picture', author: 'Thomas Watson', year: 1666, category: 'puritan',
    fix: (b) => {
      // Chapter IV's 24 sections are the 24 marks of a godly man: title each by its mark
      for (const c of b.chapters) {
        const m = c.title.match(/^Section ([IVXL]+)$/);
        if (!m) continue;
        const mark = c.blocks.map(txt).find((t) => /^\d+\.? *(A|The|He)\b.{0,40}\b(godly|man)\b/i.test(t) && !/^2\. It will be enquired/.test(t));
        let clause = mark ? mark.replace(/^\d+\.? */, '').replace(/^The first fundamental sign is, a/, 'A').split(/[;:.(]/)[0].replace(/,\s*\d.*$/, '').trim() : '';
        if (clause.length > 90) clause = clause.split(',')[0];
        c.title = `Mark ${roman(m[1])}${clause ? `. ${clause}` : ''}`;
      }
    },
    flags: ['--level', '3'],
    description: '“Drawn with a Scripture-pencil”: twenty-four marks of a man who shall go to heaven, from Psalm 32:6, with exhortations to godliness and perseverance. The text of the first edition of 1666, in its original spelling.',
    gaps: {
      "in Light, ⟦WORD⟧ beyond": "in Light, is beyond",
      "for it, ⟦WORD⟧ in Sacred Writ": "for it, is in Sacred Writ",
      "clean hands, ⟦WORD⟧ a pure heart": "clean hands, and a pure heart",
      "such ⟦WORD⟧ person": "such a person",
      "ensuing ⟦?2⟧reatise": "ensuing Treatise",
      "pourtrayed ⟦WORD⟧ his full": "pourtrayed in his full",
      "Practises: ⟦WORD⟧ that all": "Practises: O that all",
      "may be ⟦WORD⟧ enamoured": "may be so enamoured",
      "as to fall ⟦WORD⟧ the hearty": "as to fall to the hearty",
      "should take ⟦WORD⟧ Pensil": "should take the Pensil",
      "Ma⟦?1⟧ ries": "Marries",
      "Dowry with ⟦WORD⟧ 1 Tim": "Dowry with her, 1 Tim",
      "It was ⟦WORD⟧ Latimers": "It was old Latimers",
      "del⟦?2⟧ neated": "delineated",
      "Sp⟦?1⟧ ritual Queen": "Spiritual Queen",
      "the pr⟦?1⟧ mise": "the promise",
      "Godliness giv⟦?1⟧ assurance": "Godliness gives assurance",
      "triumph in Go⟦?1⟧ and": "triumph in God; and",
      "make a show ⟦WORD⟧ godliness": "make a show of godliness",
      "because ⟦WORD⟧ makes a show": "because he makes a show",
      "a mask ⟦WORD⟧ godliness": "a mask of godliness",
      "because he is ⟦WORD⟧ almost.": "because he is but almost.",
      "Hypocrites los⟦?1⟧, all": "Hypocrites lose all",
      "recompence a ⟦?1⟧othful": "recompence a slothful",
      "Matth. ⟦?1⟧. 5.": "Matth. 6. 5.",
      "draws them. ⟦WORD⟧ natural man": "draws them. A natural man",
      "not loving ⟦WORD⟧ A godly man": "not loving God. A godly man",
      "Rom. ⟦?1⟧. 23": "Rom. 6. 23",
      "Lists himself ⟦WORD⟧ Gods Family": "Lists himself in Gods Family",
      "an in⟦?1⟧emination": "an ingemination",
      "⟦?2⟧y ear is bored": "My ear is bored",
      "but ⟦?1⟧e at the will": "but be at the will",
      "Thy will ⟦WORD⟧ done": "Thy will be done",
      "and say, ⟦WORD⟧ servant?": "and say, My servant?",
      "fac⟦?1⟧enda": "facienda",
      "I have ⟦?1⟧esteemed": "I have esteemed",
      "food. ⟦?1⟧ Above riches": "food. 2. Above riches",
      "preach⟦?1⟧ng": "preaching",
      "life and mo⟦?1⟧ on": "life and motion",
      "aware, ⟦WORD⟧ Soul made me": "aware, my Soul made me",
      "Ammin⟦?2⟧i": "Amminadib",
      "The Sp⟦?1⟧ rit": "The Spirit",
      "an Hog⟦?1⟧sty": "an Hog-sty",
      "caelo ⟦?1⟧orda": "caelo corda",
      "from that ⟦WORD⟧ he bears": "from that love he bears",
      "of ⟦?1⟧o reputation": "of no reputation",
      "So I may say ⟦WORD⟧ all": "So I may say of all",
      "bo⟦?1⟧ rowed": "borrowed",
      "For ⟦WORD⟧ maketh thee": "For who maketh thee",
      "proud of ⟦WORD⟧ light": "proud of her light",
      "not properly ⟦?1⟧ grace": "not properly a grace",
      "false zeal? ⟦WORD⟧ the Tribunes": "false zeal? When the Tribunes",
      "Treasur⟦?1⟧es": "Treasuries",
      "Isa. 3⟦?2⟧8.": "Isa. 39. 8.",
      "berea⟦?1⟧ing": "bereaving",
      "Lev. 10. ⟦WORD⟧ Aaron": "Lev. 10. 3. Aaron",
      "Foot⟦?1⟧osts": "Foot-posts",
      "unite ⟦?1⟧ion.": "unite Sion.",
      "but hee ⟦WORD⟧ not keep": "but hee will not keep",
      "praedominant ⟦WORD⟧.": "praedominant sin.",
      "Io⟦?1⟧. 4. 9": "Ion. 4. 9",
      "Isa, ⟦?1⟧. 3.": "Isa. 40. 3.",
      "Car⟦?1⟧eir": "Career",
      "answering ⟦?2⟧ gain": "answering again",
      "affairs go in ⟦WORD⟧ soul": "affairs go in his soul",
      "Nahum. ⟦?1⟧ 14.": "Nahum. 1. 14.",
      "Psa. 69. 2⟦?1⟧.": "Psa. 69. 22.",
      "as I⟦?1⟧phtha": "as Iephtha",
      "Pro. 10. ⟦?1⟧.": "Pro. 10. 7.",
      "Io⟦?1⟧ 9. 6.": "Iob 9. 26.",
      "that ⟦?1⟧ vercometh": "that overcometh",
      "Mi⟦?1⟧o⟦?2⟧s": "Miosis",
      "dishear⟦?1⟧en": "dishearten",
      "an hard⟦?1⟧heart": "an hard heart",
      "work of ⟦WORD⟧ own grace": "work of his own grace",
      "should ⟦WORD⟧ married": "should be married",
      "be del⟦?2⟧ neated": "be delineated",
      "the godly ⟦?1⟧ans Effigies": "the godly mans Effigies",
      "at⟦?1⟧ languid": "and languid",
      "a whe⟦?1⟧ to duty": "a whet to duty",
      "W⟦?1⟧ unto you": "Wo unto you",
      "all y⟦?1⟧e when": "all … when",
      "patient ⟦?1⟧ame of soul": "patient frame of soul",
      "is fil⟦?1⟧ al": "is filial",
      "take thy ⟦?1⟧ase": "take thy ease",
      "an he⟦?1⟧p of stones": "an heap of stones",
      "duty, ⟦?1⟧hee will": "duty, hee will",
      "Al⟦?1⟧ master": "Alas master",
      "and wh⟦?1⟧ hast thou": "and what hast thou",
      "service⟦?1⟧we owe": "service we owe",
      "Never did any⟦?1⟧ who": "Never did any who",
    },
  },
  {
    kind: 'tcp', tcp: 'A65309', id: 'watson-religion-our-true-interest',
    fix: (b) => { const i = b.chapters.findIndex((c) => /^Practical Notes/.test(c.title)); if (i >= 0) { b.chapters[i + 1].blocks.unshift(...b.chapters[i].blocks); b.chapters.splice(i, 1); } }, title: 'Religion Our True Interest', author: 'Thomas Watson', year: 1682, category: 'puritan',
    flags: ['--level', '2'],
    description: 'Practical notes on Malachi 3:16–18 — those who feared the Lord spake often one to another, and thought upon his name — and the reward of the godly (reprinted in modern times as “The Great Gain of Godliness”). First edition of 1682, original spelling.',
    gaps: {
      "Gen. ⟦?2⟧, 39.": "Gen. 30. 39.",
    },
  },
  {
    kind: 'tcp', tcp: 'A65308', id: 'watson-plea-for-the-godly', title: 'A Plea for the Godly', author: 'Thomas Watson', year: 1672, category: 'puritan',
    fix: (b) => {
      splitAt(b, /Righteous Mans Excellency/i, 'The Text Opened', [
        [/^1\. Wherein a righteous man is more excellent than another/, 'Wherein and Why the Righteous Man Is More Excellent'],
        [/^Use 1\./, 'Use 1: How Highly God Esteems the Righteous'],
        [/^2 Use\./, 'Use 2: A Trial Whether We Are Righteous'],
        [/^Use 3\./, 'Use 3: An Encouragement to Piety'],
        [/^Use 4\./, 'Use 4: Consolation to the Dejected Righteous'],
      ]);
    },
    description: 'Watson on Proverbs 12:26, “the righteous is more excellent than his neighbour”: wherein the excellency of a righteous person consists, and an exhortation to be such. First edition of 1672, original spelling.',
    gaps: {
      "Exod. 14 15, ⟦?+⟧1.": "Exod. 14. 21.",
      "Mitre o⟦?+⟧ Linnen": "Mitre or Linnen",
      "* a ⟦?+⟧ ner is": "a sinner is",
      "Psal. 11⟦?+⟧. 30.": "Psal. 119. 30.",
      "1 Joh. ⟦WORD⟧. 18.": "1 Joh. 5. 18.",
      "fit that ⟦?+⟧e should": "fit that he should",
      "uno ⟦?+⟧ntuitu": "uno intuitu",
      "a ⟦?+⟧Levite": "a Levite",
      "arrow ⟦WORD⟧ comes": "arrow [Hebrew] comes",
      "bi⟦?+⟧d reproaches": "bind reproaches",
      "because ⟦?+⟧e were glad": "because ye were glad",
    },
  },
  {
    kind: 'tcp', tcp: 'A65303', id: 'watson-mischief-of-sin', title: 'The Mischief of Sin', author: 'Thomas Watson', year: 1671, category: 'puritan',
    fix: (b) => splitAt(b, /^The Mischief of Sin/i, 'The Text Opened', [
      [/^1\. How many wayes sin brings a man low/, 'How Many Ways Sin Brings a Man Low', 2],
      [/^2\. Why sin must needs bring a man low/, 'Why Sin Must Needs Bring a Man Low'],
      [/^Use 1\. Informat/, 'Use 1: Information — the Sins That Have Brought Us Low'],
      [/^Use 2\. Exhortation/, 'Use 2: Exhortation — How to Behave When Brought Low'],
    ]),
    description: 'Watson on Psalm 106:43, “they were brought low for their iniquity”: how sin brings a person low in body, estate, name and soul, with counsel to flee it. First edition of 1671, original spelling.',
    gaps: {
      "Col. 1.⟦?1⟧.": "Col. 1. 6.",
    },
  },
  {
    kind: 'tcp', tcp: 'A65294', id: 'watson-duty-of-self-denial', title: 'The Duty of Self-Denial', author: 'Thomas Watson', year: 1675, category: 'puritan',
    flags: ['--level', '2'],
    description: 'Watson’s short treatise on Luke 9:23, “If any man will come after me, let him deny himself”: what self-denial is, why it is necessary, and helps to it. First edition of 1675, original spelling.',
    gaps: {},
  },
  // ───────────── John Owen ─────────────
  {
    kind: 'ccel', work: 'owen/communion', id: 'owen-communion-with-god', title: 'Of Communion with God the Father, Son, and Holy Ghost', author: 'John Owen', year: 1657, category: 'puritan',
    description: 'Owen’s classic on the believer’s fellowship with each person of the Trinity: with the Father in love, with the Son in grace (including the famous digressions on the excellencies of Christ), and with the Holy Ghost as Comforter.',
    flags: ['--exclude', 'ii', '--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b, { parts: [[/^Part I\b/, 'Part I'], [/^Part II\b/, 'Part II'], [/^Part III\b/, 'Part III']] }); },
  },
  {
    kind: 'ccel', work: 'owen/temptation', id: 'owen-of-temptation', title: 'Of Temptation', author: 'John Owen', year: 1658, category: 'puritan',
    description: 'Owen on Matthew 26:41, “Watch and pray, that ye enter not into temptation”: the nature and power of temptation, the danger of entering into it, and the means of preventing that danger.',
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b); },
  },
  {
    kind: 'ccel', work: 'owen/indwellingsin', id: 'owen-indwelling-sin', title: 'Indwelling Sin in Believers', author: 'John Owen', year: 1667, category: 'puritan',
    description: 'Owen on Romans 7:21, “I find then a law”: the nature, power, deceit and prevalency of the remainders of indwelling sin in believers — a companion to his Mortification of Sin.',
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b); },
  },
  {
    kind: 'ccel', work: 'owen/glory', id: 'owen-glory-of-christ', title: 'Meditations and Discourses on the Glory of Christ', author: 'John Owen', year: 1684, category: 'puritan',
    description: 'Owen’s last work, written as he was dying: meditations on John 17:24 on beholding the glory of Christ by faith in this life and by sight in heaven, with the application to the unconverted and to believers under spiritual decay (1691).',
    flags: ['--skip', OWEN_SKIP, '--rename', 'ii.ii=Part II. Preface'],
    fix: (b) => { owenTitles(b, { restartParts: ['', 'Part II'] }); },
  },
  {
    kind: 'ccel', work: 'owen/spirituallyminded', id: 'owen-spiritually-minded', title: 'The Grace and Duty of Being Spiritually Minded', author: 'John Owen', year: 1681, category: 'puritan',
    description: 'Owen on Romans 8:6, “To be spiritually minded is life and peace”: spiritual-mindedness as it is seen in our thoughts and in our affections, with directions for those whose affections have decayed.',
    flags: ['--level', '3', '--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b); },
  },
  {
    kind: 'ccel', work: 'owen/psalm130', id: 'owen-psalm-130', title: 'A Practical Exposition upon Psalm 130', author: 'John Owen', year: 1668, category: 'puritan',
    description: 'Owen’s exposition of “Out of the depths have I cried unto thee” — above all of verse 4, “But there is forgiveness with thee, that thou mayest be feared” — the soul in the depths of sin, the discovery of forgiveness in God, and waiting on him.',
    flags: ['--level', '3', '--prefix-parent', '--skip', OWEN_SKIP],
    fix: (b) => {
      const verse = { 'Verses first and second': 'Verses 1–2', 'Verse third': 'Verse 3', 'Verse fourth': 'Verse 4', 'Verses fifth and sixth': 'Verses 5–6', 'Verses seventh and eighth': 'Verses 7–8' };
      for (const c of b.chapters) {
        c.title = c.title.replace(/^A Practical Exposition upon Psalm CXXX: /, '');
        for (const [k, v] of Object.entries(verse)) if (c.title.startsWith(k)) c.title = c.title.replace(k, v);
        c.title = c.title.replace(/^Psalm CXXX$/, 'Psalm 130').replace(/^Psalm CXXX: (.)/, (m, ch) => `Psalm 130: ${ch.toUpperCase()}`).replace(/^To the reader$/, 'To the Reader');
      }
    },
  },
  {
    kind: 'ccel', work: 'owen/deathofdeath', id: 'owen-death-of-death', title: 'The Death of Death in the Death of Christ', author: 'John Owen', year: 1647, category: 'puritan',
    description: 'Owen’s classic defence of particular redemption: the end the Father, Son and Spirit intended in the death of Christ, the arguments for its effectual accomplishment, and answers to the arguments for universal redemption.',
    flags: ['--skip', OWEN_SKIP],
    fix: (b) => { owenTitles(b, { restartParts: ['Book I', 'Book II', 'Book III', 'Book IV'] }); },
  },
  {
    kind: 'ccel', work: 'owen/pneum', id: 'owen-holy-spirit', title: 'A Discourse Concerning the Holy Spirit', author: 'John Owen', year: 1674, category: 'puritan',
    description: 'Owen’s Pneumatologia (Books I–V, 1674): the name, deity and personality of the Holy Spirit, his work in the old creation and in the human nature of Christ, and his work in regeneration and sanctification, with the necessity of holiness.',
    flags: ['--chunk', '90000', '--only', 'i.iii,i.v,i.vi,i.vii,i.viii,i.ix', '--level', '3', '--skip', OWEN_SKIP, '--rename', 'i.iii=To the Readers'],
    fix: (b) => { owenTitles(b, { restartParts: ['Book I', 'Book II', 'Book III', 'Book IV', 'Book V'] }); },
  },
  {
    kind: 'ccel', work: 'owen/pneum', id: 'owen-holy-spirit-in-prayer', title: 'The Work of the Holy Spirit in Prayer', author: 'John Owen', year: 1682, category: 'puritan',
    description: 'Owen on Galatians 4:6 and Romans 8:26, “the Spirit itself maketh intercession for us”: the Spirit of grace and supplication, the nature of prayer in the Spirit, and mental prayer, with a defence of free prayer against set forms.',
    flags: ['--only', 'i.xiii', '--level', '3', '--skip', OWEN_SKIP, '--rename', 'i.xiii.iii=Preface to the Reader'],
    fix: (b) => { owenTitles(b); },
  },
  // ───────────── William Jay ─────────────
  {
    kind: 'ocr', scans: ['christiancontem00jayw', 'christianconte00jayw'], id: 'jay-christian-contemplated', title: 'The Christian Contemplated', author: 'William Jay', year: 1826, category: 'devotional',
    description: 'Twelve lectures delivered at Argyle Chapel, Bath, following the believer through life: the Christian in Christ, in the closet, the family, the church and the world, in prosperity and adversity, in sorrow and joy, in death, the grave and heaven. From a scan of the 1844 New York edition.',
    start: '^PREFACE', end: '^INDEX', chapter: '^LECTURE\\s+[IVXLCn]+\\.?\\s*$',
    heads: /^(\d{1,3}\s+)?(THE\s+CHRISTIAN,?|IN\s+[A-Za-z ]{3,30}\.?|PREFACE\.?)(\s+[\dIVXLCivxlc]{1,5})?$/i,
    fix: (b) => {
      const names = ['in Christ', 'in the Closet', 'in the Family', 'in the Church', 'in the World', 'in Prosperity', 'in Adversity', 'in His Spiritual Sorrows', 'in His Spiritual Joys', 'in Death', 'in the Grave', 'in Heaven'];
      for (const c of b.chapters) { const m = c.title.match(/^Lecture ([IVXL]+)\b/); if (m) c.title = `Lecture ${m[1]}. The Christian ${names[roman(m[1]) - 1]}`; }
      ocrTidy(b);
    },
  },
  {
    kind: 'ocr', scans: ['lecturesonfemale00jayw', 'lecturesonfemale01jayw'], id: 'jay-female-scripture-characters', title: 'Lectures on Female Scripture Characters', author: 'William Jay', year: 1853, category: 'sermons',
    description: 'Jay’s last book: twenty-two lectures, first preached at Bath in the early 1800s, on women of the Bible — the Shunammite, Mary Magdalene, Hannah, Anna, the woman of Samaria, Lydia, Dorcas, Martha and Mary, Lot’s wife and others. From a scan of the 1854 New York edition.',
    start: '^PREFACE', end: '^THE\\s+END', chapter: '^LECT[UE][RBE]+\\s+[IVXLCYnl]+\\.?\\s*$',
    omit: [[/^CONTENTS/, /^LECTURE\s+I\.\s*$/, 2]],
    heads: /^(\d{1,3}\s+)?[A-Z' ,.—-]{4,40}(\s+[\dIVXLCivxlc]{1,5})?$/,
    fix: (b) => {
      const names = ['The Shunammite (I)', 'The Shunammite (II)', 'The Shunammite (III)', 'Mary Magdalene (I)', 'Mary Magdalene (II)', 'Hannah (I)', 'Hannah (II)', 'Anna, the Prophetess',
        'The Woman of Canaan', 'The Woman Who Anointed the Saviour’s Feet', 'The Poor Widow', 'The Penitent Sinner', 'The Woman of Samaria (I)', 'The Woman of Samaria (II)', 'The Woman of Samaria (III)',
        'The Woman of Samaria (IV)', 'Lydia', 'Dorcas', 'The Elect Lady', 'The Deformed Daughter of Abraham', 'Martha and Mary', 'Lot’s Wife'];
      const lec = b.chapters.filter((c) => /^Lect/i.test(c.title));
      if (lec.length !== names.length) throw new Error(`expected ${names.length} lectures, found ${lec.length}: ${b.chapters.map((c) => c.title).join(' / ')}`);
      lec.forEach((c, i) => { c.title = `Lecture ${i + 1}. ${names[i]}`; });
      ocrTidy(b);
    },
  },
  {
    kind: 'ocr', scans: ['thoughtsonmarria00jayw'], id: 'jay-thoughts-on-marriage', title: 'Thoughts on Marriage', author: 'William Jay', year: 1833, category: 'devotional',
    description: 'Jay’s writings on Christian marriage gathered in one volume: an essay on the duty of marrying “only in the Lord,” the sermon “The Mutual Duties of Husbands and Wives” (1801), “The Wife’s Advocate,” a charge to a minister’s wife, and “Domestic Happiness.” From a scan of the 1833 Boston edition.',
    start: '^ADVERTISEMENT', end: '^UC\\s+SOUTHERN',
    chapter: '^(CHAPTER\\s+[IVXL]+\\.?|MUTUAL\\.?\\s+DUTIES|(THE\\s+)?WIFE.S\\s+ADVOCATE\\.?|A\\s+CHARGE|DOMESTIC\\s+HAPPINESS\\.?)\\s*$',
    heads: /^(\d{1,3}\s+|J04\s+)?(ESSAY\s+ON\s+MARRIAGE|THE\s+MUTUAL\s+DUTIES|TO\s+THE\s+MUTUAL\s+DUTIES|THE\s+WIFE'S\s+ADVOCATE|DOMESTIC\s+HAPPINESS|A\s+CHARGE)[.,]?(\s+\S{1,4})?$/,
    fix: (b) => {
      const names = [[/^Preface/, 'Advertisement (1806)'], [/^Chapter I\./, 'Essay on Marriage, Chapters I–II. The Marriage Relation, and the Law Laid Down'],
        [/^Chapter III/, 'Essay on Marriage, Chapter III. The Evils of Transgressing the Injunction'], [/^Chapter IV/, 'Essay on Marriage, Chapter IV. The Mischief Historically Considered'],
        [/^Chapter V\./, 'Essay on Marriage, Chapter V. Excuses Examined'], [/^Chapter VI\./, 'Essay on Marriage, Chapter VI. When This Law Is Not Broken'],
        [/^Chapter VII/, 'Essay on Marriage, Chapter VII. Piety Essential to Choice, yet Not Sufficient Alone'], [/^Mutual/, 'The Mutual Duties of Husbands and Wives'],
        [/^Wife/, 'The Wife’s Advocate'], [/^A charge/i, 'A Charge to the Wife of a Minister'], [/^Domestic/, 'Domestic Happiness']];
      for (const c of b.chapters) { const n = names.find(([re]) => re.test(c.title)); if (!n) throw new Error(`unexpected chapter ${c.title}`); c.title = n[1]; }
      eachBlock(b, (x) => (typeof x === 'object' && x.t === 'h' && /^Essay on marriage\.?$/i.test(x.text) ? null : x));
      // the discourses' title pages
      const ch = (re) => b.chapters.find((c) => re.test(c.title));
      const md = ch(/^The Mutual Duties/);
      if (/^OCCASI/.test(txt(md.blocks[0]))) md.blocks.splice(0, 3, 'A Discourse occasioned by the marriage of R— S—, Esq., of M—. Preached in Argyle Chapel, Bath, August 16, 1801.');
      const charge = ch(/^A Charge/);
      if (/TO HA/i.test(txt(charge.blocks[0]))) charge.blocks.splice(0, 3, 'Intended to have been addressed to the wife of a minister, at the ordination of her husband.');
      eachBlock(b, (x) => (x === 'Mj READER,' ? 'My Reader,' : x));
      ocrTidy(b);
    },
  },
  {
    kind: 'ocr', scans: ['prayersforuseoffdms00jayw', 'prayersforuseoff00jayw'], id: 'jay-prayers-for-families', title: 'Prayers for the Use of Families', author: 'William Jay', year: 1820, category: 'devotional',
    description: 'Jay’s “Domestic Minister’s Assistant”: morning and evening prayers for family worship through several weeks, with forms of prayer for special occasions and seasons, short petitions and thanksgivings. From a scan of the 1834 New York edition, whose editor adapted a few local references for American readers; his appendix of other prayers is omitted.',
    start: '^PREFACE\\s*$', end: '^APPENDIX\\.?\\s*$',
    omit: [[/^CONTENTS\.?$/, /^FAMILY\s+PRAYERS\.?$/]],
    chapter: '^((FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH)\\s+W\\S{2,4}[.,]?|FORMS\\s+OF\\s+PRAYER|PETITIONS|ADDRESSES|THANKSGIVINGS|ADVERTISEMENT\\.?)\\s*$',
    heads: /^(\d{1,3}\s+)?(\w+\s+)?(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH)\s+WE[A-Z]+[.,]?(\s+\d{1,3})?$|^(\d{1,3}\s+)?(PREFACE|ADVERTISEMENT|SELECT OCCASIONS|FORMS OF PRAYER)[.,]?(\s+\S{1,5})?$/,
    fix: (b) => {
      const name = (t) => {
        const w = t.match(/^(first|second|third|fourth|fifth|sixth|seventh|eighth)\b/i);
        if (w) return `${w[1][0].toUpperCase()}${w[1].slice(1).toLowerCase()} Week`;
        return [[/^Forms/i, 'Prayers for Select Occasions'], [/^Petitions/i, 'Petitions for Particular Occasions'], [/^Addresses/i, 'Addresses for Particular Seasons'],
          [/^Thanksgivings/i, 'Thanksgivings for Particular Events'], [/^Advertisement third/i, 'Advertisement to the Third American Edition'], [/^Advertisement/i, 'Advertisement'], [/^Preface/i, 'Preface']].find(([re]) => re.test(t))?.[1] || t;
      };
      const out = [];
      for (const c of b.chapters) {
        const n = name(c.title);
        const prev = out[out.length - 1];
        // the day's heading that the converter folded into the week's title ("First week. Sunday morning")
        const day = c.title.match(/\.\s*((?:sun|mon|tues|wednes|thurs|fri|satur)day\s+(?:morning|evening))/i);
        if (day) c.blocks.unshift({ t: 'h', text: day[1].replace(/^./, (x) => x.toUpperCase()) });
        const occ = c.title.match(/^Petitions particular occasions (for .*)$|^Thanksgivings for particular events\. (.*)$/i);
        if (occ) c.blocks.unshift({ t: 'h', text: (occ[1] || occ[2]).replace(/^./, (x) => x.toUpperCase()) });
        if (prev && prev.title === n) prev.blocks.push(...c.blocks); else out.push({ title: n, blocks: c.blocks });
      }
      b.chapters = out.filter((c) => !/American Edition/.test(c.title));
      ocrTidy(b);
    },
  },
  {
    kind: 'ocr', scans: ['autobiographyofr00jayw', 'autobiographyofr00jayw_1'], id: 'jay-autobiography', title: 'The Autobiography of William Jay', author: 'William Jay', year: 1854, category: 'biography',
    description: 'Jay’s own story of his life and sixty-two years’ ministry at Argyle Chapel, Bath, told in letters to his children, with his reminiscences of John Newton, Wilberforce, Hannah More, Rowland Hill, Robert Hall and others; completed by the editors George Redford and John Angell James with an account of his last years and a selection of his letters. From a scan of the 1855 London edition.',
    start: '^PART\\s+I\\.\\s*$', end: '^APPENDIX\\.?\\s*$',
    omit: [[/^CONTENTS\.?$/, /^PART\s+I\.\s*$/, 2]],
    heads: /AUTOBIOGRAPHY\s+OF|\[\s*L[EI]T\.|^\d{1,3}\s+[A-Z][A-Z.,'^ ]+$|^[A-Z][A-Z.,'^ ]+\s+\d{1,3}$/,
    chapter: '^(PART\\s+[IVl1]+\\.?|LETTER\\s+[IVXLCYyl1]+[.,]?|[RE]EV[.,]\\s+JOHN\\s+NEWTON|[RE]EV[.,]\\s+JOHN\\s+RYLAND|WILLIAM\\s+WILBERFORCE|MRS\\.\\s+HANNAH\\s+MORE|[RE]EV[.,]\\s+ROWLAND\\s+HILL|[RE]EV[.,]\\s+RICHARD\\s+CECIL|[RE]EV[.,]\\s+SAMUEL\\s+PEARCE|[RE]EV[.,]\\s+ROBERT\\s+HALL|[RE]EV[.,]\\s+JOSEPH\\s+HUGHES|[RE]EV[.,]\\s+JOHN\\s+FOSTER|LADY\\s+MAXWELL|MR\\.\\s+HOLMES|MR\\.\\s+WELSH|(MR\\.\\s+)?ROBERT\\s+SPEAR|MISS\\s+(ELIZA\\s+)?PROTHEROE|MRS\\.\\s+SMITH|(MR\\.\\s+)?JOHN\\s+POYNDER|RAMMOHUN\\s+ROY|[RE]EV[.,]\\s+THOMAS\\s+TUPPEN|(MR\\.\\s+)?(\\S+\\s+)?YESCOMBE|D[RE]\\.\\s+(THOMAS\\s+)?COGAN|[RE]EV[.,]\\s+BENJAMIN\\s+DAVIES|[RE]EV[.,]\\s+THOMAS\\s+HAWEIS)[^\\d]*$',
    fix: (b) => {
      const people = [['NEWTON', 'Rev. John Newton'], ['RYLAND', 'Rev. John Ryland, Senior'], ['WILBERFORCE', 'William Wilberforce, Esq.'], ['HANNAH', 'Mrs. Hannah More'], ['ROWLAND', 'Rev. Rowland Hill'],
        ['CECIL', 'Rev. Richard Cecil'], ['PEARCE', 'Rev. Samuel Pearce'], ['ROBERT HALL', 'Rev. Robert Hall'], ['HUGHES', 'Rev. Joseph Hughes'], ['FOSTER', 'Rev. John Foster'], ['MAXWELL', 'Lady Maxwell, and Rev. John Wesley'],
        ['HOLMES', 'Mr. Holmes'], ['WELSH', 'Mr. Welsh'], ['SPEAR', 'Mr. Robert Spear'], ['PROTHEROE', 'Miss Protheroe'], ['SMITH', 'Mrs. Smith'], ['POYNDER', 'Mr. John Poynder'], ['RAMMOHUN', 'Rammohun Roy'],
        ['TUPPEN', 'Rev. Thomas Tuppen'], ['YESCOMBE', 'Mr. Yescombe'], ['COGAN', 'Dr. Cogan'], ['DAVIES', 'Rev. Benjamin Davies, D.D.'], ['HAWEIS', 'Rev. Thomas Haweis']];
      const out = [];
      let part = 'I';
      for (const c of b.chapters) {
        const t = c.title.toUpperCase();
        const pm = t.match(/^PART\s+([IVL1]+)/);
        if (pm) {
          part = pm[1].replace(/[L1]/g, 'I');
          c.title = { I: 'Autobiography', II: 'Part II. Supplement to the Autobiography, by the Editors', III: 'Part III. Reminiscences of Distinguished Contemporaries', IV: 'Part IV. Selections from the Correspondence' }[part] || c.title;
          if (part === 'I') c.title = 'The Editors’ Introduction, and Autobiography, Letter 1'; // Part I opens with the first letter
        } else if (/^LETTER/.test(t) && part === 'I') {
          c.title = `Autobiography, Letter ${out.filter((x) => /Autobiography, Letter/.test(x.title)).length + 1}`;
        } else {
          const p = part === 'III' && people.find(([k]) => t.replace(/\s+/g, ' ').includes(k));
          if (p) c.title = `Reminiscences: ${p[1]}`;
          else { out[out.length - 1].blocks.push(...c.blocks); continue; } // a stray match inside a part
        }
        const prev = out[out.length - 1];
        if (prev && prev.title === c.title) prev.blocks.push(...c.blocks); else out.push(c);
      }
      b.chapters = out;
      // very long parts (the editors' supplement, the letters) → parts of about 45,000 characters
      b.chapters = b.chapters.flatMap((c) => splitLong(c, 60000));
      ocrTidy(b);
    },
  },
];

// ════════════════════════════════ downloads ════════════════════════════════
function download(url, file) {
  if (existsSync(file)) return file;
  console.log(`  downloading ${url}`);
  mkdirSync(dirname(file), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try { execFileSync('curl', ['-sSfL', '--retry', '3', '-o', file, url], { stdio: 'inherit' }); return file; } catch (e) {
      if (attempt >= 3) throw e;
    }
  }
}

// ════════════════════════════════ EEBO-TCP → ThML ════════════════════════════════
const SKIP_FRONT = new Set(['title_page', 'errata', 'index', 'table', 'table_of_contents', 'contents', 'publishers_advertisement', 'advertisement', 'imprimatur', 'license']);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain text of a TEI node: notes dropped, gaps as sentinels, abbreviations expanded. */
function teiText(node) {
  if (typeof node === 'string') return node;
  switch (node.name) {
    case 'note': case 'pb': case 'milestone': case 'figure': case 'trailer': return '';
    case 'gap': {
      if (node.attrs.reason === 'foreign') return '⟦FOREIGN⟧';
      if (node.attrs.reason === 'duplicate') return '';
      const ext = node.attrs.extent || '';
      if (/word|span|line/.test(ext)) return ' ⟦WORD⟧ ';
      const n = ext.match(/^(\d) letters?$/);
      return n ? `⟦?${n[1]}⟧` : '⟦?+⟧';
    }
    case 'am': return '';
    case 'g': {
      const ref = node.attrs.ref || '';
      if (ref === 'char:punc') return '⟦P⟧';
      if (/EOL|cmbAbbrStroke/.test(ref)) return '';
      return node.children.map(teiText).join('');
    }
    default: return node.children.map(teiText).join('');
  }
}
const kids = (n) => n.children.filter((c) => typeof c !== 'string');
const BLOCKISH = new Set(['p', 'q', 'list', 'lg', 'table', 'div', 'head', 'epigraph', 'opener', 'closer', 'quote', 'sp']);

/** Serialise the block content of a TEI element as ThML-ish markup. */
function teiBlocks(node, out) {
  for (const c of node.children) {
    if (typeof c === 'string') { if (c.trim()) out.push(`<p>${esc(c.trim())}</p>`); continue; }
    switch (c.name) {
      case 'head': case 'note': case 'pb': case 'milestone': case 'figure': case 'trailer': case 'bibl': break;
      case 'p': case 'salute': case 'signed': case 'dateline': case 'byline': case 'argument':
        if (kids(c).some((k) => BLOCKISH.has(k.name))) { teiInline(c, out); } else out.push(`<p>${esc(teiText(c))}</p>`);
        break;
      case 'opener': case 'closer': teiBlocks(c, out); break;
      case 'epigraph': {
        const ref = kids(c).filter((k) => k.name === 'bibl').map(teiText).join(' ').trim() || (find(c, (e) => e.name === 'bibl') ? teiText(find(c, (e) => e.name === 'bibl')) : '');
        const body = kids(c).filter((k) => k.name !== 'bibl').map((k) => (k.name === 'q' ? k.children.filter((x) => typeof x === 'string' || x.name !== 'bibl').map(teiText).join('') : teiText(k))).join(' ').trim();
        if (body) out.push(`<p>${esc(`⟦SIG⟧${body}⟦REF⟧${ref}`)}</p>`);
        break;
      }
      case 'q': case 'quote': {
        const inner = [];
        if (kids(c).some((k) => BLOCKISH.has(k.name))) teiBlocks(c, inner); else inner.push(`<p>${esc(teiText(c))}</p>`);
        const ref = kids(c).filter((k) => k.name === 'bibl').map(teiText).join(' ').trim();
        if (ref) inner.push(`<p>${esc(ref)}</p>`);
        out.push(`<blockquote>${inner.join('')}</blockquote>`);
        break;
      }
      case 'list':
        for (const it of kids(c)) {
          if (it.name === 'head') out.push(`<p>${esc(teiText(it))}</p>`);
          if (it.name !== 'item') continue;
          const prev = c.children[c.children.indexOf(it) - 1];
          const label = prev && typeof prev !== 'string' && prev.name === 'label' ? teiText(prev).trim() + ' ' : '';
          if (kids(it).some((k) => BLOCKISH.has(k.name))) teiBlocks(it, out); else out.push(`<p>${esc(label + teiText(it))}</p>`);
        }
        break;
      case 'lg': out.push(`<verse>${kids(c).filter((l) => l.name === 'l').map((l) => `<l>${esc(teiText(l))}</l>`).join('')}</verse>`); break;
      case 'l': out.push(`<verse><l>${esc(teiText(c))}</l></verse>`); break;
      case 'table':
        out.push(`<table>${kids(c).filter((r) => r.name === 'row').map((r) => `<tr>${kids(r).filter((x) => x.name === 'cell').map((x) => `<td>${esc(teiText(x))}</td>`).join('')}</tr>`).join('')}</table>`);
        break;
      case 'div': break; // handled by the caller
      default: out.push(`<p>${esc(teiText(c))}</p>`);
    }
  }
}
/** A <p> that contains block children (a <q> or <list> inside a paragraph): split it. */
function teiInline(p, out) {
  let buf = '';
  const flush = () => { if (buf.trim()) out.push(`<p>${esc(buf)}</p>`); buf = ''; };
  for (const c of p.children) {
    if (typeof c !== 'string' && BLOCKISH.has(c.name) && !(c.name === 'q' && !kids(c).some((k) => BLOCKISH.has(k.name)))) { flush(); teiBlocks({ children: [c] }, out); } else buf += teiText(c);
  }
  flush();
}
function divTitle(div) {
  const heads = kids(div).filter((k) => k.name === 'head').map((h) => teiText(h).replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!heads.length) return '';
  // "THE DOCTRINE OF REPENTANCE." + "CHAP. I. A Praeliminary Discourse…" → keep the chapter heading
  const chap = heads.findIndex((h) => /^(CHAP|SECT)/i.test(h));
  const hs = chap > 0 ? heads.slice(chap) : heads;
  return hs.join(' ').replace(/\s+/g, ' ');
}
function teiDiv(div, depth, id, out, opts) {
  const title = divTitle(div) || (div.attrs.type || 'Text').replace(/_/g, ' ');
  out.push(`<div${depth} title="${esc(title)}" id="${id}">`);
  const subs = kids(div).filter((k) => k.name === 'div');
  if (!subs.length) teiBlocks(div, out);
  else {
    // content before, between and after the sub-divisions stays in order
    let i = 0;
    const pending = { children: [] };
    for (const c of div.children) {
      if (typeof c !== 'string' && c.name === 'div') {
        if (pending.children.length) { teiBlocks(pending, out); pending.children = []; }
        i++;
        teiDiv(c, depth + 1, `${id}.${i}`, out, opts);
      } else pending.children.push(c);
    }
    if (pending.children.length) teiBlocks(pending, out);
  }
  out.push(`</div${depth}>`);
}
function tcpToThml(xml, opts = {}) {
  // join words broken at line ends ("im-|piety"), even across a page break
  xml = xml.replace(/<g ref="char:EOL(?:un)?hyphen"\/>\s*(?:<pb[^>]*\/>\s*)*/g, '');
  const doc = parseXml(xml);
  const text = find(doc, (e) => e.name === 'text');
  const out = [];
  let n = 0;
  const skip = new Set([...SKIP_FRONT, ...(opts.skipFront || [])]);
  for (const part of kids(text).filter((k) => ['front', 'body', 'back'].includes(k.name))) {
    for (const div of kids(part).filter((k) => k.name === 'div')) {
      if (skip.has(div.attrs.type)) continue;
      teiDiv(div, 1, `d${++n}`, out, opts);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ThML><ThML.head></ThML.head><ThML.body>\n${out.join('\n')}\n</ThML.body></ThML>\n`;
}

// ════════════════════════════════ shared fix-ups ════════════════════════════════
const txt = (x) => (typeof x === 'string' ? x : x.text);
const normKey = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
function eachBlock(book, fn) {
  for (const c of book.chapters) c.blocks = c.blocks.map(fn).filter((x) => x !== null && x !== undefined);
}
/** "Blessed are the meek…" followed by "Matthew 5:5" → one sig block. */
function verseRefToSig(book) {
  const REF = /^(?:[1-3] )?[A-Z][a-z]+\.? \d+[:.] ?\d+(?:[-–, ]+\d+)*\.?$/;
  for (const c of book.chapters) {
    for (let i = 0; i < Math.min(3, c.blocks.length - 1); i++) {
      const [a, r] = [c.blocks[i], c.blocks[i + 1]];
      if (typeof a === 'string' && typeof r === 'string' && REF.test(r.trim()) && a.length < 400) {
        const verse = a.replace(/^[‘“'"]+|[’”'"]+$/g, '').replace(/[.,;:]$/, '');
        c.blocks.splice(i, 2, { t: 'sig', text: `“${verse}” — ${r.trim().replace(/\.$/, '')}` });
        break;
      }
      // a quoted verse alone: "‘Our Father which art in Heaven ’"
      if (i === 0 && typeof a === 'string' && /^[‘“]/.test(a) && a.length < 200 && /[’”]\s*(?:[A-Z][a-z]+ \d+: ?\d+\.?)?$/.test(a)) {
        const m = a.match(/^[‘“](.*?)\s*[’”]\.?\s*((?:[1-3] )?[A-Z][a-z]+ \d+: ?\d+)?\.?$/);
        if (m) c.blocks[0] = { t: 'sig', text: `“${m[1].replace(/[.,]$/, '')}”${m[2] ? ` — ${m[2].replace(/: /, ':')}` : ''}` };
        break;
      }
    }
  }
}
/** Drop a first paragraph that only repeats the chapter title. */
function dropTitleEcho(book) {
  for (const c of book.chapters) if (typeof c.blocks[0] === 'string' && normKey(c.blocks[0]) === normKey(c.title)) c.blocks.shift();
}
const ROMAN_N = { I: 1, V: 5, X: 10, L: 50, C: 100 };
function roman(r) { let n = 0; for (let i = 0; i < r.length; i++) { const v = ROMAN_N[r[i]], w = ROMAN_N[r[i + 1]] || 0; n += v < w ? -v : v; } return n; }
function capitalizeTitles(book) { for (const c of book.chapters) c.title = c.title.replace(/^[a-z]/, (ch) => ch.toUpperCase()); }

/**
 * Owen's chapters open with an "argument" (a summary of the chapter's heads separated by
 * dashes). Title each chapter "Chapter IV. <first head>", keep the full argument as an
 * indented paragraph at the top, and prefix the Part/Book when chapter numbers restart.
 */
function owenTitles(book, { parts = null, restartParts = null, maxLen = 110 } = {}) {
  let part = -1;
  for (const c of book.chapters) {
    let prefix = '';
    let t = c.title;
    if (parts) {
      const p = parts.find(([re]) => re.test(t));
      if (p) { prefix = `${p[1]}, `; t = t.replace(/^.*?:\s*/, ''); }
    }
    if (/^(Preface|To the|Original preface|Two attestations|Appendi)/i.test(t)) { c.title = c.title.replace(/\b(reader|readers)\b/, (w) => w[0].toUpperCase() + w.slice(1)); continue; }
    const m = t.match(/^(Chapter [IVXLC]+|Digression [IVX]+)\.?\s*(.*)$/);
    if (!m) continue;
    if (restartParts && /^Chapter I$/.test(m[1])) part++;
    if (restartParts && part >= 0 && restartParts[part]) prefix = `${restartParts[part]}, `;
    let summary = m[2].trim();
    const first = c.blocks[0];
    let argument = '';
    if (typeof first === 'string') {
      const f = first.trim();
      const dup = summary && normKey(f).startsWith(normKey(summary).slice(0, 60));
      const looksArg = !summary && (f.length < 300 || (f.length < 2500 && (f.match(/—/g) || []).length >= 2)) && c.blocks.length > 1;
      if (dup || looksArg) { argument = f; c.blocks.shift(); if (!summary) summary = f; }
    }
    if (!argument && summary.includes('—')) argument = summary;
    let short = summary.split(/\s*—\s*/)[0].replace(/[\s.,;:]+$/, '');
    if (short.length > maxLen) {
      const cut = short.slice(0, maxLen);
      short = cut.slice(0, Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' '))).replace(/[\s,;:]+$/, '') + '…';
    }
    c.title = `${prefix}${m[1]}${short ? `. ${short}` : ''}`;
    if (argument && normKey(argument) !== normKey(short)) c.blocks.unshift({ t: 'q', text: argument.replace(/\s*—\s*/g, ' — ') });
  }
}

/**
 * Split one long undivided discourse into chapters at the paragraphs that begin its main
 * heads. `at` lists [regex for the paragraph's opening, chapter title, nth match (default 1)].
 * The titles are plain descriptions of the heads, in modern spelling.
 */
function splitAt(book, chapterRe, firstTitle, at) {
  const ci = book.chapters.findIndex((c) => chapterRe.test(c.title));
  if (ci < 0) throw new Error(`splitAt: no chapter matching ${chapterRe}`);
  const blocks = book.chapters[ci].blocks;
  const cuts = [];
  let from = 1;
  for (const [re, title, nth = 1] of at) {
    let k = from - 1, seen = 0;
    while (seen < nth) { k = blocks.findIndex((b, i) => i > k && re.test(txt(b))); if (k < 0) throw new Error(`splitAt: ${re} not found in ${book.id}`); seen++; }
    cuts.push([k, title]);
    from = k + 1;
  }
  const parts = [];
  let start = 0, title = firstTitle;
  for (const [k, t] of cuts) { parts.push({ title, blocks: blocks.slice(start, k) }); start = k; title = t; }
  parts.push({ title, blocks: blocks.slice(start) });
  book.chapters.splice(ci, 1, ...parts);
}

// ── EEBO-TCP clean-up ──
let VOCAB = null;
/** Word and word-pair counts from the transcribed (non-OCR) books in the library and from every
 *  EEBO-TCP text downloaded for this build (the spelling of the period). */
function vocabulary() {
  if (VOCAB) return VOCAB;
  const uni = new Map(), bi = new Map(), caps = new Map();
  const add = (s) => {
    for (const m of s.matchAll(/(?<=[a-z,;] )([A-Z][a-z']+)/g)) { const w = m[1].toLowerCase(); caps.set(w, (caps.get(w) || 0) + 1); }
    let prev = null;
    for (const m of s.toLowerCase().matchAll(/[a-z']+|[^a-z'\s]+/g)) {
      const w = m[0];
      if (!/^[a-z']+$/.test(w)) { prev = null; continue; }
      uni.set(w, (uni.get(w) || 0) + 1);
      if (prev) { const k = `${prev} ${w}`; bi.set(k, (bi.get(k) || 0) + 1); }
      prev = w;
    }
  };
  const ours = new Set(BOOKS.map((b) => `${b.id}.book`));
  for (const f of readdirSync(LIB)) {
    if (!f.endsWith('.book') || ours.has(f)) continue;
    try { const b = JSON.parse(readFileSync(join(LIB, f), 'utf8')); if (/archive\.org/.test(b.source || '')) continue; for (const c of b.chapters) for (const x of c.blocks) add(txt(x)); } catch { /* ignore */ }
  }
  const tcpDir = join(RAW, 'tcp');
  if (existsSync(tcpDir)) {
    for (const f of readdirSync(tcpDir)) {
      if (!f.endsWith('.xml')) continue;
      add(readFileSync(join(tcpDir, f), 'utf8').replace(/<g ref="char:EOL(?:un)?hyphen"\/>\s*(?:<pb[^>]*\/>\s*)*/g, '')
        .replace(/[A-Za-z]*<gap[\s\S]*?<\/gap>[A-Za-z]*/g, ' | ').replace(/<note[\s\S]*?<\/note>/g, ' | ').replace(/<[^>]+>/g, ' '));
    }
  }
  VOCAB = { uni, bi, caps, words: [...uni.entries()] };
  return VOCAB;
}
/**
 * Fill the TCP's illegible-letter gaps. ⟦?1⟧ is one unreadable letter, ⟦?2⟧ two, ⟦?+⟧ one or
 * more. "pier⟦?1⟧ed" → the word that fits, preferring the one the neighbouring words make
 * likely ("with ⟦?1⟧ase to Hell" → "ease"); every such guess is listed with SHOW_GAPS=1 and
 * was checked by hand. A whole unreadable word (⟦WORD⟧) is never guessed. Entries in `manual`
 * ({ "exact text with ⟦…⟧ sentinels": "replacement" }) are applied first; whatever is still
 * unreadable becomes "…".
 */
function repairGaps(book, manual = {}) {
  const { uni, bi, caps, words } = vocabulary();
  const report = { auto: [], manual: 0, left: [] };
  const B = (a, b) => (a && b ? bi.get(`${a} ${b}`) || 0 : 0);
  const pick = (cands, prev, next) => {
    const scored = cands.map(([w, n]) => [w, Math.log(1 + n) + 3 * Math.log(1 + B(prev, w)) + 3 * Math.log(1 + B(w, next))]).sort((a, b) => b[1] - a[1]);
    if (!scored.length) return null;
    if (scored.length === 1 || scored[0][1] - scored[1][1] >= 2.5) return scored[0][0];
    return null;
  };
  const applyManual = (s) => { for (const [k, r] of Object.entries(manual)) if (s.includes(k)) { s = s.split(k).join(r); report.manual++; } return s; };
  const fill = (s) => {
    s = applyManual(s);
    // letters missing inside a word
    s = s.replace(/([A-Za-z']*)⟦\?(\d|\+)⟧([A-Za-z']*)/g, (m, pre, n, post, off, all) => {
      if (!pre && !post) return m;
      const prev = (all.slice(0, off).toLowerCase().match(/([a-z']+)[^a-z']*$/) || [])[1];
      const next = (all.slice(off + m.length).toLowerCase().match(/^[^a-z']*([a-z']+)/) || [])[1];
      const k = n === '+' ? '{1,4}' : `{${n}}`;
      const re = new RegExp(`^${pre.toLowerCase()}[a-z']${k}${post.toLowerCase()}$`);
      const w = pick(words.filter(([x, c]) => c >= 2 && re.test(x)), prev, next);
      if (!w) return m;
      let out = pre + w.slice(pre.length, w.length - post.length) + post;
      // a gap at the start of a word: capitalise names ("⟦?1⟧od" → "God") and sentence openings
      if (!pre && ((caps.get(w) || 0) > (uni.get(w) || 0) / 2 || /(^|[.?!]\s+)$/.test(all.slice(0, off)))) out = out[0].toUpperCase() + out.slice(1);
      report.auto.push(`${all.slice(Math.max(0, off - 30), off)}[${m} → ${out}]${all.slice(off + m.length, off + m.length + 30)}`);
      return out;
    });
    return applyManual(s); // keys may also be written against the text after the guesses above
  };
  eachBlock(book, (x) => (typeof x === 'string' ? fill(x) : { ...x, text: fill(x.text) }));
  // anything still unreadable → "…" (and report it)
  eachBlock(book, (x) => {
    const t = txt(x);
    if (!/⟦(\?.|WORD)⟧/.test(t)) return x;
    for (const m of t.matchAll(/⟦(\?.|WORD)⟧/g)) report.left.push(t.slice(Math.max(0, m.index - 60), m.index + 50));
    const s = t.replace(/[A-Za-z']*⟦\?.⟧[A-Za-z']*/g, '…').replace(/\s*⟦WORD⟧\s*/g, ' … ').replace(/…(\s*…)+/g, '…').replace(/…\./g, '…').replace(/\s+([,.;:])/g, '$1').replace(/ {2,}/g, ' ').trim();
    return typeof x === 'string' ? s : { ...x, text: s };
  });
  return report;
}
/** Text-level normalisation of EEBO-TCP output (printers' conventions, sentinels). */
function tcpTidy(book) {
  const tidy = (s) => s
    .replace(/⟦P⟧(?=\s+[A-Z])/g, '.').replace(/⟦P⟧/g, ',')
    .replace(/\bVV/g, 'W').replace(/\bvv/g, 'w')
    .replace(/\bV(?=[bcdfghjklmnpqrstvwxz])/g, 'U')
    .replace(/\s*⟦FOREIGN⟧\s*/g, (m) => ` [Greek] `)
    .replace(/\s+([,.;:?!)])/g, '$1').replace(/\(\s+/g, '(')
    .replace(/ {2,}/g, ' ').trim();
  // the printer's decorated initial + small capitals: "HEre is", "IT will", "Use 1. FRom all"
  const opening = (s) => s.replace(/^((?:Use\.?\s*\d*\.?\s*|\d+\.\s*)?)([A-Z])([A-Z]+)(?=[a-z]|\s+[a-z])/, (m, pre, a, b) => (/^(I|II|III|IV|VI|VII|VIII|IX|XI|XII|XIII|XIV|XV|XVI)$/.test(a + b) ? m : pre + a + b.toLowerCase()));
  const refCase = (r) => r.replace(/\b([A-Z])([A-Z]+)\b\.?/g, (m, a, b) => (/^[IVXLC]+$/.test(a + b) ? m : a + b.toLowerCase() + (m.endsWith('.') ? '.' : '')));
  eachBlock(book, (x) => {
    if (typeof x === 'string') {
      const s = opening(tidy(x));
      if (s.startsWith('⟦SIG⟧')) {
        const [body, ref] = s.slice(5).split('⟦REF⟧');
        const r = refCase((ref || '').trim().replace(/[.,]$/, ''));
        return { t: 'sig', text: `“${body.trim().replace(/[.,;:]$/, '')}”${r ? ` — ${r}` : ''}` };
      }
      return s;
    }
    return { ...x, text: opening(tidy(x.text)) };
  });
  // a bracketed diagram in the original ("I. A / Character / of the Godly.") → one line
  for (const c of book.chapters) {
    const out = [];
    for (const b of c.blocks) {
      const prev = out[out.length - 1];
      if (typeof b === 'string' && typeof prev === 'string' && prev.length < 30 && b.length < 40 && !/[.:;?!]$/.test(prev)) out[out.length - 1] = `${prev} ${b}`;
      else out.push(b);
    }
    c.blocks = out;
  }
  // "[Greek]" is Hebrew when the sentence says so
  eachBlock(book, (x) => {
    const t = txt(x);
    if (!t.includes('[Greek]')) return x;
    const s = t.replace(/\[Greek\]/g, (m, off) => (/Hebrew|Heb\./.test(t.slice(Math.max(0, off - 80), off + 80)) && !/Greek/.test(t.slice(Math.max(0, off - 80), off + 80)) ? '[Hebrew]' : m));
    return typeof x === 'string' ? s : { ...x, text: s };
  });
  // chapter titles: "CHAP. II. Shewing how…" → "Chapter II. Shewing how…"; "THE HAPPINESS OF Drawing near to GOD" → "The Happiness of Drawing near to God"
  const SMALLW = /^(a|an|and|as|at|but|by|for|from|in|into|of|on|or|the|to|unto|upon|with)$/i;
  for (const c of book.chapters) {
    if (!/^(CHAP|SECT)/i.test(c.title)) {
      c.title = c.title.replace(/\b[A-Z][A-Z']+\b/g, (w) => (/^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()))
        .split(' ').map((w, i) => (i > 0 && SMALLW.test(w) ? w.toLowerCase() : w)).join(' ');
    }
    c.title = c.title.replace(/^CHAP\.?\s*/i, 'Chapter ').replace(/^SECT(ION)?\.?\s*/i, 'Section ').replace(/\s*\.\s*$/, '')
      .replace(/^(Chapter|Section) (\d+|[IVXLC]+)\.?\s*/, '$1 $2. ').replace(/\.\s*$/, '').replace(/\bVse\b/g, 'Use').replace(/\bVV/g, 'W');
    c.title = c.title.replace(/^(Chapter [IVXLC\d]+)\.\s*\1\.?\s*/, '$1. ');
  }
}

/** Split a chapter longer than `max` characters into parts at paragraph breaks. */
function splitLong(c, max) {
  const len = c.blocks.reduce((n, x) => n + txt(x).length, 0);
  if (len <= max) return [c];
  const parts = Math.ceil(len / (max * 0.75));
  const target = len / parts;
  const groups = [[]];
  let n = 0;
  for (const x of c.blocks) {
    if (n >= target && groups.length < parts && typeof x === 'string') { groups.push([]); n = 0; }
    groups[groups.length - 1].push(x); n += txt(x).length;
  }
  return groups.map((g, i) => ({ title: `${c.title} (${i + 1} of ${groups.length})`, blocks: g }));
}
/** Tidy text-to-library output from a scan: the sermon text at the head of each lecture
 *  becomes a sig block; straight quotes and spacing are normalised. */
function ocrTidy(book) {
  const { uni } = vocabulary();
  // stray scanner debris ("y U u l:- L-nt^^fiWi.", library stamps)
  eachBlock(book, (x) => {
    const t = txt(x);
    const words = t.match(/[A-Za-z]+/g) || [];
    const real = words.filter((w) => w.length > 1 && uni.has(w.toLowerCase())).length;
    if (t.length < 120 && (words.length === 0 || (words.length >= 2 && real / words.length < 0.4))) return null;
    // running heads that survived ("lot's wife. 333", "96 LECrURE VII.", "OF HUSBAxXDS AND WIVES. 81")
    if (t.length < 50 && (/\s\d{1,3}$/.test(t) || /^\d{1,3}\s+[A-Za-z]/.test(t)) && !/\b[ivxlc]+\.\s*\d/i.test(t)) return null;
    if (/LIBRARY FACILITY|^Date Due$|^AVAILABLE ON$/i.test(t)) return null;
    if (t.length < 40 && /\]$/.test(t) && !/\[/.test(t)) return null; // "LET. v.]" running-head remnants
    return x;
  });
  eachBlock(book, (x) => {
    const t = txt(x).replace(/\bWilliam jay\b/g, 'William Jay').replace(/\s+(?:tt|[a-z])$/, '').replace(/\s+([’”])/g, '$1').replace(/([“‘])\s+/g, '$1').replace(/ — /g, '—').replace(/\s*—\s*/g, '—').replace(/(\w)—(\w)/g, '$1 — $2');
    return typeof x === 'string' ? t : { ...x, text: t };
  });
  for (const c of book.chapters) {
    // leftovers of the printed heading ("THE CHRISTIAN, IN HIS SPIRITUAL Sorrows", "THE Saviour's HEAD.")
    while (typeof c.blocks[0] === 'string' && c.blocks[0].length < 60 && (c.blocks[0].match(/\b[A-Z]{2,}\b/g) || []).length >= 2) c.blocks.shift();
  }
  // the sermon text and its reference ("Remember Lot's wife.—Luke xvii. 32." or verse + "Mark, xii. 41-44.")
  const REF = /^(?:[1-3] )?[A-Z][a-z]+\.?,? [ivxlcIVXLC]+\. ?\d+(?:\s*[-—–,]\s*\d+)*\.?$/;
  for (const c of book.chapters) {
    const [a, r] = c.blocks;
    if (typeof a === 'string' && typeof r === 'string' && a.length < 700) {
      if (REF.test(r.trim())) c.blocks.splice(0, 2, { t: 'sig', text: `“${a.replace(/^[“"']+|[”"']+$/g, '').replace(/[.,;:]$/, '')}” — ${r.trim().replace(/\.$/, '')}` });
      else if (REF.test(a.trim()) && r.length < 700) c.blocks.splice(0, 2, { t: 'sig', text: `“${r.replace(/^[“"']+|[”"']+$/g, '').replace(/[.,;:]$/, '')}” — ${a.trim().replace(/\.$/, '')}` });
    }
  }
  for (const c of book.chapters) {
    const b0 = c.blocks[0];
    if (typeof b0 !== 'string' || b0.length > 900) continue;
    // “I knew a man in Christ.” — 2 Cor. xii. 2.
    const m = b0.match(/^[“"]?\s*(.+?)[.,]?\s*[”"]?\s*—\s*((?:[1-3] )?[A-Z][a-z]+\.?,? [ivxlcIVXLC]+\..{1,20}?)\.?$/);
    if (m && /\d/.test(m[2])) c.blocks[0] = { t: 'sig', text: `“${m[1]}” — ${m[2]}` };
  }
  for (const c of book.chapters) {
    const s0 = c.blocks.find((x) => x.t === 'sig');
    if (s0) s0.text = s0.text.replace(/^“[\s*^'"]+/, '“').replace(/[\s*^'"]+”/, '”').replace(/\.\^'”/, '”');
  }
}

// ── archive.org OCR: cross-check two scans ──
/** Join words broken at a line end ("distin-\nguished") and tidy the djvu text. */
function ocrPrep(t, heads) {
  t = t.replace(/\r/g, '').replace(/\f/g, '\n').replace(/([A-Za-z])[-¬] *\n[ \t]*(?=[a-z])/g, '$1')
    .replace(/[«»]\s*'?/g, '"').replace(/\s•\s*(?=[,;.])/g, '').replace(/(\w)\s*•\s*,/g, '$1,').replace(/<(?=[a-z])/g, '').replace(/\(>/g, 'e');
  // running heads with a page number ("IN THE CHURCH. 127", "18 THE CHRISTIAN,")
  if (heads) t = t.split('\n').filter((l) => !(heads.test(l.trim()) && /\d/.test(l))).join('\n');
  // words the scan split with a space ("att ention", "fut ure") → one word, when only the joined form is a word
  const { uni } = vocabulary();
  const known = (w) => uni.has(w.toLowerCase());
  for (let pass = 0; pass < 2; pass++) {
    t = t.replace(/\b([A-Za-z]{1,12}) ([a-z]{1,10})\b/g, (m, a, b) => ((!known(a) || !known(b)) && known(a + b) && (uni.get((a + b).toLowerCase()) || 0) >= 3 ? a + b : m));
  }
  return t;
}
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/**
 * Compare the primary scan's OCR with a second, independent scan of the same book. Where a
 * primary word is not a real word ("tliis", "cliurch"), take the word the other scan has
 * between the same two neighbours, if that one is a real word and differs by ≤ 2 letters.
 */
function crossCheck(primary, secondary) {
  const { uni } = vocabulary();
  const known = (w) => uni.has(w.toLowerCase());
  const sec = [...secondary.matchAll(/[A-Za-z']+/g)].map((m) => m[0].toLowerCase());
  const ctx = new Map();
  for (let i = 1; i < sec.length - 1; i++) {
    const k = `${sec[i - 1]}|${sec[i + 1]}`;
    if (!ctx.has(k)) ctx.set(k, new Map());
    const m = ctx.get(k); m.set(sec[i], (m.get(sec[i]) || 0) + 1);
  }
  const toks = [...primary.matchAll(/[A-Za-z']+/g)];
  const edits = [];
  for (let i = 1; i < toks.length - 1; i++) {
    const w = toks[i][0];
    if (known(w) || w.length < 3) continue;
    const m = ctx.get(`${toks[i - 1][0].toLowerCase()}|${toks[i + 1][0].toLowerCase()}`);
    if (!m) continue;
    const best = [...m.entries()].filter(([c]) => c !== w.toLowerCase() && known(c) && editDistance(c, w.toLowerCase()) <= 2).sort((a, b) => b[1] - a[1])[0];
    if (!best) continue;
    let c = best[0];
    if (/^[A-Z]+$/.test(w) && w.length > 1) c = c.toUpperCase(); else if (/^[A-Z]/.test(w)) c = c[0].toUpperCase() + c.slice(1);
    edits.push([toks[i].index, w.length, c]);
  }
  let out = primary;
  for (const [at, len, c] of edits.reverse()) out = out.slice(0, at) + c + out.slice(at + len);
  return { text: out, fixed: edits.length };
}

// ════════════════════════════════ run ════════════════════════════════
mkdirSync(RAW, { recursive: true });
const WORK = join(RAW, 'work');
mkdirSync(WORK, { recursive: true });
const summary = [];
for (const bk of BOOKS) {
  if (only && !only.includes(bk.id)) continue;
  console.log(`\n▶ ${bk.id}`);
  const meta = ['--id', bk.id, '--title', bk.title, '--author', bk.author, '--year', String(bk.year), '--category', bk.category, '--description', bk.description];
  let out;
  if (bk.kind === 'ccel') {
    const file = download(`https://www.ccel.org/ccel/${bk.work}.xml`, join(RAW, 'ccel', bk.work.replace('/', '_') + '.xml'));
    out = execFileSync(process.execPath, [CCEL, file, ...meta, '--source', `https://www.ccel.org/ccel/${bk.work}.html`, ...(bk.flags || [])], { encoding: 'utf8' });
  } else if (bk.kind === 'tcp') {
    const file = download(`https://raw.githubusercontent.com/textcreationpartnership/${bk.tcp}/master/${bk.tcp}.xml`, join(RAW, 'tcp', `${bk.tcp}.xml`));
    const thml = join(WORK, `${bk.id}.thml.xml`);
    writeFileSync(thml, tcpToThml(readFileSync(file, 'utf8'), bk));
    out = execFileSync(process.execPath, [CCEL, thml, ...meta, '--source', `https://github.com/textcreationpartnership/${bk.tcp}`, '--min-chars', '300', ...(bk.flags || [])], { encoding: 'utf8' });
  } else if (bk.kind === 'ocr') {
    const [main, other] = bk.scans.map((id) => ocrPrep(readFileSync(download(`https://archive.org/download/${id}/${id}_djvu.txt`, join(RAW, 'ia', `${id}.txt`)), 'utf8'), bk.heads));
    let text = main;
    for (const [fromRe, toRe, nth = 1] of bk.omit || []) {
      const lines = text.split('\n');
      const a = lines.findIndex((l) => fromRe.test(l.trim()));
      let b = a, seen = 0;
      while (a >= 0 && seen < nth) { b = lines.findIndex((l, k) => k > b && toRe.test(l.trim())); seen++; if (b < 0) break; }
      if (a < 0 || b < 0) throw new Error(`omit: ${fromRe} … ${toRe} not found in ${bk.id}`);
      lines.splice(a, b - a);
      text = lines.join('\n');
    }
    if (other) { const r = crossCheck(text, other); text = r.text; console.log(`  cross-check with ${bk.scans[1]}: ${r.fixed} words corrected`); }
    const txtFile = join(WORK, `${bk.id}.txt`);
    writeFileSync(txtFile, text);
    const opt = (k, v) => (v === undefined ? [] : [`--${k}`, String(v)]);
    out = execFileSync(process.execPath, [TEXT, txtFile, ...meta, '--source', `https://archive.org/details/${bk.scans[0]}`, '--ocr',
      ...opt('start', bk.start), ...opt('end', bk.end), ...opt('chapter', bk.chapter), ...opt('drop', bk.drop), ...opt('min-chars', bk.minChars),
      ...(bk.titles ? ['--titles', bk.titles.join('|')] : [])], { encoding: 'utf8' });
  }
  console.log(out.split('\n')[0]);
  const path = join(LIB, `${bk.id}.book`);
  const book = JSON.parse(readFileSync(path, 'utf8'));
  if (bk.kind === 'tcp') {
    tcpTidy(book);
    const rep = repairGaps(book, bk.gaps || {});
    console.log(`  gaps: ${rep.auto.length} filled from context, ${rep.manual} from the table, ${rep.left.length} left as "…"`);
    if (process.env.SHOW_GAPS) { rep.auto.forEach((g) => console.log(`    auto ${JSON.stringify(g)}`)); rep.left.forEach((g) => console.log(`    left ${JSON.stringify(g)}`)); }
  }
  if (bk.fix) bk.fix(book);
  writeFileSync(path, JSON.stringify(book) + '\n');
  summary.push(`${bk.id}: ${book.chapters.length} chapters, ${(Buffer.byteLength(JSON.stringify(book)) / 1024).toFixed(0)} KB`);
}
console.log(`\n${summary.join('\n')}`);
