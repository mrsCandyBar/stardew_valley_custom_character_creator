// --- Custom music tracks (Data/AudioChanges) ---
// The file names live in music.json (the interface writes them when you upload tracks).
// With no files set, there is no music change and nothing is added to content.json.
const music = require("../music.json");

const files = Array.isArray(music.files) ? music.files : music.file ? [music.file] : [];

let musicChange = null;

if (files.length) {
  // Each track's id is its file name without the extension, e.g. "my-song" for "my-song.ogg".
  const entries = {};
  for (const file of files) {
    const musicId = file.replace(/\.[^.]+$/, "");
    entries[musicId] = {
      ID: musicId,
      Category: "Music",
      FilePaths: [`{{AbsoluteFilePath: assets/${file}}}`],
      StreamedVorbis: true,
      Looped: false,
    };
  }

  musicChange = { Action: "EditData", Target: "Data/AudioChanges", Entries: entries };
}

module.exports = { musicChange };
