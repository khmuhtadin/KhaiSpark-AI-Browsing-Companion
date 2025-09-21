// Content Script for AI Sidebar Extension
// Handles page interaction and context awareness

// Track selected text
let selectedText = '';
let pageContext = null;

// Initialize content script
console.log('AI Sidebar content script loaded');

// Update page context
function updatePageContext() {
  pageContext = {
    url: window.location.href,
    title: document.title,
    domain: window.location.hostname,
    pageType: detectPageType(),
    mainContent: extractMainContent()
  };
}

// Detect page type for smart suggestions
function detectPageType() {
  const url = window.location.href;
  const domain = window.location.hostname;

  if (domain.includes('github.com')) return 'code';
  if (domain.includes('stackoverflow.com')) return 'technical';
  if (domain.includes('twitter.com') || domain.includes('x.com')) return 'social';
  if (domain.includes('linkedin.com')) return 'professional';
  if (domain.includes('medium.com') || document.querySelector('article')) return 'article';
  if (domain.includes('youtube.com')) return 'video';
  if (document.querySelector('pre code')) return 'documentation';

  return 'general';
}

// Extract main content from page
function extractMainContent() {
  // Try to find main content areas
  const contentSelectors = [
    'main',
    'article',
    '[role="main"]',
    '#content',
    '.content',
    '.post',
    '.article'
  ];

  for (const selector of contentSelectors) {
    const element = document.querySelector(selector);
    if (element) {
      const text = element.innerText || '';
      return text.substring(0, 3000); // Limit for performance
    }
  }

  // Fallback to body text
  return document.body.innerText.substring(0, 3000);
}

// Listen for text selection
document.addEventListener('mouseup', (e) => {
  const selection = window.getSelection();
  selectedText = selection.toString().trim();

  if (selectedText.length > 0) {
    // Send selected text to background
    chrome.runtime.sendMessage({
      type: 'TEXT_SELECTED',
      text: selectedText,
      context: pageContext
    });
  }
});

// Listen for messages from extension
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'GET_SELECTED_TEXT') {
    sendResponse({
      text: window.getSelection().toString() || selectedText
    });
  } else if (request.type === 'GET_PAGE_CONTEXT') {
    updatePageContext();
    sendResponse(pageContext);
  } else if (request.type === 'HIGHLIGHT_TEXT') {
    highlightText(request.text);
    sendResponse({ success: true });
  } else if (request.type === 'CAPTURE_SCREENSHOT') {
    captureVisibleArea().then(sendResponse);
    return true;
  } else if (request.type === 'EXTRACT_IMAGES') {
    const images = extractImages();
    sendResponse(images);
  }
});

// Highlight text on page
function highlightText(text) {
  if (!text) return;

  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    null,
    false
  );

  let node;
  while (node = walker.nextNode()) {
    const parent = node.parentNode;
    if (parent.nodeName === 'SCRIPT' || parent.nodeName === 'STYLE') continue;

    const nodeText = node.nodeValue;
    const index = nodeText.toLowerCase().indexOf(text.toLowerCase());

    if (index !== -1) {
      const span = document.createElement('span');
      span.className = 'ai-sidebar-highlight';
      span.style.cssText = 'background-color: yellow; color: black; font-weight: bold;';

      const textBefore = nodeText.substring(0, index);
      const textHighlight = nodeText.substring(index, index + text.length);
      const textAfter = nodeText.substring(index + text.length);

      parent.replaceChild(span, node);

      if (textBefore) {
        span.parentNode.insertBefore(document.createTextNode(textBefore), span);
      }
      span.appendChild(document.createTextNode(textHighlight));
      if (textAfter) {
        span.parentNode.insertBefore(document.createTextNode(textAfter), span.nextSibling);
      }

      // Scroll to highlighted text
      span.scrollIntoView({ behavior: 'smooth', block: 'center' });
      break;
    }
  }
}

// Capture visible area of page
async function captureVisibleArea() {
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const width = window.innerWidth;
    const height = window.innerHeight;

    canvas.width = width;
    canvas.height = height;

    // This would require additional permissions and implementation
    // For now, return a placeholder
    return {
      success: false,
      message: 'Screenshot requires additional implementation'
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Extract images from page
function extractImages() {
  const images = [];
  const imgElements = document.querySelectorAll('img');

  imgElements.forEach((img, index) => {
    if (img.src && img.width > 50 && img.height > 50) {
      images.push({
        src: img.src,
        alt: img.alt || '',
        width: img.width,
        height: img.height,
        index: index
      });
    }
  });

  return images.slice(0, 10); // Limit to first 10 images
}

// Add floating button for quick access
function addFloatingButton() {
  const button = document.createElement('div');
  button.id = 'ai-sidebar-floating-button';
  button.innerHTML = '🤖';
  button.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    width: 50px;
    height: 50px;
    border-radius: 50%;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: white;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    z-index: 10000;
    font-size: 24px;
    transition: all 0.3s ease;
    opacity: 0.8;
  `;

  button.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_SIDEBAR' });
  });

  button.addEventListener('mouseenter', () => {
    button.style.opacity = '1';
    button.style.transform = 'scale(1.1)';
  });

  button.addEventListener('mouseleave', () => {
    button.style.opacity = '0.8';
    button.style.transform = 'scale(1)';
  });

  document.body.appendChild(button);
}

// Smart context menu
let contextMenuTimeout;
document.addEventListener('mouseup', (e) => {
  clearTimeout(contextMenuTimeout);

  const selection = window.getSelection();
  const text = selection.toString().trim();

  if (text.length > 0) {
    contextMenuTimeout = setTimeout(() => {
      showSmartContextMenu(e.pageX, e.pageY, text);
    }, 500);
  }
});

// Show smart context menu
function showSmartContextMenu(x, y, text) {
  // Remove existing menu if any
  const existingMenu = document.getElementById('ai-sidebar-context-menu');
  if (existingMenu) {
    existingMenu.remove();
  }

  // Detect if background is dark
  const isDarkBackground = isBackgroundDark();

  const menu = document.createElement('div');
  menu.id = 'ai-sidebar-context-menu';
  menu.style.cssText = `
    position: absolute;
    left: ${x}px;
    top: ${y + 10}px;
    background: ${isDarkBackground ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.98)'};
    border: 1px solid ${isDarkBackground ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.15)'};
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, ${isDarkBackground ? '0.4' : '0.15'}),
                0 0 0 1px ${isDarkBackground ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.05)'};
    padding: 8px 0;
    z-index: 10001;
    min-width: 150px;
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
  `;

  const actions = [
    { icon: '💡', text: 'Explain', action: 'explain' },
    { icon: '📝', text: 'Summarize', action: 'summarize' },
    { icon: '🔄', text: 'Translate', action: 'translate' },
    { icon: '✏️', text: 'Improve', action: 'improve' }
  ];

  actions.forEach(item => {
    const menuItem = document.createElement('div');
    menuItem.style.cssText = `
      padding: 8px 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      transition: background 0.2s;
      color: ${isDarkBackground ? '#ffffff' : '#333333'};
      font-weight: 500;
    `;
    menuItem.innerHTML = `${item.icon} ${item.text}`;

    menuItem.addEventListener('mouseenter', () => {
      menuItem.style.background = isDarkBackground ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.05)';
    });

    menuItem.addEventListener('mouseleave', () => {
      menuItem.style.background = 'transparent';
    });

    menuItem.addEventListener('click', () => {
      chrome.runtime.sendMessage({
        type: 'CONTEXT_ACTION',
        action: item.action,
        text: text
      });
      menu.remove();
    });

    menu.appendChild(menuItem);
  });

  document.body.appendChild(menu);

  // Remove menu when clicking elsewhere
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target)) {
      menu.remove();
    }
  }, { once: true });
}

// Helper function to detect dark background
function isBackgroundDark() {
  // Get computed background color of body
  const bgColor = window.getComputedStyle(document.body).backgroundColor;

  // Parse RGB values
  const rgb = bgColor.match(/\d+/g);
  if (rgb) {
    const [r, g, b] = rgb.map(Number);
    // Calculate luminance
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  }

  // Also check for dark mode media query
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// Initialize when page loads
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    updatePageContext();
    addFloatingButton();
  });
} else {
  updatePageContext();
  addFloatingButton();
}

// Update context when URL changes (for SPAs)
let lastUrl = window.location.href;
new MutationObserver(() => {
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    updatePageContext();
  }
}).observe(document.body, { subtree: true, childList: true });

// Listen for keyboard shortcuts
document.addEventListener('keydown', (e) => {
  // Alt + A for quick ask
  if (e.altKey && e.key === 'a') {
    e.preventDefault();
    const text = window.getSelection().toString();
    if (text) {
      chrome.runtime.sendMessage({
        type: 'QUICK_ASK',
        text: text
      });
    }
  }

  // Alt + Shift + A for toggle sidebar
  if (e.altKey && e.shiftKey && e.key === 'A') {
    e.preventDefault();
    chrome.runtime.sendMessage({
      type: 'TOGGLE_SIDEBAR'
    });
  }
});