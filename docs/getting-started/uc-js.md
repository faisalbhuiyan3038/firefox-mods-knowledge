# Run uc.js scripts

The [installer](install-mods.md) does all of this for you. Follow this page to install script mods by hand or to run your own scripts.

`*.uc.js` files are privileged JavaScript that runs in the browser window. Firefox has no built-in support for them, so set up this repo's [shared loader](../../loader/README.md) once. It puts a small hook in the Firefox install folder and the loader in `<profile>/chrome/fmk/`, and it runs scripts written for [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) too (see the [supported headers](../../loader/README.md#ucjs-scripts)).

Then drop scripts into `<profile>/chrome/JS/` and restart. Use `about:support` → *Clear startup cache* after you change a script.

> **Security:** uc.js scripts have full access to your browser and files. Only run scripts you've read or trust.
