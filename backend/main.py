from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from datetime import datetime
from typing import Dict, List, Optional
import hashlib

app = FastAPI()

registered_users: Dict[str, str] = {}

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, WebSocket] = {}
        self.user_names: Dict[str, str] = {}

    async def connect(self, websocket: WebSocket, client_id: str, username: str):
        await websocket.accept()
        self.active_connections[client_id] = websocket
        self.user_names[client_id] = username

    def disconnect(self, client_id: str):
        if client_id in self.active_connections:
            del self.active_connections[client_id]
        if client_id in self.user_names:
            del self.user_names[client_id]

    async def send_personal_message(self, message: dict, websocket: WebSocket):
        await websocket.send_json(message)

    async def broadcast(self, message: dict):
        for connection in self.active_connections.values():
            await connection.send_json(message)

    def get_online_users(self) -> List[str]:
        return list(self.user_names.values())

    def get_online_count(self) -> int:
        return len(self.active_connections)

manager = ConnectionManager()

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

class LoginRequest(BaseModel):
    username: str
    password: str

class RegisterRequest(BaseModel):
    username: str
    password: str

@app.get("/")
async def get():
    return FileResponse("frontend/index.html")

@app.post("/api/register")
async def register(request: RegisterRequest):
    username = request.username.strip()
    password = request.password.strip()
    
    if not username:
        raise HTTPException(status_code=400, detail="用户名不能为空")
    if len(username) < 3 or len(username) > 20:
        raise HTTPException(status_code=400, detail="用户名长度需在3-20个字符之间")
    if not password:
        raise HTTPException(status_code=400, detail="密码不能为空")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="密码长度至少为6个字符")
    if username in registered_users:
        raise HTTPException(status_code=400, detail="用户名已存在")
    
    registered_users[username] = hash_password(password)
    return {"status": "success", "message": "注册成功"}

@app.post("/api/login")
async def login(request: LoginRequest):
    username = request.username.strip()
    password = request.password.strip()
    
    if not username or not password:
        raise HTTPException(status_code=400, detail="用户名和密码不能为空")
    if username not in registered_users:
        raise HTTPException(status_code=400, detail="用户名不存在")
    if registered_users[username] != hash_password(password):
        raise HTTPException(status_code=400, detail="密码错误")
    if username in manager.get_online_users():
        raise HTTPException(status_code=400, detail="用户已在线")
    
    return {"status": "success", "username": username}

@app.get("/api/online-users")
async def get_online_users():
    return {"users": manager.get_online_users(), "count": manager.get_online_count()}

@app.websocket("/ws/{client_id}/{username}")
async def websocket_endpoint(websocket: WebSocket, client_id: str, username: str):
    await manager.connect(websocket, client_id, username)
    try:
        join_message = {
            "type": "system",
            "message": f"{username} 加入了聊天室",
            "timestamp": datetime.now().isoformat(),
            "online_count": manager.get_online_count(),
            "users": manager.get_online_users()
        }
        await manager.broadcast(join_message)

        while True:
            data = await websocket.receive_json()
            message = {
                "type": "message",
                "username": username,
                "message": data.get("message", ""),
                "timestamp": datetime.now().isoformat(),
                "online_count": manager.get_online_count()
            }
            await manager.broadcast(message)

    except WebSocketDisconnect:
        manager.disconnect(client_id)
        leave_message = {
            "type": "system",
            "message": f"{username} 离开了聊天室",
            "timestamp": datetime.now().isoformat(),
            "online_count": manager.get_online_count(),
            "users": manager.get_online_users()
        }
        await manager.broadcast(leave_message)

app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)