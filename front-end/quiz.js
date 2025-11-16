/************************************************************
 * Config
 ************************************************************/
const GLYPH_JSON_URL =
  document.querySelector('meta[name="glyph-json"]')?.content || "gardiner_hieroglyphs_with_unicode_hex.json";

/************************************************************
 * Elements
 ************************************************************/
const canvas = document.getElementById("draw-area");
const ctx = canvas?.getContext("2d");

const descEl = document.getElementById("question-desc");
const detailsEl = document.getElementById("question-details");
const correctGlyphEl = document.getElementById("correct-glyph");
const metaEl = document.getElementById("glyph-meta");
const answerAreaEl = document.getElementById("answer-area");

/************************************************************
 * Drawing (no prediction on quiz page)
 ************************************************************/
if (ctx) {
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "black";
}

let isDrawing = false;
let lastX = 0;
let lastY = 0;
let strokes = [];
let currentStroke = null;

function getCanvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  if (evt.touches?.length > 0) {
    return {
      x: evt.touches[0].clientX - rect.left,
      y: evt.touches[0].clientY - rect.top
    };
  }
  return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
}

function startDrawing(evt) {
  evt.preventDefault?.();
  const pos = getCanvasPos(evt);
  isDrawing = true;
  lastX = pos.x;
  lastY = pos.y;
  currentStroke = [{ x: pos.x, y: pos.y }];
}

function draw(evt) {
  if (!isDrawing) return;
  evt.preventDefault?.();
  const pos = getCanvasPos(evt);

  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();

  lastX = pos.x;
  lastY = pos.y;
  currentStroke.push({ x: pos.x, y: pos.y });
}

function stopDrawing(evt) {
  if (!isDrawing) return;
  evt?.preventDefault?.();
  isDrawing = false;

  if (currentStroke && currentStroke.length > 1) {
    strokes.push(currentStroke);
  }
  currentStroke = null;
}

function redrawAll() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const stroke of strokes) {
    if (stroke.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i++) {
      ctx.lineTo(stroke[i].x, stroke[i].y);
    }
    ctx.stroke();
  }
}

// Buttons
document.getElementById("clear-btn")?.addEventListener("click", () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokes = [];
  currentStroke = null;
});

document.getElementById("undo-btn")?.addEventListener("click", () => {
  if (strokes.length === 0) return;
  strokes.pop();
  redrawAll();
});

// Events
canvas.addEventListener("mousedown", startDrawing);
canvas.addEventListener("mousemove", draw);
canvas.addEventListener("mouseup", stopDrawing);
canvas.addEventListener("mouseleave", stopDrawing);

canvas.addEventListener("touchstart", startDrawing, { passive: false });
canvas.addEventListener("touchmove", draw, { passive: false });
canvas.addEventListener("touchend", stopDrawing);
canvas.addEventListener("touchcancel", stopDrawing);

/************************************************************
 * Quiz logic
 ************************************************************/
let glyphs = [];
let currentGlyph = null;

async function loadGlyphs() {
  try {
    const res = await fetch(GLYPH_JSON_URL);
    glyphs = await res.json();
    pickRandomGlyph();
  } catch {
    if (descEl) descEl.textContent = "Failed to load glyph data.";
  }
}

function pickRandomGlyph() {
  if (!glyphs || glyphs.length === 0) return;
  const index = Math.floor(Math.random() * glyphs.length);
  currentGlyph = glyphs[index];

  if (descEl) descEl.textContent = currentGlyph.description || "";
  if (detailsEl) detailsEl.textContent = currentGlyph.details || "";

  if (correctGlyphEl) correctGlyphEl.textContent = "";
  if (metaEl) metaEl.textContent = "";
  if (answerAreaEl) answerAreaEl.style.display = "none";

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokes = [];
}

function showAnswer() {
  if (!currentGlyph) return;
  if (answerAreaEl) answerAreaEl.style.display = "block";
  if (correctGlyphEl) correctGlyphEl.textContent = currentGlyph.hieroglyph || "";

  if (metaEl) {
    const gard = currentGlyph.gardiner_num ? `Gardiner: ${currentGlyph.gardiner_num}` : "";
    const uni = currentGlyph.unicode_hex ? `Unicode: ${currentGlyph.unicode_hex}` : "";
    metaEl.textContent = [gard, uni].filter(Boolean).join(" | ");
  }
}

document.getElementById("next-question-btn")?.addEventListener("click", pickRandomGlyph);
document.getElementById("show-answer-btn")?.addEventListener("click", showAnswer);

loadGlyphs();