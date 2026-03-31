// ====== 配置与状态管理 ======
const config = {
    apiUrl: localStorage.getItem('dg_apiUrl') || 'https://api.openai.com/v1/chat/completions',
    apiKey: localStorage.getItem('dg_apiKey') || '',
    model: localStorage.getItem('dg_model') || 'gpt-4o',
    useMock: localStorage.getItem('dg_useMock') !== 'false' // 默认开启Mock
};

let currentHtmlContent = ''; // 保存当前生成的 HTML

// ====== DOM 元素引用 (改为动态获取或延迟获取) ======
const dom = {};

// ====== 初始化 ======
function init() {
    // 延迟获取 DOM，确保页面已完全加载
    dom.promptInput = document.getElementById('promptInput');
    dom.generateBtn = document.getElementById('generateBtn');
    dom.clearBtn = document.getElementById('clearBtn');
    dom.chatHistory = document.getElementById('chatHistory');
    dom.previewIframe = document.getElementById('previewIframe');
    dom.emptyState = document.getElementById('emptyState');
    
    // 视图切换控制
    dom.viewCodeBtn = document.getElementById('viewCodeBtn');
    dom.codeView = document.getElementById('codeView');
    dom.codeContent = document.getElementById('codeContent');
    dom.copyCodeBtn = document.getElementById('copyCodeBtn');
    dom.refreshBtn = document.getElementById('refreshBtn');
    dom.openNewTabBtn = document.getElementById('openNewTabBtn');
    
    // 设置面板
    dom.settingsBtn = document.getElementById('settingsBtn');
    dom.settingsModal = document.getElementById('settingsModal');
    dom.closeSettingsBtn = document.getElementById('closeSettingsBtn');
    dom.cancelSettingsBtn = document.getElementById('cancelSettingsBtn');
    dom.saveSettingsBtn = document.getElementById('saveSettingsBtn');
    
    // 设置输入框
    dom.apiUrlInput = document.getElementById('apiUrlInput');
    dom.apiKeyInput = document.getElementById('apiKeyInput');
    dom.modelNameInput = document.getElementById('modelNameInput');
    dom.useMockCheckbox = document.getElementById('useMockCheckbox');

    // 检查是否有获取失败的 DOM 元素
    for (const key in dom) {
        if (!dom[key]) {
            console.error(`DOM 元素未找到: ${key}`);
        }
    }

    bindEvents();
    syncConfigToUI();
}

// ====== 事件绑定 ======
function bindEvents() {
    // 1. 输入框事件 (Enter 发送，Shift+Enter 换行)
    dom.promptInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // 阻止默认换行
            handleGenerate();
        }
    });

    // 2. 按钮事件
    dom.generateBtn.addEventListener('click', handleGenerate);
    dom.clearBtn.addEventListener('click', () => { dom.promptInput.value = ''; });
    
    // 3. 视图切换与控制
    dom.viewCodeBtn.addEventListener('click', toggleCodeView);
    dom.copyCodeBtn.addEventListener('click', copyCodeToClipboard);
    dom.refreshBtn.addEventListener('click', refreshIframe);
    dom.openNewTabBtn.addEventListener('click', openInNewTab);

    // 4. 设置面板交互
    dom.settingsBtn.addEventListener('click', openSettings);
    dom.closeSettingsBtn.addEventListener('click', closeSettings);
    dom.cancelSettingsBtn.addEventListener('click', closeSettings);
    dom.saveSettingsBtn.addEventListener('click', saveSettings);
    
    // 点击模态框外部关闭
    dom.settingsModal.addEventListener('click', (e) => {
        if (e.target === dom.settingsModal) closeSettings();
    });
}

// ====== 核心功能：生成设计稿 ======
async function handleGenerate() {
    const prompt = dom.promptInput.value.trim();
    if (!prompt) return;

    // 1. UI 状态更新：发送消息、禁用按钮、显示 Loading
    appendMessage('user', prompt);
    dom.promptInput.value = '';
    setLoadingState(true);
    
    // 2. 显示系统正在思考
    const loadingMessageId = appendMessage('system', '正在构思和编写页面代码，请稍候...', true);

    try {
        let generatedText = '';
        
        if (config.useMock) {
            // 使用模拟数据 (模拟网络延迟)
            await new Promise(resolve => setTimeout(resolve, 2000));
            generatedText = getMockHtmlResponse();
        } else {
            // 调用真实大模型 API
            if (!config.apiKey) {
                throw new Error("请先在右上角【设置】中配置 API Key。");
            }
            generatedText = await callLLMApi(prompt);
        }

        // 3. 解析大模型返回的结果 (提取 HTML 代码块)
        const htmlCode = extractHtmlCode(generatedText);
        
        if (!htmlCode) {
            throw new Error("未能从大模型的回复中提取到有效的 HTML 代码。请重试或修改提示词。");
        }

        // 4. 更新 iframe 和状态
        currentHtmlContent = htmlCode;
        renderIframe(htmlCode);
        
        // 5. 更新聊天记录
        updateMessage(loadingMessageId, '页面生成成功！请在右侧预览。你可以继续提出修改意见。', false);

    } catch (error) {
        console.error('Generation Error:', error);
        updateMessage(loadingMessageId, `<span class="text-red-500">生成失败：${error.message}</span>`, false);
    } finally {
        setLoadingState(false);
    }
}

// ====== API 调用与 Prompt 组装 ======

// System Prompt 核心机制
const SYSTEM_PROMPT = `你是一个资深的前端开发工程师和出色的 UI/UX 设计师。
你的任务是将用户的需求文档转换为可交互的网页。

【强制规则】
1. 必须使用单个 HTML 文件实现，包含内部的 <style> 和 <script>。
2. 样式框架：强制使用 Tailwind CSS CDN (例如 <script src="https://cdn.tailwindcss.com"></script>)。
3. 布局要求：确保页面响应式，排版美观，使用现代化的留白和阴影。使用 flex 或 grid 进行布局。
4. 图标：可以使用 Lucide Icons 等 CDN 或直接使用 SVG 绘制。
5. 交互：包含必要的 hover 状态、简单的交互效果（如果有按钮点击等，可以通过 JS 加上 console.log 或简单的 DOM 操作反馈）。
6. 输出格式：你只能输出完整的 HTML 代码。不要包含任何解释性的文字，不要说“好的”、“下面是代码”。
7. 代码必须用 \`\`\`html 和 \`\`\` 包裹。

现在，请根据用户的需求，直接输出最优质的 HTML 代码。`;

async function callLLMApi(userPrompt) {
    const payload = {
        model: config.model,
        messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt }
        ],
        temperature: 0.7,
        max_tokens: 4000
    };

    const response = await fetch(config.apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `请求失败 (状态码: ${response.status})`);
    }

    const data = await response.json();
    return data.choices[0].message.content;
}

// 从文本中提取 HTML 代码块
function extractHtmlCode(text) {
    // 匹配 ```html ... ``` 
    const htmlRegex = /```html([\s\S]*?)```/i;
    const match = text.match(htmlRegex);
    if (match && match[1]) {
        return match[1].trim();
    }
    
    // fallback: 如果没有代码块标记，但看起来像 HTML
    if (text.includes('<!DOCTYPE html>') || text.includes('<html>')) {
        // 清除可能存在的普通 markdown 前缀
        return text.replace(/^\s*```\s*/, '').replace(/```\s*$/, '').trim();
    }
    
    return null;
}

// ====== UI 与视图更新 ======

function renderIframe(htmlCode) {
    dom.emptyState.style.display = 'none';
    dom.previewIframe.style.opacity = '1';
    
    // 将代码写入 iframe
    const doc = dom.previewIframe.contentDocument || dom.previewIframe.contentWindow.document;
    doc.open();
    doc.write(htmlCode);
    doc.close();

    // 更新代码视图内容
    dom.codeContent.textContent = htmlCode;
    
    // 如果当前在代码视图，则不隐藏 iframe，只是更新了底层数据，用户可以随时切换
}

function refreshIframe() {
    if (currentHtmlContent) {
        renderIframe(currentHtmlContent);
    }
}

function openInNewTab() {
    if (!currentHtmlContent) return;
    const newWindow = window.open();
    newWindow.document.write(currentHtmlContent);
    newWindow.document.close();
}

function toggleCodeView() {
    const isCodeVisible = !dom.codeView.classList.contains('hidden');
    if (isCodeVisible) {
        // 隐藏源码，显示 iframe
        dom.codeView.classList.add('hidden');
        dom.viewCodeBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"></path></svg> 查看源码`;
    } else {
        // 显示源码，遮挡 iframe
        dom.codeView.classList.remove('hidden');
        dom.viewCodeBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path></svg> 预览页面`;
    }
}

function copyCodeToClipboard() {
    if (!currentHtmlContent) return;
    navigator.clipboard.writeText(currentHtmlContent).then(() => {
        const originalText = dom.copyCodeBtn.textContent;
        dom.copyCodeBtn.textContent = '已复制!';
        dom.copyCodeBtn.classList.add('bg-green-600', 'text-white', 'border-green-600');
        setTimeout(() => {
            dom.copyCodeBtn.textContent = originalText;
            dom.copyCodeBtn.classList.remove('bg-green-600', 'text-white', 'border-green-600');
        }, 2000);
    });
}

// ====== 聊天流与状态更新 ======

let messageIdCounter = 0;

function appendMessage(role, text, isLoading = false) {
    const msgId = 'msg_' + (++messageIdCounter);
    const isUser = role === 'user';
    
    // 图标配置
    const iconStr = isUser 
        ? `<span class="bg-gray-800 text-white p-1 rounded-md"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg></span>`
        : `<span class="bg-blue-100 text-blue-600 p-1 rounded-md"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg></span>`;
    
    const nameStr = isUser ? '你' : '系统';
    
    // Loading 动画 HTML
    const loadingHtml = isLoading ? `
        <div class="flex gap-1 mt-2 mb-1">
            <div class="w-2 h-2 bg-blue-500 rounded-full loading-dot"></div>
            <div class="w-2 h-2 bg-blue-500 rounded-full loading-dot"></div>
            <div class="w-2 h-2 bg-blue-500 rounded-full loading-dot"></div>
        </div>
    ` : '';

    const html = `
        <div id="${msgId}" class="flex flex-col gap-1">
            <div class="flex items-center gap-2 text-sm text-gray-500 mb-1 ${isUser ? 'flex-row-reverse' : ''}">
                ${iconStr}
                <span>${nameStr}</span>
            </div>
            <div class="${isUser ? 'bg-blue-600 text-white self-end rounded-tr-none' : 'bg-gray-100 text-gray-700 self-start rounded-tl-none'} p-3 rounded-2xl text-sm max-w-[90%] whitespace-pre-wrap">
                <div class="msg-content">${text}</div>
                ${loadingHtml}
            </div>
        </div>
    `;

    dom.chatHistory.insertAdjacentHTML('beforeend', html);
    scrollToBottom();
    
    return msgId;
}

function updateMessage(msgId, newText, isLoading = false) {
    const msgEl = document.getElementById(msgId);
    if (!msgEl) return;
    
    const contentEl = msgEl.querySelector('.msg-content');
    if (contentEl) contentEl.innerHTML = newText; // 允许渲染 HTML 提示，比如红色的错误信息

    const loadingDots = msgEl.querySelector('.flex.gap-1');
    if (!isLoading && loadingDots) {
        loadingDots.remove();
    }
}

function scrollToBottom() {
    dom.chatHistory.scrollTop = dom.chatHistory.scrollHeight;
}

function setLoadingState(isLoading) {
    dom.generateBtn.disabled = isLoading;
    dom.promptInput.disabled = isLoading;
    if (isLoading) {
        dom.generateBtn.innerHTML = `
            <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            生成中...
        `;
    } else {
        dom.generateBtn.innerHTML = `
            <span>生成设计稿</span>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
        `;
    }
}

// ====== 设置面板逻辑 ======

function syncConfigToUI() {
    dom.apiUrlInput.value = config.apiUrl;
    dom.apiKeyInput.value = config.apiKey;
    dom.modelNameInput.value = config.model;
    dom.useMockCheckbox.checked = config.useMock;
}

function openSettings() {
    syncConfigToUI();
    dom.settingsModal.classList.remove('hidden');
    dom.settingsModal.classList.add('flex');
}

function closeSettings() {
    dom.settingsModal.classList.add('hidden');
    dom.settingsModal.classList.remove('flex');
}

function saveSettings() {
    config.apiUrl = dom.apiUrlInput.value.trim();
    config.apiKey = dom.apiKeyInput.value.trim();
    config.model = dom.modelNameInput.value.trim();
    config.useMock = dom.useMockCheckbox.checked;

    localStorage.setItem('dg_apiUrl', config.apiUrl);
    localStorage.setItem('dg_apiKey', config.apiKey);
    localStorage.setItem('dg_model', config.model);
    localStorage.setItem('dg_useMock', config.useMock);

    closeSettings();
    appendMessage('system', '设置已保存。当前模式：' + (config.useMock ? 'Mock 数据演示' : '真实 API 调用'));
}

// ====== Mock 数据 ======

function getMockHtmlResponse() {
    return `\`\`\`html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>商品详情页</title>
    <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-50 min-h-screen p-8">
    <div class="max-w-6xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="flex flex-col md:flex-row">
            <!-- 左侧图片区 -->
            <div class="md:w-1/2 p-8 flex items-center justify-center bg-gray-50">
                <img src="https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=60" alt="Product" class="w-full max-w-md rounded-xl shadow-lg transform hover:scale-105 transition-transform duration-300">
            </div>
            
            <!-- 右侧详情区 -->
            <div class="md:w-1/2 p-10 flex flex-col justify-center">
                <div class="uppercase tracking-wide text-sm text-blue-600 font-bold mb-2">索尼 / SONY</div>
                <h1 class="text-3xl font-extrabold text-gray-900 mb-4 leading-tight">WH-1000XM4 无线降噪耳机</h1>
                <p class="text-gray-500 mb-6 line-clamp-3">
                    业界盛名的降噪技术，带来纯粹的音乐享受。智能降噪优化器，根据环境自动调节。支持高解析度音频，带来录音室级别音质。长达30小时电池续航。
                </p>
                
                <div class="flex items-center mb-6">
                    <span class="text-3xl font-bold text-gray-900">¥2,299</span>
                    <span class="ml-3 text-lg text-gray-400 line-through">¥2,899</span>
                    <span class="ml-4 bg-red-100 text-red-700 px-2 py-1 text-xs font-bold uppercase rounded">立减 600</span>
                </div>
                
                <!-- 颜色选择 -->
                <div class="mb-6">
                    <h3 class="text-sm font-medium text-gray-900 mb-3">选择颜色</h3>
                    <div class="flex items-center space-x-3">
                        <button class="w-10 h-10 rounded-full bg-black border-2 border-transparent ring-2 ring-offset-2 ring-black focus:outline-none"></button>
                        <button class="w-10 h-10 rounded-full bg-gray-200 border-2 border-transparent hover:ring-2 hover:ring-offset-2 hover:ring-gray-300 focus:outline-none"></button>
                        <button class="w-10 h-10 rounded-full bg-blue-900 border-2 border-transparent hover:ring-2 hover:ring-offset-2 hover:ring-blue-900 focus:outline-none"></button>
                    </div>
                </div>
                
                <!-- 按钮区 -->
                <div class="flex space-x-4 mt-4">
                    <button class="flex-1 bg-blue-600 text-white font-semibold py-3 px-6 rounded-xl shadow-md hover:bg-blue-700 transition-colors focus:ring-4 focus:ring-blue-200">
                        立即购买
                    </button>
                    <button class="flex-1 bg-white text-gray-800 font-semibold py-3 px-6 rounded-xl border border-gray-300 shadow-sm hover:bg-gray-50 transition-colors focus:ring-4 focus:ring-gray-100 flex items-center justify-center gap-2">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"></path></svg>
                        加入购物车
                    </button>
                </div>
                
                <div class="mt-8 pt-6 border-t border-gray-100 flex items-center text-sm text-gray-500">
                    <svg class="w-4 h-4 mr-2 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    正品保证 · 顺丰包邮 · 7天无理由退货
                </div>
            </div>
        </div>
    </div>
</body>
</html>
\`\`\``;
}

// 启动应用
document.addEventListener('DOMContentLoaded', init);