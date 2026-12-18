# Library OCR/typo sweep

These Python scripts found and fixed scanning errors across the library, commentaries and devotionals in December 2026. They need Python 3 with `wordfreq`, and they read and write `content/` in place.

1. `extract.py` collects every text string in the content files into `docs.pkl`.
2. `stats.py` and `lm.py` count words and build a word and word-pair model. The model comes from the clean texts (CCEL, Gutenberg, CrossWire) plus the KJV.
3. `corr.py` is the spelling corrector. It uses a weighted edit distance that knows common scanning confusions (rn/m, li/h, long s/f, e/c and so on) and scores each candidate against the words on either side.
4. `sweep.py` proposes fixes. Some are fixed rules:
   - "lama" → "I am a"
   - "Sic." → "&c."
   - broken words like "no. thingness" and "for- give" are joined
   - digits read in place of letters
   - Gill's "z" → ";"
   - stray single letters

   It also proposes corrector fixes for single words and run-together words.
5. `mkreview.py` sends the high-confidence fixes straight to `auto.pkl`. Everything else goes into review batches.
6. Review agents read each item in context and answered Y (accept), N (keep the original) or R (use this replacement).
   - `align.py` checks that answers line up with their items.
   - `build.py` checks each answer and merges the results with the automatic fixes.
   - `manual00.tsv` holds hand answers for a stretch where one batch's answers had shifted by one item.
7. `apply.py` writes the fixes back to the files, keeping each file's JSON layout.
8. `scripture2.py` checks the Jay and Hawker devotional heading verses against the KJV and fixes misread words. It writes only when `WRITE=1` is set.
9. `pass2apply.py` is a second pass. It fixes recurring misreadings word by word, plus Roman numerals such as "xviil" → "xviii" and "Ixv" → "lxv".
10. `measure.py` counts words not found in any dictionary, before and after.

EEBO/ECCO (TCP) texts are left alone, because their old spellings are genuine and not errors.
