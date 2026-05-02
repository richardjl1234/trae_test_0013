let socket = null;
let currentUsername = '';
let clientId = '';
let reconnectAttempts = 0;
const maxReconnectAttempts = 10;
const reconnectDelay = 2000;

function generateClientId() {
    return 'client_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

async function login() {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;
    
    if (!username) {
        showLoginError('请输入用户名');
        return;
    }
    if (!password) {
        showLoginError('请输入密码');
        return;
    }

    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (response.ok) {
            currentUsername = username;
            clientId = generateClientId();
            showChat();
            connectWebSocket();
        } else {
            showLoginError(data.detail || '登录失败');
        }
    } catch (error) {
        showLoginError('网络错误，请稍后重试');
    }
}

async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    
    if (!username) {
        showRegisterError('请输入用户名');
        return;
    }
    if (username.length < 3 || username.length > 20) {
        showRegisterError('用户名长度需在3-20个字符之间');
        return;
    }
    if (!password) {
        showRegisterError('请输入密码');
        return;
    }
    if (password.length < 6) {
        showRegisterError('密码长度至少为6个字符');
        return;
    }

    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (response.ok) {
            alert('注册成功，请登录');
            showLogin();
        } else {
            showRegisterError(data.detail || '注册失败');
        }
    } catch (error) {
        showRegisterError('网络错误，请稍后重试');
    }
}

function showRegister() {
    document.getElementById('login-container').style.display = 'none';
    document.getElementById('register-container').style.display = 'block';
}

function showLogin() {
    document.getElementById('register-container').style.display = 'none';
    document.getElementById('login-container').style.display = 'block';
}

function showRegisterError(message) {
    const errorDiv = document.getElementById('register-error');
    errorDiv.textContent = message;
    errorDiv.classList.add('show');
    setTimeout(() => {
        errorDiv.classList.remove('show');
    }, 3000);
}

function showLoginError(message) {
    const errorDiv = document.getElementById('login-error');
    errorDiv.textContent = message;
    errorDiv.classList.add('show');
    setTimeout(() => {
        errorDiv.classList.remove('show');
    }, 3000);
}

function showChat() {
    document.getElementById('login-container').style.display = 'none';
    document.getElementById('chat-container').style.display = 'flex';
}

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/${clientId}/${encodeURIComponent(currentUsername)}`;
    
    socket = new WebSocket(wsUrl);

    socket.onopen = function() {
        reconnectAttempts = 0;
        document.getElementById('reconnecting').classList.remove('show');
        console.log('WebSocket 连接已建立');
    };

    socket.onmessage = function(event) {
        const message = JSON.parse(event.data);
        handleMessage(message);
    };

    socket.onerror = function(error) {
        console.error('WebSocket 错误:', error);
    };

    socket.onclose = function(event) {
        console.log('WebSocket 连接关闭:', event.code, event.reason);
        
        if (event.code !== 1000) {
            attemptReconnect();
        }
    };
}

function attemptReconnect() {
    if (reconnectAttempts >= maxReconnectAttempts) {
        alert('无法重新连接到服务器，请刷新页面重试');
        return;
    }

    reconnectAttempts++;
    document.getElementById('reconnecting').classList.add('show');
    
    setTimeout(() => {
        connectWebSocket();
    }, reconnectDelay * reconnectAttempts);
}

function handleMessage(message) {
    const chatMessages = document.getElementById('chat-messages');
    const onlineCount = document.getElementById('online-count');

    onlineCount.textContent = `在线: ${message.online_count}`;

    const messageElement = document.createElement('div');
    messageElement.className = `message ${message.type === 'system' ? 'system' : (message.username === currentUsername ? 'user' : 'other')}`;

    if (message.type === 'system') {
        messageElement.innerHTML = `
            <div class="content">${escapeHtml(message.message)}</div>
            <div class="timestamp">${formatTimestamp(message.timestamp)}</div>
        `;
    } else {
        messageElement.innerHTML = `
            <div class="username">${escapeHtml(message.username)}</div>
            <div class="content">${escapeHtml(message.message)}</div>
            <div class="timestamp">${formatTimestamp(message.timestamp)}</div>
        `;
    }

    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function sendMessage() {
    const input = document.getElementById('message-input');
    const message = input.value.trim();

    if (!message || !socket || socket.readyState !== WebSocket.OPEN) {
        return;
    }

    socket.send(JSON.stringify({ message }));
    input.value = '';
}

function formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const seconds = date.getSeconds().toString().padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

document.addEventListener('keydown', function(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (document.getElementById('login-container').style.display !== 'none') {
            login();
        }
    }
});

window.addEventListener('beforeunload', function() {
    if (socket) {
        socket.close(1000, '用户离开');
    }
});