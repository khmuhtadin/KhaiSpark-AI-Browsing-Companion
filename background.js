// Service Worker for AI Sidebar Extension
let sidebarWindowId = null;

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('AI Sidebar Extension installed');

  // Set default settings
  chrome.storage.local.get(['settings'], (result) => {
    if (!result.settings) {
      chrome.storage.local.set({
        settings: {
          provider: 'openrouter',
          model: 'google/gemini-flash-2.0',
          temperature: 0.7,
          maxTokens: 2000,
          streamResponses: true
        }
      });
    }
  });

  // Create context menu
  chrome.contextMenus.create({
    id: 'ai-explain',
    title: 'Explain with AI',
    contexts: ['selection']
  });

  chrome.contextMenus.create({
    id: 'ai-summarize',
    title: 'Summarize with AI',
    contexts: ['selection']
  });

  chrome.contextMenus.create({
    id: 'ai-translate',
    title: 'Translate with AI',
    contexts: ['selection']
  });
});

// Listen for tab changes to update context
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  // Notify sidebar about tab change
  try {
    await chrome.runtime.sendMessage({
      type: 'TAB_CHANGED',
      tabId: activeInfo.tabId
    });
  } catch (error) {
    // Sidebar might not be open, ignore error silently
    // This is expected when sidebar is closed
  }
});

// Listen for tab updates (URL changes)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    // Notify sidebar about page update
    try {
      await chrome.runtime.sendMessage({
        type: 'PAGE_UPDATED',
        tabId: tabId,
        url: tab.url,
        title: tab.title
      });
    } catch (error) {
      // Sidebar might not be open, ignore error silently
      // This is expected when sidebar is closed
    }
  }
});

// Handle sidebar panel
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Handle action button click to open sidebar
chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (tab && tab.id) {
      await chrome.sidePanel.open({ tabId: tab.id });
    } else {
      console.warn('No valid tab for action click');
    }
  } catch (error) {
    console.error('Error opening sidebar from action click:', error);
  }
});

// Handle commands
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-sidebar') {
    toggleSidebar();
  } else if (command === 'quick-ask') {
    handleQuickAsk();
  }
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'ai-explain' ||
      info.menuItemId === 'ai-summarize' ||
      info.menuItemId === 'ai-translate') {
    handleContextMenuAction(info, tab);
  }
});

// Message handler for communication between components
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Wrap sendResponse to handle null/undefined gracefully
  const safeSendResponse = (data) => {
    try {
      sendResponse(data || { success: false, error: 'No data' });
    } catch (error) {
      console.error('Error sending response:', error);
    }
  };

  if (request.type === 'GET_PAGE_CONTENT') {
    getPageContent(sender.tab)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'SEND_TO_AI') {
    sendToAI(request.data)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'SAVE_API_KEY') {
    saveApiKey(request.data)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'GET_SETTINGS') {
    getSettings()
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'UPDATE_SETTINGS') {
    updateSettings(request.data)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'GET_CHAT_HISTORY') {
    getChatHistory()
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'SAVE_CHAT_MESSAGE') {
    saveChatMessage(request.data)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'OPEN_SIDEBAR') {
    openSidebar()
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'FETCH_MODELS') {
    fetchAvailableModels(request.provider, request.apiKey)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'SAVE_SESSION') {
    saveSession(request.data)
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'GET_SESSIONS') {
    getSessions()
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  } else if (request.type === 'CLOSE_SIDEBAR') {
    closeSidebar()
      .then(safeSendResponse)
      .catch(error => safeSendResponse({ error: error.message }));
    return true;
  }
});

// Toggle sidebar function
async function toggleSidebar() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !tab.id) {
      console.warn('No active tab found for sidebar toggle');
      return;
    }

    if (chrome.sidePanel) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
  } catch (error) {
    console.error('Error toggling sidebar:', error);
  }
}

// Open sidebar
async function openSidebar() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !tab.id) {
      return { success: false, error: 'No active tab found' };
    }

    if (chrome.sidePanel) {
      await chrome.sidePanel.open({ tabId: tab.id });
      return { success: true };
    }
    return { success: false, error: 'Side panel not supported' };
  } catch (error) {
    console.error('Error opening sidebar:', error);
    return { success: false, error: error.message };
  }
}

// Close sidebar - DON'T actually close, just hide
async function closeSidebar() {
  try {
    // We can't actually close the sidebar programmatically in Chrome
    // So we'll just send a message to hide the UI
    return { success: true, action: 'hide' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Handle quick ask command
async function handleQuickAsk() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !tab.id) {
      console.warn('No active tab found for quick ask');
      return;
    }

    chrome.tabs.sendMessage(tab.id, {
      type: 'GET_SELECTED_TEXT'
    }, (response) => {
      if (response && response.text) {
        chrome.sidePanel.open({ tabId: tab.id });
        // Send selected text to sidebar
        setTimeout(() => {
          chrome.runtime.sendMessage({
            type: 'QUICK_ASK_TEXT',
            text: response.text
          }).catch(() => {
            // Sidebar might not be ready yet, ignore
          });
        }, 500);
      }
    });
  } catch (error) {
    console.error('Error in handleQuickAsk:', error);
  }
}

// Handle context menu actions
async function handleContextMenuAction(info, tab) {
  try {
    if (!tab || !tab.id) {
      console.warn('No valid tab for context menu action');
      return;
    }

    const action = info.menuItemId.replace('ai-', '');
    const selectedText = info.selectionText;

    // Open sidebar
    await chrome.sidePanel.open({ tabId: tab.id });

    // Send action to sidebar
    setTimeout(() => {
      chrome.runtime.sendMessage({
        type: 'CONTEXT_ACTION',
        action: action,
        text: selectedText
      }).catch(() => {
        // Sidebar might not be ready yet, ignore
      });
    }, 500);
  } catch (error) {
    console.error('Error in handleContextMenuAction:', error);
  }
}

// Get page content
async function getPageContent(tab) {
  try {
    if (!tab || !tab.id) {
      console.warn('No valid tab for getting page content');
      return null;
    }

    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        return {
          title: document.title,
          url: window.location.href,
          selectedText: window.getSelection().toString(),
          pageText: document.body.innerText.slice(0, 5000) // Limit for performance
        };
      }
    });
    return result.result;
  } catch (error) {
    console.error('Error getting page content:', error);
    return null;
  }
}

// Send message to AI provider
async function sendToAI(data) {
  const { message, provider, model, apiKey, stream = true } = data;

  if (!apiKey) {
    return { error: 'API key not configured' };
  }

  try {
    let apiUrl, headers, body;

    // Configure based on provider
    switch (provider) {
      case 'openai':
        apiUrl = 'https://api.openai.com/v1/chat/completions';
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        };
        body = {
          model: model || 'gpt-3.5-turbo',
          messages: message,
          temperature: 0.7
        };
        break;

      case 'anthropic':
        apiUrl = 'https://api.anthropic.com/v1/messages';
        headers = {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        };

        // Convert messages format for Anthropic
        const anthropicMessages = message.filter(m => m.role !== 'system');
        const systemMessage = message.find(m => m.role === 'system');

        body = {
          model: model || 'claude-3-sonnet-20240229',
          messages: anthropicMessages,
          max_tokens: 2000
        };

        if (systemMessage) {
          body.system = systemMessage.content;
        }
        break;

      case 'openrouter':
        apiUrl = 'https://openrouter.ai/api/v1/chat/completions';
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': chrome.runtime.getURL(''),
          'X-Title': 'KhaiSpark Extension'
        };
        body = {
          model: model || 'google/gemini-flash-2.0',
          messages: message
        };
        break;

      default:
        return { error: 'Unsupported provider' };
    }

    console.log('Sending request to:', apiUrl);
    console.log('Request body:', body);

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorMessage = 'API request failed';

      try {
        const errorJson = JSON.parse(errorText);
        errorMessage = errorJson.error?.message || errorJson.message || errorText;
      } catch {
        errorMessage = errorText || `HTTP ${response.status} error`;
      }

      console.error('API Error Response:', errorMessage);
      return { error: errorMessage };
    }

    // For Chrome extensions, we need to get the full response
    // Streaming through message passing is complex, so we'll disable it for now
    const data = await response.json();
    return { success: true, data: data }

  } catch (error) {
    console.error('AI API Error:', error);
    return { error: error.message };
  }
}

// Save API key securely
async function saveApiKey(data) {
  const { provider, apiKey } = data;

  try {
    // Simple encryption (in production, use more secure method)
    const encryptedKey = btoa(apiKey);

    const keys = await chrome.storage.local.get(['apiKeys']) || {};
    const apiKeys = keys.apiKeys || {};
    apiKeys[provider] = encryptedKey;

    await chrome.storage.local.set({ apiKeys: apiKeys });
    return { success: true };
  } catch (error) {
    console.error('Error saving API key:', error);
    return { error: error.message };
  }
}

// Get settings
async function getSettings() {
  try {
    const result = await chrome.storage.local.get(['settings', 'apiKeys']);

    // Decrypt API keys
    const apiKeys = {};
    if (result.apiKeys) {
      for (const [provider, encryptedKey] of Object.entries(result.apiKeys)) {
        apiKeys[provider] = atob(encryptedKey);
      }
    }

    return {
      settings: result.settings || {},
      apiKeys: apiKeys
    };
  } catch (error) {
    console.error('Error getting settings:', error);
    return { error: error.message };
  }
}

// Update settings
async function updateSettings(settings) {
  try {
    await chrome.storage.local.set({ settings: settings });
    return { success: true };
  } catch (error) {
    console.error('Error updating settings:', error);
    return { error: error.message };
  }
}

// Get chat history
async function getChatHistory() {
  try {
    const result = await chrome.storage.local.get(['chatHistory']);
    return result.chatHistory || [];
  } catch (error) {
    console.error('Error getting chat history:', error);
    return [];
  }
}

// Save chat message
async function saveChatMessage(message) {
  try {
    const result = await chrome.storage.local.get(['chatHistory']);
    const chatHistory = result.chatHistory || [];

    // Add timestamp and ID if not present
    message.id = message.id || generateId();
    message.timestamp = message.timestamp || Date.now();

    chatHistory.push(message);

    // Keep only last 1000 messages in chrome.storage.local
    if (chatHistory.length > 1000) {
      chatHistory.shift();
    }

    await chrome.storage.local.set({ chatHistory: chatHistory });

    // Also save to IndexedDB for long-term storage
    saveToIndexedDB(message);

    return { success: true, message: message };
  } catch (error) {
    console.error('Error saving chat message:', error);
    return { error: error.message };
  }
}

// Save to IndexedDB for unlimited storage
async function saveToIndexedDB(message) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('AISidebarDB', 1);

    request.onerror = () => reject(request.error);

    request.onsuccess = (event) => {
      const db = event.target.result;
      const transaction = db.transaction(['chats'], 'readwrite');
      const store = transaction.objectStore('chats');
      store.add(message);

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('chats')) {
        const store = db.createObjectStore('chats', { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp');
        store.createIndex('url', 'url');
      }
    };
  });
}

// Generate unique ID
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// Fetch available models from provider
async function fetchAvailableModels(provider, apiKey) {
  if (!apiKey) {
    return { error: 'API key not configured' };
  }

  try {
    let models = [];

    switch (provider) {
      case 'openai':
        // Fetch from OpenAI API
        const openaiResponse = await fetch('https://api.openai.com/v1/models', {
          headers: {
            'Authorization': `Bearer ${apiKey}`
          }
        });

        if (openaiResponse.ok) {
          const data = await openaiResponse.json();
          models = data.data
            .filter(m => m.id.includes('gpt'))
            .map(m => ({
              id: m.id,
              name: formatModelName(m.id),
              created: m.created
            }))
            .sort((a, b) => b.created - a.created);
        }
        break;

      case 'anthropic':
        // Anthropic doesn't have a models endpoint, return updated static list
        models = [
          { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet (Latest)' },
          { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
          { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
          { id: 'claude-3-sonnet-20240229', name: 'Claude 3 Sonnet' },
          { id: 'claude-3-haiku-20240307', name: 'Claude 3 Haiku' },
          { id: 'claude-2.1', name: 'Claude 2.1' },
          { id: 'claude-2.0', name: 'Claude 2.0' },
          { id: 'claude-instant-1.2', name: 'Claude Instant 1.2' }
        ];
        break;

      case 'openrouter':
        // Fetch from OpenRouter API
        const orResponse = await fetch('https://openrouter.ai/api/v1/models', {
          headers: {
            'Authorization': `Bearer ${apiKey}`
          }
        });

        if (orResponse.ok) {
          const data = await orResponse.json();
          models = data.data
            .map(m => ({
              id: m.id,
              name: m.name || formatModelName(m.id),
              pricing: m.pricing
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
        }
        break;

      default:
        return { error: 'Unsupported provider' };
    }

    return { success: true, models: models };
  } catch (error) {
    console.error('Error fetching models:', error);
    return { error: error.message };
  }
}

// Format model name for display
function formatModelName(modelId) {
  return modelId
    .split(/[/-]/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .replace(/Gpt/g, 'GPT')
    .replace(/\b(\d+)([A-Za-z])\b/g, '$1 $2');
}

// Save chat session instead of individual messages
async function saveSession(session) {
  try {
    const result = await chrome.storage.local.get(['sessions']);
    const sessions = result.sessions || [];

    // Add session with metadata
    session.id = session.id || generateId();
    session.timestamp = session.timestamp || Date.now();
    session.messageCount = session.messages ? session.messages.length : 0;

    sessions.push(session);

    // Keep only last 50 sessions
    if (sessions.length > 50) {
      sessions.shift();
    }

    await chrome.storage.local.set({ sessions: sessions });

    // Also save to IndexedDB for long-term storage
    saveSessionToIndexedDB(session);

    return { success: true, session: session };
  } catch (error) {
    console.error('Error saving session:', error);
    return { error: error.message };
  }
}

// Get chat sessions
async function getSessions() {
  try {
    const result = await chrome.storage.local.get(['sessions']);
    return result.sessions || [];
  } catch (error) {
    console.error('Error getting sessions:', error);
    return [];
  }
}

// Save session to IndexedDB
async function saveSessionToIndexedDB(session) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('AISidebarDB', 2);

    request.onerror = () => reject(request.error);

    request.onsuccess = (event) => {
      const db = event.target.result;
      const transaction = db.transaction(['sessions'], 'readwrite');
      const store = transaction.objectStore('sessions');
      store.add(session);

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Create sessions store if it doesn't exist
      if (!db.objectStoreNames.contains('sessions')) {
        const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
        sessionStore.createIndex('timestamp', 'timestamp');
        sessionStore.createIndex('url', 'url');
      }

      // Keep chats store for backward compatibility
      if (!db.objectStoreNames.contains('chats')) {
        const store = db.createObjectStore('chats', { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp');
        store.createIndex('url', 'url');
      }
    };
  });
}

// Monitor memory usage and optimize
setInterval(() => {
  if (chrome.runtime && chrome.runtime.getManifest) {
    // Check if chrome.system.memory is available
    if (chrome.system && chrome.system.memory) {
      chrome.system.memory.getInfo((info) => {
        const usedMemory = info.capacity - info.availableCapacity;
        const memoryUsagePercent = (usedMemory / info.capacity) * 100;

        // If memory usage is high, clear some cache
        if (memoryUsagePercent > 80) {
          chrome.storage.local.get(['chatHistory'], (result) => {
            if (result.chatHistory && result.chatHistory.length > 100) {
              // Keep only last 100 messages in memory
              const recentMessages = result.chatHistory.slice(-100);
              chrome.storage.local.set({ chatHistory: recentMessages });
            }
          });
        }
      });
    }
  }
}, 60000); // Check every minute