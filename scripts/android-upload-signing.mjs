#!/usr/bin/env node
/**
 * Google Play build: sign the release with the church's upload key instead of the test key.
 * Run after `expo prebuild`, with the key at android/app/upload.p12 (see docs/GOOGLE_PLAY.md);
 * the password comes from ANDROID_UPLOAD_PASSWORD when Gradle runs.
 */
import fs from 'node:fs';

const file = 'android/app/build.gradle';
let gradle = fs.readFileSync(file, 'utf8');
const upload = `upload {
            storeFile file('upload.p12')
            storeType 'pkcs12'
            storePassword System.getenv('ANDROID_UPLOAD_PASSWORD')
            keyAlias 'upload'
            keyPassword System.getenv('ANDROID_UPLOAD_PASSWORD')
        }
        `;
const before = gradle;
gradle = gradle.replace(/signingConfigs \{\s*\n(\s*)/, (m, indent) => `signingConfigs {\n${indent}${upload}`);
gradle = gradle.replace(/(release \{[^}]*?signingConfig signingConfigs\.)debug/, '$1upload');
if (gradle === before || !/signingConfig signingConfigs\.upload/.test(gradle) || !/upload \{\s*\n\s*storeFile/.test(gradle)) {
  console.error(`Couldn't find where ${file} signs the release build; update this script.`);
  process.exit(1);
}
fs.writeFileSync(file, gradle);
console.log('Release build signed with the upload key.');
