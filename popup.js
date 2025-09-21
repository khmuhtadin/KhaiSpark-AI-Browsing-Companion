// Popup JavaScript
document.addEventListener('DOMContentLoaded', async () => {
    // Load current settings
    await loadCurrentSettings();
    await checkApiStatus();

    // Open sidebar
    document.getElementById('open-sidebar').addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ type: 'OPEN_SIDEBAR' });
        window.close();
    });

    // Open settings in sidebar
    document.getElementById('open-settings').addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ type: 'OPEN_SIDEBAR' });
        setTimeout(() => {
            chrome.runtime.sendMessage({ type: 'SHOW_SETTINGS' });
        }, 500);
        window.close();
    });

    // Quick provider switch
    document.getElementById('quick-provider').addEventListener('change', async (e) => {
        const provider = e.target.value;
        await chrome.runtime.sendMessage({
            type: 'UPDATE_SETTINGS',
            data: { provider: provider }
        });
        await loadCurrentSettings();
        await checkApiStatus();
    });

    // Quick actions
    const quickActions = ['explain', 'summarize', 'translate', 'improve'];
    quickActions.forEach(action => {
        document.getElementById(`quick-${action}`).addEventListener('click', async () => {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            // Get selected text
            chrome.tabs.sendMessage(tab.id, {
                type: 'GET_SELECTED_TEXT'
            }, async (response) => {
                if (response && response.text) {
                    // Open sidebar and send action
                    await chrome.runtime.sendMessage({ type: 'OPEN_SIDEBAR' });
                    setTimeout(() => {
                        chrome.runtime.sendMessage({
                            type: 'CONTEXT_ACTION',
                            action: action,
                            text: response.text
                        });
                    }, 500);
                    window.close();
                } else {
                    showMessage('Please select text on the page first');
                }
            });
        });
    });
});

async function loadCurrentSettings() {
    try {
        const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });

        if (response.settings) {
            const provider = response.settings.provider || 'openai';
            const model = response.settings.model || 'gpt-3.5-turbo';

            document.getElementById('current-provider').textContent = formatProvider(provider);
            document.getElementById('current-model').textContent = formatModel(model);
            document.getElementById('quick-provider').value = provider;
        }
    } catch (error) {
        console.error('Error loading settings:', error);
    }
}

async function checkApiStatus() {
    try {
        const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
        const statusDot = document.getElementById('status-dot');
        const statusText = document.getElementById('status-text');

        if (response.apiKeys) {
            const provider = response.settings?.provider || 'openai';
            const hasKey = response.apiKeys[provider];

            if (hasKey) {
                statusDot.className = 'status-dot connected';
                statusText.textContent = 'Connected';
            } else {
                statusDot.className = 'status-dot error';
                statusText.textContent = 'No API key';
            }
        } else {
            statusDot.className = 'status-dot';
            statusText.textContent = 'Not configured';
        }
    } catch (error) {
        console.error('Error checking status:', error);
        document.getElementById('status-text').textContent = 'Error';
    }
}

function formatProvider(provider) {
    const providers = {
        'openai': 'OpenAI',
        'anthropic': 'Anthropic',
        'openrouter': 'OpenRouter'
    };
    return providers[provider] || provider;
}

function formatModel(model) {
    const models = {
        'gpt-4-turbo-preview': 'GPT-4 Turbo',
        'gpt-4': 'GPT-4',
        'gpt-3.5-turbo': 'GPT-3.5 Turbo',
        'claude-3-opus-20240229': 'Claude 3 Opus',
        'claude-3-sonnet-20240229': 'Claude 3 Sonnet',
        'claude-3-haiku-20240307': 'Claude 3 Haiku',
        'google/gemini-flash-2.0': 'Gemini Flash 2.0',
        'google/gemini-pro-1.5': 'Gemini Pro 1.5',
        'openai/gpt-4-turbo': 'GPT-4 Turbo',
        'openai/gpt-4o': 'GPT-4o',
        'openai/gpt-4o-mini': 'GPT-4o Mini',
        'anthropic/claude-3.5-sonnet': 'Claude 3.5 Sonnet',
        'anthropic/claude-3-opus': 'Claude 3 Opus',
        'anthropic/claude-3-haiku': 'Claude 3 Haiku',
        'meta-llama/llama-3.1-70b-instruct': 'Llama 3.1 70B',
        'meta-llama/llama-3.1-8b-instruct': 'Llama 3.1 8B'
    };
    return models[model] || model;
}

function showMessage(text) {
    const message = document.createElement('div');
    message.style.cssText = `
        position: fixed;
        bottom: 10px;
        left: 10px;
        right: 10px;
        background: #333;
        color: white;
        padding: 8px 12px;
        border-radius: 6px;
        font-size: 12px;
        z-index: 1000;
    `;
    message.textContent = text;
    document.body.appendChild(message);

    setTimeout(() => {
        message.style.opacity = '0';
        setTimeout(() => message.remove(), 300);
    }, 2000);
}