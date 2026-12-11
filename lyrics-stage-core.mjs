export function parseLyrics(source) {
  const lines = [];
  const timestampPattern = /\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g;
  for (const rawLine of String(source || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(timestampPattern)];
    const text = rawLine.replace(timestampPattern, "").trim();
    if (!text) continue;
    if (!matches.length) {
      lines.push({ time: null, text });
      continue;
    }
    for (const match of matches) {
      const fractional = match[3] || "0";
      const fraction = Number("0." + fractional);
      lines.push({
        time: Number(match[1]) * 60 + Number(match[2]) + fraction,
        text,
      });
    }
  }
  return lines.sort((a, b) => (a.time ?? Number.POSITIVE_INFINITY) - (b.time ?? Number.POSITIVE_INFINITY));
}

export function assignEstimatedTimes(lines, duration) {
  if (!lines.length || lines.every(line => Number.isFinite(line.time))) return lines;
  const span = Number.isFinite(duration) && duration > 0 ? duration : lines.length * 3;
  const step = span / lines.length;
  return lines.map((line, index) => ({
    time: Number.isFinite(line.time) ? line.time : index * step,
    text: line.text,
    estimated: true,
  }));
}

export function formatLRC(lines, offset = 0) {
  return lines
    .filter(line => Number.isFinite(line.time) && line.text.trim())
    .map(line => {
      const seconds = Math.max(0, line.time + offset);
      const minutesPart = Math.floor(seconds / 60);
      const secondsPart = (seconds - minutesPart * 60).toFixed(2).padStart(5, "0");
      return "[" + String(minutesPart).padStart(2, "0") + ":" + secondsPart + "]" + line.text.trim();
    })
    .join("\n");
}

export function lineIndexAt(lines, seconds) {
  if (!lines.length) return -1;
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= seconds) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}
