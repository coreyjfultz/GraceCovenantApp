/**
 * Church settings — edit this file to make the app yours.
 * Everything here is safe to change without touching any other code.
 */
export const church = {
  name: 'Grace Covenant Church',
  shortName: 'Grace Covenant',
  tagline: 'To the praise of His glorious grace',
  address: '520 King St, Pershing, IN 47370',
  phone: '(765) 334-4407',
  email: 'info@gracecovenant-church.com',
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
    { day: 0, time: '09:30', label: 'Prayer Meeting' },
    { day: 0, time: '10:30', label: 'Morning Worship' },
    { day: 3, time: '18:30', label: 'Bible Study' },
  ],

  giving: {
    /**
     * Your online giving page (Tithe.ly, Planning Center, Pushpay, Stripe, etc.).
     * App stores require donations to be completed in the web browser, so the app
     * opens this link rather than taking payments itself.
     */
    url: 'https://gracecovenantchurch.churchtrac.com/give',
    note: 'Thank you for supporting the ministry of the Word. Giving is an act of worship (2 Corinthians 9:7).',
    checksPayableTo: 'Grace Covenant Church',
    mailingAddress: '520 King St, Pershing, IN 47370',
  },

  bible: {
    /** Translation used when someone opens the app the first time: 'kjv', 'nasb1995' or 'esv' */
    defaultTranslation: 'kjv' as 'kjv' | 'nasb1995' | 'esv',
    /**
     * The NASB 1995, by license from The Lockman Foundation through YouVersion (docs/NASB.md).
     * Needs the church's server with YouVersion's App Key on it; false hides it.
     */
    nasb1995: true as boolean,
    /** The ESV, from Crossway's ESV API (docs/ESV.md): needs the church's server with its key. */
    esv: true as boolean,
  },

  social: [
    { label: 'Website', url: 'https://gracecovenant-church.com' },
    { label: 'YouTube', url: 'https://youtube.com' },
  ],
} as const;

export type ChurchConfig = typeof church;
