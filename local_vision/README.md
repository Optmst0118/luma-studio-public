# Luma local image analysis

The models run locally. No image upload is required.

* Sky and person segmentation use [SegFormer B0 ADE20K in ONNX format](https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512) from Xenova, revision d3e5499fa8701ff0453ca940a8dfeae39b2f1504. Use onnx/model.onnx as model.onnx together with config.json and preprocessor_config.json. Original model and terms are available from [NVIDIA](https://huggingface.co/nvidia/segformer-b0-finetuned-ade-512-512).
* The face detector uses [OpenCV Zoo YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), file face_detection_yunet_2023mar.onnx installed as yunet.onnx. See YuNet-LICENSE.txt.
* The isolated Windows runtime is onnxruntime 1.22.1 for Python 3.12. Its license and third-party notices are in the onnxruntime folder. Model files and the Python runtime are installed alongside this file and kept separate from the source archive.
