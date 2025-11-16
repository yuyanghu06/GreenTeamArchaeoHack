This is the finalized directory for the Green Team of NYU's 2025 Archaehack Hackathon
Team Members:
Yuyang Hu
Annie Cong 
Makaila Kim

We fine tuned 2 EfficentNet B0 1k V1 models for hieroglyph classifcation, both to classify hieroglyphs as well as to recognize generalized symbols within them. 


Packages required for training and running are included in model_training/requirementsTrainer.txt, built in a Python 3.11.9 environment 

Install all packages by running pip install -r model_training/requirementsTrainer.txt 

Run the program using: python backend\server.py

Links to Datasets:
    https://www.kaggle.com/datasets/ayatollahelkolally/hieroglyphs-dataset
    https://universe.roboflow.com/youssef-3fpva/big-new
    https://github.com/ArchaeoHack/archaeohack-starterpack/tree/main/data/utf-pngs