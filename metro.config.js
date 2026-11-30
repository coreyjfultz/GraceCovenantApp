// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Large content ships as data files (all JSON inside) that the app reads when needed, instead
// of being compiled into the JavaScript bundle — keeps the app quick to start and app updates
// small. .book = library book, .cmt = commentary (one Bible book), .dat = other large data.
config.resolver.assetExts.push('book', 'cmt', 'dat');

module.exports = config;
