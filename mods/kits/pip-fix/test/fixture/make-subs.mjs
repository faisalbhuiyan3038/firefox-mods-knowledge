// Generates test/fixture/subs.vtt and subs.srt (2 s cues for 120 s).
import fs from "node:fs";
const dir = new URL(".", import.meta.url);
const ts = (s, sep) => {
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(Math.floor(s % 60)).padStart(2, "0");
  return `${h}:${m}:${sec}${sep}000`;
};
const words = ["quick brown fox", "lazy dog sleeps", "silver moon rises", "river runs north", "paper boats float", "night train hums"];
let vtt = "WEBVTT\n\n", srt = "";
for (let i = 0, s = 0; s < 120; i++, s += 2) {
  const text = `Line ${i + 1}: the ${words[i % words.length]}`;
  vtt += `${ts(s, ".")} --> ${ts(s + 1.8, ".")}\n${text}\n\n`;
  srt += `${i + 1}\n${ts(s, ",")} --> ${ts(s + 1.8, ",")}\n${text}\n\n`;
}
fs.writeFileSync(new URL("subs.vtt", dir), vtt);
fs.writeFileSync(new URL("subs.srt", dir), srt);
