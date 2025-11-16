/************************************************************
 * Config
 ************************************************************/
const PREDICT_API_URL =
  document.querySelector('meta[name="predict-api"]')?.content || "/api/predict";
const PREDICT_IMAGE_TYPE =
  document.querySelector('meta[name="predict-image-type"]')?.content || "image/jpeg";
const PREDICT_TEMPERATURE =
  parseFloat(document.querySelector('meta[name="predict-temperature"]')?.content || "1.5");
const GLYPH_JSON_URL =
  document.querySelector('meta[name="glyph-json"]')?.content || "gardiner_hieroglyphs_with_unicode_hex.json";
// Add: class-images JSON location
const CLASS_IMAGES_JSON_URL =
  document.querySelector('meta[name="class-images"]')?.content || "class_images.json";

/************************************************************
 * Elements
 ************************************************************/
const canvas = document.getElementById("draw-area");
const ctx = canvas?.getContext("2d");
const predictionListEl = document.getElementById("prediction-list");
const predictionStatusEl = document.getElementById("prediction-status");

// Drawing style
if (ctx) {
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "black";
}

/************************************************************
 * Drawing
 ************************************************************/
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

  // Existing prediction (top-k glyph indices)
  predictFromCanvas();

  // NEW: also request category prediction and update the image
  requestCategoryPrediction();
}

// Attach draw event listeners
(function attachDrawHandlers() {
  if (!canvas) return;

  // Mouse
  canvas.addEventListener('mousedown', startDrawing);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseleave', stopDrawing);
  window.addEventListener('mouseup', stopDrawing);

  // Touch (must be passive:false to allow preventDefault)
  canvas.addEventListener('touchstart', startDrawing, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  window.addEventListener('touchend', stopDrawing, { passive: true });
  window.addEventListener('touchcancel', stopDrawing, { passive: true });
})();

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

/************************************************************
 * Buttons
 ************************************************************/
document.getElementById("clear-btn")?.addEventListener("click", () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokes = [];
  currentStroke = null;
  showTopKIndices([]);
  clearRelatedImage(); // hide/reset the related image
});

document.getElementById("undo-btn")?.addEventListener("click", () => {
  if (strokes.length === 0) return;
  strokes.pop();
  redrawAll();
  predictFromCanvas();
});

/************************************************************
 * Glyph lookup (index -> glyph)
 ************************************************************/
let GLYPH_DB = null; // Array of entries

async function ensureGlyphDb() {
  if (GLYPH_DB) return GLYPH_DB;
  try {
    const res = await fetch(GLYPH_JSON_URL);
    GLYPH_DB = await res.json();
  } catch (e) {
    console.warn("Failed to load glyph JSON:", e);
    GLYPH_DB = [];
  }
  return GLYPH_DB;
}

function hexToGlyph(hex) {
  if (!hex) return null;
  const cp = parseInt(hex, 16);
  if (!Number.isFinite(cp)) return null;
  try {
    return String.fromCodePoint(cp);
  } catch {
    return null;
  }
}

function glyphFromEntry(entry) {
  if (!entry) return null;
  return entry.hieroglyph || hexToGlyph(entry.unicode_hex) || null;
}

/************************************************************
 * Prediction
 ************************************************************/
function canvasToRGBDataURL(srcCanvas, mime = "image/jpeg", quality = 0.95) {
  const off = document.createElement("canvas");
  off.width = srcCanvas.width;
  off.height = srcCanvas.height;
  const octx = off.getContext("2d");
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, off.width, off.height);
  octx.drawImage(srcCanvas, 0, 0);
  return off.toDataURL(mime, quality);
}

// Cache for class-images mapping
let CLASS_IMAGES = null;

async function ensureClassImages() {
  if (CLASS_IMAGES) return CLASS_IMAGES;
  try {
    const res = await fetch(CLASS_IMAGES_JSON_URL);
    CLASS_IMAGES = await res.json();
  } catch (e) {
    console.warn("Failed to load class images JSON:", e);
    CLASS_IMAGES = [];
  }
  return CLASS_IMAGES;
}

function showRelatedImageByIndex(idx) {
  const imgEl = document.getElementById("glyph-image");
  if (!imgEl) return;
  const entry = Array.isArray(CLASS_IMAGES) ? CLASS_IMAGES[idx] : null;
  if (entry && entry.image) {
    imgEl.src = entry.image;
    imgEl.alt = entry.label || "Related hieroglyph image";
    imgEl.style.display = "block"; // ensure visible
  } else {
    imgEl.src = "";
    imgEl.alt = "";
    imgEl.style.display = "none";
  }
}

function clearRelatedImage() {
  const imgEl = document.getElementById("glyph-image");
  if (imgEl) {
    imgEl.src = "";
    imgEl.alt = "";
    imgEl.style.display = "none";  // hide until next update
  }
}
// .

async function predictFromCanvas() {
  if (!canvas || strokes.length === 0) {
    showTopKIndices([]);
    return;
  }

  try {
    if (predictionStatusEl) predictionStatusEl.textContent = "Predicting...";

    await ensureGlyphDb();
    await ensureClassImages(); // load mapping

    const dataURL = canvasToRGBDataURL(canvas, PREDICT_IMAGE_TYPE, 0.95);

    const resp = await fetch(PREDICT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: dataURL,
        temperature: PREDICT_TEMPERATURE
      })
    });

    if (!resp.ok) throw new Error(`Predict failed: ${resp.status}`);
    const payload = await resp.json();

    const indices = (payload.top_indices || []).slice(0, 3);
    const probs = (payload.top_probs || []).slice(0, 3);

    const items = indices.map((idx, i) => {
      const entry = Array.isArray(GLYPH_DB) ? GLYPH_DB[idx] : null;
      const glyph = glyphFromEntry(entry);
      return {
        index: idx,
        glyph: glyph ?? "—",
        prob: typeof probs[i] === "number" ? probs[i] : null
      };
    });

    // Update right-side image with top-1 index
    if (indices.length > 0) showRelatedImageByIndex(indices[0]);

    showTopKIndices(items);
    if (predictionStatusEl) predictionStatusEl.textContent = "";
  } catch (err) {
    console.error("Prediction error:", err);
    if (predictionStatusEl) predictionStatusEl.textContent = "Prediction error.";
    showTopKIndices([]);
  }
}

function showTopKIndices(items) {
  if (!predictionListEl) return;
  predictionListEl.innerHTML = "";

  if (!items || items.length === 0) {
    predictionListEl.innerHTML = "<li>No predictions yet.</li>";
    return;
  }

  items.forEach((it, rank) => {
    const li = document.createElement("li");

    // Look up glyph metadata from GLYPH_DB using the index
    const entry = Array.isArray(GLYPH_DB) ? GLYPH_DB[it.index] : null;

    const gardiner = entry?.gardiner_num || "—";
    const desc = entry?.description || "No description";
    const details = entry?.details || "";
    const unicode = entry?.unicode_hex || "—";

    const confText =
      it.prob != null ? `${(it.prob * 100).toFixed(1)}%` : "n/a";

    li.innerHTML = `
      <div style="margin-bottom: 14px;">
        <strong>Rank ${rank + 1}</strong><br>

        <span class="pred-glyph"
              style="display:block;
                     font-size:64px;
                     margin:6px 0;
                     text-align:center;">
          ${it.glyph}
        </span>

        <div style="font-size:14px; color:#5b4930;">
          <strong>Gardiner:</strong> ${gardiner}<br>
          <strong>Description:</strong> ${desc}<br>
          <strong>Details:</strong> ${details}<br>
          <strong>Unicode:</strong> ${unicode}<br>
          <strong>Confidence:</strong> ${confText}
        </div>
      </div>
    `;

    predictionListEl.appendChild(li);
  });
}

// // Optional: read temperature from an input#temperature if present
const temperatureInput = document.getElementById('temperature');

// // Also trigger category image on end-of-draw using the same mapping
async function requestCategoryPrediction() {
  try {
    // Use the existing canvas (id = draw-area)
    const c = document.getElementById('draw-area');
    if (!c) return;

    await ensureClassImages();

    const dataUrl = canvasToRGBDataURL(c, "image/png", 0.95);
    const temperature = temperatureInput ? parseFloat(temperatureInput.value) || 0.6 : 0.6;

    const res = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl, temperature })
    });

    if (!res.ok) {
      console.error('Category request failed:', res.status, await res.text());
      return;
    }

    const payload = await res.json();
    const topIdx = Array.isArray(payload.top_indices) ? payload.top_indices[0] : null;

    if (topIdx != null) showRelatedImageByIndex(topIdx);

    // Optional: show numeric category somewhere
    const el = document.getElementById('categoryResult');
    if (el) {
      const topProb = Array.isArray(payload.top_probs) ? payload.top_probs[0] : null;
      el.textContent = `Category: ${topIdx} (${topProb != null ? (topProb * 100).toFixed(1) : '?' }%)`;
    }
  } catch (e) {
    console.error('Category prediction error:', e);
  }
}