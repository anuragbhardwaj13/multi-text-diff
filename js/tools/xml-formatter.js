/**
 * XML Formatter Tool with single editor and inline search
 */

export default class XMLFormatterTool {
  render(container) {
    container.innerHTML = `
      <style>
        .xml-container {
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .xml-actions {
          display: flex;
          gap: 0.75rem;
          flex-wrap: wrap;
          align-items: center;
        }
        .xml-btn {
          padding: 0.7rem 1.4rem;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          background: var(--primary);
          color: white;
        }
        .xml-btn.secondary {
          background: var(--bg-secondary);
          color: var(--text-primary);
          border: 1px solid var(--border-color);
        }
        .xml-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(0,0,0,0.08);
        }
        .xml-editor {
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
        .xml-editor::selection {
          background: var(--selection);
          color: inherit;
        }
        .xml-editor::selection {
          background: #fef08a;
          color: inherit;
        }
        .xml-status {
          padding: 0.45rem 0.75rem;
          border-radius: 8px;
          font-size: 0.9rem;
          color: var(--text-primary);
          background: var(--bg-secondary);
          border: 1px solid var(--border-color);
        }
        .xml-status.success { border-color: #22c55e; color: #16a34a; }
        .xml-status.error { border-color: #ef4444; color: #dc2626; }
        .xml-search {
          display: none;
          gap: 0.5rem;
          align-items: center;
          padding: 0.75rem 1rem;
          background: var(--bg-secondary);
          border: 1px solid var(--border-color);
          border-radius: 10px;
          flex-wrap: wrap;
        }
        .xml-search-input {
          flex: 1;
          min-width: 200px;
          padding: 0.5rem 0.75rem;
          border: 1px solid var(--border-color);
          border-radius: 6px;
          background: var(--bg-primary);
          color: var(--text-primary);
        }
        .xml-search-actions {
          display: flex;
          gap: 0.35rem;
          align-items: center;
        }
        .xml-search-count {
          color: var(--text-tertiary);
          min-width: 48px;
          text-align: center;
          font-size: 0.85rem;
        }
        @media (max-width: 720px) {
          .xml-actions { flex-direction: column; align-items: flex-start; }
          .xml-editor { min-height: 320px; }
        }
      </style>
      
      <div class="xml-container">
        <div class="xml-actions">
          <button id="formatBtn" class="xml-btn">⭮ Format XML</button>
          <button id="minifyBtn" class="xml-btn secondary">⇩ Minify XML</button>
          <span id="xmlStatus" class="xml-status">Paste your XML and press Format.</span>
        </div>
        <textarea id="xmlEditor" class="xml-editor" placeholder="<root><element>value</element></root>"></textarea>
        <div class="xml-search" id="xmlSearch">
          <input type="text" class="xml-search-input" placeholder="Search in XML..." />
          <div class="xml-search-actions">
            <button type="button" class="xml-btn secondary xml-search-prev">↑</button>
            <button type="button" class="xml-btn secondary xml-search-next">↓</button>
            <span class="xml-search-count">0/0</span>
            <button type="button" class="xml-btn secondary xml-search-close">Close</button>
          </div>
        </div>
      </div>
    `;

    this.xmlEditor = container.querySelector('#xmlEditor');
    this.statusEl = container.querySelector('#xmlStatus');

    container.querySelector('#formatBtn').addEventListener('click', () => this.format());
    container.querySelector('#minifyBtn').addEventListener('click', () => this.minify());
    this.attachInlineSearch();
  }

  setStatus(message, tone = 'info') {
    this.statusEl.textContent = message;
    this.statusEl.classList.remove('success', 'error');
    if (tone !== 'info') {
      this.statusEl.classList.add(tone);
    }
  }

  format() {
    const xml = this.xmlEditor.value.trim();
    if (!xml) {
      this.setStatus('Please enter XML to format.', 'error');
      return;
    }
    try {
      this.xmlEditor.value = this.formatXML(xml);
      this.setStatus('Formatted XML.', 'success');
    } catch (error) {
      this.setStatus('Error formatting XML: ' + error.message, 'error');
    }
  }

  minify() {
    const xml = this.xmlEditor.value.trim();
    if (!xml) {
      this.setStatus('Please enter XML to minify.', 'error');
      return;
    }
    try {
      this.xmlEditor.value = xml.replace(/>\s+</g, '><').trim();
      this.setStatus('Minified XML.', 'success');
    } catch (error) {
      this.setStatus('Error minifying XML: ' + error.message, 'error');
    }
  }

  formatXML(xml) {
    const PADDING = '  ';
    const reg = /(>)(<)(\/*)/g;
    let pad = 0;
    
    xml = xml.replace(reg, '$1\n$2$3');
    
    return xml.split('\n').map((node) => {
      let indent = 0;
      if (node.match(/.+<\/\w[^>]*>$/)) {
        indent = 0;
      } else if (node.match(/^<\/\w/) && pad > 0) {
        pad -= 1;
      } else if (node.match(/^<\w[^>]*[^\/]>.*$/)) {
        indent = 1;
      } else {
        indent = 0;
      }
      
      const padding = PADDING.repeat(pad);
      pad += indent;
      
      return padding + node;
    }).join('\n');
  }

  attachInlineSearch() {
    const searchBox = document.getElementById('xmlSearch');
    const input = searchBox.querySelector('.xml-search-input');
    const prevBtn = searchBox.querySelector('.xml-search-prev');
    const nextBtn = searchBox.querySelector('.xml-search-next');
    const closeBtn = searchBox.querySelector('.xml-search-close');
    const countLabel = searchBox.querySelector('.xml-search-count');

    let matches = [];
    let activeIndex = -1;

    const setCountLabel = () => {
      const current = activeIndex >= 0 ? activeIndex + 1 : 0;
      countLabel.textContent = matches.length ? `${current}/${matches.length}` : '0/0';
    };

    const updateMatches = () => {
      const query = input.value.toLowerCase();
      const text = this.xmlEditor.value.toLowerCase();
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

    const scrollToSelection = (ta, start) => {
      const before = ta.value.slice(0, start);
      const lines = before.split('\n').length;
      const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 20;
      const targetScroll = Math.max(0, (lines - 1) * lineHeight - ta.clientHeight / 3);
      ta.scrollTop = targetScroll;
    };

    const jumpTo = (direction = 1, { keepSearchFocus = false } = {}) => {
      if (!matches.length) {
        setCountLabel();
        return;
      }
      activeIndex = (activeIndex + direction + matches.length) % matches.length;
      const start = matches[activeIndex];
      const end = start + input.value.length;
      this.xmlEditor.focus({ preventScroll: true });
      this.xmlEditor.setSelectionRange(start, end);
      scrollToSelection(this.xmlEditor, start);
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
      this.xmlEditor.focus();
    };

    this.xmlEditor.addEventListener('keydown', (e) => {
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
}

