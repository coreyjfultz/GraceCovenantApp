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
    title: 'Joel Beeke — sermons',
    description: 'Hundreds of Dr. Beeke’s sermons and lectures, free on SermonAudio.',
    url: 'https://www.sermonaudio.com/speakers/259',
  },
  {
    title: 'Joel Beeke — free articles and audio',
    description: 'Monergism’s collection of Beeke’s free articles, sermons and lectures.',
    url: 'https://www.monergism.com/joel-beeke-%E2%80%94-sermons-audio-messages-mp3-resources',
  },
  {
    title: 'MLJ Trust — Martyn Lloyd-Jones',
    description: 'All of Dr. Lloyd-Jones’s 1,600 recorded sermons, free to listen to or download (free account).',
    url: 'https://mljtrust.org/sermons/',
  },
  {
    title: 'Vernon Higham — sermons',
    description: 'Sermons by the late pastor of Heath Evangelical Church, Cardiff, on Tabernacle Cardiff’s website.',
    url: 'https://tabernaclecardiff.org/sermons/category/speaker/vernon-higham',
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
    title: 'Chapel Library',
    description: 'Christ-centred booklets and books, mostly classic Reformed writers — free to read or have mailed.',
    url: 'https://www.chapellibrary.org/literature',
  },
  {
    title: 'Monergism free ebooks',
    description: 'Hundreds of free Reformed ebooks, classic and modern.',
    url: 'https://www.monergism.com/topics/free-ebooks',
  },
];
