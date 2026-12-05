# AbleRead logo

An open book standing as the letter **A**. Its left page has the braille letter "r" (dots 1, 2, 3 and 5), its right page has lines of print, the crossbar is one amber dot (the braille letter "a"), and sound waves rise from the top: one book read by touch, by sight and by sound.

- `logo.svg`: the logo, for 40 px and up.
- `logo-small.svg`: for 32 px and under: the A, the dot and one wave, without the braille, print and spine.
- `logo-android-foreground.svg`: the Android adaptive icon's foreground; the background is #17306B.
- `logo-512.png`: a 512 px picture of `logo.svg`.
- `logo-concepts/`: the four ideas this was chosen from (option D).

Colours: navy #17306B, amber #FFC233 (#F2A900 on white), white. Name font: Atkinson Hyperlegible.

After changing an SVG, redraw the app icons (Windows `apps/desktop/assets/icon.ico` and `icon.png`, Android `mipmap-*`) from the repo root:

```
npx electron docs/brand/make-icons.mjs
```
