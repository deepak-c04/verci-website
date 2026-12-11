import { assignEstimatedTimes, formatLRC, lineIndexAt, parseLyrics } from "./lyrics-stage-core.mjs";

const $ = selector => document.querySelector(selector);
const audio = $("#audio-player");
const backdropImage = $("#backdrop-image");
const lyricsInput = $("#lyrics-input");
const translationInput = $("#translation-input");
const statusMessage = $("#status-message");
const cueList = $("#cue-list");
const recentStorageKey = "aurafy.webLyrics.recent.v1";
const settingsStorageKey = "aurafy.webLyrics.settings.v1";
let lyrics = [];
let translationLines = [];
let shiftSeconds = 0;
let currentIndex = -1;
let revealPracticeLine = false;
let practiceEnabled = false;
let audioURL = "";
let artworkURL = "";
let artworkData = "";
let recentSessions = readJSON(recentStorageKey, []);
let savedSettings = readJSON(settingsStorageKey, {});

function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeStatus(message, kind = "info") {
  statusMessage.textContent = message;
  statusMessage.dataset.kind = kind;
}

function rememberSettings() {
  savedSettings = {
    backdrop: $("body").dataset.backdrop,
    size: $("body").dataset.size,
    contrast: $("body").dataset.contrast,
    reduceMotion: $("#reduced-motion").checked,
  };
  try { localStorage.setItem(settingsStorageKey, JSON.stringify(savedSettings)); } catch {}
}

function applySettings() {
  $("body").dataset.backdrop = savedSettings.backdrop || "artwork";
  $("body").dataset.size = savedSettings.size || "regular";
  $("body").dataset.contrast = savedSettings.contrast || "normal";
  $("#backdrop-choice").value = $("body").dataset.backdrop;
  $("#size-choice").value = $("body").dataset.size;
  $("#contrast-choice").value = $("body").dataset.contrast;
  $("#reduced-motion").checked = Boolean(savedSettings.reduceMotion);
  if (savedSettings.reduceMotion) $("body").dataset.motion = "reduced";
}

function filenameTitle(file) {
  return file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
}

function currentDisplayIndex() {
  if (!lyrics.length) return -1;
  const index = lineIndexAt(lyrics, Math.max(0, audio.currentTime - shiftSeconds));
  return index >= 0 ? index : 0;
}

function updateStage() {
  const nextIndex = audio.src
    ? currentDisplayIndex()
    : Math.max(0, Math.min(lyrics.length - 1, currentIndex < 0 ? 0 : currentIndex));
  if (nextIndex !== currentIndex) {
    currentIndex = nextIndex;
    revealPracticeLine = !practiceEnabled;
  }

  const title = $("#track-title").value.trim() || "Your song, full screen.";
  const artist = $("#track-artist").value.trim() || "Choose a local audio file to begin";
  $("#stage-title").textContent = title;
  $("#stage-artist").textContent = artist;
  $("#play-button").disabled = !audio.src;
  $("#seek-slider").disabled = !audio.src;
  $("#seek-slider").max = Number.isFinite(audio.duration) ? String(audio.duration) : "0";
  $("#seek-slider").value = Number.isFinite(audio.currentTime) ? String(audio.currentTime) : "0";
  $("#current-time").textContent = formatClock(audio.currentTime || 0);
  $("#duration-time").textContent = formatClock(audio.duration || 0);
  $("#play-button").textContent = audio.paused ? "Play" : "Pause";
  $("#play-button").setAttribute("aria-label", audio.paused ? "Play local song" : "Pause local song");

  const current = lyrics[currentIndex];
  const before = lyrics[currentIndex - 1];
  const after = lyrics[currentIndex + 1];
  $("#lyric-before").textContent = before ? before.text : "";
  $("#lyric-after").textContent = after ? after.text : "";
  const currentNode = $("#lyric-current");
  const translationNode = $("#lyric-translation");
  if (!current) {
    currentNode.textContent = lyrics.length ? "Lyrics begin when the first cue arrives." : "Pick your song. Drop in the words.";
    $("#lyric-after").textContent = lyrics.length ? lyrics[0].text : "Your artwork will fill the screen.";
    translationNode.hidden = true;
    $("#stage-hint").textContent = lyrics.length
      ? "Timed lyrics are ready · press play when you are"
      : "Local browser mode · import your own files";
  } else if (practiceEnabled && !revealPracticeLine) {
    currentNode.textContent = "Recall this line.";
    translationNode.hidden = true;
    $("#stage-hint").textContent = "Recall practice · reveal when you are ready";
  } else {
    currentNode.textContent = current.text;
    const translation = translationLines[currentIndex];
    translationNode.textContent = translation || "";
    translationNode.hidden = !translation;
    $("#stage-hint").textContent = current.estimated
      ? "Estimated cue · set this line to the playhead for a tighter match"
      : "Timed lyric · " + formatClock(current.time + shiftSeconds);
  }

  $("#reveal-line").disabled = !practiceEnabled || !current;
  $("#reveal-line").textContent = revealPracticeLine ? "Hide current line" : "Reveal current line";
  $("#nudge-earlier").disabled = !current;
  $("#nudge-later").disabled = !current;
  $("#set-line-now").disabled = !current || !audio.src;
  $("#export-lrc").disabled = !lyrics.length;
  $("#share-card").disabled = !title || !artist;
  $("#previous-line").disabled = !lyrics.length || currentIndex <= 0;
  $("#next-line").disabled = !lyrics.length || currentIndex >= lyrics.length - 1;
  $("#show-cues").disabled = !lyrics.length;
  $("#offset-value").value = shiftSeconds.toFixed(1) + " s";
  $("#offset-value").textContent = shiftSeconds.toFixed(1) + " s";
}

function formatClock(value) {
  const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function setLyrics(source, announce = true) {
  const parsed = parseLyrics(source);
  if (!parsed.length) {
    writeStatus("No lyric lines found. Use an LRC/TXT file or paste one line per lyric and apply it.", "error");
    return false;
  }
  lyrics = assignEstimatedTimes(parsed, audio.duration);
  lyricsInput.value = String(source || "");
  currentIndex = -1;
  revealPracticeLine = !practiceEnabled;
  $("#cue-list").replaceChildren();
  renderCueList();
  updateStage();
  $("#privacy-status").textContent = "Local files · no upload";
  if (announce) {
    const timed = lyrics.filter(line => !line.estimated).length;
    writeStatus(timed === lyrics.length
      ? "Timed LRC loaded. Play your local song; fine-tune timing below."
      : "Plain lyrics loaded with estimated cues. Set lines to the playhead for a tighter match.", "success");
  }
  saveRecentSession();
  return true;
}

function renderCueList() {
  cueList.replaceChildren();
  lyrics.forEach((line, index) => {
    const item = document.createElement("li");
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = index === currentIndex ? "cue-item is-current" : "cue-item";
    jump.textContent = formatClock(line.time + shiftSeconds) + "  " + line.text;
    jump.setAttribute("aria-label", "Go to line " + (index + 1) + " at " + formatClock(line.time + shiftSeconds) + ": " + line.text);
    jump.addEventListener("click", () => {
      if (audio.src) audio.currentTime = Math.max(0, line.time + shiftSeconds);
      else currentIndex = index;
      updateStage();
    });
    const setTime = document.createElement("button");
    setTime.type = "button";
    setTime.className = "cue-time";
    setTime.textContent = "Set to now";
    setTime.setAttribute("aria-label", "Set line " + (index + 1) + " to the current playhead");
    setTime.addEventListener("click", () => {
      if (!audio.src) return;
      lyrics[index].time = Math.max(0, audio.currentTime - shiftSeconds);
      lyrics[index].estimated = false;
      renderCueList();
      updateStage();
      saveRecentSession();
    });
    item.append(jump, setTime);
    cueList.append(item);
  });
}

async function loadTextFile(file, target, label) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    writeStatus("That text file is over 8 MB. Choose a smaller LRC or TXT file.", "error");
    return;
  }
  try {
    const text = await file.text();
    target.value = text;
    if (target === lyricsInput) {
      $("#lyrics-name").textContent = file.name;
      if (!$("#track-title").value) $("#track-title").value = filenameTitle(file);
      setLyrics(text);
    } else {
      $("#translation-name").textContent = file.name;
      applyTranslation(text);
    }
    writeStatus(label + " loaded locally.", "success");
  } catch {
    writeStatus("Couldn’t read that file. Try a readable UTF-8 LRC or TXT file.", "error");
  }
}

function applyTranslation(source) {
  const parsed = parseLyrics(source);
  translationLines = parsed.map(line => line.text);
  if (!translationLines.length) translationLines = String(source || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  translationInput.value = String(source || "");
  updateStage();
  writeStatus(translationLines.length
    ? "Paired text loaded locally. Lines pair by order; check the alignment before studying."
    : "No paired lines found. Add one translation or transliteration line per original line.", translationLines.length ? "success" : "error");
  saveRecentSession();
}

function readArtwork(file) {
  if (!file || !file.type.startsWith("image/")) return;
  if (file.size > 24 * 1024 * 1024) {
    writeStatus("That image is over 24 MB. Choose a smaller artwork file.", "error");
    return;
  }
  if (artworkURL) URL.revokeObjectURL(artworkURL);
  artworkURL = URL.createObjectURL(file);
  backdropImage.src = artworkURL;
  backdropImage.hidden = false;
  $("#artwork-name").textContent = file.name;
  $("body").dataset.backdrop = "artwork";
  $("#backdrop-choice").value = "artwork";
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(1, 512 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    artworkData = canvas.toDataURL("image/jpeg", 0.68);
    saveRecentSession();
  };
  image.src = artworkURL;
  rememberSettings();
}

async function saveRecentSession() {
  const title = $("#track-title").value.trim();
  if (!title || !lyrics.length) return;
  let artData = artworkData;
  if (!artData && backdropImage.src.startsWith("data:")) artData = backdropImage.src;
  const session = {
    id: title.toLowerCase() + "|" + $("#track-artist").value.trim().toLowerCase(),
    title,
    artist: $("#track-artist").value.trim(),
    rawLyrics: lyricsInput.value,
    rawTranslation: translationInput.value,
    artwork: artData,
    shift: shiftSeconds,
    savedAt: Date.now(),
  };
  recentSessions = [session, ...recentSessions.filter(item => item.id !== session.id)].slice(0, 8);
  try {
    localStorage.setItem(recentStorageKey, JSON.stringify(recentSessions));
    renderRecentSessions();
  } catch {
    writeStatus("This browser is low on local storage. Export your LRC to keep a copy.", "error");
  }
}

function renderRecentSessions() {
  const list = $("#recent-list");
  list.replaceChildren();
  $("#recent-count").textContent = String(recentSessions.length);
  if (!recentSessions.length) {
    const empty = document.createElement("p");
    empty.className = "empty-copy";
    empty.textContent = "Imported lyrics can be reopened on this browser. Choose the audio file again to resume playback sync.";
    list.append(empty);
    return;
  }
  recentSessions.forEach(session => {
    const row = document.createElement("div");
    row.className = "recent-row";
    const restore = document.createElement("button");
    restore.type = "button";
    restore.className = "recent-restore";
    restore.textContent = session.title + (session.artist ? " · " + session.artist : "");
    restore.addEventListener("click", () => restoreSession(session));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "recent-remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove " + session.title + " from recent sessions");
    remove.addEventListener("click", () => {
      recentSessions = recentSessions.filter(item => item.id !== session.id);
      try { localStorage.setItem(recentStorageKey, JSON.stringify(recentSessions)); } catch {}
      renderRecentSessions();
    });
    row.append(restore, remove);
    list.append(row);
  });
}

function restoreSession(session) {
  $("#track-title").value = session.title;
  $("#track-artist").value = session.artist || "";
  shiftSeconds = Number(session.shift) || 0;
  $("#offset-slider").value = String(shiftSeconds);
  translationInput.value = session.rawTranslation || "";
  const restoredTranslation = parseLyrics(session.rawTranslation || "");
  translationLines = restoredTranslation.length
    ? restoredTranslation.map(line => line.text)
    : String(session.rawTranslation || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (session.artwork) {
    artworkData = session.artwork;
    backdropImage.src = session.artwork;
    backdropImage.hidden = false;
  }
  setLyrics(session.rawLyrics || "");
  writeStatus("Lyrics and artwork reopened from this browser. Choose the audio file again to sync playback.", "success");
}

function moveLine(by) {
  const target = Math.max(0, Math.min(lyrics.length - 1, currentIndex + by));
  if (!lyrics[target]) return;
  if (audio.src) audio.currentTime = Math.max(0, lyrics[target].time + shiftSeconds);
  else currentIndex = target;
  updateStage();
}

function exportLRC() {
  const text = formatLRC(lyrics, shiftSeconds);
  if (!text) {
    writeStatus("There are no timed lines to export. Set cues in the timing list first.", "error");
    return;
  }
  downloadBlob(text, safeFilename($("#track-title").value || "aurafy-lyrics") + ".lrc", "text/plain;charset=utf-8");
  writeStatus(lyrics.some(line => line.estimated)
    ? "LRC downloaded with estimated cues. Review the timing list for a closer match."
    : "Corrected LRC downloaded to your device.", "success");
}

function downloadBlob(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function safeFilename(value) {
  return value.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 80) || "aurafy";
}

function drawCover(context, image, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  const cropX = (image.width - cropWidth) / 2;
  const cropY = (image.height - cropHeight) / 2;
  context.drawImage(image, cropX, cropY, cropWidth, cropHeight, 0, 0, width, height);
}

async function downloadListeningCard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1200;
  const context = canvas.getContext("2d");
  context.fillStyle = "#111018";
  context.fillRect(0, 0, 1200, 1200);
  if (backdropImage.src) {
    const image = new Image();
    image.src = backdropImage.src;
    try {
      await image.decode();
      drawCover(context, image, canvas.width, canvas.height);
    } catch {}
  }
  const shade = context.createLinearGradient(0, 0, 0, 1200);
  shade.addColorStop(0, "rgba(8,8,12,.18)");
  shade.addColorStop(0.48, "rgba(8,8,12,.12)");
  shade.addColorStop(1, "rgba(8,8,12,.94)");
  context.fillStyle = shade;
  context.fillRect(0, 0, 1200, 1200);
  context.fillStyle = "#ffffff";
  context.font = "700 38px -apple-system, BlinkMacSystemFont, sans-serif";
  context.fillText("aurafy.", 72, 100);
  context.fillStyle = "#b6aaff";
  context.font = "700 22px -apple-system, BlinkMacSystemFont, sans-serif";
  const playhead = audio.src ? ` · ${formatClock(audio.currentTime || 0)}` : "";
  context.fillText(`A LISTENING MOMENT${playhead}`, 72, 860);
  context.fillStyle = "#ffffff";
  context.font = "700 58px -apple-system, BlinkMacSystemFont, sans-serif";
  wrapCanvasText(context, $("#track-title").value.trim() || "Your song", 72, 940, 1040, 68, 2);
  context.fillStyle = "rgba(255,255,255,.78)";
  context.font = "400 34px -apple-system, BlinkMacSystemFont, sans-serif";
  context.fillText($("#track-artist").value.trim() || "Aurafy Web Lyrics", 72, 1080);
  context.fillStyle = "rgba(255,255,255,.72)";
  context.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
  context.fillText("Full-screen lyrics · local browser session", 72, 1140);
  canvas.toBlob(blob => {
    if (!blob) {
      writeStatus("Couldn’t create the listening card. Try another artwork image.", "error");
      return;
    }
    downloadBlob(blob, safeFilename($("#track-title").value || "aurafy-listening-moment") + ".png");
    writeStatus("Listening card downloaded. Lyric text is not included.", "success");
  }, "image/png");
}

function wrapCanvasText(context, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(/\s+/);
  let line = "";
  let lineNumber = 0;
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (context.measureText(next).width > maxWidth && line) {
      context.fillText(line, x, y + lineNumber * lineHeight);
      lineNumber += 1;
      line = word;
      if (lineNumber >= maxLines - 1) break;
    } else {
      line = next;
    }
  }
  if (line) {
    const remaining = lineNumber === maxLines - 1 && words.length > maxLines ? line.slice(0, 32) + "…" : line;
    context.fillText(remaining, x, y + lineNumber * lineHeight);
  }
}

$("#audio-file").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("audio/")) {
    writeStatus("Choose an audio file your browser can play.", "error");
    return;
  }
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = URL.createObjectURL(file);
  audio.src = audioURL;
  $("#audio-name").textContent = file.name;
  if (!$("#track-title").value) $("#track-title").value = filenameTitle(file);
  writeStatus("Audio is loaded locally. It is not uploaded.", "success");
});

$("#artwork-file").addEventListener("change", event => readArtwork(event.target.files?.[0]));
$("#lyrics-file").addEventListener("change", event => loadTextFile(event.target.files?.[0], lyricsInput, "Lyrics"));
$("#translation-file").addEventListener("change", event => loadTextFile(event.target.files?.[0], translationInput, "Paired text"));
$("#apply-lyrics").addEventListener("click", () => setLyrics(lyricsInput.value));
$("#apply-translation").addEventListener("click", () => applyTranslation(translationInput.value));
$("#track-title").addEventListener("input", () => { updateStage(); saveRecentSession(); });
$("#track-artist").addEventListener("input", () => { updateStage(); saveRecentSession(); });
$("#play-button").addEventListener("click", async () => {
  if (!audio.src) return;
  if (audio.paused) {
    try {
      await audio.play();
      writeStatus("Playing your local song. Playback stays in this browser.", "success");
    } catch {
      writeStatus("Couldn’t play this file. Try an audio format supported by your browser.", "error");
    }
  } else {
    audio.pause();
  }
  updateStage();
});
$("#seek-slider").addEventListener("input", event => {
  audio.currentTime = Number(event.target.value);
  updateStage();
});
audio.addEventListener("timeupdate", updateStage);
audio.addEventListener("loadedmetadata", () => {
  if (lyrics.length && lyrics.some(line => line.estimated)) {
    lyrics = assignEstimatedTimes(parseLyrics(lyricsInput.value), audio.duration);
    renderCueList();
  }
  updateStage();
  saveRecentSession();
});
audio.addEventListener("play", updateStage);
audio.addEventListener("pause", updateStage);
audio.addEventListener("ended", updateStage);
$("#previous-line").addEventListener("click", () => moveLine(-1));
$("#next-line").addEventListener("click", () => moveLine(1));
$("#offset-slider").addEventListener("input", event => {
  shiftSeconds = Number(event.target.value);
  renderCueList();
  updateStage();
});
$("#offset-slider").addEventListener("change", saveRecentSession);
$("#nudge-earlier").addEventListener("click", () => {
  if (!lyrics[currentIndex]) return;
  lyrics[currentIndex].time = Math.max(0, lyrics[currentIndex].time - 0.1);
  lyrics[currentIndex].estimated = false;
  renderCueList();
  updateStage();
  saveRecentSession();
});
$("#nudge-later").addEventListener("click", () => {
  if (!lyrics[currentIndex]) return;
  lyrics[currentIndex].time += 0.1;
  lyrics[currentIndex].estimated = false;
  renderCueList();
  updateStage();
  saveRecentSession();
});
$("#set-line-now").addEventListener("click", () => {
  if (!lyrics[currentIndex] || !audio.src) return;
  lyrics[currentIndex].time = Math.max(0, audio.currentTime - shiftSeconds);
  lyrics[currentIndex].estimated = false;
  renderCueList();
  updateStage();
  saveRecentSession();
  writeStatus("Current line aligned to the playhead.", "success");
});
$("#practice-toggle").addEventListener("click", event => {
  practiceEnabled = !practiceEnabled;
  revealPracticeLine = !practiceEnabled;
  event.currentTarget.setAttribute("aria-pressed", String(practiceEnabled));
  event.currentTarget.textContent = practiceEnabled ? "End recall practice" : "Start recall practice";
  updateStage();
});
$("#reveal-line").addEventListener("click", () => {
  revealPracticeLine = !revealPracticeLine;
  updateStage();
});
$("#export-lrc").addEventListener("click", exportLRC);
$("#share-card").addEventListener("click", downloadListeningCard);
$("#show-cues").addEventListener("click", event => {
  const visible = cueList.hidden;
  cueList.hidden = !visible;
  event.currentTarget.setAttribute("aria-pressed", String(visible));
  event.currentTarget.textContent = visible ? "Hide cues" : "Show cues";
  if (visible) renderCueList();
});
$("#backdrop-choice").addEventListener("change", event => {
  $("body").dataset.backdrop = event.target.value;
  rememberSettings();
});
$("#size-choice").addEventListener("change", event => {
  $("body").dataset.size = event.target.value;
  rememberSettings();
});
$("#contrast-choice").addEventListener("change", event => {
  $("body").dataset.contrast = event.target.value;
  rememberSettings();
});
$("#reduced-motion").addEventListener("change", event => {
  $("body").dataset.motion = event.target.checked ? "reduced" : "full";
  rememberSettings();
});
$("#panel-collapse").addEventListener("click", event => {
  const collapsed = $("studio-panel").classList.toggle("is-collapsed");
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
  event.currentTarget.setAttribute("aria-label", collapsed ? "Expand studio controls" : "Collapse studio controls");
  event.currentTarget.textContent = collapsed ? "+" : "−";
});
$("#fullscreen-button").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    writeStatus("Full screen is unavailable in this browser. The stage still fills the window.", "error");
  }
});
document.addEventListener("fullscreenchange", () => {
  $("#fullscreen-button").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
});
document.addEventListener("keydown", event => {
  if (event.code !== "Space" || event.target.matches("input, textarea, select, button, summary")) return;
  event.preventDefault();
  $("#play-button").click();
});

applySettings();
renderRecentSessions();
updateStage();

if (window.matchMedia("(max-width: 720px)").matches) {
  $("#studio-panel").classList.add("is-collapsed");
  $("#panel-collapse").setAttribute("aria-expanded", "false");
  $("#panel-collapse").setAttribute("aria-label", "Expand studio controls");
  $("#panel-collapse").textContent = "+";
  $("#studio-panel").classList.add("mobile-drawer");
}

window.addEventListener("pagehide", () => {
  if (audioURL) URL.revokeObjectURL(audioURL);
  if (artworkURL) URL.revokeObjectURL(artworkURL);
});

function initialCoreCheck() {
  const checks = [
    parseLyrics("[00:01.2]one\n[00:02.34]two").length === 2,
    lineIndexAt([{ time: 1 }, { time: 2 }], 2.5) === 1,
    formatLRC([{ time: 1, text: "one" }], 0.5) === "[00:01.50]one",
  ];
  if (checks.some(ok => !ok)) writeStatus("Lyrics tools could not initialize. Reload the page and try again.", "error");
}
initialCoreCheck();
