# Run uc.js scripts

`*.uc.js` files are privileged JavaScript that runs in the browser window. Firefox has no built-in support for them, so you need two things, both set up once:

1. **The autoconfig hook:** this repo's [shared loader](../../loader/README.md), which goes in the Firefox install folder.
2. **A uc.js runtime:** copy `profile/chrome/utils/` from [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) into `<profile>/chrome/utils/`.

Then drop scripts into `<profile>/chrome/JS/` and restart. Use `about:support` → *Clear startup cache* after you change a script.

> **Security:** uc.js scripts have full access to your browser and files. Only run scripts you've read or trust.
