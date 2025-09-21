// KhaiSpark - Main functionality
class KhaiSpark {
    constructor() {
        this.currentProvider = 'openrouter';
        this.currentModel = 'google/gemini-flash-2.0';
        this.apiKeys = {};
        this.settings = {};
        this.sessions = [];
        this.currentSession = null;
        this.currentConversation = [];
        this.availableModels = [];
        this.isStreaming = false;
        this.pageContext = null;

        this.init();
    }

    async init() {
        this.detectAndApplyTheme();
        await this.loadSettings();
        await this.loadApiKeys();
        await this.loadSessions();
        this.setupEventListeners();
        this.updatePageContext();
        await this.fetchAndDisplayModels();
        this.checkApiStatus();
        this.startNewSession();
    }

    detectAndApplyTheme() {
        // Check saved theme preference
        const savedTheme = localStorage.getItem('sidebar-theme');

        if (savedTheme) {
            // Use saved preference
            this.applyTheme(savedTheme);
        } else {
            // Auto-detect system theme
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            this.applyTheme(prefersDark ? 'dark' : 'light');
        }

        // Listen for system theme changes
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
            if (!localStorage.getItem('sidebar-theme')) {
                this.applyTheme(e.matches ? 'dark' : 'light');
            }
        });
    }

    applyTheme(theme) {
        const body = document.body;
        const themeToggle = document.getElementById('theme-toggle-btn');

        if (theme === 'dark') {
            body.classList.add('dark-theme');
            themeToggle.textContent = '☀️';
            themeToggle.title = 'Switch to Light Mode';
        } else {
            body.classList.remove('dark-theme');
            themeToggle.textContent = '🌙';
            themeToggle.title = 'Switch to Dark Mode';
        }

        this.currentTheme = theme;
    }

    toggleTheme() {
        const newTheme = this.currentTheme === 'dark' ? 'light' : 'dark';
        this.applyTheme(newTheme);
        localStorage.setItem('sidebar-theme', newTheme);
        console.log('Theme toggled to:', newTheme);
    }

    setupEventListeners() {
        // Send message
        document.getElementById('send-btn').addEventListener('click', () => this.sendMessage());
        document.getElementById('message-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        // Input handling
        document.getElementById('message-input').addEventListener('input', (e) => {
            this.autoResizeTextarea(e.target);
            this.updateTokenCount(e.target.value);
            document.getElementById('send-btn').disabled = !e.target.value.trim();
        });

        // Model selection with search
        this.setupModelDropdown();

        // Provider selection
        document.getElementById('provider-select').addEventListener('change', async (e) => {
            this.currentProvider = e.target.value;
            await this.fetchAndDisplayModels();
            this.saveSettings();
        });

        // Settings panel
        document.getElementById('settings-btn').addEventListener('click', () => {
            this.showSettingsPanel();
        });

        document.getElementById('close-settings').addEventListener('click', () => {
            this.hideSettingsPanel();
        });

        document.getElementById('save-settings').addEventListener('click', () => {
            this.saveAllSettings();
        });

        // History panel
        document.getElementById('history-btn').addEventListener('click', () => {
            this.showHistoryPanel();
        });

        document.getElementById('close-history').addEventListener('click', () => {
            this.hideHistoryPanel();
        });

        document.getElementById('history-search-input').addEventListener('input', (e) => {
            this.searchHistory(e.target.value);
        });

        // New chat
        document.getElementById('new-chat-btn').addEventListener('click', () => {
            this.startNewSession();
        });

        // Close sidebar button
        document.getElementById('close-sidebar-btn').addEventListener('click', () => {
            this.closeSidebar();
        });

        // Theme toggle button
        document.getElementById('theme-toggle-btn').addEventListener('click', () => {
            this.toggleTheme();
        });

        // Quick actions
        document.querySelectorAll('.quick-action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.handleQuickAction(btn.dataset.action);
            });
        });

        // Settings inputs
        document.getElementById('temperature').addEventListener('input', (e) => {
            document.getElementById('temperature-value').textContent = e.target.value;
        });

        // Listen for messages from background/content scripts
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            if (request.type === 'QUICK_ASK_TEXT') {
                this.handleQuickAsk(request.text);
            } else if (request.type === 'CONTEXT_ACTION') {
                this.handleContextAction(request.action, request.text);
            } else if (request.type === 'TEXT_SELECTED') {
                this.updateSelectedText(request.text);
            } else if (request.type === 'TAB_CHANGED' || request.type === 'PAGE_UPDATED') {
                // Update page context when tab changes
                this.updatePageContext();
                // Clear selected text
                const selectionDiv = document.getElementById('context-selection');
                if (selectionDiv) {
                    selectionDiv.style.display = 'none';
                }
            }
        });
    }

    async loadSettings() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
            if (response.settings) {
                this.settings = response.settings;
                this.currentProvider = this.settings.provider || 'openrouter';
                this.currentModel = this.settings.model || 'google/gemini-flash-2.0';

                // Update UI
                document.getElementById('provider-select').value = this.currentProvider;
                document.getElementById('temperature').value = this.settings.temperature || 0.7;
                document.getElementById('temperature-value').textContent = this.settings.temperature || 0.7;
                document.getElementById('max-tokens').value = this.settings.maxTokens || 2000;
                document.getElementById('stream-responses').checked = this.settings.streamResponses !== false;
            }
        } catch (error) {
            console.error('Error loading settings:', error);
        }
    }

    async loadApiKeys() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
            if (response.apiKeys) {
                this.apiKeys = response.apiKeys;

                // Update UI
                if (this.apiKeys.openai) {
                    document.getElementById('openai-key').value = this.apiKeys.openai;
                }
                if (this.apiKeys.anthropic) {
                    document.getElementById('anthropic-key').value = this.apiKeys.anthropic;
                }
                if (this.apiKeys.openrouter) {
                    document.getElementById('openrouter-key').value = this.apiKeys.openrouter;
                }
            }
        } catch (error) {
            console.error('Error loading API keys:', error);
        }
    }

    async loadSessions() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SESSIONS' });
            if (response && Array.isArray(response)) {
                this.sessions = response;
            }
        } catch (error) {
            console.error('Error loading sessions:', error);
        }
    }

    setupModelDropdown() {
        const modelSearch = document.getElementById('model-search');
        const modelDropdown = document.getElementById('model-dropdown');
        const modelFilter = document.getElementById('model-filter');
        const modelList = document.getElementById('model-list');

        // Show dropdown when clicking on search input
        modelSearch.addEventListener('click', () => {
            modelDropdown.style.display = 'block';
            modelFilter.focus();
            this.displayFilteredModels('');
        });

        // Filter models as user types
        modelFilter.addEventListener('input', (e) => {
            this.displayFilteredModels(e.target.value);
        });

        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            if (!modelSearch.contains(e.target) && !modelDropdown.contains(e.target)) {
                modelDropdown.style.display = 'none';
            }
        });

        // Handle model selection
        modelList.addEventListener('click', (e) => {
            const modelItem = e.target.closest('.model-item');
            if (modelItem) {
                const modelId = modelItem.dataset.modelId;
                const modelName = modelItem.dataset.modelName;
                this.selectModel(modelId, modelName);
                modelDropdown.style.display = 'none';
            }
        });
    }

    selectModel(modelId, modelName) {
        this.currentModel = modelId;
        document.getElementById('model-search').value = modelName;
        this.saveSettings();
    }

    displayFilteredModels(filter) {
        const modelList = document.getElementById('model-list');
        const filtered = this.availableModels.filter(m =>
            m.name.toLowerCase().includes(filter.toLowerCase()) ||
            m.id.toLowerCase().includes(filter.toLowerCase())
        );

        modelList.innerHTML = filtered.map(model => `
            <div class="model-item" data-model-id="${model.id}" data-model-name="${model.name}">
                <div>
                    <div class="model-name">${model.name}</div>
                    <div class="model-id">${model.id}</div>
                </div>
            </div>
        `).join('');

        if (filtered.length === 0) {
            modelList.innerHTML = '<div class="model-loading">No models found</div>';
        }
    }

    async fetchAndDisplayModels() {
        const apiKey = this.apiKeys[this.currentProvider];
        if (!apiKey) {
            this.availableModels = this.getDefaultModels();
            this.displayFilteredModels('');
            return;
        }

        const modelList = document.getElementById('model-list');
        modelList.innerHTML = '<div class="model-loading">Loading models...</div>';

        try {
            const response = await chrome.runtime.sendMessage({
                type: 'FETCH_MODELS',
                provider: this.currentProvider,
                apiKey: apiKey
            });

            if (response.success) {
                this.availableModels = response.models;
            } else {
                this.availableModels = this.getDefaultModels();
            }
        } catch (error) {
            console.error('Error fetching models:', error);
            this.availableModels = this.getDefaultModels();
        }

        this.displayFilteredModels('');

        // Update current model display
        const currentModel = this.availableModels.find(m => m.id === this.currentModel);
        if (currentModel) {
            document.getElementById('model-search').value = currentModel.name;
        } else if (this.availableModels.length > 0) {
            this.selectModel(this.availableModels[0].id, this.availableModels[0].name);
        }
    }

    getDefaultModels() {
        const models = {
            openai: [
                { id: 'gpt-4-turbo-preview', name: 'GPT-4 Turbo' },
                { id: 'gpt-4', name: 'GPT-4' },
                { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo' },
                { id: 'gpt-4o', name: 'GPT-4o' },
                { id: 'gpt-4o-mini', name: 'GPT-4o Mini' }
            ],
            anthropic: [
                { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet (Latest)' },
                { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
                { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
                { id: 'claude-3-sonnet-20240229', name: 'Claude 3 Sonnet' },
                { id: 'claude-3-haiku-20240307', name: 'Claude 3 Haiku' }
            ],
            openrouter: [
                { id: 'google/gemini-flash-2.0', name: 'Gemini Flash 2.0' },
                { id: 'google/gemini-pro-1.5', name: 'Gemini Pro 1.5' },
                { id: 'openai/gpt-4-turbo', name: 'GPT-4 Turbo' },
                { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet' },
                { id: 'meta-llama/llama-3.1-70b-instruct', name: 'Llama 3.1 70B' }
            ]
        };
        return models[this.currentProvider] || models.openrouter;
    }

    async updatePageContext() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            if (!tab || !tab.id) {
                document.getElementById('context-url').textContent = 'No active tab';
                return;
            }

            // Try to get page context from content script
            try {
                const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_PAGE_CONTEXT' });

                if (response) {
                    this.pageContext = response;
                    document.getElementById('context-url').textContent = response.title || response.url || 'Current page';
                }
            } catch (contentScriptError) {
                // Content script might not be injected, use tab info
                this.pageContext = {
                    url: tab.url,
                    title: tab.title,
                    domain: new URL(tab.url).hostname
                };
                document.getElementById('context-url').textContent = tab.title || tab.url || 'Current page';
            }
        } catch (error) {
            console.log('Could not get page context:', error);
            document.getElementById('context-url').textContent = 'Current page';
        }
    }

    updateSelectedText(text) {
        if (text && text.length > 0) {
            const selectionDiv = document.getElementById('context-selection');
            const selectionText = document.getElementById('selection-text');

            selectionDiv.style.display = 'block';
            selectionText.textContent = text.length > 50 ? text.substring(0, 50) + '...' : text;
        }
    }

    autoResizeTextarea(textarea) {
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
    }

    updateTokenCount(text) {
        // Simple token estimation (roughly 4 characters per token)
        const tokenCount = Math.ceil(text.length / 4);
        document.getElementById('token-count').textContent = `${tokenCount} tokens`;
    }

    async checkApiStatus() {
        const apiKey = this.apiKeys[this.currentProvider];
        const statusDot = document.querySelector('.status-dot');
        const statusText = document.querySelector('.status-text');

        if (!apiKey) {
            statusDot.className = 'status-dot';
            statusText.textContent = 'Not configured';
            return;
        }

        // You can add actual API validation here
        statusDot.className = 'status-dot connected';
        statusText.textContent = 'Connected';
    }

    async sendMessage() {
        const input = document.getElementById('message-input');
        const message = input.value.trim();

        if (!message || this.isStreaming) return;

        const apiKey = this.apiKeys[this.currentProvider];
        if (!apiKey) {
            this.showError('Please configure your API key in settings');
            return;
        }

        // Add user message to UI
        this.addMessage('user', message);

        // Update session title if it's the first message
        if (this.currentSession && this.currentConversation.length === 1) {
            this.currentSession.title = message.substring(0, 50) + (message.length > 50 ? '...' : '');
        }

        // Clear input
        input.value = '';
        input.style.height = 'auto';
        document.getElementById('send-btn').disabled = true;

        // Prepare conversation context
        const messages = this.prepareMessages(message);

        // Show typing indicator
        this.showTypingIndicator();

        try {
            const response = await chrome.runtime.sendMessage({
                type: 'SEND_TO_AI',
                data: {
                    message: messages,
                    provider: this.currentProvider,
                    model: this.currentModel,
                    apiKey: apiKey,
                    stream: document.getElementById('stream-responses').checked
                }
            });

            this.hideTypingIndicator();

            if (response.error) {
                this.showError(response.error);
                return;
            }

            // Handle the response (streaming is disabled for now in Chrome extensions)
            if (response.success && response.data) {
                const content = this.extractResponseContent(response.data);
                this.addMessage('assistant', content);

                // Auto-save session after each exchange
                await this.saveCurrentSession();
            } else {
                this.showError('Unexpected response format');
            }

        } catch (error) {
            this.hideTypingIndicator();
            this.showError('Failed to send message: ' + error.message);
        }
    }

    prepareMessages(userMessage) {
        const messages = [];

        // Add system message
        messages.push({
            role: 'system',
            content: 'You are KhaiSpark, an intelligent AI browsing companion from Khaisa Studio. Help users understand web pages, answer questions, and assist with various tasks.'
        });

        // Add page context if available
        if (this.pageContext && this.pageContext.mainContent) {
            messages.push({
                role: 'system',
                content: `Current page context: ${this.pageContext.title} - ${this.pageContext.mainContent.substring(0, 500)}`
            });
        }

        // Add conversation history (last 5 messages)
        const recentMessages = this.currentConversation.slice(-5);
        messages.push(...recentMessages);

        // Add current user message
        messages.push({
            role: 'user',
            content: userMessage
        });

        return messages;
    }

    extractResponseContent(data) {
        if (this.currentProvider === 'openai' || this.currentProvider === 'openrouter') {
            return data.choices[0].message.content;
        } else if (this.currentProvider === 'anthropic') {
            return data.content[0].text;
        }
        return 'Unable to parse response';
    }

    async handleStreamingResponse(response) {
        // For now, handle as non-streaming since Chrome extensions have limitations with streaming
        // We'll get the full response and display it
        try {
            const data = response.data;
            const content = this.extractResponseContent(data);
            this.addMessage('assistant', content);
        } catch (error) {
            this.showError('Failed to process response: ' + error.message);
        }
    }

    addMessage(role, content, addToConversation = true) {
        const messagesDiv = document.getElementById('chat-messages');

        // Remove welcome message if it exists
        const welcomeMessage = messagesDiv.querySelector('.welcome-message');
        if (welcomeMessage) {
            welcomeMessage.remove();
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        if (role === 'user') {
            avatar.textContent = '👤';
        } else {
            avatar.innerHTML = '<img src="icons/icon.svg" alt="AI" style="width: 20px; height: 20px;">';
        }

        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.innerHTML = this.formatMessage(content);

        const timestamp = document.createElement('div');
        timestamp.className = 'message-timestamp';
        timestamp.textContent = new Date().toLocaleTimeString();

        messageDiv.appendChild(avatar);
        const wrapper = document.createElement('div');
        wrapper.appendChild(contentDiv);
        wrapper.appendChild(timestamp);
        messageDiv.appendChild(wrapper);

        messagesDiv.appendChild(messageDiv);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;

        // Add to current conversation if specified
        if (addToConversation) {
            this.currentConversation.push({ role, content });
            // Update session messages
            if (this.currentSession) {
                this.currentSession.messages = this.currentConversation;
            }
        }
    }

    formatMessage(content) {
        // Basic markdown formatting
        return content
            .replace(/```(.*?)```/gs, '<pre><code>$1</code></pre>')
            .replace(/`(.*?)`/g, '<code>$1</code>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/\n/g, '<br>');
    }

    showTypingIndicator() {
        const messagesDiv = document.getElementById('chat-messages');
        const indicator = document.createElement('div');
        indicator.className = 'typing-indicator';
        indicator.id = 'typing-indicator';
        indicator.innerHTML = `
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        `;
        messagesDiv.appendChild(indicator);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }

    hideTypingIndicator() {
        const indicator = document.getElementById('typing-indicator');
        if (indicator) {
            indicator.remove();
        }
    }

    showError(message) {
        this.addMessage('assistant', `❌ Error: ${message}`);
    }

    async handleQuickAction(action) {
        // Get selected text from page
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_SELECTED_TEXT' });

        if (!response || !response.text) {
            this.showError('Please select some text on the page first');
            return;
        }

        const prompts = {
            explain: `Please explain this text in simple terms: "${response.text}"`,
            summarize: `Please provide a brief summary of: "${response.text}"`,
            translate: `Please translate this text to English (or to Indonesian if it's already in English): "${response.text}"`,
            improve: `Please improve this text, making it clearer and more effective: "${response.text}"`
        };

        const prompt = prompts[action];
        if (prompt) {
            document.getElementById('message-input').value = prompt;
            this.sendMessage();
        }
    }

    handleQuickAsk(text) {
        document.getElementById('message-input').value = `What does this mean: "${text}"`;
        this.sendMessage();
    }

    handleContextAction(action, text) {
        const prompts = {
            explain: `Please explain: "${text}"`,
            summarize: `Summarize: "${text}"`,
            translate: `Translate: "${text}"`,
            improve: `Improve: "${text}"`
        };

        const prompt = prompts[action];
        if (prompt) {
            document.getElementById('message-input').value = prompt;
            this.sendMessage();
        }
    }

    startNewSession() {
        // Save current session if it has messages
        if (this.currentSession && this.currentConversation.length > 0) {
            this.saveCurrentSession();
        }

        // Create new session
        this.currentSession = {
            id: this.generateId(),
            timestamp: Date.now(),
            messages: [],
            url: this.pageContext?.url || '',
            title: this.pageContext?.title || 'New Chat',
            provider: this.currentProvider,
            model: this.currentModel
        };
        this.currentConversation = [];

        const messagesDiv = document.getElementById('chat-messages');
        messagesDiv.innerHTML = `
            <div class="welcome-message">
                <div class="welcome-icon"><img src="icons/icon.svg" alt="AI" style="width: 48px; height: 48px;"></div>
                <h3>New Session Started</h3>
                <p>How can I help you today?</p>
            </div>
        `;
    }

    showSettingsPanel() {
        document.getElementById('settings-panel').style.display = 'flex';
    }

    hideSettingsPanel() {
        document.getElementById('settings-panel').style.display = 'none';
    }

    showHistoryPanel() {
        document.getElementById('history-panel').style.display = 'flex';
        this.displayHistory();
    }

    hideHistoryPanel() {
        document.getElementById('history-panel').style.display = 'none';
    }

    displayHistory() {
        const historyContent = document.getElementById('history-content');
        historyContent.innerHTML = '';

        if (this.sessions.length === 0) {
            historyContent.innerHTML = '<div class="model-loading">No chat sessions yet</div>';
            return;
        }

        // Group sessions by date
        const grouped = {};
        this.sessions.forEach(session => {
            const date = new Date(session.timestamp).toLocaleDateString();
            if (!grouped[date]) {
                grouped[date] = [];
            }
            grouped[date].push(session);
        });

        // Display grouped sessions
        Object.keys(grouped).reverse().forEach(date => {
            const dateHeader = document.createElement('div');
            dateHeader.className = 'history-date-header';
            dateHeader.textContent = date;
            historyContent.appendChild(dateHeader);

            grouped[date].forEach(session => {
                const historyItem = document.createElement('div');
                historyItem.className = 'history-item';

                const time = document.createElement('div');
                time.className = 'history-item-date';
                time.textContent = new Date(session.timestamp).toLocaleTimeString();

                const preview = document.createElement('div');
                preview.className = 'history-item-preview';
                const messageCount = session.messageCount || session.messages?.length || 0;
                const firstMessage = session.messages?.[0]?.content || session.title || 'New session';
                preview.innerHTML = `
                    <strong>${session.title || 'Chat Session'}</strong>
                    <span style="float: right; font-size: 11px; color: #999;">${messageCount} messages</span>
                    <div style="font-size: 12px; color: #666; margin-top: 4px;">
                        ${firstMessage.substring(0, 100)}${firstMessage.length > 100 ? '...' : ''}
                    </div>
                `;

                historyItem.appendChild(time);
                historyItem.appendChild(preview);

                historyItem.addEventListener('click', () => {
                    this.loadSession(session);
                    this.hideHistoryPanel();
                });

                historyContent.appendChild(historyItem);
            });
        });
    }

    searchHistory(query) {
        if (!query) {
            this.displayHistory();
            return;
        }

        const filtered = this.sessions.filter(session => {
            const searchText = (session.title + ' ' +
                JSON.stringify(session.messages)).toLowerCase();
            return searchText.includes(query.toLowerCase());
        });

        const historyContent = document.getElementById('history-content');
        historyContent.innerHTML = '';

        if (filtered.length === 0) {
            historyContent.innerHTML = '<div class="model-loading">No matching sessions found</div>';
            return;
        }

        filtered.forEach(session => {
            const historyItem = document.createElement('div');
            historyItem.className = 'history-item';

            const date = document.createElement('div');
            date.className = 'history-item-date';
            date.textContent = new Date(session.timestamp).toLocaleString();

            const preview = document.createElement('div');
            preview.className = 'history-item-preview';
            const firstMessage = session.messages?.[0]?.content || session.title || 'New session';
            preview.innerHTML = `
                <strong>${session.title || 'Chat Session'}</strong>
                <div style="font-size: 12px; color: #666; margin-top: 4px;">
                    ${firstMessage.substring(0, 100)}${firstMessage.length > 100 ? '...' : ''}
                </div>
            `;

            historyItem.appendChild(date);
            historyItem.appendChild(preview);

            historyItem.addEventListener('click', () => {
                this.loadSession(session);
                this.hideHistoryPanel();
            });

            historyContent.appendChild(historyItem);
        });
    }

    loadSession(session) {
        // Save current session first
        if (this.currentSession && this.currentConversation.length > 0) {
            this.saveCurrentSession();
        }

        // Load the selected session
        this.currentSession = session;
        this.currentConversation = session.messages || [];

        // Update provider and model if different
        if (session.provider && session.provider !== this.currentProvider) {
            this.currentProvider = session.provider;
            document.getElementById('provider-select').value = session.provider;
            this.fetchAndDisplayModels();
        }

        if (session.model && session.model !== this.currentModel) {
            this.currentModel = session.model;
            // Model will be updated when fetchAndDisplayModels completes
        }

        // Clear and repopulate chat
        const messagesDiv = document.getElementById('chat-messages');
        messagesDiv.innerHTML = '';

        // Add all messages from session
        this.currentConversation.forEach(msg => {
            this.addMessage(msg.role, msg.content, false);
        });

        // Scroll to bottom
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }

    async saveAllSettings() {
        // Get API keys from inputs
        const openaiKey = document.getElementById('openai-key').value;
        const anthropicKey = document.getElementById('anthropic-key').value;
        const openrouterKey = document.getElementById('openrouter-key').value;

        // Save API keys
        if (openaiKey) {
            await chrome.runtime.sendMessage({
                type: 'SAVE_API_KEY',
                data: { provider: 'openai', apiKey: openaiKey }
            });
            this.apiKeys.openai = openaiKey;
        }

        if (anthropicKey) {
            await chrome.runtime.sendMessage({
                type: 'SAVE_API_KEY',
                data: { provider: 'anthropic', apiKey: anthropicKey }
            });
            this.apiKeys.anthropic = anthropicKey;
        }

        if (openrouterKey) {
            await chrome.runtime.sendMessage({
                type: 'SAVE_API_KEY',
                data: { provider: 'openrouter', apiKey: openrouterKey }
            });
            this.apiKeys.openrouter = openrouterKey;
        }

        // Save other settings
        this.settings = {
            provider: this.currentProvider,
            model: this.currentModel,
            temperature: parseFloat(document.getElementById('temperature').value),
            maxTokens: parseInt(document.getElementById('max-tokens').value),
            streamResponses: document.getElementById('stream-responses').checked
        };

        await chrome.runtime.sendMessage({
            type: 'UPDATE_SETTINGS',
            data: this.settings
        });

        this.checkApiStatus();
        this.hideSettingsPanel();

        // Show success message
        this.showSuccess('Settings saved successfully!');
    }

    async closeSidebar() {
        // Save current session before closing
        await this.saveCurrentSession();

        // Hide the sidebar instead of actually closing it
        const container = document.getElementById('sidebar-container');
        container.style.display = 'none';

        // Check current theme
        const isDarkTheme = document.body.classList.contains('dark-theme');

        // Show a reopen message
        const reopenDiv = document.createElement('div');
        reopenDiv.id = 'reopen-container';
        reopenDiv.className = isDarkTheme ? 'dark-theme' : '';
        reopenDiv.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: ${isDarkTheme ? 'var(--bg-primary)' : 'var(--bg-primary)'};
            color: var(--text-primary);
            text-align: center;
            padding: 20px;
            z-index: 10000;
            transition: background-color 0.3s, color 0.3s;
        `;

        // Apply CSS variables based on theme
        if (isDarkTheme) {
            reopenDiv.style.setProperty('--bg-primary', '#1a1a1a');
            reopenDiv.style.setProperty('--bg-secondary', '#2a2a2a');
            reopenDiv.style.setProperty('--bg-tertiary', '#252525');
            reopenDiv.style.setProperty('--text-primary', '#e0e0e0');
            reopenDiv.style.setProperty('--text-secondary', '#b0b0b0');
            reopenDiv.style.setProperty('--border-color', '#404040');
            reopenDiv.style.setProperty('--accent-color', '#7c8fea');
            reopenDiv.style.setProperty('--accent-hover', '#6a7dd8');
        } else {
            reopenDiv.style.setProperty('--bg-primary', '#ffffff');
            reopenDiv.style.setProperty('--bg-secondary', '#f8f8f8');
            reopenDiv.style.setProperty('--bg-tertiary', '#fafafa');
            reopenDiv.style.setProperty('--text-primary', '#333333');
            reopenDiv.style.setProperty('--text-secondary', '#666666');
            reopenDiv.style.setProperty('--border-color', '#e0e0e0');
            reopenDiv.style.setProperty('--accent-color', '#667eea');
            reopenDiv.style.setProperty('--accent-hover', '#5a67d8');
        }

        reopenDiv.innerHTML = `
            <div style="background: ${isDarkTheme ? '#2a2a2a' : '#f8f8f8'}; padding: 30px; border-radius: 12px; max-width: 300px; border: 1px solid ${isDarkTheme ? '#404040' : '#e0e0e0'};">
                <div style="margin-bottom: 20px;"><img src="icons/icon.svg" alt="KhaiSpark" style="width: 48px; height: 48px;"></div>
                <h2 style="margin: 0 0 15px 0; font-size: 24px; color: ${isDarkTheme ? '#e0e0e0' : '#333333'};">KhaiSpark Hidden</h2>
                <p style="margin: 0 0 20px 0; color: ${isDarkTheme ? '#b0b0b0' : '#666666'};">Click below to show KhaiSpark again</p>
                <button id="show-sidebar-btn" style="
                    padding: 12px 24px;
                    background: ${isDarkTheme ? '#7c8fea' : '#667eea'};
                    color: white;
                    border: none;
                    border-radius: 6px;
                    font-size: 16px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s;
                    font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
                ">Show KhaiSpark</button>
                <p style="margin: 15px 0 0 0; font-size: 12px; color: ${isDarkTheme ? '#808080' : '#999999'};">Or use keyboard shortcut: Alt+Shift+A</p>
            </div>
        `;

        document.body.appendChild(reopenDiv);

        // Add click handler to show button
        const showBtn = document.getElementById('show-sidebar-btn');
        showBtn.addEventListener('click', () => {
            container.style.display = 'flex';
            reopenDiv.remove();
        });

        // Add hover effect
        showBtn.addEventListener('mouseenter', () => {
            showBtn.style.background = isDarkTheme ? '#6a7dd8' : '#5a67d8';
            showBtn.style.transform = 'translateY(-2px)';
            showBtn.style.boxShadow = '0 4px 12px rgba(102, 126, 234, 0.4)';
        });
        showBtn.addEventListener('mouseleave', () => {
            showBtn.style.background = isDarkTheme ? '#7c8fea' : '#667eea';
            showBtn.style.transform = 'translateY(0)';
            showBtn.style.boxShadow = 'none';
        });

        // Also allow clicking anywhere to reopen
        reopenDiv.addEventListener('click', (e) => {
            if (e.target === reopenDiv) {
                container.style.display = 'flex';
                reopenDiv.remove();
            }
        });
    }

    showSuccess(message) {
        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #4caf50;
            color: white;
            padding: 12px 20px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2);
            z-index: 1000;
            animation: fadeIn 0.3s ease;
        `;
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s ease';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    async saveSettings() {
        this.settings.provider = this.currentProvider;
        this.settings.model = this.currentModel;

        await chrome.runtime.sendMessage({
            type: 'UPDATE_SETTINGS',
            data: this.settings
        });
    }

    async saveCurrentSession() {
        if (!this.currentSession || this.currentConversation.length === 0) {
            return;
        }

        this.currentSession.messages = this.currentConversation;
        this.currentSession.messageCount = this.currentConversation.length;
        this.currentSession.lastUpdated = Date.now();

        await chrome.runtime.sendMessage({
            type: 'SAVE_SESSION',
            data: this.currentSession
        });

        // Add to local sessions array
        const existingIndex = this.sessions.findIndex(s => s.id === this.currentSession.id);
        if (existingIndex >= 0) {
            this.sessions[existingIndex] = this.currentSession;
        } else {
            this.sessions.unshift(this.currentSession);
        }
    }

    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }
}

// Initialize KhaiSpark when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    new KhaiSpark();
});