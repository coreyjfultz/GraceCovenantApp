/**
 * The church's Scripture lists for planning services, from the pastor's own planning documents:
 * the 52-week prayer-meeting rotation, the prayer-meeting passage bank, and the Call to Worship
 * passage bank. References are written as in those documents ("Psalm 103:1-5, 19-22").
 */

/** The prayer meeting's ten-part cycle, in order. */
export const THEMES = [
  'Adoration',
  'Holiness / Church',
  'Preaching / Word',
  'Revival',
  'Conversions',
  'Families / Next Generation',
  'Affliction / Care',
  'Missions / Other Churches',
  'Nation / Rulers',
  'Thanksgiving',
] as const;

/** The 52-week prayer-meeting Scripture rotation: week n is ROTATION[n - 1]. */
export const ROTATION: { theme: string; passage: string }[] = [
  ['Psalm 46:1-11', 'Colossians 1:9-14', 'Acts 4:23-31', 'Psalm 85:4-7', 'Romans 10:1-17', 'Psalm 78:1-8', 'Psalm 34:15-22', 'Psalm 67:1-7', '1 Timothy 2:1-6', 'Psalm 103:1-5'],
  ['Psalm 96:1-13', 'Ephesians 4:1-16', '2 Thessalonians 3:1-5', 'Isaiah 64:1-9', 'Matthew 9:35-38', 'Deuteronomy 6:4-9', '2 Corinthians 1:3-7', 'Matthew 28:18-20', 'Psalm 2:1-12', 'Psalm 116:1-9'],
  ['Isaiah 40:25-31', 'John 17:11-23', 'Colossians 4:2-4', 'Habakkuk 3:1-2', '2 Corinthians 4:3-6', 'Psalm 127:1-5', 'Romans 8:26-39', 'Acts 13:1-4', 'Proverbs 14:34', '1 Thessalonians 5:16-18'],
  ['Romans 11:33-36', '1 Thessalonians 5:12-24', '2 Timothy 4:1-5', 'Joel 2:12-17', 'Isaiah 55:1-7', 'Ephesians 6:1-4', '1 Peter 5:6-11', 'Revelation 7:9-12', 'Daniel 4:34-35', 'Colossians 3:15-17'],
  ['Revelation 5:9-14', 'Hebrews 10:19-25', '1 Corinthians 2:1-5', 'Psalm 80:14-19', 'Acts 16:25-34', '2 Timothy 1:3-5', 'Lamentations 3:21-33', 'Romans 15:18-24', 'Romans 13:1-7', 'Psalm 136:1-9'],
  ['Psalm 145:1-13', 'Philippians 2:1-16'],
]
  .flat()
  .map((passage, i) => ({ theme: THEMES[i % THEMES.length], passage }));

/**
 * Split a list written the way the planning documents write it ("Psalm 8:1-9; 19:1-6; Isaiah 6:1-8")
 * into whole references ("Psalm 19:1-6"): a reference without a book takes the book before it.
 */
export function expandList(list: string): string[] {
  let book = '';
  return list
    .split(';')
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^((?:[1-3] )?[A-Za-z][A-Za-z ]*?) (\d.*)$/);
      if (m) {
        book = m[1];
        return s;
      }
      return `${book} ${s}`;
    });
}

const bank = (title: string, list: string) => ({ title, passages: expandList(list) });

/** The prayer-meeting passage bank, by subject. */
export const PASSAGE_BANK: { title: string; passages: string[] }[] = [
  bank(
    'Especially strong for the prayer meeting',
    'Psalm 27:4-8; Psalm 46:1-11; Psalm 63:1-8; Psalm 67:1-7; Psalm 85:4-7; Psalm 86:8-12; Psalm 103:1-5; Psalm 130:1-8; Isaiah 40:27-31; Isaiah 55:6-11; Isaiah 64:1-9; Matthew 9:35-38; John 15:1-8; Acts 4:23-31; Romans 8:26-39; Romans 10:1-17; Ephesians 3:14-21; Ephesians 6:18-20; Philippians 1:9-11; Colossians 1:9-14; Colossians 4:2-4; 1 Timothy 2:1-6; 2 Thessalonians 3:1-5; Hebrews 4:14-16; James 5:13-18; 1 Peter 5:6-11',
  ),
  bank(
    'The glory and majesty of God',
    'Psalm 8:1-9; 19:1-6; 24:1-10; 29:1-11; 33:1-12; 46:1-11; 47:1-9; 48:1-14; 50:1-6; 57:5-11; 65:1-8; 66:1-7; 67:1-7; 68:32-35; 77:11-20; 86:8-13; 89:5-18; 90:1-4; 92:1-8; 93:1-5; 95:1-7; 96:1-13; 97:1-12; 99:1-9; 100:1-5; 103:1-5, 19-22; 104:1-9; 111:1-10; 113:1-9; 115:1-11; 117:1-2; 118:1-9; 135:1-7; 136:1-9; 145:1-13; 146:1-10; 147:1-11; 148:1-14; 150:1-6; Isaiah 6:1-8; 40:12-17, 25-31; Jeremiah 10:6-13; Daniel 4:34-35; Romans 11:33-36; Revelation 4:8-11; 5:9-14; 15:3-4',
  ),
  bank(
    'Drawing near to God in prayer',
    'Genesis 18:22-33; Exodus 33:12-18; 1 Chronicles 16:8-12; 2 Chronicles 7:14; Psalm 5:1-3; 17:1-7; 18:1-6; 27:4-8; 28:1-2, 6-9; 34:1-10; 42:1-5; 55:16-18; 61:1-4; 62:5-8; 63:1-8; 65:1-4; 84:1-12; 86:1-7; 116:1-9; 119:145-152; 130:1-8; 141:1-2; 143:1-10; Isaiah 55:6-7; Jeremiah 29:11-14; 33:3; Matthew 6:5-13; 7:7-11; Luke 11:1-13; 18:1-8; John 14:12-14; 15:7-8; 16:23-27; Romans 8:26-27; Ephesians 2:18; 3:14-21; Philippians 4:4-7; Hebrews 4:14-16; 10:19-22; James 1:5-8; 4:8-10; 5:13-18; 1 John 5:14-15',
  ),
  bank(
    'Confession, repentance and cleansing',
    '2 Chronicles 7:13-14; Ezra 9:5-15; Nehemiah 1:4-11; Psalm 6:1-9; 25:4-11; 32:1-7; 38:1-10; 51:1-17; 79:8-9; 90:7-12; 106:6-12; 130:1-8; 139:23-24; Proverbs 28:13; Isaiah 1:16-20; 6:1-7; 55:6-7; 57:15; 59:1-2; 64:5-9; Jeremiah 3:12-14; Lamentations 3:39-42; Daniel 9:3-19; Hosea 6:1-3; 14:1-4; Joel 2:12-17; Micah 7:18-20; Matthew 5:3-6; Luke 18:9-14; Acts 3:19; Romans 2:4; 1 Corinthians 11:28-32; James 4:6-10; 1 John 1:5-2:2',
  ),
  bank(
    'The church: holiness, unity, love and maturity',
    'Psalm 133:1-3; John 13:34-35; 15:9-17; 17:11-23; Acts 2:42-47; 4:23-35; Romans 12:1-21; 15:1-7; 1 Corinthians 1:4-10; 3:5-9; 12:12-27; 13:1-13; 2 Corinthians 13:11-14; Galatians 5:13-26; 6:1-10; Ephesians 1:15-23; 2:19-22; 3:14-21; 4:1-16, 25-32; 5:1-21; Philippians 1:9-11, 27-30; 2:1-16; Colossians 1:9-14; 2:6-7; 3:1-17; 1 Thessalonians 3:9-13; 5:12-24; 2 Thessalonians 1:3-12; Hebrews 10:19-25; 12:14-15, 28-29; 13:1-9; James 3:13-18; 1 Peter 1:13-25; 2:1-10; 4:7-11; 5:5-11; 1 John 3:13-24; Revelation 2:1-7; 3:14-22',
  ),
  bank(
    'Preaching, pastors and the ministry of the Word',
    'Isaiah 55:10-11; Jeremiah 23:28-29; Ezekiel 2:1-7; 3:16-21; Acts 4:23-31; 6:1-7; 20:17-32; Romans 10:8-17; 15:30-32; 1 Corinthians 1:18-25; 2:1-5; 3:5-9; 4:1-5; 9:16-23; 15:1-4; 16:8-9; 2 Corinthians 2:14-17; 3:4-6; 4:1-7; 5:18-21; Ephesians 6:18-20; Philippians 1:12-20; Colossians 4:2-4; 1 Thessalonians 1:4-10; 2:1-13; 5:25; 2 Thessalonians 3:1-5; 1 Timothy 4:11-16; 2 Timothy 1:6-14; 2:1-7, 14-19; 3:14-17; 4:1-5; Titus 1:5-9; Hebrews 4:12-13; 13:7, 17-18; 1 Peter 5:1-4',
  ),
  bank(
    'Revival and spiritual awakening',
    'Exodus 33:12-18; Psalm 44:23-26; 67:1-7; 80:1-7, 14-19; 85:1-13; 119:25-32; Isaiah 57:14-19; 63:15-19; 64:1-9; Habakkuk 3:1-2; Hosea 6:1-3; 10:12; Joel 2:12-17; Zechariah 12:10; Matthew 9:35-38; Acts 1:12-14; 2:1-4, 37-47; 4:23-31; 8:4-8; 11:19-26; 13:1-4; 19:8-20; Ephesians 3:14-21; Revelation 2:4-5',
  ),
  bank(
    'Conversions and the salvation of the lost',
    'Psalm 2:1-12; 22:27-31; 67:1-7; 72:8-19; 86:8-10; Isaiah 45:20-25; 49:5-12; 52:7-10; 53:1-12; 55:1-7; Ezekiel 18:30-32; 33:10-11; 36:25-27; Matthew 9:35-38; 11:25-30; 18:10-14; Luke 15:1-32; 19:1-10; John 3:14-18; 4:34-38; 6:35-40; 10:14-16; 12:20-32; 17:20-23; Acts 2:37-41; 4:12; 16:25-34; 17:22-31; 26:15-18; Romans 1:14-17; 9:1-3; 10:1-17; 2 Corinthians 4:3-6; 5:14-21; 1 Timothy 1:12-17; 2:1-6; 2 Peter 3:9; Revelation 5:9-10; 7:9-12',
  ),
  bank(
    'Children, families and the next generation',
    'Genesis 18:17-19; Deuteronomy 6:4-9; Joshua 24:14-15; Psalm 78:1-8; 103:17-18; 127:1-5; 128:1-6; Proverbs 3:1-8; 4:1-9; 14:26; 20:7; 22:6; 23:22-26; Isaiah 44:1-5; 54:13; Malachi 4:5-6; Matthew 18:1-6; 19:13-15; Mark 10:13-16; Luke 1:46-55; Ephesians 6:1-4; Colossians 3:18-21; 2 Timothy 1:3-5; 3:14-17; 3 John 4',
  ),
  bank(
    'The sick, afflicted, suffering and discouraged',
    'Job 1:20-22; Psalm 13:1-6; 23:1-6; 27:1-14; 30:1-12; 34:15-22; 41:1-3; 42:5-11; 46:1-11; 54:1-7; 56:1-13; 57:1-3; 71:1-9; 73:21-28; 91:1-16; 94:17-19; 102:1-17; 103:1-5; 121:1-8; 138:1-8; 142:1-7; 146:5-10; Isaiah 26:3-4; 40:27-31; 41:10-14; 43:1-3; Lamentations 3:21-33; Habakkuk 3:17-19; Matthew 6:25-34; 11:28-30; John 11:21-27; 14:1-6, 27; 16:33; Romans 5:1-5; 8:18-39; 2 Corinthians 1:3-7; 4:7-18; 12:7-10; Philippians 4:4-13; Hebrews 4:14-16; 12:1-13; James 1:2-8; 5:13-16; 1 Peter 1:3-9; 5:6-11; Revelation 21:1-7',
  ),
  bank(
    'Missions and the spread of the gospel',
    'Genesis 12:1-3; Psalm 2:7-12; 22:27-31; 46:10; 67:1-7; 72:8-19; 96:1-13; 98:1-9; Isaiah 2:1-4; 11:1-10; 42:1-12; 49:1-7; 52:7-10; 60:1-3; Matthew 9:35-38; 24:14; 28:18-20; Mark 16:15; Luke 24:44-49; John 4:34-38; Acts 1:8; 8:4-8; 10:34-48; 13:1-4, 44-49; 14:21-28; 16:6-10; 18:9-11; Romans 10:8-17; 15:18-24; 1 Corinthians 16:8-9; 2 Corinthians 4:1-7; Colossians 4:2-4; 2 Thessalonians 3:1-2; Revelation 5:9-10; 7:9-12; 14:6-7',
  ),
  bank(
    'Other churches and Christ’s kingdom',
    'Psalm 72:1-19; 122:1-9; Isaiah 2:1-4; 62:1-7; Matthew 16:13-19; Acts 9:31; 14:21-23; 15:36, 40-41; Romans 1:8-12; 15:5-7; 16:1-16; 1 Corinthians 16:19-24; 2 Corinthians 8:1-5; Ephesians 1:15-23; 3:7-12; Philippians 1:3-11; Colossians 1:3-12; 1 Thessalonians 1:2-10; 2 Thessalonians 1:3-4; Hebrews 13:1-3; Revelation 1:9-20; 2:1-3:22',
  ),
  bank(
    'Government, nation, rulers and public righteousness',
    'Exodus 18:17-23; Deuteronomy 17:14-20; 2 Samuel 23:1-4; 2 Chronicles 7:14; Psalm 2:1-12; 33:10-22; 46:6-11; 75:1-10; 82:1-8; Proverbs 8:12-16; 11:10-11; 14:34; 21:1-3; 28:2; 29:2, 4, 12, 14; Ecclesiastes 5:8; Isaiah 1:21-27; 10:1-4; 40:15-24; Daniel 2:20-22; 4:17, 34-35; Micah 6:8; Romans 13:1-7; 1 Timothy 2:1-6; Titus 3:1-2; 1 Peter 2:13-17',
  ),
  bank(
    'Spiritual warfare and preservation from temptation',
    'Psalm 18:1-6, 28-36; 119:9-16; 121:1-8; 141:3-4; Matthew 6:13; 26:36-41; Luke 22:31-32; John 17:11-19; Romans 8:31-39; 13:11-14; 1 Corinthians 10:12-13; 16:13-14; 2 Corinthians 10:3-5; Ephesians 6:10-20; Philippians 1:27-30; Colossians 2:13-15; 1 Thessalonians 5:4-11; 2 Thessalonians 3:1-5; 1 Timothy 6:11-16; 2 Timothy 2:1-4; 4:16-18; Hebrews 2:14-18; 4:14-16; James 4:6-10; 1 Peter 5:6-11; 1 John 4:1-6; Revelation 12:7-12',
  ),
  bank(
    'Thanksgiving and remembering God’s mercies',
    '1 Chronicles 16:8-36; Psalm 30:1-12; 34:1-10; 40:1-5; 66:8-20; 92:1-5; 95:1-7; 100:1-5; 103:1-22; 105:1-8; 107:1-9, 21-22, 31-32; 116:1-19; 118:1-29; 136:1-26; 138:1-8; 145:1-21; Isaiah 12:1-6; Lamentations 3:21-26; Luke 17:11-19; Romans 8:31-39; 2 Corinthians 2:14-17; 4:15; 9:10-15; Ephesians 1:3-14; 5:18-20; Philippians 4:4-7; Colossians 1:12-14; 3:15-17; 1 Thessalonians 5:16-18; Hebrews 12:28-29; 13:15-16; 1 Peter 1:3-9; Revelation 5:9-14',
  ),
  bank(
    'Christ: his person, work and glory',
    'Psalm 2:1-12; 22:1-31; 45:1-17; 72:1-19; 110:1-7; Isaiah 9:2-7; 11:1-10; 42:1-9; 52:13-53:12; Daniel 7:9-14; Matthew 11:25-30; John 1:1-18; 3:14-17; 6:35-40; 8:12; 10:7-18; 11:25-27; 14:1-6; 15:1-11; 17:1-5; Romans 3:21-26; 5:6-11; 8:31-39; 1 Corinthians 1:18-31; 15:1-8, 20-28; 2 Corinthians 5:14-21; Galatians 2:20; Ephesians 1:15-23; Philippians 2:5-11; Colossians 1:13-20; 2:9-15; 1 Timothy 3:16; Hebrews 1:1-4; 2:9-18; 4:14-16; 7:23-28; 10:19-25; 12:1-3; 1 Peter 1:18-21; Revelation 1:9-18; 5:1-14; 19:11-16',
  ),
  bank(
    'Dependence upon God and distrust of self',
    'Exodus 33:12-17; 2 Chronicles 20:5-12; Psalm 20:1-9; 33:16-22; 37:3-7; 44:4-8; 62:5-8; 127:1-2; Proverbs 3:5-8; 16:1-9; Isaiah 26:3-4; 30:15; 31:1-3; 40:28-31; Jeremiah 17:5-8; Zechariah 4:6-10; John 15:1-8; 2 Corinthians 3:4-6; 4:7; 12:7-10; Philippians 2:12-13; 4:11-13; James 4:13-17; 1 Peter 5:5-7',
  ),
  bank(
    'Seeking wisdom and guidance',
    'Exodus 33:12-17; Psalm 25:4-10; 32:8-11; 43:3-4; 86:11-12; 119:9-16, 33-40, 97-105; 143:8-10; Proverbs 2:1-11; 3:5-8; 4:5-13; 16:1-9; Isaiah 30:18-21; John 16:12-15; Romans 12:1-2; Ephesians 1:15-19; 5:15-17; Philippians 1:9-11; Colossians 1:9-12; James 1:5-8; 3:13-18',
  ),
  bank(
    'Hope, heaven and Christ’s return',
    'Psalm 16:7-11; 17:15; 73:23-28; Isaiah 25:6-9; 35:1-10; 65:17-25; John 14:1-6; Romans 8:18-25; 13:11-14; 1 Corinthians 15:50-58; 2 Corinthians 4:16-5:10; Philippians 1:20-23; 3:20-21; Colossians 3:1-4; 1 Thessalonians 4:13-18; 5:1-11; Titus 2:11-14; Hebrews 11:13-16; 12:22-24; 1 Peter 1:3-9, 13; 2 Peter 3:8-14; 1 John 3:1-3; Revelation 21:1-7; 22:1-5, 12-21',
  ),
];

export type WorshipPassage = { passage: string; why: string; strong?: boolean };

/** Call to Worship, section I: the passages that most naturally open the Lord's Day service. */
export const CALLS_TO_WORSHIP: WorshipPassage[] = (
  [
    ['Psalm 24:7-10', 'The King of glory entering in triumph.'],
    ['Psalm 29:1-2', 'Ascribe to the LORD glory and strength; worship in holy array.', true],
    ['Psalm 34:1-3', 'Bless the LORD and magnify His name together.', true],
    ['Psalm 47:1-2', 'All peoples summoned to rejoice before the great King.'],
    ['Psalm 66:1-4', 'All the earth called to joyful praise.'],
    ['Psalm 68:4-5', 'Sing to God and exult before Him.'],
    ['Psalm 84:1-4', 'Delighting in the dwelling place and presence of God.'],
    ['Psalm 92:1-4', 'It is good to give thanks and sing praises to the Most High.'],
    ['Psalm 95:1-7', 'Come, sing, bow down, and worship the LORD our Maker.', true],
    ['Psalm 96:1-9', 'Sing to the LORD; declare His glory; worship Him in holiness.', true],
    ['Psalm 98:1-9', 'Sing a new song and rejoice before the King.'],
    ['Psalm 99:1-5', 'Exalt the holy King and worship at His footstool.', true],
    ['Psalm 100:1-5', 'Enter His gates with thanksgiving and His courts with praise.', true],
    ['Psalm 103:1-5', 'Bless the LORD, O my soul, and remember His benefits.', true],
    ['Psalm 105:1-4', 'Give thanks, call upon His name, and seek His face.', true],
    ['Psalm 111:1-4', 'Praise the LORD for His great and glorious works.'],
    ['Psalm 113:1-6', 'Servants of the LORD summoned to praise His exalted name.', true],
    ['Psalm 117:1-2', 'All nations called to praise the LORD.'],
    ['Psalm 118:1-4', 'Give thanks to the LORD for His enduring lovingkindness.'],
    ['Psalm 134:1-3', 'Bless the LORD in His house.'],
    ['Psalm 135:1-5', 'Praise the name of the LORD, for He is good and great.'],
    ['Psalm 145:1-7', 'Extol the King and declare His mighty acts.', true],
    ['Psalm 146:1-5', 'Praise the LORD while you live; hope in the God of Jacob.'],
    ['Psalm 147:1-5', 'Praise the LORD, for it is good to sing praises to our God.'],
    ['Psalm 148:1-13', 'Heaven, earth, rulers, and peoples summoned to praise.'],
    ['Psalm 149:1-4', 'Sing a new song in the congregation of the godly.'],
    ['Psalm 150:1-6', 'Everything that has breath summoned to praise the LORD.'],
    ['1 Chronicles 16:23-29', 'Declare His glory and ascribe to Him the glory due His name.'],
    ['Nehemiah 9:5-6', 'Arise and bless the everlasting LORD, Creator of all.'],
    ['Isaiah 12:4-6', 'Give thanks, proclaim His deeds, and shout for joy.'],
    ['Isaiah 40:9-11', 'A summons to behold our God.'],
    ['Hebrews 12:28-29', 'Offer acceptable worship with reverence and awe.', true],
    ['1 Peter 2:9-10', 'Proclaim the excellencies of Him who called us out of darkness.'],
    ['Revelation 4:8-11', 'The heavenly throne room: holy, holy, holy; worthy is the Creator.', true],
    ['Revelation 5:9-14', 'Worthy is the Lamb who redeemed a people for God.', true],
    ['Revelation 19:5-7', 'All God’s servants called to praise Him, for the Almighty reigns.'],
  ] as [string, string, boolean?][]
).map(([passage, why, strong]) => ({ passage, why, strong: !!strong }));

const w = (rows: [string, string][]) => rows.map(([passage, why]) => ({ passage, why }));

/**
 * Call to Worship, section II: worship texts often better suited to an assurance of pardon, a
 * reading, the pastoral prayer, confession or a gospel declaration, though some can open a service.
 */
export const WORSHIP_PASSAGES: { title: string; passages: WorshipPassage[] }[] = [
  {
    title: 'Psalms',
    passages: w([
      ['Psalm 5:7-8', 'Reverent worship and dependence upon God.'],
      ['Psalm 8:1-4', 'The majesty of God displayed in creation.'],
      ['Psalm 9:1-2', 'Wholehearted thanksgiving and praise.'],
      ['Psalm 18:1-3', 'The LORD as rock, fortress, deliverer, and refuge.'],
      ['Psalm 19:1-4', 'The heavens declare the glory of God.'],
      ['Psalm 24:1-6', 'The LORD owns the earth; the question of who may ascend His hill.'],
      ['Psalm 27:1, 4', 'The LORD our light; desire to behold His beauty.'],
      ['Psalm 28:6-9', 'Praise to the God who hears and saves His people.'],
      ['Psalm 30:4-5', 'Praise to His holy name for His favor.'],
      ['Psalm 32:11', 'Rejoicing in the LORD.'],
      ['Psalm 33:1-5', 'Praise becoming to the upright; God’s word and faithfulness.'],
      ['Psalm 33:6-9', 'The Creator who spoke the heavens into being.'],
      ['Psalm 36:5-9', 'God’s lovingkindness, faithfulness, righteousness, and life.'],
      ['Psalm 40:1-5', 'Deliverance producing a new song of praise.'],
      ['Psalm 42:1-2', 'Thirsting for the living God.'],
      ['Psalm 43:3-4', 'Coming to God with exceeding joy.'],
      ['Psalm 46:1-3', 'God our refuge and strength.'],
      ['Psalm 46:10-11', 'Be still and know that He is God.'],
      ['Psalm 47:5-9', 'God exalted as King over all the earth.'],
      ['Psalm 48:1-3', 'Great is the LORD and greatly to be praised.'],
      ['Psalm 50:1-6', 'The mighty God summons the earth and reveals His righteousness.'],
      ['Psalm 57:7-11', 'Awakening to praise and exalting God among the nations.'],
      ['Psalm 63:1-5', 'Seeking God and beholding His power and glory.'],
      ['Psalm 65:1-4', 'Blessedness of those whom God brings near.'],
      ['Psalm 67:1-5', 'God’s blessing leading the nations to praise.'],
      ['Psalm 71:22-24', 'Praise for God’s faithfulness and righteousness.'],
      ['Psalm 72:18-19', 'Doxology to the glorious name of the LORD.'],
      ['Psalm 73:25-28', 'God Himself as the believer’s supreme treasure.'],
      ['Psalm 75:1', 'Thanksgiving because God’s name is near.'],
      ['Psalm 84:10-12', 'The surpassing goodness of dwelling in God’s courts.'],
      ['Psalm 86:8-10', 'No god is like the LORD; all nations will worship Him.'],
      ['Psalm 89:1-2', 'Singing of God’s lovingkindness and faithfulness.'],
      ['Psalm 89:5-7', 'God’s incomparable greatness.'],
      ['Psalm 90:1-2', 'The eternal God as the dwelling place of His people.'],
      ['Psalm 93:1-5', 'The LORD reigns in majesty.'],
      ['Psalm 96:10-13', 'The LORD reigns and comes to judge in righteousness.'],
      ['Psalm 97:1-7', 'The reign, righteousness, and glory of God.'],
      ['Psalm 99:9', 'Exalt the LORD, for He is holy.'],
      ['Psalm 103:19-22', 'All creation summoned to bless the sovereign LORD.'],
      ['Psalm 104:1-4', 'The LORD clothed with splendor and majesty.'],
      ['Psalm 106:1-2', 'Praise for God’s enduring lovingkindness.'],
      ['Psalm 107:1-3', 'Let the redeemed of the LORD speak of His goodness.'],
      ['Psalm 115:1-3', 'Glory belongs to God alone.'],
      ['Psalm 116:1-2, 12-14', 'Love and gratitude toward the God who hears prayer.'],
      ['Psalm 118:24-29', 'Rejoicing in the day and salvation the LORD has made.'],
      ['Psalm 119:89-91', 'God’s Word established forever.'],
      ['Psalm 121:1-2', 'Help comes from the Maker of heaven and earth.'],
      ['Psalm 122:1', 'Gladness at going to the house of the LORD.'],
      ['Psalm 124:8', 'Our help is in the name of the Maker of heaven and earth.'],
      ['Psalm 130:5-8', 'Waiting upon the LORD and His abundant redemption.'],
      ['Psalm 133:1', 'The goodness of brethren dwelling together in unity.'],
      ['Psalm 136:1-3', 'Thanksgiving for God’s enduring lovingkindness.'],
      ['Psalm 138:1-5', 'Praise because of God’s name, Word, and ways.'],
      ['Psalm 145:8-13', 'God’s gracious character and everlasting kingdom.'],
      ['Psalm 145:18-21', 'The LORD is near to those who call upon Him.'],
    ]),
  },
  {
    title: 'Old Testament',
    passages: w([
      ['Genesis 1:1-5', 'God the sovereign Creator.'],
      ['Exodus 15:1-2', 'The LORD our strength, song, and salvation.'],
      ['Exodus 15:11-13', 'The incomparable holiness and redeeming love of God.'],
      ['Exodus 34:5-8', 'God’s self-revelation: compassionate, gracious, and holy.'],
      ['Deuteronomy 6:4-5', 'The one LORD worthy of wholehearted love.'],
      ['Deuteronomy 10:17-21', 'The great, mighty, and awesome God is our praise.'],
      ['1 Chronicles 16:8-11', 'Give thanks, proclaim His deeds, and seek His face.'],
      ['1 Chronicles 16:31-36', 'Let heaven and earth rejoice because the LORD reigns.'],
      ['1 Chronicles 29:10-13', 'Greatness, power, glory, victory, and majesty belong to God.'],
      ['2 Chronicles 20:6', 'God rules over all kingdoms and none can withstand Him.'],
      ['Isaiah 6:1-5', 'The thrice-holy God enthroned in glory.'],
      ['Isaiah 12:1-6', 'Thanksgiving and praise for the salvation of God.'],
      ['Isaiah 25:1', 'Exalting God for wonderful works and perfect faithfulness.'],
      ['Isaiah 26:3-4', 'Trust in the LORD forever, the everlasting Rock.'],
      ['Isaiah 33:5-6', 'The exalted LORD fills Zion with justice and righteousness.'],
      ['Isaiah 40:25-31', 'The incomparable Creator who never grows weary.'],
      ['Isaiah 42:10-12', 'A new song to the LORD from the ends of the earth.'],
      ['Isaiah 43:10-13', 'God alone is Savior.'],
      ['Isaiah 44:6-8', 'The First and the Last; there is no God besides Him.'],
      ['Isaiah 45:5-7', 'The LORD alone is God.'],
      ['Isaiah 45:22-23', 'All the ends of the earth called to turn to God and be saved.'],
      ['Isaiah 52:7-10', 'Good news of salvation: Your God reigns.'],
      ['Isaiah 55:1-3', 'God’s gracious invitation to the thirsty.'],
      ['Isaiah 55:6-7', 'Seek the LORD while He may be found.'],
      ['Isaiah 57:15', 'The high and exalted One dwelling with the contrite.'],
      ['Isaiah 60:1-3', 'Arise and shine, for the glory of the LORD has risen.'],
      ['Jeremiah 10:6-7', 'None is like the great King of the nations.'],
      ['Jeremiah 32:17-19', 'Nothing is too difficult for the Creator.'],
      ['Lamentations 3:22-25', 'The LORD’s mercies are new every morning.'],
      ['Daniel 2:20-23', 'Wisdom and power belong to God.'],
      ['Daniel 4:34-35', 'God’s everlasting and irresistible dominion.'],
      ['Micah 7:18-20', 'The pardoning mercy and covenant faithfulness of God.'],
      ['Habakkuk 2:20', 'The LORD is in His holy temple.'],
      ['Habakkuk 3:17-19', 'Rejoicing in God when earthly comforts fail.'],
      ['Zephaniah 3:14-17', 'Rejoicing because the LORD is in the midst of His people.'],
    ]),
  },
  {
    title: 'Gospels and Acts',
    passages: w([
      ['Matthew 11:28-30', 'Christ calling the weary to Himself.'],
      ['Matthew 28:18-20', 'The risen Christ possessing all authority.'],
      ['Luke 1:46-49', 'Magnifying the Lord and rejoicing in God our Savior.'],
      ['Luke 1:68-75', 'Blessed be the Lord who has visited and redeemed His people.'],
      ['Luke 2:10-14', 'The angelic announcement of Christ’s birth and glory to God.'],
      ['John 1:1-5', 'The eternal Word, Creator, Life, and Light.'],
      ['John 1:14-18', 'The glory of the incarnate Son.'],
      ['John 4:23-24', 'Worshiping the Father in spirit and truth.'],
      ['John 6:35-40', 'Christ the Bread of Life.'],
      ['John 8:12', 'Christ the Light of the world.'],
      ['John 10:11, 27-30', 'Christ the Good Shepherd who keeps His sheep.'],
      ['John 11:25-26', 'Christ the resurrection and the life.'],
      ['John 14:1-6', 'Christ the way, the truth, and the life.'],
      ['Acts 4:24-30', 'Prayer to the sovereign Creator and Lord.'],
      ['Acts 17:24-28', 'God the Creator and sustainer of all mankind.'],
    ]),
  },
  {
    title: 'Epistles',
    passages: w([
      ['Romans 5:1-2', 'Peace with God and access into grace through Christ.'],
      ['Romans 8:31-39', 'Nothing can separate God’s people from His love in Christ.'],
      ['Romans 11:33-36', 'Doxology to the depth of God’s wisdom and sovereign glory.'],
      ['Romans 12:1-2', 'Offering ourselves to God as spiritual worship.'],
      ['Romans 15:5-7', 'Glorifying God together with one voice.'],
      ['Romans 15:8-13', 'The nations glorifying God for His mercy.'],
      ['1 Corinthians 1:4-9', 'God’s grace and faithfulness in Christ.'],
      ['1 Corinthians 15:54-58', 'Thanksgiving for victory through Christ.'],
      ['2 Corinthians 1:3-5', 'Blessed be the God and Father of our Lord Jesus Christ.'],
      ['2 Corinthians 4:5-6', 'God’s glory shining in the face of Christ.'],
      ['2 Corinthians 5:17-21', 'Reconciliation through Christ.'],
      ['Galatians 4:4-7', 'Redemption and adoption through the Son.'],
      ['Ephesians 1:3-6', 'Blessed be God for every spiritual blessing in Christ.'],
      ['Ephesians 1:7-12', 'Redemption, forgiveness, and God’s sovereign purpose.'],
      ['Ephesians 2:4-10', 'God’s mercy and saving grace.'],
      ['Ephesians 3:20-21', 'Glory to God in the church and in Christ forever.'],
      ['Philippians 2:5-11', 'The humbled and exalted Christ before whom every knee bows.'],
      ['Philippians 3:7-11', 'The surpassing value of knowing Christ.'],
      ['Philippians 4:4-7', 'Rejoicing in the Lord and resting in His peace.'],
      ['Colossians 1:12-20', 'The supremacy of Christ in creation and redemption.'],
      ['Colossians 3:1-4', 'Seeking the things above where Christ is.'],
      ['Colossians 3:15-17', 'Thankfulness, the Word of Christ, and congregational singing.'],
      ['1 Thessalonians 5:16-24', 'Rejoice, pray, give thanks; God is faithful.'],
      ['1 Timothy 1:15-17', 'Glory to the eternal, immortal, invisible King.'],
      ['1 Timothy 6:15-16', 'The blessed and only Sovereign.'],
      ['2 Timothy 1:8-10', 'God’s saving purpose and grace in Christ.'],
      ['Titus 2:11-14', 'The grace of God and the glory of Christ’s appearing.'],
      ['Titus 3:4-7', 'God’s kindness, mercy, regeneration, and justification.'],
      ['Hebrews 1:1-4', 'The glory and supremacy of the Son.'],
      ['Hebrews 2:9-12', 'Christ crowned with glory and bringing many sons to glory.'],
      ['Hebrews 4:14-16', 'Drawing near through our great High Priest.'],
      ['Hebrews 10:19-25', 'Drawing near through the blood of Jesus.'],
      ['Hebrews 12:18-24', 'Coming to Mount Zion and the heavenly assembly.'],
      ['Hebrews 13:15-16', 'Continually offering a sacrifice of praise.'],
      ['James 1:17-18', 'Every good gift comes from the unchanging Father.'],
      ['1 Peter 1:3-5', 'Blessed be God for the living hope of the resurrection.'],
      ['1 Peter 1:18-21', 'Redeemed by the precious blood of Christ.'],
      ['1 Peter 5:10-11', 'Glory and dominion to the God of all grace.'],
      ['1 John 1:1-4', 'Fellowship with the Father and the Son.'],
      ['1 John 3:1-3', 'Beholding the Father’s great love.'],
      ['1 John 4:9-10', 'God’s love revealed in sending His Son.'],
      ['Jude 24-25', 'Glory, majesty, dominion, and authority to the only God our Savior.'],
    ]),
  },
  {
    title: 'Revelation',
    passages: w([
      ['Revelation 1:4-6', 'Glory and dominion to Christ who loves and redeemed us.'],
      ['Revelation 1:8', 'The Alpha and Omega, the Almighty.'],
      ['Revelation 7:9-12', 'The multitude of every nation worshiping God and the Lamb.'],
      ['Revelation 11:15-17', 'The kingdom of the world becoming the kingdom of Christ.'],
      ['Revelation 15:3-4', 'Great and marvelous are God’s works.'],
      ['Revelation 21:1-5', 'God dwelling with His redeemed people.'],
      ['Revelation 22:1-5', 'The throne of God and the Lamb; His servants worship Him.'],
      ['Revelation 22:12-17', 'Christ’s coming and the invitation to come and drink freely.'],
    ]),
  },
];

/** The rotation of burdens for the two men who lead in prayer: week A, B, C, then A again. */
export const PAIRINGS: { id: 'A' | 'B' | 'C'; first: string; second: string }[] = [
  { id: 'A', first: 'Church, holiness, preaching', second: 'Sick, afflicted, submitted requests' },
  { id: 'B', first: 'Conversions, children, unbelieving family', second: 'Missions, other churches, gospel advance' },
  { id: 'C', first: 'Church and preaching', second: 'Nation, rulers, revival / awakening' },
];

/** Other single burdens a brother may be given instead. */
export const SUBJECTS = [
  'Church, holiness, preaching',
  'Church and preaching',
  'Sick, afflicted, submitted requests',
  'Conversions, children, unbelieving family',
  'Missions, other churches, gospel advance',
  'Nation, rulers, revival / awakening',
  'Revival and awakening',
  'Families and the next generation',
  'Thanksgiving for God’s mercies',
];
