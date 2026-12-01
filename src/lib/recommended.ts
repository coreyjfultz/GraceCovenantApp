/**
 * Free reading and listening from other ministries, shown on the Resources page under the
 * church's own links. These only link to each ministry's own website — nothing is copied
 * into the app — so no permission is needed. Edit this list freely.
 */
export type RecommendedLink = { title: string; description: string; url: string };

export const recommendedReading: RecommendedLink[] = [
  {
    title: 'HeartCry Missionary Society — Paul Washer',
    description: 'Books, booklets, sermons and HeartCry magazine, free to read and listen to.',
    url: 'https://heartcrymissionary.com/resources/',
  },
  {
    title: 'HeartCry recommended reading list',
    description: 'Books HeartCry recommends for growing Christians and preachers.',
    url: 'https://heartcrymissionary.com/recommended-reading-list',
  },
  {
    title: 'Crucial Questions — R. C. Sproul',
    description: 'Ligonier’s series of short books on questions Christians ask — free ebooks.',
    url: 'https://store.ligonier.org/collection/crucial-questions-ebooks',
  },
  {
    title: 'Ligonier Ministries — R. C. Sproul',
    description: 'Teaching series, articles and Tabletalk magazine.',
    url: 'https://www.ligonier.org/learn',
  },
  {
    title: 'Desiring God — John Piper',
    description: 'Many of Piper’s books free to read online, plus sermons and articles.',
    url: 'https://www.desiringgod.org/books',
  },
  {
    title: 'Grace to You — John MacArthur',
    description: 'Thousands of MacArthur’s sermons, free to listen to or read.',
    url: 'https://www.gty.org/sermons/archive',
  },
  {
    title: 'Chapel Library',
    description: 'Christ-centred booklets and books, mostly classic Reformed writers — free to read or have mailed.',
    url: 'https://www.chapellibrary.org/literature',
  },
  {
    title: 'Monergism free ebooks',
    description: 'Hundreds of free Reformed ebooks, classic and modern.',
    url: 'https://www.monergism.com/topics/free-ebooks',
  },
  {
    title: 'SermonAudio',
    description: 'Sermons from Joel Beeke and many other Reformed preachers.',
    url: 'https://www.sermonaudio.com/',
  },
];
