"""Public, read-only inference on the three bundled Aegis demonstration frames."""
from pathlib import Path
from threading import Lock
from typing import Literal
import cv2
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

root = Path(__file__).parent
app = FastAPI(title="Aegis • YOLOv8")
from demo_chat import router, SITE
app.add_middleware(CORSMiddleware, allow_origins=[SITE], allow_methods=["GET","POST"])
app.include_router(router)
opts = ort.SessionOptions()
opts.intra_op_num_threads = 1
opts.enable_cpu_mem_arena = False
session = ort.InferenceSession(str(root / "models/aegis.onnx"), opts, providers=["CPUExecutionProvider"])
lock = Lock()

@app.get("/")
def health():
    return {"status":"online","model":"YOLOv8n ONNX","scope":"demo"}

@app.get("/detect/{code}")
def detect(code: Literal["CRK-001", "CRK-002", "CRK-003"]):
    with lock:
        image = cv2.imread(str(root / "frontend/public/demo/frames" / (code + ".jpg")))
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        enhanced = cv2.GaussianBlur(cv2.createCLAHE(2., (8,8)).apply(gray), (3,3), 0)
        h,w = gray.shape
        scale = 640/max(h,w)
        resized = cv2.resize(enhanced, (round(w*scale),round(h*scale)))
        dy,dx = [(640-n)//2 for n in resized.shape]
        canvas = np.full((640,640),114,np.uint8)
        canvas[dy:dy+resized.shape[0],dx:dx+resized.shape[1]] = resized
        tensor = np.repeat(canvas[None,None,:,:],3,axis=1).astype(np.float32)/255
        output = session.run(None,{session.get_inputs()[0].name:tensor})[0][0].T
        boxes, scores = [], []
        for x,y,bw,bh,score in output[output[:,4]>=.03]:
            boxes.append([float((x-bw/2-dx)/scale),float((y-bh/2-dy)/scale),float(bw/scale),float(bh/scale)])
            scores.append(float(score))
        keep=cv2.dnn.NMSBoxes(boxes,scores,.03,.45)
        return {"frame":code,"threshold":.03,"scores":[scores[int(i)] for i in keep]}
