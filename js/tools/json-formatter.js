/**
 * JSON Formatter with resilient parsing and inline search
 */

export default class JSONFormatterTool {
  constructor() {
    this.treeMode = false;
    this.lastParsedValue = null;
  }

  render(container) {
    container.innerHTML = `
      <style>
        .json-container {
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .json-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 0.75rem;
          align-items: center;
        }
        .json-btn {
          padding: 0.65rem 1.35rem;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          background: var(--primary);
          color: #fff;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
        }
        .json-btn.secondary {
          background: var(--bg-secondary);
          color: var(--text-primary);
          border: 1px solid var(--border-color);
        }
        .json-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(0,0,0,0.08);
        }
        .json-editor {
          min-height: 420px;
          padding: 1.1rem;
          border: 1px solid var(--border-color);
          border-radius: 14px;
          font-family: 'SF Mono', monospace;
          font-size: 0.92rem;
          resize: vertical;
          background: linear-gradient(145deg, var(--glass-strong), var(--glass-1));
          color: var(--text-primary);
          box-shadow: var(--shadow-sm);
          backdrop-filter: blur(10px);
        }
        .json-editor::selection {
          background: var(--selection);
          color: inherit;
        }
        .json-editor::selection {
          background: #fef08a;
          color: inherit;
        }
        .json-status {
          padding: 0.45rem 0.75rem;
          border-radius: 8px;
          font-size: 0.9rem;
          color: var(--text-primary);
          background: var(--bg-secondary);
          border: 1px solid var(--border-color);
        }
        .json-status.success { border-color: #22c55e; color: #16a34a; }
        .json-status.error { border-color: #ef4444; color: #dc2626; }
        .json-status.warn { border-color: #f59e0b; color: #d97706; }
        .json-tree {
          padding: 1rem;
          border: 1px solid var(--border-color);
          border-radius: 12px;
          background: var(--bg-secondary);
          color: var(--text-primary);
          overflow: auto;
          font-family: 'SF Mono', monospace;
          font-size: 0.9rem;
          display: none;
        }
        .json-tree-node { margin-left: 1.25rem; }
        .json-tree-key {
          color: var(--primary);
          font-weight: 600;
          cursor: pointer;
        }
        .json-tree-string { color: #10b981; }
        .json-tree-number { color: #f59e0b; }
        .json-tree-boolean { color: #8b5cf6; }
        .json-tree-null { color: var(--text-tertiary); }
        .json-tree-toggle {
          cursor: pointer;
          user-select: none;
          display: inline-block;
          width: 20px;
        }
        .json-tree-collapsed { display: none; }

        .json-search {
          display: none;
          gap: 0.5rem;
          align-items: center;
          padding: 0.75rem 1rem;
          background: var(--bg-secondary);
          border: 1px solid var(--border-color);
          border-radius: 10px;
          flex-wrap: wrap;
        }
        .json-search-input {
          flex: 1;
          min-width: 200px;
          padding: 0.5rem 0.75rem;
          border: 1px solid var(--border-color);
          border-radius: 6px;
          background: var(--bg-primary);
          color: var(--text-primary);
        }
        .json-search-actions {
          display: flex;
          gap: 0.35rem;
          align-items: center;
        }
        .json-search-count {
          color: var(--text-tertiary);
          min-width: 48px;
          text-align: center;
          font-size: 0.85rem;
        }

        @media (max-width: 720px) {
          .json-actions { flex-direction: column; align-items: flex-start; }
          .json-editor { min-height: 320px; }
        }
      </style>

      <div class="json-container">
        <div class="json-actions">
          <button id="formatBtn" class="json-btn">⭮ Format</button>
          <button id="minifyBtn" class="json-btn secondary">⇩ Minify</button>
          <label class="json-btn secondary" style="gap: 0.5rem;">
            <input type="checkbox" id="treeToggle" style="width:16px;height:16px;"> Tree view
          </label>
          <span id="jsonStatus" class="json-status">Paste your JSON and press Format.</span>
        </div>

        <textarea id="jsonEditor" class="json-editor" placeholder='{"key": "value"}'></textarea>
        <div class="json-search" id="jsonSearch">
          <input type="text" class="json-search-input" placeholder="Search in JSON..." />
          <div class="json-search-actions">
            <button type="button" class="json-btn secondary json-search-prev">↑</button>
            <button type="button" class="json-btn secondary json-search-next">↓</button>
            <span class="json-search-count">0/0</span>
            <button type="button" class="json-btn secondary json-search-close">Close</button>
          </div>
        </div>
        <div id="jsonTree" class="json-tree"></div>
      </div>
    `;

    this.jsonEditor = container.querySelector('#jsonEditor');
    this.jsonTree = container.querySelector('#jsonTree');
    this.treeToggle = container.querySelector('#treeToggle');
    this.statusEl = container.querySelector('#jsonStatus');

    container.querySelector('#formatBtn').addEventListener('click', () => this.handleFormat());
    container.querySelector('#minifyBtn').addEventListener('click', () => this.handleMinify());
    this.treeToggle.addEventListener('change', () => this.toggleTree());

    this.attachInlineSearch();
  }

  setStatus(message, tone = 'info') {
    this.statusEl.textContent = message;
    this.statusEl.classList.remove('success', 'error', 'warn');
    if (tone !== 'info') {
      this.statusEl.classList.add(tone);
    }
  }

  handleFormat() {
    const parsed = this.safeParse(this.jsonEditor.value);
    if (!parsed.parsed) {
      this.setStatus(`Unable to parse JSON: ${parsed.error?.message || 'Unknown error'}`, 'error');
      this.showEditorView();
      return;
    }

    this.jsonEditor.value = JSON.stringify(parsed.parsed, null, 2);
    this.lastParsedValue = parsed.parsed;
    this.setStatus(parsed.recovered ? 'Formatted with relaxed parsing — please verify.' : 'Formatted JSON.', parsed.recovered ? 'warn' : 'success');
    this.renderTreeIfNeeded(parsed.parsed);
  }

  handleMinify() {
    const parsed = this.safeParse(this.jsonEditor.value);
    if (!parsed.parsed) {
      this.setStatus(`Unable to parse JSON: ${parsed.error?.message || 'Unknown error'}`, 'error');
      this.showEditorView();
      return;
    }

    this.jsonEditor.value = JSON.stringify(parsed.parsed);
    this.lastParsedValue = parsed.parsed;
    this.setStatus(parsed.recovered ? 'Minified with relaxed parsing — please verify.' : 'Minified JSON.', parsed.recovered ? 'warn' : 'success');
    this.renderTreeIfNeeded(parsed.parsed);
  }

  toggleTree() {
    if (this.treeToggle.checked) {
      const parsed = this.safeParse(this.jsonEditor.value);
      if (parsed.parsed) {
        this.lastParsedValue = parsed.parsed;
        this.renderTree(parsed.parsed);
        this.setStatus(parsed.recovered ? 'Tree generated with relaxed parsing — verify keys.' : 'Tree view enabled.', parsed.recovered ? 'warn' : 'success');
      } else {
        this.showEditorView();
        this.treeToggle.checked = false;
        this.setStatus('Cannot enable tree until JSON is valid enough to parse.', 'error');
      }
    } else {
      this.showEditorView();
    }
  }

  renderTreeIfNeeded(data) {
    if (this.treeToggle.checked) {
      this.renderTree(data);
    } else {
      this.showEditorView();
    }
  }

  safeParse(text) {
    const source = text?.trim() ?? '';
    if (!source) {
      return { parsed: null, recovered: false, error: new Error('No JSON provided') };
    }

    const attempts = [];
    let lastError = null;

    const tryParse = (candidate, recovered) => {
      try {
        return { parsed: JSON.parse(candidate), recovered };
      } catch (error) {
        lastError = error;
        return null;
      }
    };

    // Straight parse first
    const direct = tryParse(source, false);
    if (direct) return direct;

    // Remove trailing commas and quote unquoted keys
    const noTrailingCommas = source.replace(/,\s*([}\]])/g, '$1');
    const quotedKeys = noTrailingCommas.replace(/([{,]\s*)([A-Za-z0-9_\-]+)\s*:/g, '$1"$2":');
    const singleToDouble = quotedKeys.replace(/'/g, '"');

    for (const candidate of [noTrailingCommas, quotedKeys, singleToDouble]) {
      const relaxed = tryParse(candidate, true);
      if (relaxed) return relaxed;
    }

    // Last resort using Function to allow trailing commas + single quotes
    try {
      // eslint-disable-next-line no-new-func
      const parsed = Function('"use strict";return (' + source + ')')();
      return { parsed, recovered: true };
    } catch (error) {
      lastError = error;
    }

    return { parsed: null, recovered: false, error: lastError };
  }

  renderTree(obj) {
    this.jsonTree.innerHTML = this.renderTreeNode(obj);
    this.jsonTree.style.display = 'block';
    this.jsonEditor.style.display = 'none';
    const searchBox = document.getElementById('jsonSearch');
    if (searchBox) searchBox.style.display = 'none';
    this.attachTreeEvents();
  }

  showEditorView() {
    this.jsonEditor.style.display = 'block';
    const searchBox = document.getElementById('jsonSearch');
    if (searchBox) searchBox.style.display = 'flex';
    this.jsonTree.style.display = 'none';
  }

  renderTreeNode(obj) {
    if (obj === null) {
      return `<span class="json-tree-null">null</span>`;
    }
    
    const type = typeof obj;
    
    if (type === 'string') {
      return `<span class="json-tree-string">"${this.escapeHtml(obj)}"</span>`;
    }
    if (type === 'number') {
      return `<span class="json-tree-number">${obj}</span>`;
    }
    if (type === 'boolean') {
      return `<span class="json-tree-boolean">${obj}</span>`;
    }
    
    if (Array.isArray(obj)) {
      if (obj.length === 0) return '[]';
      const id = Math.random().toString(36).substr(2, 9);
      let html = `<span class="json-tree-toggle" data-id="${id}">▼</span>[<div class="json-tree-node" id="node-${id}">`;
      obj.forEach((item, i) => {
        html += this.renderTreeNode(item);
        if (i < obj.length - 1) html += ',';
        html += '<br>';
      });
      html += '</div>]';
      return html;
    }
    
    if (type === 'object') {
      const keys = Object.keys(obj);
      if (keys.length === 0) return '{}';
      const id = Math.random().toString(36).substr(2, 9);
      let html = `<span class="json-tree-toggle" data-id="${id}">▼</span>{<div class="json-tree-node" id="node-${id}">`;
      keys.forEach((k, i) => {
        html += `<span class="json-tree-key">"${this.escapeHtml(k)}"</span>: `;
        html += this.renderTreeNode(obj[k], k);
        if (i < keys.length - 1) html += ',';
        html += '<br>';
      });
      html += '</div>}';
      return html;
    }
    
    return String(obj);
  }

  attachTreeEvents() {
    this.jsonTree.querySelectorAll('.json-tree-toggle').forEach(toggle => {
      toggle.addEventListener('click', (e) => {
        const id = e.target.dataset.id;
        const node = document.getElementById(`node-${id}`);
        if (node.classList.contains('json-tree-collapsed')) {
          node.classList.remove('json-tree-collapsed');
          e.target.textContent = '▼';
        } else {
          node.classList.add('json-tree-collapsed');
          e.target.textContent = '▶';
        }
      });
    });
  }

  attachInlineSearch() {
    const searchBox = document.getElementById('jsonSearch');
    const input = searchBox.querySelector('.json-search-input');
    const prevBtn = searchBox.querySelector('.json-search-prev');
    const nextBtn = searchBox.querySelector('.json-search-next');
    const closeBtn = searchBox.querySelector('.json-search-close');
    const countLabel = searchBox.querySelector('.json-search-count');

    let matches = [];
    let activeIndex = -1;

    const setCountLabel = () => {
      const current = activeIndex >= 0 ? activeIndex + 1 : 0;
      countLabel.textContent = matches.length ? `${current}/${matches.length}` : '0/0';
    };

    const updateMatches = () => {
      const query = input.value.toLowerCase();
      const text = this.jsonEditor.value.toLowerCase();
      matches = [];
      activeIndex = -1;
      if (query) {
        let pos = text.indexOf(query);
        while (pos !== -1) {
          matches.push(pos);
          pos = text.indexOf(query, pos + query.length);
        }
      }
      setCountLabel();
    };

    const scrollToSelection = (textarea, start) => {
      const before = textarea.value.slice(0, start);
      const lines = before.split('\n').length;
      const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 20;
      const targetScroll = Math.max(0, (lines - 1) * lineHeight - textarea.clientHeight / 3);
      textarea.scrollTop = targetScroll;
    };

    const jumpTo = (direction = 1, { keepSearchFocus = false } = {}) => {
      if (!matches.length) {
        setCountLabel();
        return;
      }
      activeIndex = (activeIndex + direction + matches.length) % matches.length;
      const start = matches[activeIndex];
      const end = start + input.value.length;
      this.jsonEditor.focus({ preventScroll: true });
      this.jsonEditor.setSelectionRange(start, end);
      scrollToSelection(this.jsonEditor, start);
      if (keepSearchFocus) {
        input.focus();
        input.select();
      }
      setCountLabel();
    };

    const openSearch = () => {
      searchBox.style.display = 'flex';
      input.focus();
      input.select();
      updateMatches();
    };

    const closeSearch = () => {
      searchBox.style.display = 'none';
      this.jsonEditor.focus();
    };

    this.jsonEditor.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearch();
      }
    });

    input.addEventListener('input', () => {
      updateMatches();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        jumpTo(1, { keepSearchFocus: true });
      }
    });

    prevBtn.addEventListener('click', () => jumpTo(-1));
    nextBtn.addEventListener('click', () => jumpTo(1));
    closeBtn.addEventListener('click', () => closeSearch());
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

