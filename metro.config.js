// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Commentaries are large, so they ship as data files (.cmt = JSON) that the app reads one
// Bible book at a time, instead of being compiled into the JavaScript bundle.
config.resolver.assetExts.push('cmt');

module.exports = config;
