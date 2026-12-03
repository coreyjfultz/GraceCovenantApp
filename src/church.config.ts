/**
 * Church settings — edit this file to make the app yours.
 * Everything here is safe to change without touching any other code.
 */
export const church = {
  name: 'Grace Covenant Church',
  shortName: 'Grace Covenant',
  tagline: 'To the praise of His glorious grace',
  address: '123 Main Street, Your Town, ST 00000',
  phone: '(555) 555-5555',
  email: 'office@example.org',
  website: 'https://gracecovenant-church.com',

  /**
   * Where sermons come from. The app reads the sermon list, audio and video live from the
   * church's WordPress site (its "Sermons" section), so anything posted there appears in the
   * app. Leave url empty to manage sermons only inside the app.
   */
  /**
   * Where library books and commentaries that aren't built into the app are downloaded from
   * (the files published by `npm run content:publish`). A folder on the church's website.
   */
  content: {
    baseUrl: 'https://gracecovenant-church.com/app-content',
  },

  sermonsWebsite: {
    url: 'https://gracecovenant-church.com',
  },

  /** Regular weekly gatherings — shown on Home and on the Calendar. day: 0 = Sunday … 6 = Saturday */
  serviceTimes: [
    { day: 0, time: '09:30', label: 'Sunday School' },
    { day: 0, time: '10:45', label: 'Morning Worship' },
    { day: 0, time: '18:00', label: 'Evening Worship' },
    { day: 3, time: '19:00', label: 'Prayer Meeting & Bible Study' },
  ],

  giving: {
    /**
     * Your online giving page (Tithe.ly, Planning Center, Pushpay, Stripe, etc.).
     * App stores require donations to be completed in the web browser, so the app
     * opens this link rather than taking payments itself.
     */
    url: '',
    note: 'Thank you for supporting the ministry of the Word. Giving is an act of worship (2 Corinthians 9:7).',
    checksPayableTo: 'Grace Covenant Church',
    mailingAddress: '123 Main Street, Your Town, ST 00000',
  },

  bible: {
    /** Translation used when someone opens the app the first time: 'kjv' or 'nasb1995' */
    defaultTranslation: 'kjv' as 'kjv' | 'nasb1995',
    /**
     * NASB 1995 is copyrighted by The Lockman Foundation. Once licensed through
     * API.Bible, put the API.Bible Bible ID here (looks like "b8ee27bcd1cae43a-01").
     * The API key itself is kept on the server (see docs/NASB.md).
     */
    nasb1995BibleId: '',
  },

  social: [
    { label: 'Website', url: 'https://gracecovenant-church.com' },
    { label: 'YouTube', url: 'https://youtube.com' },
  ],
} as const;

export type ChurchConfig = typeof church;
