import torch
import torch.nn as nn
import torch.nn.functional as F
import torch.optim as optim
from torchvision import models


class BasicCNN(nn.Module):
    def __init__(self, num_classes):
        super().__init__()

        # Input: [3, 256, 256]

        self.conv1 = nn.Conv2d(3, 16, kernel_size=3, padding=1)
        self.conv2 = nn.Conv2d(16, 32, kernel_size=3, padding=1)
        self.conv3 = nn.Conv2d(32, 64, kernel_size=3, padding=1)

        self.pool = nn.MaxPool2d(2, 2)  # reduces H, W by factor of 2

        # After 3 conv+pool blocks:
        # 256 -> 128 -> 64 -> 32
        self.fc1 = nn.Linear(64 * 32 * 32, 256)
        self.fc2 = nn.Linear(256, num_classes)

    def forward(self, x):
        # Block 1
        x = F.relu(self.conv1(x))
        x = self.pool(x)       # [16, 128, 128]

        # Block 2
        x = F.relu(self.conv2(x))
        x = self.pool(x)       # [32, 64, 64]

        # Block 3
        x = F.relu(self.conv3(x))
        x = self.pool(x)       # [64, 32, 32]

        # Flatten
        x = x.view(x.size(0), -1)

        # Fully connected head
        x = F.relu(self.fc1(x))
        x = self.fc2(x)  # logits
        x = F.softmax(x, dim=1)  # return probabilities

        return x