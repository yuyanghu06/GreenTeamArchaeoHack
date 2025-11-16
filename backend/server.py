import io
import os
import base64
from pathlib import Path

from flask import Flask, request, jsonify, send_from_directory
from PIL import Image, ImageOps
import torch
import torch.nn.functional as F
import torchvision.transforms as T

import cnn

# Paths
# Prefer env var; otherwise infer project root from this file location
PROJECT_ROOT_ENV = os.getenv("ARCHAEOHACK_ROOT")
ROOT = Path(PROJECT_ROOT_ENV).resolve() if PROJECT_ROOT_ENV else Path(__file__).resolve().parents[1]

FRONTEND_DIR = ROOT / "front-end"
MODEL_PATH = ROOT / "model_training" / "hieroglyph_detector_v1.pth"   # update if needed
MODEL2_PATH = ROOT / "model_training" / "image_classification_v1.pth"

# Flask configured to serve static front-end at /
app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")

# Load model once
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
# model = cnn.models.efficientnet_b0(weights=cnn.models.EfficientNet_B0_Weights.IMAGENET1K_V1)
# model.classifier[1] = torch.nn.Linear(model.classifier[1].in_features, 32)  # 32 classes
model = cnn.BasicCNN(num_classes=32)  # update num_classes if needed
model.load_state_dict(torch.load(str(MODEL_PATH), map_location=device))
model.to(device)
model.eval()  # set to eval mode    

model2 = cnn.models.efficientnet_b0(weights=cnn.models.EfficientNet_B0_Weights.IMAGENET1K_V1)
model2.classifier[1] = torch.nn.Linear(model2.classifier[1].in_features, 7)
model2.load_state_dict(torch.load(str(MODEL2_PATH), map_location=device))
model2.to(device)
model2.eval()  # set to eval mode

# Update transforms to match your training pipeline
IMG_SIZE = 256
transform = T.Compose([
    # Remove Grayscale to keep 3 channels
    T.Resize((IMG_SIZE, IMG_SIZE)),
    T.Grayscale(num_output_channels=3),  # grayscale while keeping 3 channels
    T.ToTensor(),
])

transform2 = T.Compose([
    T.Resize((224, 224)),
    T.ToTensor(),
    T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])

def data_url_to_image(data_url: str) -> Image.Image:
    # data:image/png;base64,XXXX or data:image/jpeg;base64,XXXX
    header, b64 = data_url.split(",", 1)
    img_bytes = base64.b64decode(b64)
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB")  # ensure 3 channels
    return img

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")

# Default temperature (can override via env or request)
DEFAULT_TEMPERATURE = float(os.getenv("PRED_TEMPERATURE", "0.6"))  # sharpen by default

@app.route("/api/categories", methods=["POST"])
def categories():
    """
    Expects JSON: { "image": "dataurl", optional "temperature": float }
    """
    body = request.get_json(silent=True) or {}
    data_url = body.get("image")
    if not data_url or not isinstance(data_url, str) or "," not in data_url:
        return jsonify({"error": "Missing image dataURL"}), 400

    # Decode and preprocess
    try:
        img = data_url_to_image(data_url)
        # Optional: pad to square before resize (match EfficientNet 224x224)
        img = ImageOps.pad(img, (224, 224), color=(255, 255, 255))
        x = transform2(img).unsqueeze(0).to(device)  # [1,3,224,224]
    except Exception as e:
        return jsonify({"error": f"Bad image: {e}"}), 400

    # Inference with EfficientNet (7 classes)
    with torch.no_grad():
        logits = model2(x)
        tau = float(body.get("temperature", DEFAULT_TEMPERATURE))
        tau = max(tau, 1e-6)
        probs = F.softmax(logits / tau, dim=1)
        top_probs, top_idx = probs.topk(k=1, dim=1)

    indices = top_idx.squeeze(0).tolist()
    prob_vals = top_probs.squeeze(0).tolist()
    return jsonify({"top_indices": indices, "top_probs": prob_vals})


@app.route("/api/predict", methods=["POST"])
def predict():
    """
    Expects JSON: { "image": "dataurl", optional "temperature": float }
    """
    body = request.get_json(silent=True) or {}
    data_url = body.get("image")
    if not data_url or not isinstance(data_url, str) or "," not in data_url:
        return jsonify({"error": "Missing image dataURL"}), 400

    # Decode and preprocess
    try:
        img = data_url_to_image(data_url)
        # optional: pad to square before resize
        img = ImageOps.pad(img, (IMG_SIZE, IMG_SIZE), color=(255, 255, 255))
        x = transform(img).unsqueeze(0).to(device)  # (1, C, H, W)
    except Exception as e:
        return jsonify({"error": f"Bad image: {e}"}), 400

    # Inference
    with torch.no_grad():
        logits = model(x)
        # tau < 1.0 => sharper; remove lower-bound of 1.0
        tau = float(body.get("temperature", DEFAULT_TEMPERATURE))
        tau = max(tau, 1e-6)
        probs = F.softmax(logits / tau, dim=1)
        for i in range(probs.shape[0]):
            print(f"Sample {i}: {probs[i].cpu().numpy()}")
        top_probs, top_idx = probs.topk(k=min(3, probs.shape[1]), dim=1)

    indices = top_idx.squeeze(0).tolist()
    prob_vals = top_probs.squeeze(0).tolist()
    return jsonify({"top_indices": indices, "top_probs": prob_vals})

if __name__ == "__main__":
    # Serve front-end and API at http://127.0.0.1:5000
    app.run(host="127.0.0.1", port=5000, debug=True)